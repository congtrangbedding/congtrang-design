/**
 * Phase 06 — ST-A.3: Commercial Image Packs (server). Signed-in user's client only (RLS + DB guards enforce again).
 * No AI call. Originals are stored byte-for-byte; an 800 × 800 PNG is derived only from a square original of another
 * size (never stretched, never cropped).
 */
import sharp from "sharp";
import { IMAGE_LIMITS } from "@/lib/config";
import { commercialStorage } from "@/lib/storage/supabase";
import type { Json, Tables } from "@/lib/supabase/database.types";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { MATERIAL_CODES, type MaterialCode } from "./constants";
import { IMAGE_STANDARD, MANUAL_QC_ITEMS, PACK_SLOT_CODES, PACK_THEMES, automaticQc, type AutoQcCheck, type ManualQc, type PackTheme, type ResolverPack } from "./image-packs";
import type { SectionCode } from "./material-sections";
import { storeCommercialImage, type UploadedFile } from "./projects";

export type ImagePack = Tables<"CommercialImagePack">;
export type ImagePackVersion = Tables<"CommercialImagePackVersion">;
export type ImagePackImage = Tables<"CommercialImagePackImage">;
export type ImagePackSlot = Tables<"CommercialImagePackSlot">;
export type ImageView = ImagePackImage & { thumbUrl: string | null; previewUrl: string | null; standardUrl: string | null; originalUrl: string | null };

const URL_SECONDS = 60 * 60;
const isMaterial = (v: string): v is MaterialCode => (MATERIAL_CODES as readonly string[]).includes(v);
const isTheme = (v: string): v is PackTheme => (PACK_THEMES as readonly string[]).includes(v);
const isSlot = (v: string): v is SectionCode => (PACK_SLOT_CODES as readonly string[]).includes(v);

async function sign(client: HomiesClient, images: ImagePackImage[], withOriginal = false) {
  const keys = images.flatMap((i) => [i.thumbKey, i.previewKey, i.standardKey, withOriginal ? i.storageKey : null].filter((k): k is string => Boolean(k)));
  const urls = await commercialStorage(client).signedUrls(keys, URL_SECONDS);
  return images.map((i): ImageView => ({
    ...i,
    thumbUrl: urls[i.thumbKey] ?? null,
    previewUrl: urls[i.previewKey] ?? null,
    standardUrl: (i.standardKey && urls[i.standardKey]) || null,
    originalUrl: (withOriginal && urls[i.storageKey]) || null,
  }));
}

// ---------------------------------------------------------------------------
// Packs
// ---------------------------------------------------------------------------
export type PackCard = ImagePack & {
  coverUrl: string | null;
  currentVersion: ImagePackVersion | null;
  approvedVersion: ImagePackVersion | null;
  draftVersion: ImagePackVersion | null;
  filled: number;
  approvedImages: number;
};

export async function listImagePacks(client: HomiesClient, materialCode: string, includeArchived = true): Promise<PackCard[]> {
  if (!isMaterial(materialCode)) throw new DomainError("Không tìm thấy chất liệu.");
  let q = client.from("CommercialImagePack").select("*").eq("materialCode", materialCode).order("createdAt");
  if (!includeArchived) q = q.eq("status", "ACTIVE");
  const packs = assertOk(await q);
  if (!packs.length) return [];
  const ids = packs.map((p) => p.id);
  const [versions, images] = await Promise.all([
    client.from("CommercialImagePackVersion").select("*").in("packId", ids).order("versionNumber"),
    client.from("CommercialImagePackImage").select("*").in("packId", ids),
  ]);
  const vRows = assertOk(versions);
  const iRows = assertOk(images);
  const vIds = vRows.map((v) => v.id);
  const slots = vIds.length ? assertOk(await client.from("CommercialImagePackSlot").select("versionId, imageId").in("versionId", vIds)) : [];
  const covers = await sign(client, iRows.filter((i) => packs.some((p) => p.coverImageId === i.id)));
  return packs.map((p) => {
    const vs = vRows.filter((v) => v.packId === p.id);
    const draft = vs.find((v) => v.status === "DRAFT") ?? null;
    const approved = [...vs].reverse().find((v) => v.status === "APPROVED") ?? null;
    const current = draft ?? approved ?? vs[vs.length - 1] ?? null;
    const curSlots = slots.filter((s) => s.versionId === current?.id && s.imageId);
    return {
      ...p,
      coverUrl: covers.find((c) => c.id === p.coverImageId)?.thumbUrl ?? null,
      currentVersion: current,
      approvedVersion: approved,
      draftVersion: draft,
      filled: curSlots.length,
      approvedImages: curSlots.filter((s) => iRows.find((i) => i.id === s.imageId)?.approvalStatus === "APPROVED").length,
    };
  });
}

export async function createImagePack(client: HomiesClient, input: { materialCode: string; themeCode: string; customTheme?: string | null; name: string }) {
  if (!isMaterial(input.materialCode)) throw new DomainError("Không tìm thấy chất liệu.");
  if (!isTheme(input.themeCode)) throw new DomainError("Chủ đề không hợp lệ.");
  const name = input.name.trim();
  if (!name) throw new DomainError("Nhập tên bộ ảnh.", { name: "Nhập tên bộ ảnh." });
  if (input.themeCode === "CUSTOM" && !input.customTheme?.trim()) throw new DomainError("Nhập tên concept tùy chỉnh.", { customTheme: "Bắt buộc với concept tùy chỉnh." });
  const r = await client
    .rpc("create_commercial_image_pack", { p_material: input.materialCode, p_theme: input.themeCode, p_custom: input.themeCode === "CUSTOM" ? input.customTheme!.trim() : "", p_name: name.slice(0, 120) })
    .single();
  if (r.error) throw toDomainError(r.error);
  return r.data;
}

/** Autosaved pack fields (name, custom theme, compatibility). Refuses a stale revision. */
export async function updateImagePackMeta(client: HomiesClient, id: string, input: { name?: string; customTheme?: string | null; shapes?: string[]; compatibilityNote?: string | null }, revision?: number) {
  const pack = assertOk(await client.from("CommercialImagePack").select("*").eq("id", id).maybeSingle());
  const update: Partial<ImagePack> = {};
  if (input.name !== undefined) {
    if (!input.name.trim()) throw new DomainError("Tên bộ ảnh không được để trống.", { name: "Bắt buộc." });
    update.name = input.name.trim().slice(0, 120);
  }
  if (input.customTheme !== undefined && pack.themeCode === "CUSTOM") {
    if (!input.customTheme?.trim()) throw new DomainError("Nhập tên concept tùy chỉnh.", { customTheme: "Bắt buộc." });
    update.customTheme = input.customTheme.trim().slice(0, 80);
  }
  if (input.shapes !== undefined || input.compatibilityNote !== undefined) {
    const cur = (pack.compatibility ?? {}) as { shapes?: string[]; note?: string | null };
    update.compatibility = {
      shapes: input.shapes ?? cur.shapes ?? [],
      note: (input.compatibilityNote !== undefined ? input.compatibilityNote : cur.note)?.toString().slice(0, 300) || null,
    } as NonNullable<Json>;
  }
  let q = client.from("CommercialImagePack").update(update).eq("id", id);
  if (revision !== undefined) q = q.eq("revision", revision);
  const { data, error } = await q.select("*");
  if (error) throw toDomainError(error);
  if (!data?.length) throw new DomainError("Bộ ảnh vừa được lưu ở nơi khác. Hãy tải lại trang.");
  return data[0]!;
}

export async function setDefaultImagePack(client: HomiesClient, id: string) {
  const { error } = await client.rpc("set_default_commercial_image_pack", { p_pack: id });
  if (error) throw toDomainError(error);
}

export async function archiveImagePack(client: HomiesClient, id: string, archive: boolean) {
  return assertOk(
    await client.from("CommercialImagePack").update(archive ? { status: "ARCHIVED", isDefault: false } : { status: "ACTIVE" }).eq("id", id).select("*").single(),
  );
}

export async function setImagePackCover(client: HomiesClient, id: string, imageId: string) {
  return assertOk(await client.from("CommercialImagePack").update({ coverImageId: imageId }).eq("id", id).select("*").single());
}

export async function duplicateImagePack(client: HomiesClient, id: string, input: { name: string; themeCode: string; customTheme?: string | null }) {
  if (!isTheme(input.themeCode)) throw new DomainError("Chủ đề không hợp lệ.");
  if (!input.name.trim()) throw new DomainError("Nhập tên bộ ảnh mới.");
  if (input.themeCode === "CUSTOM" && !input.customTheme?.trim()) throw new DomainError("Nhập tên concept tùy chỉnh.");
  const r = await client
    .rpc("duplicate_commercial_image_pack", { p_pack: id, p_name: input.name.trim().slice(0, 120), p_theme: input.themeCode, p_custom: input.customTheme?.trim() ?? "" })
    .single();
  if (r.error) throw toDomainError(r.error);
  return r.data;
}

export async function newImagePackVersion(client: HomiesClient, packId: string) {
  const r = await client.rpc("new_commercial_pack_version", { p_pack: packId }).single();
  if (r.error) throw toDomainError(r.error);
  return r.data;
}

/** Founder only (DB guard): 8 approved images (+ approved own wording). Never verifies technical claims. */
export async function approveImagePackVersion(client: HomiesClient, versionId: string, note: string | null) {
  return assertOk(
    await client.from("CommercialImagePackVersion").update({ status: "APPROVED", approvalNote: note?.trim().slice(0, 1000) || null }).eq("id", versionId).select("*").single(),
  );
}

// ---------------------------------------------------------------------------
// Workspace of one pack (selected version, 8 slots, images, linked wording)
// ---------------------------------------------------------------------------
export async function getImagePackWorkspace(client: HomiesClient, packId: string, versionId?: string | null) {
  const pack = assertOk(await client.from("CommercialImagePack").select("*").eq("id", packId).maybeSingle());
  const [versions, images, sections] = await Promise.all([
    client.from("CommercialImagePackVersion").select("*").eq("packId", packId).order("versionNumber"),
    client.from("CommercialImagePackImage").select("*").eq("packId", packId).order("createdAt"),
    client.from("MaterialContentSection").select("code, name, headline, emphasis, shortDescription, contentApproval, technicalVerification").eq("materialCode", pack.materialCode),
  ]);
  const vRows = assertOk(versions);
  const version = vRows.find((v) => v.id === versionId) ?? vRows.find((v) => v.status === "DRAFT") ?? vRows[vRows.length - 1]!;
  const slots = assertOk(await client.from("CommercialImagePackSlot").select("*").eq("versionId", version.id).order("slotCode"));
  const imageViews = await sign(client, assertOk(images), true);
  return { pack, versions: vRows, version, slots, images: imageViews, sections: assertOk(sections) };
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------
async function draftVersionOf(client: HomiesClient, packId: string) {
  const { data } = await client.from("CommercialImagePackVersion").select("*").eq("packId", packId).eq("status", "DRAFT").maybeSingle();
  if (!data) throw new DomainError("Phiên bản hiện tại đã duyệt và không sửa được. Hãy bấm “Tạo phiên bản mới” để chỉnh.");
  return data;
}

/**
 * Uploads one image into a slot of the pack's DRAFT version. The original is kept as uploaded; a square image of
 * another size also gets an 800 × 800 PNG derivative. The same file already in the pack is re-used (no second copy).
 * Only this slot changes (the other seven are untouched).
 */
export async function uploadImagePackImage(client: HomiesClient, input: { packId: string; slotCode: string; detectedSlot?: string | null }, file: UploadedFile) {
  if (!isSlot(input.slotCode)) throw new DomainError("Vị trí ảnh không hợp lệ.");
  const pack = assertOk(await client.from("CommercialImagePack").select("*").eq("id", input.packId).maybeSingle());
  if (pack.status !== "ACTIVE") throw new DomainError("Bộ ảnh đã lưu trữ; hãy khôi phục trước khi nạp ảnh.");
  const version = await draftVersionOf(client, pack.id);
  const saved = await storeCommercialImage(client, "packs", file);
  const { data: same } = await client.from("CommercialImagePackImage").select("*").eq("packId", pack.id).eq("sha256", saved.stored.sha256).limit(1);
  let image = same?.[0] ?? null;
  if (image) {
    await saved.rollback(); // identical bytes already stored for this pack: re-use them
  } else {
    let standardKey: string | null = null;
    const store = commercialStorage(client);
    try {
      if (saved.stored.width === saved.stored.height && saved.stored.width !== IMAGE_STANDARD.width) {
        const buf = await sharp(file.data, { limitInputPixels: IMAGE_LIMITS.maxPixels }).rotate().resize(IMAGE_STANDARD.width, IMAGE_STANDARD.height).png().toBuffer();
        standardKey = saved.stored.storageKey.replace(/\.(png|jpg|webp)$/, "-standard.png");
        await store.put(standardKey, buf, "image/png");
      }
      const { data: inOtherSlot } = await client.from("CommercialImagePackImage").select("id").eq("sha256", saved.stored.sha256).neq("packId", pack.id).limit(1);
      const autoQc: AutoQcCheck[] = automaticQc(
        { mimeType: saved.stored.mimeType, width: saved.stored.width, height: saved.stored.height, fileSizeBytes: saved.stored.fileSizeBytes, filename: saved.stored.originalFilename, duplicateOf: inOtherSlot?.length ? "bộ ảnh khác" : null },
        input.slotCode,
      );
      const r = await client
        .from("CommercialImagePackImage")
        .insert({
          packId: pack.id,
          materialCode: pack.materialCode,
          ...saved.stored,
          standardKey,
          detectedSlot: input.detectedSlot && isSlot(input.detectedSlot) ? input.detectedSlot : null,
          autoQc: autoQc as unknown as NonNullable<Json>,
        })
        .select("*")
        .single();
      if (r.error) throw toDomainError(r.error);
      image = r.data;
    } catch (e) {
      await saved.rollback();
      if (standardKey) await store.removeUncommitted(standardKey).catch(() => undefined);
      throw e;
    }
  }
  assertOk(await client.from("CommercialImagePackSlot").update({ imageId: image.id }).eq("versionId", version.id).eq("slotCode", input.slotCode).select("id").single());
  if (!pack.coverImageId) await setImagePackCover(client, pack.id, image.id).catch(() => undefined);
  return { image, reused: Boolean(same?.length) };
}

/** Puts an image of this pack (already uploaded) into a slot of the DRAFT version. */
export async function assignImagePackSlot(client: HomiesClient, packId: string, slotCode: string, imageId: string | null) {
  if (!isSlot(slotCode)) throw new DomainError("Vị trí ảnh không hợp lệ.");
  const version = await draftVersionOf(client, packId);
  return assertOk(await client.from("CommercialImagePackSlot").update({ imageId }).eq("versionId", version.id).eq("slotCode", slotCode).select("*").single());
}

/** Manual QC checklist (writers). An approved image is locked (reopen first). */
export async function saveImageManualQc(client: HomiesClient, imageId: string, qc: ManualQc) {
  const clean: Record<string, boolean | string> = {};
  for (const i of MANUAL_QC_ITEMS) if (typeof qc[i.key] === "boolean") clean[i.key] = qc[i.key]!;
  if (qc.note?.trim()) clean.note = qc.note.trim().slice(0, 1000);
  return assertOk(await client.from("CommercialImagePackImage").update({ manualQc: clean as NonNullable<Json> }).eq("id", imageId).select("*").single());
}

/** Founder only (DB guard): approval needs a complete manual QC and no automatic QC failure. */
export async function reviewImagePackImage(client: HomiesClient, imageId: string, decision: "APPROVED" | "REJECTED" | "PENDING", note: string | null) {
  return assertOk(
    await client.from("CommercialImagePackImage").update({ approvalStatus: decision, reviewNote: note?.trim().slice(0, 1000) || null }).eq("id", imageId).select("*").single(),
  );
}

// ---------------------------------------------------------------------------
// Own wording per slot (autosaved; approved separately by the founder)
// ---------------------------------------------------------------------------
export type CopyOverride = { headline?: string | null; emphasis?: string | null; shortDescription?: string | null; detailedDescription?: string | null };

export async function saveSlotCopy(client: HomiesClient, slotId: string, copy: CopyOverride | null) {
  let value: Json | null = null;
  if (copy) {
    const c: Record<string, string> = {};
    for (const [k, max] of [["headline", 200], ["emphasis", 200], ["shortDescription", 1000], ["detailedDescription", 2000]] as const) {
      const v = copy[k]?.trim();
      if (v) c[k] = v.slice(0, max);
    }
    value = Object.keys(c).length ? (c as Json) : null;
  }
  return assertOk(await client.from("CommercialImagePackSlot").update({ copyOverride: value }).eq("id", slotId).select("*").single());
}

export async function approveSlotCopy(client: HomiesClient, slotId: string, approved: boolean) {
  return assertOk(await client.from("CommercialImagePackSlot").update({ copyApproval: approved ? "APPROVED" : "DRAFT" }).eq("id", slotId).select("*").single());
}

// ---------------------------------------------------------------------------
// Resolver data + project confirmation (two production modes)
// ---------------------------------------------------------------------------
export async function resolverPacks(client: HomiesClient, materialCode: string): Promise<ResolverPack[]> {
  return (await listImagePacks(client, materialCode, true)).map(toResolverPack);
}

/** Card (from listImagePacks) → resolver input, so a page lists the packs only once. */
export function toResolverPack(p: PackCard): ResolverPack {
  return {
    id: p.id,
    name: p.name,
    materialCode: p.materialCode,
    themeCode: p.themeCode,
    customTheme: p.customTheme,
    isDefault: p.isDefault,
    status: p.status,
    compatibility: (p.compatibility ?? {}) as { shapes?: string[] },
    approvedVersion: p.approvedVersion ? { id: p.approvedVersion.id, versionNumber: p.approvedVersion.versionNumber } : null,
    draftVersion: p.draftVersion ? { id: p.draftVersion.id, versionNumber: p.draftVersion.versionNumber, filled: p.draftVersion.id === p.currentVersion?.id ? p.filled : 0 } : null,
  };
}

export async function confirmProjectImagePack(
  client: HomiesClient,
  input: { projectId: string; materialCode: string; versionId: string; productionMode: "DIRECT_REUSE" | "SMART_PATTERN_SYNC"; reason?: string | null; usage?: "PRODUCTION" | "PREVIEW" },
) {
  const usage = input.usage ?? "PRODUCTION";
  if (usage === "PREVIEW" && input.productionMode !== "DIRECT_REUSE") throw new DomainError("Bản nháp chỉ dùng để xem trước (dùng trực tiếp).");
  const row = {
    usage,
    projectId: input.projectId,
    materialCode: input.materialCode,
    versionId: input.versionId,
    productionMode: input.productionMode,
    patternSyncStatus: input.productionMode === "SMART_PATTERN_SYNC" ? "NOT_STARTED" : "NOT_APPLICABLE",
    selectionReason: input.reason?.slice(0, 300) ?? null,
  };
  const { data: existing } = await client.from("CommercialProjectImagePack").select("id").eq("projectId", input.projectId).eq("materialCode", input.materialCode).maybeSingle();
  if (existing) return assertOk(await client.from("CommercialProjectImagePack").update(row).eq("id", existing.id).select("*").single());
  return assertOk(await client.from("CommercialProjectImagePack").insert(row).select("*").single());
}

export async function listProjectImagePacks(client: HomiesClient, projectId: string) {
  const rows = assertOk(await client.from("CommercialProjectImagePack").select("*").eq("projectId", projectId));
  if (!rows.length) return [];
  const versions = assertOk(await client.from("CommercialImagePackVersion").select("id, packId, versionNumber, status").in("id", rows.map((r) => r.versionId)));
  const packs = assertOk(await client.from("CommercialImagePack").select("id, name, themeCode").in("id", versions.map((v) => v.packId)));
  return rows.map((r) => {
    const v = versions.find((x) => x.id === r.versionId)!;
    return { ...r, version: v, pack: packs.find((p) => p.id === v.packId)! };
  });
}
