/**
 * Phase 05.1 server side: confirmed product region → normalized reference PNG (transparent outside the product),
 * rendered from the untouched ORIGINAL with the same geometry code as the browser preview. Originals are never
 * modified; every region and output is an immutable history row (ReferenceNormalization). The output is a normalized
 * REFERENCE artwork, not an approved Master Artwork.
 */
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { IMAGE_LIMITS } from "@/lib/config";
import { generatePreviews, previewKeysFor } from "@/lib/image-previews";
import { candidateStorage, previewStorage, referenceStorage } from "@/lib/storage/supabase";
import type { SignedUrlStorage } from "@/lib/storage/types";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { extractPalette } from "@/modules/dna/image-dna";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { validateImage, ImageValidationError } from "@/lib/image-validation";
import { getMaxUploadBytes } from "@/lib/config";
import { applyRegion, estimateQuadAspect, orderCorners, regionSchema, type Raster, type Region } from "./geometry";
import { IMAGE_TYPES, PRODUCT_SHAPES, detectShape, type ImageType, type ProductShape, type ShapeDetection } from "./shape-detect";

export type NormalizeDeps = {
  referenceStorage?: (client: HomiesClient) => SignedUrlStorage;
  candidateStorage?: (client: HomiesClient) => SignedUrlStorage;
  previewStorage?: (client: HomiesClient) => SignedUrlStorage;
};
export type NormalizationRow = Tables<"ReferenceNormalization">;

/** Working resolution cap (memory on serverless functions); outputs are capped at 4096 px anyway. */
export const WORK_MAX_SIDE = 6144;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

function maybe<R extends { data: unknown; error: unknown }>(r: R): NonNullable<R["data"]> | null {
  if (r.error) throw toDomainError(r.error as Parameters<typeof toDomainError>[0]);
  return (r.data ?? null) as NonNullable<R["data"]> | null;
}

export async function getReferenceWithImage(client: HomiesClient, referenceId: string) {
  const ref = maybe(await client.from("ReferenceArtwork").select("*").eq("id", referenceId).maybeSingle());
  if (!ref) throw new DomainError("Không tìm thấy tham chiếu.");
  if (ref.imageStatus !== "UPLOADED" || !ref.storageKey || !ref.sha256) throw new DomainError("Tham chiếu chưa có ảnh gốc: hãy tải ảnh gốc thật trước.");
  return ref;
}

/** Reads the untouched original and verifies its checksum (never processes a different image). */
export async function loadOriginal(client: HomiesClient, ref: Tables<"ReferenceArtwork">, deps: NormalizeDeps = {}): Promise<Buffer> {
  const store = ref.sourceArtworkVersionId ? (deps.candidateStorage ?? candidateStorage)(client) : (deps.referenceStorage ?? referenceStorage)(client);
  let data: Buffer;
  try {
    data = await store.get(ref.storageKey!);
  } catch (e) {
    throw new DomainError(`Không đọc được ảnh gốc từ kho lưu trữ (${e instanceof Error ? e.message.slice(0, 120) : "lỗi"}).`);
  }
  if (sha(data) !== ref.sha256) throw new DomainError("Checksum ảnh gốc đọc được không khớp checksum đã lưu. Không xử lý.");
  return data;
}

/** Decodes to RGBA (EXIF orientation applied, downscaled only above WORK_MAX_SIDE). */
export async function toRaster(data: Buffer, maxSide = WORK_MAX_SIDE): Promise<Raster> {
  const { data: raw, info } = await sharp(data, { limitInputPixels: IMAGE_LIMITS.maxPixels })
    .rotate()
    .resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.length), width: info.width, height: info.height };
}

export async function encodePng(r: Raster): Promise<Buffer> {
  return sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength), { raw: { width: r.width, height: r.height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export function opaqueShare(r: Raster): number {
  let n = 0;
  for (let i = 3; i < r.data.length; i += 4) if (r.data[i]! >= 128) n++;
  return n / (r.width * r.height);
}

/** Renders a region from original bytes (pure image processing; used by processing and by tests). */
export async function renderRegion(original: Buffer, region: Region): Promise<{ png: Buffer; raster: Raster }> {
  const raster = applyRegion(await toRaster(original), region);
  if (raster.width < 8 || raster.height < 8 || opaqueShare(raster) < 0.01) {
    throw new DomainError("Vùng chọn quá nhỏ hoặc nằm ngoài ảnh: không có điểm ảnh sản phẩm để xuất.");
  }
  return { png: await encodePng(raster), raster };
}

/** Shape / image-type profile recorded with a confirmed region (the user's choice; detection kept for audit). */
export type RegionProfile = {
  productShape?: ProductShape | null;
  imageType?: ImageType | null;
  detectionSource?: "USER" | "LOCAL" | "AI" | "REGION_HISTORY" | null;
  detectionConfidence?: number | null;
  /** Occluded / partially visible product: the output is marked incomplete (nothing is reconstructed). */
  incomplete?: boolean;
};

function profileColumns(p: RegionProfile | undefined) {
  return {
    productShape: p?.productShape && (PRODUCT_SHAPES as readonly string[]).includes(p.productShape) ? p.productShape : null,
    imageType: p?.imageType && (IMAGE_TYPES as readonly string[]).includes(p.imageType) ? p.imageType : null,
    detectionSource: p?.detectionSource ?? "USER",
    detectionConfidence: typeof p?.detectionConfidence === "number" ? Math.max(0, Math.min(1, Math.round(p.detectionConfidence * 1000) / 1000)) : null,
    incomplete: Boolean(p?.incomplete),
  };
}

/** Step 1: the user confirms a region (normalized coordinates). Stored as an immutable REGION_CONFIRMED row. */
export async function confirmRegion(client: HomiesClient, args: { referenceId: string; region: unknown; detectionId?: string | null; profile?: RegionProfile }) {
  const parsed = regionSchema.safeParse(args.region);
  if (!parsed.success) throw new DomainError(`Vùng chọn chưa hợp lệ: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "vùng"}: ${i.message}`).join("; ")}`);
  const ref = await getReferenceWithImage(client, args.referenceId);
  const { data, error } = await client
    .from("ReferenceNormalization")
    .insert({
      referenceArtworkId: ref.id,
      sourceSha256: ref.sha256!,
      method: parsed.data.method,
      region: parsed.data as never,
      detectionId: args.detectionId ?? null,
      status: "REGION_CONFIRMED",
      ...profileColumns(args.profile),
    })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

export type QcCheck = { key: string; label: string; status: "PASS" | "WARN" | "FAIL"; detail?: string };
export type QcReport = { version: "qc-1.0"; checks: QcCheck[]; warnings: number };

const EDGE = 0.004;
/** True when the region lies on the image frame (the product may continue beyond the photo). */
function touchesFrame(r: Region): boolean {
  const on = (v: number) => v <= EDGE || v >= 1 - EDGE;
  switch (r.method) {
    case "PERSPECTIVE_QUAD":
      return r.corners.some((c) => on(c.x) || on(c.y));
    case "POLYGON_MASK":
      return r.points.some((c) => on(c.x) || on(c.y));
    case "RECT_CROP":
    case "ELLIPSE_MASK":
      return on(r.rect.x) || on(r.rect.y) || r.rect.x + r.rect.w >= 1 - EDGE || r.rect.y + r.rect.h >= 1 - EDGE;
    case "FLAT_COPY":
      return false;
  }
}

/**
 * Quality control of a derived image (deterministic; nothing is altered): decoded size, transparency matching the
 * method, product content present, frame contact, rotation / mirroring safety, stretching against the measured quad,
 * shape vs method consistency, occlusion and resolution. Any WARN → reviewStatus NEEDS_REVIEW.
 */
export function qualityControl(args: { region: Region | { method: "MANUAL_UPLOAD" }; output: Raster; source: { width: number; height: number }; productShape?: string | null; incomplete?: boolean }): QcReport {
  const { region, output, source } = args;
  const checks: QcCheck[] = [];
  const push = (key: string, label: string, ok: boolean | "warn", detail?: string) => checks.push({ key, label, status: ok === true ? "PASS" : ok === "warn" ? "WARN" : "FAIL", detail });
  push("decoded", "Giải mã ảnh và kích thước hợp lệ", output.width >= 8 && output.height >= 8, `${output.width}×${output.height}px`);
  let transparent = 0;
  for (let i = 3; i < output.data.length; i += 4) if (output.data[i]! < 8) transparent++;
  const share = transparent / (output.width * output.height);
  const masked = region.method === "ELLIPSE_MASK" || region.method === "POLYGON_MASK";
  push("alpha", masked ? "Ngoài sản phẩm trong suốt" : "Không có vùng trong suốt ngoài ý muốn", masked ? share > 0.005 : share < 0.01 || region.method === "MANUAL_UPLOAD" || region.method === "FLAT_COPY" ? true : "warn", `${Math.round(share * 1000) / 10}% điểm ảnh trong suốt`);
  push("content", "Có nội dung sản phẩm", 1 - share >= 0.01);
  if (region.method !== "MANUAL_UPLOAD") {
    push("frame", "Vùng chọn không chạm mép ảnh", touchesFrame(region) ? "warn" : true, touchesFrame(region) ? "Sản phẩm có thể bị cắt mất phần nằm ngoài khung ảnh." : undefined);
  }
  if (region.method === "PERSPECTIVE_QUAD") {
    const q = orderCorners(region.corners.map((c) => ({ x: c.x * source.width, y: c.y * source.height })));
    const est = estimateQuadAspect(q);
    const diff = Math.abs(region.outputAspect - est) / est;
    push("stretch", "Tỉ lệ đầu ra không kéo giãn bất thường", diff <= 0.25 ? true : "warn", `tỉ lệ chọn ${region.outputAspect.toFixed(2)} so với ước tính ${est.toFixed(2)} từ ảnh`);
    push("orientation", "Không xoay / lật gương (góc trên-trái giữ nguyên, thứ tự theo chiều kim đồng hồ)", true);
  }
  const shape = args.productShape;
  if ((shape === "ROUND" || shape === "OVAL") && region.method !== "ELLIPSE_MASK" && region.method !== "MANUAL_UPLOAD" && region.method !== "FLAT_COPY") {
    push("shape", "Hình dạng sản phẩm khớp phương pháp", "warn", "Sản phẩm tròn / oval đang được tách bằng khung chữ nhật hoặc đa giác: không ép thảm tròn thành chữ nhật.");
  } else if ((shape === "RECTANGLE" || shape === "SQUARE") && region.method === "ELLIPSE_MASK") {
    push("shape", "Hình dạng sản phẩm khớp phương pháp", "warn", "Sản phẩm chữ nhật đang được tách bằng ellipse: góc thảm sẽ bị mất.");
  } else push("shape", "Hình dạng sản phẩm khớp phương pháp", true);
  if (args.incomplete) push("occlusion", "Sản phẩm hiển thị đầy đủ", "warn", "Bị che một phần: phần bị che KHÔNG được phục dựng. Có thể dùng ảnh gốc hoặc tải ảnh phẳng thay thế.");
  const longSide = Math.max(output.width, output.height);
  // Information only (never a production claim): a low resolution does not require a new review.
  push("resolution", "Độ phân giải (chỉ để tham khảo)", true, longSide < 800 ? `Cạnh dài ${longSide}px: chỉ dùng tham khảo, không đủ cho sản xuất.` : `Cạnh dài ${longSide}px: tham chiếu, không phải bản sản xuất.`);
  return { version: "qc-1.0", checks, warnings: checks.filter((c) => c.status !== "PASS").length };
}

async function storeOutput(client: HomiesClient, row: NormalizationRow, png: Buffer, qc: QcReport, deps: NormalizeDeps) {
  const meta = await sharp(png).metadata();
  const previews = await generatePreviews(png);
  const now = new Date();
  const storageKey = `references/normalized/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.png`;
  const { thumbKey, previewKey } = previewKeysFor(storageKey);
  const originals = (deps.referenceStorage ?? referenceStorage)(client);
  const derived = (deps.previewStorage ?? previewStorage)(client);
  const written: { store: SignedUrlStorage; key: string }[] = [];
  try {
    await originals.put(storageKey, png, "image/png");
    written.push({ store: originals, key: storageKey });
    await derived.put(thumbKey, previews.thumb, "image/webp");
    written.push({ store: derived, key: thumbKey });
    await derived.put(previewKey, previews.preview, "image/webp");
    written.push({ store: derived, key: previewKey });
  } catch (e) {
    for (const w of written) await w.store.removeUncommitted(w.key).catch(() => undefined);
    throw new DomainError(`Không lưu được ảnh chuẩn hóa: ${e instanceof Error ? e.message.slice(0, 160) : "lỗi lưu trữ"}`);
  }
  // Smart colour: measured from product pixels only (transparent outside the mask is ignored).
  const palette = await extractPalette(png);
  const { data, error } = await client
    .rpc("complete_reference_normalization", {
      p_id: row.id,
      p_output: {
        storageKey,
        previewKey,
        thumbKey,
        width: meta.width,
        height: meta.height,
        fileSizeBytes: png.length,
        sha256: sha(png),
        palette,
        qcReport: qc,
        reviewStatus: qc.warnings > 0 ? "NEEDS_REVIEW" : "CONFIRMED",
      } as never,
    })
    .single();
  if (error) {
    for (const w of written) await w.store.removeUncommitted(w.key).catch(() => undefined);
    throw toDomainError(error);
  }
  return data!;
}

/** Step 2: renders a confirmed region from the original, runs QC, stores the PNG + previews and palette, displays it. */
export async function processNormalization(client: HomiesClient, normalizationId: string, deps: NormalizeDeps = {}) {
  const row = maybe(await client.from("ReferenceNormalization").select("*").eq("id", normalizationId).maybeSingle());
  if (!row) throw new DomainError("Không tìm thấy vùng chọn.");
  if (row.status !== "REGION_CONFIRMED") throw new DomainError("Vùng chọn này đã được xử lý.");
  if (row.method === "MANUAL_UPLOAD") throw new DomainError("Ảnh tải thủ công chưa được lưu xong: hãy tải lại ảnh phẳng.");
  const ref = await getReferenceWithImage(client, row.referenceArtworkId);
  if (ref.sha256 !== row.sourceSha256) throw new DomainError("Ảnh gốc đã khác ảnh lúc xác nhận vùng chọn. Hãy chọn vùng lại.");
  const region = regionSchema.parse(row.region);
  const original = await loadOriginal(client, ref, deps);
  const source = await toRaster(original);
  const raster = applyRegion(source, region);
  if (raster.width < 8 || raster.height < 8 || opaqueShare(raster) < 0.01) throw new DomainError("Vùng chọn quá nhỏ hoặc nằm ngoài ảnh: không có điểm ảnh sản phẩm để xuất.");
  const png = await encodePng(raster);
  const qc = qualityControl({ region, output: raster, source, productShape: row.productShape, incomplete: row.incomplete });
  return storeOutput(client, row, png, qc, deps);
}

export async function confirmAndProcess(client: HomiesClient, args: { referenceId: string; region: unknown; detectionId?: string | null; profile?: RegionProfile }, deps: NormalizeDeps = {}) {
  const row = await confirmRegion(client, args);
  return processNormalization(client, row.id, deps);
}

/**
 * MANUAL_UPLOAD variant: the user supplies a flat reference image (e.g. the product is occluded in the photograph).
 * Stored as a new derived version next to the untouched original; nothing is generated.
 */
export async function uploadManualVariant(client: HomiesClient, args: { referenceId: string; data: Buffer; productShape?: ProductShape | null }, deps: NormalizeDeps = {}) {
  try {
    await validateImage(args.data, getMaxUploadBytes());
  } catch (e) {
    if (e instanceof ImageValidationError) throw new DomainError(e.message);
    throw e;
  }
  const ref = await getReferenceWithImage(client, args.referenceId);
  const { data: row, error } = await client
    .from("ReferenceNormalization")
    .insert({ referenceArtworkId: ref.id, sourceSha256: ref.sha256!, method: "MANUAL_UPLOAD", region: { method: "MANUAL_UPLOAD" } as never, status: "REGION_CONFIRMED", ...profileColumns({ productShape: args.productShape ?? null, imageType: "FLAT_ARTWORK", detectionSource: "USER" }) })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  const raster = await toRaster(args.data, 4096);
  const png = await encodePng(raster);
  const qc = qualityControl({ region: { method: "MANUAL_UPLOAD" }, output: raster, source: raster, productShape: args.productShape ?? null });
  return storeOutput(client, row!, png, qc, deps);
}

/** Local Smart Shape Detection on the stored original (no AI, no cost). Nothing is written. */
export async function detectReferenceShape(client: HomiesClient, referenceId: string, deps: NormalizeDeps = {}): Promise<ShapeDetection> {
  const ref = await getReferenceWithImage(client, referenceId);
  const original = await loadOriginal(client, ref, deps);
  return detectShape(await toRaster(original, 256));
}

/** The user's confirmed classification of a reference image (type + product shape). */
export async function setImageProfile(client: HomiesClient, args: { referenceId: string; imageType: ImageType; productShape: ProductShape; source: "USER" | "LOCAL" | "AI"; confidence?: number | null }) {
  if (!(IMAGE_TYPES as readonly string[]).includes(args.imageType) || !(PRODUCT_SHAPES as readonly string[]).includes(args.productShape)) throw new DomainError("Loại ảnh hoặc hình dạng không hợp lệ.");
  const { error } = await client.rpc("set_reference_image_profile", {
    p_reference_id: args.referenceId,
    p_image_type: args.imageType,
    p_product_shape: args.productShape,
    p_source: args.source,
    p_confidence: (args.confidence ?? null) as number,
  });
  if (error) throw toDomainError(error);
}

export async function listNormalizations(client: HomiesClient, referenceId: string) {
  return assertOk(await client.from("ReferenceNormalization").select("*").eq("referenceArtworkId", referenceId).order("createdAt", { ascending: false }));
}

/** Which processed output is displayed (null = show the original). */
export async function setDisplayedNormalization(client: HomiesClient, referenceId: string, normalizationId: string | null) {
  const { error } = await client.rpc("set_reference_normalization", { p_reference_id: referenceId, p_normalization_id: normalizationId as string });
  if (error) throw toDomainError(error);
}

const SIGNED_TTL = 60 * 30;
/** Signed URLs (short-lived, private buckets) for the previews of processed outputs, keyed by normalization id. */
export async function normalizationUrls(client: HomiesClient, rows: Pick<NormalizationRow, "id" | "previewKey" | "thumbKey">[], variant: "thumb" | "preview") {
  const keyed = rows.map((r) => ({ id: r.id, key: variant === "thumb" ? r.thumbKey : r.previewKey })).filter((x): x is { id: string; key: string } => Boolean(x.key));
  const urls = await previewStorage(client).signedUrls(keyed.map((x) => x.key), SIGNED_TTL);
  return Object.fromEntries(keyed.filter((x) => urls[x.key]).map((x) => [x.id, urls[x.key]!]));
}

export async function normalizedDownloadUrl(client: HomiesClient, row: Pick<NormalizationRow, "storageKey">, filename: string) {
  if (!row.storageKey) return null;
  const urls = await referenceStorage(client).signedUrls([row.storageKey], 60 * 5, { download: filename });
  return urls[row.storageKey] ?? null;
}
