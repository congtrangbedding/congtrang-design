/**
 * Phase 06 — Smart Template ST-A: material library foundation (BALI / CUU / SILICON).
 * Unknown specifications stay NULL; nothing is invented and no image is taken from the Internet. Approved content is
 * separated from drafts (profile approval, per-image review, per-claim approval). A material never falls back to
 * another material's content.
 */
import { commercialStorage } from "@/lib/storage/supabase";
import type { Json, Tables } from "@/lib/supabase/database.types";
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
  type MaterialProfileInput,
} from "./constants";
import { CLAIM_SECTIONS, parseMaterialLibraryJson, planMaterialImport, type CurrentSection, type ImportOptions } from "./material-import";
import { SPEC_KEYS, sectionDef } from "./material-sections";
import { storeCommercialImage, type UploadedFile } from "./projects";

export type MaterialProfile = Tables<"MaterialProfile">;
export type MaterialImage = Tables<"MaterialImage">;
export type MaterialClaim = Tables<"MaterialClaim">;
export type MaterialImageView = MaterialImage & { thumbUrl: string | null; previewUrl: string | null };

export const isMaterialCode = (v: string): v is MaterialCode => (MATERIAL_CODES as readonly string[]).includes(v);

export type MaterialContentSection = Tables<"MaterialContentSection">;
export type MaterialSpecification = Tables<"MaterialSpecification">;

/**
 * What a material still lacks before production (shown as warnings; nothing is ever filled in automatically).
 * The four statuses stay separate: wording approved, image approved, specification verified, verified sizes.
 */
export function missingMaterialData(
  p: Pick<MaterialProfile, "availableSizes" | "approvalStatus">,
  sections: Pick<MaterialContentSection, "headline" | "shortDescription" | "contentApproval" | "technicalVerification" | "imageId">[],
  images: Pick<MaterialImage, "id" | "approvalStatus" | "archivedAt">[],
) {
  const missing: string[] = [];
  const empty = sections.filter((x) => !x.headline || !x.shortDescription).length;
  const draft = sections.filter((x) => x.headline && x.shortDescription && x.contentApproval !== "APPROVED").length;
  const unverified = sections.filter((x) => x.technicalVerification !== "VERIFIED").length;
  const noImage = sections.filter((x) => {
    const img = images.find((i) => i.id === x.imageId);
    return !img || img.archivedAt || img.approvalStatus !== "APPROVED";
  }).length;
  if (empty) missing.push(`${empty}/8 nhóm chưa có nội dung`);
  if (draft) missing.push(`${draft} nhóm chưa duyệt câu chữ`);
  if (noImage) missing.push(`${noImage} nhóm chưa có ảnh đã duyệt`);
  if (unverified) missing.push(`${unverified} nhóm chưa xác minh thông số`);
  if (!Array.isArray(p.availableSizes) || p.availableSizes.length === 0) missing.push("Kích thước đã xác minh");
  if (p.approvalStatus !== "APPROVED") missing.push("Phê duyệt hồ sơ (kích thước, hình dạng)");
  return missing;
}

export async function listMaterials(client: HomiesClient) {
  const [profiles, images, sections] = await Promise.all([
    client.from("MaterialProfile").select("*"),
    client.from("MaterialImage").select("id, materialCode, category, approvalStatus, archivedAt"),
    client.from("MaterialContentSection").select("materialCode, headline, shortDescription, contentApproval, technicalVerification, imageId"),
  ]);
  const rows = assertOk(profiles).sort((a, b) => MATERIAL_CODES.indexOf(a.code as MaterialCode) - MATERIAL_CODES.indexOf(b.code as MaterialCode));
  return rows.map((p) => {
    const imgs = (images.data ?? []).filter((i) => i.materialCode === p.code);
    const secs = (sections.data ?? []).filter((c) => c.materialCode === p.code);
    return {
      profile: p,
      imageCount: imgs.filter((i) => !i.archivedAt).length,
      approvedImageCount: imgs.filter((i) => !i.archivedAt && i.approvalStatus === "APPROVED").length,
      sectionCount: secs.length,
      contentApproved: secs.filter((x) => x.contentApproval === "APPROVED").length,
      technicalVerified: secs.filter((x) => x.technicalVerification === "VERIFIED").length,
      missing: missingMaterialData(p, secs, imgs),
    };
  });
}

export async function getMaterial(client: HomiesClient, code: string) {
  if (!isMaterialCode(code)) throw new DomainError("Không tìm thấy chất liệu.");
  // Only this material's rows are ever loaded (no fallback to another material).
  const [profile, images, claims, events, sections, specs] = await Promise.all([
    client.from("MaterialProfile").select("*").eq("code", code).maybeSingle(),
    client.from("MaterialImage").select("*").eq("materialCode", code).order("createdAt"),
    client.from("MaterialClaim").select("*").eq("materialCode", code).order("createdAt"),
    client.from("MaterialProfileEvent").select("id, action, revision, actorId, createdAt").eq("materialCode", code).order("createdAt", { ascending: false }).limit(30),
    client.from("MaterialContentSection").select("*").eq("materialCode", code).order("code"),
    client.from("MaterialSpecification").select("*").eq("materialCode", code).order("kind").order("key"),
  ]);
  const p = assertOk(profile);
  const imageRows = assertOk(images);
  const keys = imageRows.filter((i) => !i.archivedAt).flatMap((i) => [i.thumbKey, i.previewKey]);
  const urls = await commercialStorage(client).signedUrls(keys, 60 * 60);
  const views: MaterialImageView[] = imageRows.map((i) => ({ ...i, thumbUrl: urls[i.thumbKey] ?? null, previewUrl: urls[i.previewKey] ?? null }));
  const claimRows = assertOk(claims);
  const sectionRows = assertOk(sections);
  return {
    profile: p,
    images: views,
    claims: claimRows,
    events: assertOk(events),
    sections: sectionRows,
    specs: assertOk(specs),
    missing: missingMaterialData(p, sectionRows, imageRows),
  };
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
// ST-A.2: content groups F01–F08 (wording, image, technical verification — separate states)
// ---------------------------------------------------------------------------
const SECTION_TEXT_FIELDS = ["headline", "emphasis", "shortDescription", "detailedDescription", "requiredImage"] as const;
export type SectionEditInput = Partial<Record<(typeof SECTION_TEXT_FIELDS)[number], string | null>> & { patternSync?: string | null };

/** Edits wording: the DB guard returns the group to DRAFT + technical PENDING (history logged). */
export async function updateSectionContent(client: HomiesClient, id: string, input: SectionEditInput, expectedRevision?: number) {
  const update: Partial<Record<(typeof SECTION_TEXT_FIELDS)[number] | "patternSync", string | null>> = {};
  for (const f of SECTION_TEXT_FIELDS) {
    if (input[f] === undefined) continue;
    const v = input[f]?.trim() || null;
    const max = f === "detailedDescription" ? 2000 : f === "shortDescription" ? 1000 : f === "requiredImage" ? 500 : 200;
    if (v && v.length > max) throw new DomainError(`Tối đa ${max} ký tự.`, { [f]: `Tối đa ${max} ký tự.` });
    update[f] = v;
  }
  if (input.patternSync !== undefined) {
    if (input.patternSync && !["ALLOWED", "CONDITIONAL", "DISABLED"].includes(input.patternSync)) throw new DomainError("Pattern Sync không hợp lệ.");
    update.patternSync = input.patternSync || null;
  }
  let q = client.from("MaterialContentSection").update(update).eq("id", id);
  if (expectedRevision !== undefined) q = q.eq("revision", expectedRevision);
  const { data, error } = await q.select("*");
  if (error) throw toDomainError(error);
  if (!data?.length) throw new DomainError("Nhóm nội dung vừa được sửa ở nơi khác. Hãy tải lại trang trước khi lưu.");
  return data[0]!;
}

/** Founder only (DB guard). APPROVED = wording approved; it never verifies the technical claims. */
export async function setSectionContentApproval(client: HomiesClient, id: string, approved: boolean) {
  return assertOk(
    await client.from("MaterialContentSection").update({ contentApproval: approved ? "APPROVED" : "DRAFT", contentApprovalSource: approved ? "IN_APP" : null }).eq("id", id).select("*").single(),
  );
}

/** Founder only (DB guard). Separate from content approval. */
export async function setSectionTechnicalVerification(client: HomiesClient, id: string, status: "VERIFIED" | "REJECTED" | "PENDING", note: string | null) {
  if (status !== "PENDING" && !note?.trim()) throw new DomainError("Ghi rõ căn cứ xác minh (ví dụ: kết quả thử nghiệm, tài liệu nhà cung cấp).", { note: "Bắt buộc." });
  return assertOk(
    await client.from("MaterialContentSection").update({ technicalVerification: status, technicalNote: note?.trim().slice(0, 1000) || null }).eq("id", id).select("*").single(),
  );
}

/** Links an existing image of the same material (the image keeps its own approval status). */
export async function setSectionImage(client: HomiesClient, id: string, imageId: string | null) {
  return assertOk(await client.from("MaterialContentSection").update({ imageId }).eq("id", id).select("*").single());
}

/** "Thay ảnh": uploads a new material photo (PENDING review) and links it; the previous image is kept in the library. */
export async function replaceSectionImage(client: HomiesClient, id: string, file: UploadedFile) {
  const sec = assertOk(await client.from("MaterialContentSection").select("id, materialCode, code").eq("id", id).maybeSingle());
  const def = sectionDef(sec.code)!;
  const img = await addMaterialImage(client, { materialCode: sec.materialCode, category: def.imageCategory, label: `${def.code} · ${def.name}` }, file);
  return setSectionImage(client, id, img.id);
}

/** Technical value entered in the app (PENDING until the founder verifies it). null is never stored. */
export async function setSpecificationValue(client: HomiesClient, input: { materialCode: string; kind: "SPEC" | "FEATURE"; key: string; value: unknown }) {
  if (!isMaterialCode(input.materialCode)) throw new DomainError("Không tìm thấy chất liệu.");
  const allowed = (SPEC_KEYS[input.kind] as readonly string[]).includes(input.key);
  if (!allowed) throw new DomainError("Thông số không có trong danh mục.");
  if (input.value === null || input.value === undefined || input.value === "") throw new DomainError("Chưa nhập giá trị (để trống = chưa biết, không lưu).");
  const { data: existing } = await client.from("MaterialSpecification").select("id").eq("materialCode", input.materialCode).eq("kind", input.kind).eq("key", input.key).maybeSingle();
  if (existing) return assertOk(await client.from("MaterialSpecification").update({ value: input.value as NonNullable<Json>, source: "IN_APP" }).eq("id", existing.id).select("*").single());
  return assertOk(await client.from("MaterialSpecification").insert({ materialCode: input.materialCode, kind: input.kind, key: input.key, value: input.value as NonNullable<Json>, source: "IN_APP" }).select("*").single());
}

export async function verifySpecification(client: HomiesClient, id: string, status: "VERIFIED" | "REJECTED" | "PENDING", note: string | null) {
  return assertOk(await client.from("MaterialSpecification").update({ status, note: note?.trim().slice(0, 1000) || null }).eq("id", id).select("*").single());
}

// ---------------------------------------------------------------------------
// JSON import V1.0 / V2.0 (preview → explicit confirmation → apply; plan always recomputed on the server)
// ---------------------------------------------------------------------------
async function currentForImport(client: HomiesClient) {
  const [sections, specs, claims] = await Promise.all([
    client.from("MaterialContentSection").select("*"),
    client.from("MaterialSpecification").select("materialCode, kind, key, value, status"),
    client.from("MaterialClaim").select("materialCode, kind, section, text, status"),
  ]);
  return { sections: assertOk(sections) as unknown as CurrentSection[], specs: assertOk(specs), claims: assertOk(claims) };
}

export async function previewMaterialImport(client: HomiesClient, raw: string, opt: ImportOptions) {
  const parsed = parseMaterialLibraryJson(raw);
  if (!parsed.ok) return parsed;
  const cur = await currentForImport(client);
  return { ok: true as const, warnings: parsed.warnings, plan: planMaterialImport(parsed.data, cur, opt) };
}

export async function applyMaterialImport(client: HomiesClient, raw: string, opt: ImportOptions & { confirmReplace?: boolean; isFounder: boolean }) {
  const parsed = parseMaterialLibraryJson(raw);
  if (!parsed.ok) throw new DomainError(parsed.errors.join(" "));
  if (opt.mode === "REPLACE_MATERIAL" && (!opt.confirmReplace || !(opt.selectedMaterials ?? []).length)) {
    throw new DomainError("Hãy chọn chất liệu và xác nhận phạm vi thay thế.");
  }
  if (opt.approveContent && !opt.isFounder) throw new DomainError("Chỉ nhà sáng lập được ghi nhận duyệt câu chữ theo tệp.");
  const cur = await currentForImport(client);
  const plan = planMaterialImport(parsed.data, cur, { ...opt, canApprove: opt.isFounder });
  let sections = 0;
  let approvals = 0;
  for (const s of plan.sections) {
    if (!s.changes.length && !s.approveAfter) continue;
    const r = await client.rpc("import_material_section", { p_id: s.id, p_fields: s.write as Json, p_approve: s.approveAfter, p_ref: plan.approvalRef ?? "" }).single();
    if (r.error) throw toDomainError(r.error);
    if (s.changes.length) sections++;
    if (s.approveAfter) approvals++;
  }
  let specs = 0;
  for (const sp of plan.specs.filter((x) => x.action === "SET")) {
    const { data: existing } = await client.from("MaterialSpecification").select("id, status").eq("materialCode", sp.materialCode).eq("kind", sp.kind).eq("key", sp.key).maybeSingle();
    if (existing?.status === "VERIFIED") continue; // never overwrite a verified value
    if (existing) assertOk(await client.from("MaterialSpecification").update({ value: sp.value as NonNullable<Json>, source: "IMPORT_FILE" }).eq("id", existing.id).select("id").single());
    else assertOk(await client.from("MaterialSpecification").insert({ materialCode: sp.materialCode, kind: sp.kind, key: sp.key, value: sp.value as NonNullable<Json>, source: "IMPORT_FILE" }).select("id").single());
    specs++;
  }
  for (const t of plan.taglines) {
    assertOk(await client.from("MaterialClaim").insert({ materialCode: t.materialCode, kind: "HEADLINE", section: "TAGLINE", text: t.text }).select("id").single());
  }
  return { sections, approvals, specs, taglines: plan.taglines.length, plan };
}
