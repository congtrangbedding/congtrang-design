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
import { applyRegion, regionSchema, type Raster, type Region } from "./geometry";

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

/** Step 1: the user confirms a region (normalized coordinates). Stored as an immutable REGION_CONFIRMED row. */
export async function confirmRegion(client: HomiesClient, args: { referenceId: string; region: unknown; detectionId?: string | null }) {
  const parsed = regionSchema.safeParse(args.region);
  if (!parsed.success) throw new DomainError(`Vùng chọn chưa hợp lệ: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "vùng"}: ${i.message}`).join("; ")}`);
  const ref = await getReferenceWithImage(client, args.referenceId);
  const { data, error } = await client
    .from("ReferenceNormalization")
    .insert({ referenceArtworkId: ref.id, sourceSha256: ref.sha256!, method: parsed.data.method, region: parsed.data as never, detectionId: args.detectionId ?? null, status: "REGION_CONFIRMED" })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

/** Step 2: renders a confirmed region from the original, stores the PNG + previews, records palette, displays it. */
export async function processNormalization(client: HomiesClient, normalizationId: string, deps: NormalizeDeps = {}) {
  const row = maybe(await client.from("ReferenceNormalization").select("*").eq("id", normalizationId).maybeSingle());
  if (!row) throw new DomainError("Không tìm thấy vùng chọn.");
  if (row.status !== "REGION_CONFIRMED") throw new DomainError("Vùng chọn này đã được xử lý.");
  const ref = await getReferenceWithImage(client, row.referenceArtworkId);
  if (ref.sha256 !== row.sourceSha256) throw new DomainError("Ảnh gốc đã khác ảnh lúc xác nhận vùng chọn. Hãy chọn vùng lại.");
  const region = regionSchema.parse(row.region);
  const original = await loadOriginal(client, ref, deps);
  const { png } = await renderRegion(original, region);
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
      p_output: { storageKey, previewKey, thumbKey, width: meta.width, height: meta.height, fileSizeBytes: png.length, sha256: sha(png), palette } as never,
    })
    .single();
  if (error) {
    for (const w of written) await w.store.removeUncommitted(w.key).catch(() => undefined);
    throw toDomainError(error);
  }
  return data!;
}

export async function confirmAndProcess(client: HomiesClient, args: { referenceId: string; region: unknown; detectionId?: string | null }, deps: NormalizeDeps = {}) {
  const row = await confirmRegion(client, args);
  return processNormalization(client, row.id, deps);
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
