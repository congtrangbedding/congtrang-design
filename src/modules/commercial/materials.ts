/**
 * Phase 06 — Smart Template ST-A: material library foundation (BALI / CUU / SILICON).
 * Unknown specifications stay NULL; nothing is invented and no image is taken from the Internet. Approved content is
 * separated from drafts (profile approval, per-image review, per-claim approval). A material never falls back to
 * another material's content.
 */
import { commercialStorage } from "@/lib/storage/supabase";
import type { Tables } from "@/lib/supabase/database.types";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { fieldErrors } from "@/modules/knowledge/schemas";
import {
  CLAIM_KINDS,
  MATERIAL_CODES,
  MATERIAL_IMAGE_CATEGORIES,
  materialProfileInputSchema,
  type ClaimKind,
  type MaterialCode,
  type MaterialImageCategory,
  type MaterialProfileInput,
} from "./constants";
import { CLAIM_SECTIONS, parseMaterialLibraryJson, planMaterialImport, type ProfileField } from "./material-import";
import { storeCommercialImage, type UploadedFile } from "./projects";

export type MaterialProfile = Tables<"MaterialProfile">;
export type MaterialImage = Tables<"MaterialImage">;
export type MaterialClaim = Tables<"MaterialClaim">;
export type MaterialImageView = MaterialImage & { thumbUrl: string | null; previewUrl: string | null };

export const isMaterialCode = (v: string): v is MaterialCode => (MATERIAL_CODES as readonly string[]).includes(v);

/** Fields a material needs before its content can be used in exports (shown as missing-data warnings). */
export function missingMaterialData(p: MaterialProfile, images: Pick<MaterialImage, "category" | "approvalStatus" | "archivedAt">[], claims: Pick<MaterialClaim, "kind" | "status">[]) {
  const missing: string[] = [];
  if (!p.description) missing.push("Mô tả chất liệu");
  if (!p.surfaceDescription) missing.push("Mô tả bề mặt");
  if (!p.edgeDescription) missing.push("Mô tả đường viền");
  if (!p.backingDescription) missing.push("Mô tả mặt sau");
  if (!p.careInstructions) missing.push("Hướng dẫn vệ sinh");
  if (!Array.isArray(p.availableSizes) || p.availableSizes.length === 0) missing.push("Kích thước đã xác minh");
  const approved = (c: MaterialImageCategory) => images.some((i) => i.category === c && i.approvalStatus === "APPROVED" && !i.archivedAt);
  if (!approved("SURFACE")) missing.push("Ảnh bề mặt đã duyệt");
  if (!approved("EDGE")) missing.push("Ảnh đường viền đã duyệt");
  if (!approved("BACKING")) missing.push("Ảnh mặt sau đã duyệt");
  if (!approved("CLEANING")) missing.push("Ảnh vệ sinh đã duyệt");
  if (!claims.some((c) => c.kind === "HEADLINE" && c.status === "APPROVED")) missing.push("Tiêu đề đã duyệt");
  if (p.approvalStatus !== "APPROVED") missing.push("Phê duyệt hồ sơ");
  return missing;
}

export async function listMaterials(client: HomiesClient) {
  const [profiles, images, claims] = await Promise.all([
    client.from("MaterialProfile").select("*"),
    client.from("MaterialImage").select("materialCode, category, approvalStatus, archivedAt"),
    client.from("MaterialClaim").select("materialCode, kind, status"),
  ]);
  const rows = assertOk(profiles).sort((a, b) => MATERIAL_CODES.indexOf(a.code as MaterialCode) - MATERIAL_CODES.indexOf(b.code as MaterialCode));
  return rows.map((p) => {
    const imgs = (images.data ?? []).filter((i) => i.materialCode === p.code);
    const cls = (claims.data ?? []).filter((c) => c.materialCode === p.code);
    return {
      profile: p,
      imageCount: imgs.filter((i) => !i.archivedAt).length,
      approvedImageCount: imgs.filter((i) => !i.archivedAt && i.approvalStatus === "APPROVED").length,
      missing: missingMaterialData(p, imgs, cls),
    };
  });
}

export async function getMaterial(client: HomiesClient, code: string) {
  if (!isMaterialCode(code)) throw new DomainError("Không tìm thấy chất liệu.");
  // Only this material's rows are ever loaded (no fallback to another material).
  const [profile, images, claims, events] = await Promise.all([
    client.from("MaterialProfile").select("*").eq("code", code).maybeSingle(),
    client.from("MaterialImage").select("*").eq("materialCode", code).order("createdAt"),
    client.from("MaterialClaim").select("*").eq("materialCode", code).order("createdAt"),
    client.from("MaterialProfileEvent").select("id, action, revision, actorId, createdAt").eq("materialCode", code).order("createdAt", { ascending: false }).limit(30),
  ]);
  const p = assertOk(profile);
  const imageRows = assertOk(images);
  const keys = imageRows.filter((i) => !i.archivedAt).flatMap((i) => [i.thumbKey, i.previewKey]);
  const urls = await commercialStorage(client).signedUrls(keys, 60 * 60);
  const views: MaterialImageView[] = imageRows.map((i) => ({ ...i, thumbUrl: urls[i.thumbKey] ?? null, previewUrl: urls[i.previewKey] ?? null }));
  const claimRows = assertOk(claims);
  return { profile: p, images: views, claims: claimRows, events: assertOk(events), missing: missingMaterialData(p, imageRows, claimRows) };
}

/** Saves the profile text / verified sizes. An approved profile returns to DRAFT on any content change (DB trigger). */
export async function updateMaterialProfile(client: HomiesClient, code: string, input: MaterialProfileInput, expectedRevision?: number) {
  if (!isMaterialCode(code)) throw new DomainError("Không tìm thấy chất liệu.");
  const parsed = materialProfileInputSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Thông tin chất liệu chưa hợp lệ.", fieldErrors(parsed.error));
  let q = client.from("MaterialProfile").update(parsed.data).eq("code", code);
  if (expectedRevision !== undefined) q = q.eq("revision", expectedRevision);
  const { data, error } = await q.select("*");
  if (error) throw toDomainError(error);
  if (!data?.length) throw new DomainError("Hồ sơ chất liệu vừa được sửa ở nơi khác. Hãy tải lại trang trước khi lưu.");
  return data[0]!;
}

/** Founder only (enforced by the trigger). */
export async function approveMaterialProfile(client: HomiesClient, code: string) {
  if (!isMaterialCode(code)) throw new DomainError("Không tìm thấy chất liệu.");
  return assertOk(await client.from("MaterialProfile").update({ approvalStatus: "APPROVED" }).eq("code", code).select("*").single());
}

export async function addMaterialImage(client: HomiesClient, input: { materialCode: string; category: string; label?: string | null }, file: UploadedFile) {
  if (!isMaterialCode(input.materialCode)) throw new DomainError("Không tìm thấy chất liệu.");
  if (!(MATERIAL_IMAGE_CATEGORIES as readonly string[]).includes(input.category)) throw new DomainError("Nhóm ảnh không hợp lệ.");
  const saved = await storeCommercialImage(client, "materials", file);
  const { data: existing } = await client.from("MaterialImage").select("id").eq("materialCode", input.materialCode).eq("sha256", saved.stored.sha256).maybeSingle();
  if (existing) {
    await saved.rollback();
    throw new DomainError(`${saved.stored.originalFilename}: ảnh này đã có trong thư viện chất liệu.`, { file: "Ảnh trùng lặp." });
  }
  const result = await client
    .from("MaterialImage")
    .insert({ materialCode: input.materialCode, category: input.category, label: input.label?.trim() || null, ...saved.stored })
    .select("*")
    .single();
  if (result.error) {
    await saved.rollback();
    throw toDomainError(result.error);
  }
  return result.data;
}

/** Founder only for approve / reject (trigger); archive keeps the file and the row. */
export async function reviewMaterialImage(client: HomiesClient, id: string, decision: "APPROVED" | "REJECTED" | "PENDING" | "ARCHIVE") {
  const update = decision === "ARCHIVE" ? { archivedAt: new Date().toISOString() } : { approvalStatus: decision };
  return assertOk(await client.from("MaterialImage").update(update).eq("id", id).select("*").single());
}

export async function addMaterialClaim(client: HomiesClient, input: { materialCode: string; kind: string; text: string; section?: string | null }) {
  if (!isMaterialCode(input.materialCode)) throw new DomainError("Không tìm thấy chất liệu.");
  if (!(CLAIM_KINDS as readonly string[]).includes(input.kind)) throw new DomainError("Loại nội dung không hợp lệ.");
  const text = input.text.trim();
  if (!text) throw new DomainError("Nhập nội dung.", { text: "Nhập nội dung." });
  if (text.length > 500) throw new DomainError("Tối đa 500 ký tự.", { text: "Tối đa 500 ký tự." });
  const section = input.section && (CLAIM_SECTIONS as readonly string[]).includes(input.section) ? input.section : null;
  return assertOk(await client.from("MaterialClaim").insert({ materialCode: input.materialCode, kind: input.kind as ClaimKind, text, section }).select("*").single());
}

export async function setMaterialClaimStatus(client: HomiesClient, id: string, status: "APPROVED" | "ARCHIVED") {
  return assertOk(await client.from("MaterialClaim").update({ status }).eq("id", id).select("*").single());
}

// ---------------------------------------------------------------------------
// ST-A.1: JSON content import (DRAFT only; founder approval stays in the app)
// ---------------------------------------------------------------------------
async function currentForImport(client: HomiesClient) {
  const [profiles, claims] = await Promise.all([
    client.from("MaterialProfile").select("code, displayName, approvalStatus, description, surfaceDescription, edgeDescription, backingDescription, careInstructions"),
    client.from("MaterialClaim").select("materialCode, kind, section, text, status"),
  ]);
  return { profiles: assertOk(profiles), claims: assertOk(claims) };
}

export async function previewMaterialImport(client: HomiesClient, raw: string) {
  const parsed = parseMaterialLibraryJson(raw);
  if (!parsed.ok) return parsed;
  const cur = await currentForImport(client);
  return { ok: true as const, warnings: parsed.warnings, plan: planMaterialImport(parsed.data, cur.profiles, cur.claims) };
}

/**
 * Applies the plan computed now (never a plan sent by the browser): changed profile texts in one update per material
 * (approved → DRAFT by the trigger, history logged), new headlines as DRAFT claims. Sizes, shapes, names, images untouched.
 */
export async function applyMaterialImport(client: HomiesClient, raw: string) {
  const parsed = parseMaterialLibraryJson(raw);
  if (!parsed.ok) throw new DomainError(parsed.errors.join(" "));
  const cur = await currentForImport(client);
  const plan = planMaterialImport(parsed.data, cur.profiles, cur.claims);
  let fields = 0;
  let claims = 0;
  for (const m of plan) {
    if (m.fieldChanges.length) {
      const update: Partial<Record<ProfileField, string>> = Object.fromEntries(m.fieldChanges.map((f) => [f.field, f.to]));
      assertOk(await client.from("MaterialProfile").update(update).eq("code", m.code).select("code").single());
      fields += m.fieldChanges.length;
    }
    for (const c of m.claimsToAdd) {
      assertOk(await client.from("MaterialClaim").insert({ materialCode: m.code, kind: c.kind, section: c.section, text: c.text }).select("id").single());
      claims++;
    }
  }
  return { fields, claims, plan };
}
