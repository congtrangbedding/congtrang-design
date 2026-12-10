/**
 * V1.4 PT-01 — Template Editor MVP (server). Template versions are insert-only metadata on an existing pack image; the
 * image file is never modified. Renders are deterministic (Sharp + artwork-transfer.ts), never AI, never stored unless
 * the user saves a test render. Every call uses the signed-in user's client (RLS + guard trigger).
 */
import sharp from "sharp";
import { getMaxUploadBytes } from "@/lib/config";
import { ImageValidationError, validateImage } from "@/lib/image-validation";
import { newImageKey } from "@/lib/storage/keys";
import { commercialStorage } from "@/lib/storage/supabase";
import type { Json, Tables } from "@/lib/supabase/database.types";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import type { Raster } from "@/modules/normalize/geometry";
import { applyHomography } from "@/modules/normalize/geometry";
import { describeIssues } from "@/modules/dna/manual-json";
import { transferArtwork } from "./artwork-transfer";
import { packTemplateSchema, placementSchema, planeToImage, type PackTemplate, type Placement } from "./pack-template";
import { autoFitPlan, type AutoFitPlan } from "./auto-fit";
import { compareSurfaces, detectSurface, templateFromDetection, type SurfaceComparison, type SurfaceDetection } from "./surface-detect";

export type PackTemplateRow = Tables<"CommercialPackTemplate">;
const URL_SECONDS = 60 * 60;
/** Preview renders run on an 800 px copy (same normalised template); test renders on the original. */
export const PREVIEW_SIDE = 800;

export function parseTemplate(raw: unknown): PackTemplate {
  const r = packTemplateSchema.safeParse(raw);
  if (!r.success) throw new DomainError(`Cấu hình Template chưa hợp lệ: ${describeIssues(r.error, 4).join("; ")}.`);
  return r.data;
}

async function toRaster(buf: Buffer): Promise<Raster> {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height };
}
const fromRaster = (r: Raster) => sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.length), { raw: { width: r.width, height: r.height, channels: 4 } });

/** Validates a test artwork (real image content; nothing stored). */
export async function readArtwork(file: { data: Buffer; filename: string }) {
  try {
    await validateImage(file.data, getMaxUploadBytes());
  } catch (e) {
    if (e instanceof ImageValidationError) throw new DomainError(`Artwork: ${e.message}`);
    throw e;
  }
  return file.data;
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------
export async function getTemplateWorkspace(client: HomiesClient, imageId: string) {
  const image = assertOk(await client.from("CommercialImagePackImage").select("*").eq("id", imageId).maybeSingle());
  const [pack, slots, versions] = await Promise.all([
    client.from("CommercialImagePack").select("*").eq("id", image.packId).single(),
    client.from("CommercialImagePackSlot").select("slotCode, versionId").eq("imageId", imageId),
    client.from("CommercialPackTemplate").select("*").eq("imageId", imageId).order("versionNumber", { ascending: false }),
  ]);
  const packRow = assertOk(pack);
  const slotCode = assertOk(slots)[0]?.slotCode ?? image.detectedSlot ?? null;
  const rows = assertOk(versions);
  // Templates drawn on an earlier image of the same slot (the source changed): can be copied, must be re-checked.
  let previous: (PackTemplateRow & { imageFilename: string | null })[] = [];
  if (slotCode) {
    const packImages = assertOk(await client.from("CommercialImagePackImage").select("id, originalFilename, detectedSlot").eq("packId", image.packId).neq("id", imageId));
    const refs = packImages.length ? assertOk(await client.from("CommercialImagePackSlot").select("slotCode, imageId").in("imageId", packImages.map((i) => i.id))) : [];
    // Same slot in any version, detected for this slot, or no longer referenced at all (replaced).
    const candidates = packImages.filter((i) => {
      const r = refs.filter((x) => x.imageId === i.id);
      return r.some((x) => x.slotCode === slotCode) || i.detectedSlot === slotCode || r.length === 0;
    });
    if (candidates.length) {
      const t = assertOk(await client.from("CommercialPackTemplate").select("*").in("imageId", candidates.map((i) => i.id)).order("createdAt", { ascending: false }).limit(10));
      previous = t.map((x) => ({ ...x, imageFilename: candidates.find((i) => i.id === x.imageId)?.originalFilename ?? null }));
    }
  }
  const keys = [image.storageKey, image.previewKey, ...rows.map((r) => r.testRenderKey).filter((k): k is string => Boolean(k))];
  const urls = await commercialStorage(client).signedUrls(keys, URL_SECONDS);
  return {
    image: { ...image, originalUrl: urls[image.storageKey] ?? null, previewUrl: urls[image.previewKey] ?? null },
    pack: packRow,
    slotCode,
    versions: rows.map((r) => ({ ...r, testRenderUrl: (r.testRenderKey && urls[r.testRenderKey]) || null })),
    previous,
  };
}

/** Master Template overview: every active pack with its slots and the latest template of each image. */
export async function listTemplateOverview(client: HomiesClient) {
  const packs = assertOk(await client.from("CommercialImagePack").select("*").eq("status", "ACTIVE").order("materialCode").order("createdAt"));
  if (!packs.length) return [];
  const versions = assertOk(await client.from("CommercialImagePackVersion").select("*").in("packId", packs.map((p) => p.id)));
  const current = packs.map((p) => {
    const vs = versions.filter((v) => v.packId === p.id);
    return { pack: p, version: vs.find((v) => v.status === "DRAFT") ?? vs.sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null };
  });
  const vIds = current.map((c) => c.version?.id).filter((x): x is string => Boolean(x));
  const slots = vIds.length ? assertOk(await client.from("CommercialImagePackSlot").select("*").in("versionId", vIds).order("slotCode")) : [];
  const imgIds = slots.map((s) => s.imageId).filter((x): x is string => Boolean(x));
  const [images, templates] = imgIds.length
    ? await Promise.all([client.from("CommercialImagePackImage").select("*").in("id", imgIds), client.from("CommercialPackTemplate").select("*").in("imageId", imgIds).order("versionNumber", { ascending: false })])
    : [{ data: [], error: null }, { data: [], error: null }];
  const imgRows = assertOk(images as { data: Tables<"CommercialImagePackImage">[] | null; error: null });
  const tRows = assertOk(templates as { data: PackTemplateRow[] | null; error: null });
  const urls = await commercialStorage(client).signedUrls(imgRows.map((i) => i.thumbKey), URL_SECONDS);
  return current.map(({ pack, version }) => ({
    pack,
    version,
    slots: slots
      .filter((s) => s.versionId === version?.id)
      .map((s) => {
        const img = imgRows.find((i) => i.id === s.imageId) ?? null;
        return { slotCode: s.slotCode, image: img ? { ...img, thumbUrl: urls[img.thumbKey] ?? null } : null, template: tRows.find((t) => t.imageId === s.imageId) ?? null };
      }),
  }));
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------
export async function saveTemplateVersion(client: HomiesClient, imageId: string, config: unknown, opt: { basedOnId?: string | null; note?: string | null } = {}) {
  const t = parseTemplate(config);
  const { data, error } = await client
    .from("CommercialPackTemplate")
    .insert({
      imageId,
      versionNumber: 1, // assigned by the database
      schemaVersion: t.schemaVersion,
      config: t as unknown as NonNullable<Json>,
      mappingMode: t.mappingMode,
      sourceSha256: "-", // copied from the image row by the database
      sourceWidth: 1,
      sourceHeight: 1,
      basedOnId: opt.basedOnId ?? null,
      note: opt.note?.trim().slice(0, 500) || null,
    })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data;
}

// ---------------------------------------------------------------------------
// Render (deterministic; nothing stored here)
// ---------------------------------------------------------------------------
export type RenderStats = { width: number; height: number; changedOutside: number; surfacePixels: number; fitNote: string; ms: number };

/** Product size on the image (pixels) → the artwork is resized once with Sharp close to that size (no aliasing). */
function artworkTargetWidth(t: PackTemplate, w: number, h: number) {
  const H = planeToImage(t, w, h);
  const c = [
    { x: 0, y: 0 },
    { x: t.productAspect, y: 0 },
    { x: t.productAspect, y: 1 },
    { x: 0, y: 1 },
  ].map((p) => applyHomography(H, p));
  const len = Math.max(Math.hypot(c[1]!.x - c[0]!.x, c[1]!.y - c[0]!.y), Math.hypot(c[2]!.x - c[3]!.x, c[2]!.y - c[3]!.y));
  return Math.max(64, Math.min(4000, Math.round(len * 1.25)));
}

/** Smart Auto Fit plans of one artwork for several template ratios (analysis on a ≤ 512 px copy; nothing stored). */
export async function planAutoFit(artwork: Buffer, aspects: number[]): Promise<AutoFitPlan[]> {
  const meta = await sharp(artwork).metadata();
  const swap = (meta.orientation ?? 1) >= 5; // EXIF rotation by 90° / 270°
  const w = (swap ? meta.height : meta.width) ?? 0;
  const h = (swap ? meta.width : meta.height) ?? 0;
  if (!w || !h) throw new DomainError("Không đọc được kích thước Artwork.");
  const small = await toRaster(await sharp(artwork).rotate().resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true }).png().toBuffer());
  return aspects.map((a) => autoFitPlan(small, { width: w, height: h }, a));
}

export async function renderOnSource(source: Buffer, artwork: Buffer, t: PackTemplate, placement: Placement, maxSide: number | null): Promise<{ png: Buffer; stats: RenderStats }> {
  const started = Date.now();
  if (placement.fit === "EXTEND") {
    // Background extension only when the analysis allows it (simple edge background, no content change).
    const [plan] = await planAutoFit(artwork, [t.productAspect]);
    if (plan!.decision !== "EXTEND") throw new DomainError(`Không thể mở rộng nền cho Artwork này: ${plan!.reasons.slice(1).join(" ")}`);
  }
  const meta = await sharp(source).metadata();
  const scale = maxSide && Math.max(meta.width ?? 0, meta.height ?? 0) > maxSide ? maxSide / Math.max(meta.width!, meta.height!) : 1;
  const srcBuf = scale < 1 ? await sharp(source).resize({ width: Math.round(meta.width! * scale), height: Math.round(meta.height! * scale), fit: "fill" }).png().toBuffer() : source;
  const src = await toRaster(srcBuf);
  const artMeta = await sharp(artwork).metadata();
  // Rescale to the size on the product while keeping the ratio (never stretched; placement decides crop / pad).
  const targetW = artworkTargetWidth(t, src.width, src.height);
  const ratio = (artMeta.width ?? 1) / (artMeta.height ?? 1);
  const art = await toRaster(await sharp(artwork).rotate().resize({ width: Math.round(Math.max(targetW, targetW / t.productAspect * ratio)), withoutEnlargement: false }).png().toBuffer());
  const r = transferArtwork(src, art, t, placement);
  if (r.changedOutside) throw new DomainError(`Lỗi an toàn: ${r.changedOutside} điểm ảnh ngoài vùng bề mặt bị thay đổi; kết quả bị hủy.`);
  const png = await fromRaster(r.raster).png().toBuffer();
  return { png, stats: { width: r.raster.width, height: r.raster.height, changedOutside: r.changedOutside, surfacePixels: r.surfacePixels, fitNote: r.window.scaleNote, ms: Date.now() - started } };
}

async function sourceBytes(client: HomiesClient, imageId: string) {
  const image = assertOk(await client.from("CommercialImagePackImage").select("*").eq("id", imageId).maybeSingle());
  return { image, bytes: await commercialStorage(client).get(image.storageKey) };
}

/** Preview (800 px) for the editor: same template, same code as the test render. */
export async function previewTemplate(client: HomiesClient, imageId: string, config: unknown, placement: unknown, artwork: Buffer) {
  const t = parseTemplate(config);
  const p = placementSchema.parse(placement);
  const { bytes } = await sourceBytes(client, imageId);
  return renderOnSource(bytes, artwork, t, p, PREVIEW_SIDE);
}

/** Detection runs on a copy of at most this side (normalised coordinates apply to the original). */
export const DETECT_SIDE = 1600;

export type SurfaceDetectResult = {
  detection: SurfaceDetection;
  /** Proposed template (current settings kept: product ratio, locks, lighting); null when nothing was detected. */
  proposal: PackTemplate | null;
  /** Proposal vs the last saved version of this image (the region a person accepted), when there is one. */
  comparison: (SurfaceComparison & { versionNumber: number }) | null;
  /** Rim width in ORIGINAL pixels. */
  rimSourcePx: number | null;
  ms: number;
};

/**
 * PT-01.2 Smart Auto Surface Detection on the pack image (local, deterministic, no AI call; nothing is stored).
 * `current` = the editor's current configuration: its product ratio is kept (never measured from the photo); its corners
 * are used only for sides outside the photo and only when `useHint` (a saved / person-set configuration, never the
 * default box).
 */
export async function detectTemplateSurface(client: HomiesClient, imageId: string, current: unknown, opts: { useHint: boolean } = { useHint: false }): Promise<SurfaceDetectResult> {
  const base = packTemplateSchema.safeParse(current);
  if (!base.success) throw new DomainError("Cấu hình hiện tại chưa hợp lệ: hãy khôi phục một phiên bản hoặc tải lại trang.");
  const started = Date.now();
  const { bytes } = await sourceBytes(client, imageId);
  const meta = await sharp(bytes).metadata();
  const sw = meta.width ?? 0;
  const sh = meta.height ?? 0;
  const scale = Math.max(sw, sh) > DETECT_SIDE ? DETECT_SIDE / Math.max(sw, sh) : 1;
  const buf = scale < 1 ? await sharp(bytes).resize({ width: Math.round(sw * scale), height: Math.round(sh * scale), fit: "fill" }).png().toBuffer() : bytes;
  const raster = await toRaster(buf);
  const detection = detectSurface(raster, { productAspect: base.data.productAspect, hintQuad: opts.useHint ? base.data.quad : null });
  const proposal = templateFromDetection(detection, base.data);
  let comparison: SurfaceDetectResult["comparison"] = null;
  if (proposal) {
    const saved = assertOk(await client.from("CommercialPackTemplate").select("versionNumber, config").eq("imageId", imageId).order("versionNumber", { ascending: false }).limit(1));
    const ref = saved[0] ? packTemplateSchema.safeParse(saved[0].config) : null;
    if (ref?.success) {
      const k = Math.min(1, 600 / Math.max(sw, sh));
      comparison = { ...compareSurfaces(ref.data, proposal, Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k)), sw, sh), versionNumber: saved[0]!.versionNumber };
    }
  }
  return { detection, proposal, comparison, rimSourcePx: detection.rimPx === null ? null : Math.round((detection.rimPx / scale) * 10) / 10, ms: Date.now() - started };
}

/** Full-resolution test render of a SAVED template version, stored once (bucket homies-commercial, key templates/…). */
export async function storeTestRender(client: HomiesClient, templateId: string, placement: unknown, artwork: Buffer) {
  const row = assertOk(await client.from("CommercialPackTemplate").select("*").eq("id", templateId).maybeSingle());
  if (row.testRenderKey) throw new DomainError("Phiên bản này đã có ảnh render thử. Hãy lưu phiên bản mới để render lại.");
  const p = placementSchema.parse(placement);
  if (p.fit === "EXTEND" && !p.extendAccepted) throw new DomainError("Phần nền mở rộng chưa được nghiệm thu: hãy xem trước, kiểm tra rồi xác nhận trước khi lưu ảnh render thử.");
  const { image, bytes } = await sourceBytes(client, row.imageId);
  if (image.sha256 !== row.sourceSha256) throw new DomainError("Ảnh nguồn đã khác ảnh dùng để thiết lập Template; cần thiết lập lại.");
  const { png, stats } = await renderOnSource(bytes, artwork, parseTemplate(row.config), placementSchema.parse(placement), null);
  const key = newImageKey("templates", "png");
  const store = commercialStorage(client);
  await store.put(key, png, "image/png");
  const { error } = await client.from("CommercialPackTemplate").update({ testRenderKey: key }).eq("id", templateId);
  if (error) {
    await store.removeUncommitted(key).catch(() => undefined);
    throw toDomainError(error);
  }
  return { key, stats };
}

export async function setRenderCheck(client: HomiesClient, templateId: string, result: "PASS" | "FAIL" | "NOT_CHECKED", note: string | null) {
  return assertOk(
    await client.from("CommercialPackTemplate").update({ renderCheck: result, renderCheckNote: note?.trim().slice(0, 1000) || null }).eq("id", templateId).select("*").single(),
  );
}
