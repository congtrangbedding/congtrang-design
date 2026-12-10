"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { SOURCE_TYPES, type MaterialSize, type ProjectInput, type SourceType, parseSizeList } from "@/modules/commercial/constants";
import {
  addMaterialClaim,
  addMaterialImage,
  applyMaterialImport,
  approveMaterialProfile,
  previewMaterialImport,
  replaceSectionImage,
  setSectionContentApproval,
  setSectionImage,
  setSectionTechnicalVerification,
  setSpecificationValue,
  updateSectionContent,
  verifySpecification,
  type SectionEditInput,
  reviewMaterialImage,
  setMaterialClaimStatus,
  updateMaterialProfile,
} from "@/modules/commercial/materials";
import {
  addFromLibrary,
  addSourceImage,
  archiveProductDesign,
  createDesignPerImage,
  setInputMode,
  archiveSourceAsset,
  createCommercialProject,
  createProductDesign,
  linkMasterArtwork,
  reorderProductDesigns,
  replaceSourceImage,
  setRepresentative,
  updateCommercialProject,
  updateProductDesign,
  updateSourceAsset,
  type UploadedFile,
} from "@/modules/commercial/projects";
import type { ImportOptions } from "@/modules/commercial/material-import";
import type { ManualQc } from "@/modules/commercial/image-packs";
import type { ThemeColor, ThemeDna, ThemeOrigin } from "@/modules/commercial/theme-dna";
import { confirmThemeVersion, measureThemePalette, saveThemeVersion, validateThemeJson } from "@/modules/commercial/theme-sync";
import { listArtworkChoices, loadLibraryArtwork, type ArtworkChoice } from "@/modules/commercial/artwork-source";
import {
  detectTemplateSurface,
  planAutoFit,
  previewTemplate,
  readArtwork,
  saveTemplateVersion,
  setRenderCheck,
  storeTestRender,
  type RenderStats,
  type SurfaceDetectResult,
} from "@/modules/commercial/pack-template-service";
import { DETECT_STATUS_LABEL } from "@/modules/commercial/surface-detect";
import type { AutoFitPlan } from "@/modules/commercial/auto-fit";
import {
  approveImagePackVersion,
  approveSlotCopy,
  archiveImagePack,
  assignImagePackSlot,
  confirmProjectImagePack,
  createImagePack,
  duplicateImagePack,
  newImagePackVersion,
  reviewImagePackImage,
  saveImageManualQc,
  saveSlotCopy,
  setDefaultImagePack,
  setImagePackCover,
  updateImagePackMeta,
  uploadImagePackImage,
  type CopyOverride,
} from "@/modules/commercial/image-pack-service";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";

/** Phase 06 Smart Template ST-A server actions. No AI call in any of them. */

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : undefined);

function toState(e: unknown): ActionState {
  if (e instanceof DomainError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
  throw e;
}

async function readFile(formData: FormData, name = "file"): Promise<UploadedFile | undefined> {
  const f = formData.get(name);
  if (!(f instanceof File) || f.size === 0) return undefined;
  return { data: Buffer.from(await f.arrayBuffer()), filename: f.name };
}

function readProject(formData: FormData): ProjectInput {
  return {
    collectionName: str(formData.get("collectionName")) ?? "",
    inputMode: (str(formData.get("inputMode")) as ProjectInput["inputMode"]) ?? "COMMERCIAL",
    theme: str(formData.get("themeCustom"))?.trim() || str(formData.get("theme")) || null,
    materialCodes: formData.getAll("materialCodes").filter((v): v is string => typeof v === "string") as ProjectInput["materialCodes"],
    productShape: (str(formData.get("productShape")) || null) as ProjectInput["productShape"],
    widthCm: str(formData.get("widthCm")) ?? null,
    heightCm: str(formData.get("heightCm")) ?? null,
    sizeNote: str(formData.get("sizeNote")) ?? null,
    status: (str(formData.get("status")) as ProjectInput["status"]) ?? "DRAFT",
    ...(formData.has("sizes") ? { sizes: parseSizesField(str(formData.get("sizes"))) } : {}),
  };
}

/** ST-A.1: the size picker posts its selection as JSON; anything unreadable is rejected by Zod, never repaired. */
function parseSizesField(v: string | undefined): ProjectInput["sizes"] {
  try {
    const parsed: unknown = JSON.parse(v || "[]");
    return Array.isArray(parsed) ? (parsed as ProjectInput["sizes"]) : ([{}] as never);
  } catch {
    return [{}] as never;
  }
}

const projectPath = (id: string) => `/smart-template/du-an/${id}`;

export async function createCommercialProjectAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  let id: string;
  try {
    id = (await createCommercialProject(supabase, readProject(formData))).id;
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/smart-template");
  redirect(projectPath(id));
}

export async function updateCommercialProjectAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const id = str(formData.get("id")) ?? "";
  const rev = Number(str(formData.get("revision")));
  try {
    await updateCommercialProject(supabase, id, readProject(formData), Number.isFinite(rev) && rev > 0 ? rev : undefined);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(id));
  return { ok: true, message: "Đã lưu thông tin sản phẩm." };
}

/** One file per call (the client uploads files one by one and shows real progress). */
export async function uploadSourceImageAction(formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const projectId = str(formData.get("projectId")) ?? "";
  try {
    const file = await readFile(formData);
    if (!file) throw new DomainError("Chưa chọn ảnh.");
    const sourceType = str(formData.get("sourceType")) as SourceType;
    if (!(SOURCE_TYPES as readonly string[]).includes(sourceType)) throw new DomainError("Loại ảnh nguồn không hợp lệ.");
    await addSourceImage(supabase, { projectId, sourceType, designId: str(formData.get("designId")) || null }, file);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true };
}

export async function replaceSourceImageAction(formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const projectId = str(formData.get("projectId")) ?? "";
  try {
    const file = await readFile(formData);
    if (!file) throw new DomainError("Chưa chọn ảnh thay thế.");
    await replaceSourceImage(supabase, str(formData.get("assetId")) ?? "", file);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true, message: "Đã thay ảnh. Ảnh cũ được giữ trong lịch sử." };
}

export async function linkMasterArtworkAction(input: { projectId: string; masterArtworkId: string; designId?: string | null }): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await linkMasterArtwork(supabase, input);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(input.projectId));
  return { ok: true, message: "Đã thêm Master Artwork (dùng lại tệp đã phê duyệt)." };
}

type AssetPatch = { designId?: string | null; sourceType?: SourceType; materialCode?: string | null };
export async function updateSourceAssetAction(projectId: string, assetId: string, patch: AssetPatch): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateSourceAsset(supabase, assetId, patch);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true };
}

export async function archiveSourceAssetAction(projectId: string, assetId: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await archiveSourceAsset(supabase, assetId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true, message: "Đã gỡ ảnh khỏi dự án (tệp gốc vẫn được giữ trong lịch sử)." };
}

export async function createDesignAction(projectId: string, input: { sampleName: string; sampleCode?: string }, assetIds: string[]): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await createProductDesign(supabase, projectId, input, assetIds);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true };
}

export async function updateDesignAction(projectId: string, designId: string, input: { sampleName: string; sampleCode?: string }): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateProductDesign(supabase, designId, input);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true, message: "Đã lưu mẫu." };
}

export async function setRepresentativeAction(projectId: string, designId: string, assetId: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await setRepresentative(supabase, designId, assetId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true };
}

export async function archiveDesignAction(projectId: string, designId: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await archiveProductDesign(supabase, designId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true, message: "Đã gỡ mẫu. Các ảnh của mẫu chuyển về nhóm chưa phân mẫu." };
}

export async function reorderDesignsAction(projectId: string, ids: string[]): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await reorderProductDesigns(supabase, projectId, ids);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true };
}

export async function setInputModeAction(projectId: string, mode: "COMMERCIAL" | "ARTWORK"): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await setInputMode(supabase, projectId, mode);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true };
}

export async function addFromLibraryAction(projectId: string, assetIds: string[], designId?: string | null): Promise<ActionState> {
  const { supabase } = await requireMember();
  let n = 0;
  try {
    n = (await addFromLibrary(supabase, projectId, assetIds, designId)).length;
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true, message: `Đã thêm ${n} ảnh từ kho (dùng lại tệp gốc, không sao chép).` };
}

export async function createDesignPerImageAction(projectId: string, assetIds: string[]): Promise<ActionState> {
  const { supabase } = await requireMember();
  let n = 0;
  try {
    n = (await createDesignPerImage(supabase, projectId, assetIds)).length;
  } catch (e) {
    return toState(e);
  }
  revalidatePath(projectPath(projectId));
  return { ok: true, message: `Đã tạo ${n} mẫu (mỗi ảnh một mẫu).` };
}

// ---------------------------------------------------------------------------
// Material library
// ---------------------------------------------------------------------------
const materialPath = (code: string) => `/smart-template/chat-lieu/${code}`;

export async function updateMaterialProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const code = str(formData.get("code")) ?? "";
  const rev = Number(str(formData.get("revision")));
  const { sizes, errors } = parseSizeList(str(formData.get("availableSizes")) ?? "");
  if (errors.length) return { ok: false, message: "Có kích thước chưa đọc được.", fieldErrors: { availableSizes: `Không đọc được: ${errors.join(", ")} (ví dụ hợp lệ: 60x90, Ø100).` } };
  try {
    await updateMaterialProfile(
      supabase,
      code,
      {
        displayName: str(formData.get("displayName")) ?? "",
        description: str(formData.get("description")) ?? null,
        surfaceDescription: str(formData.get("surfaceDescription")) ?? null,
        edgeDescription: str(formData.get("edgeDescription")) ?? null,
        backingDescription: str(formData.get("backingDescription")) ?? null,
        careInstructions: str(formData.get("careInstructions")) ?? null,
        availableSizes: sizes satisfies MaterialSize[],
        supportedShapes: formData.getAll("supportedShapes").filter((v): v is string => typeof v === "string") as never,
      },
      Number.isFinite(rev) && rev > 0 ? rev : undefined,
    );
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  revalidatePath("/smart-template/chat-lieu");
  return { ok: true, message: "Đã lưu hồ sơ chất liệu (trạng thái: nháp, chờ phê duyệt)." };
}

export async function approveMaterialProfileAction(code: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await approveMaterialProfile(supabase, code);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  revalidatePath("/smart-template/chat-lieu");
  return { ok: true, message: "Đã phê duyệt hồ sơ chất liệu." };
}

export async function uploadMaterialImageAction(formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const code = str(formData.get("materialCode")) ?? "";
  try {
    const file = await readFile(formData);
    if (!file) throw new DomainError("Chưa chọn ảnh.");
    await addMaterialImage(supabase, { materialCode: code, category: str(formData.get("category")) ?? "", label: str(formData.get("label")) ?? null }, file);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true };
}

export async function reviewMaterialImageAction(code: string, id: string, decision: "APPROVED" | "REJECTED" | "PENDING" | "ARCHIVE"): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await reviewMaterialImage(supabase, id, decision);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true };
}

export async function addMaterialClaimAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const code = str(formData.get("materialCode")) ?? "";
  try {
    await addMaterialClaim(supabase, { materialCode: code, kind: str(formData.get("kind")) ?? "", text: str(formData.get("text")) ?? "", section: str(formData.get("section")) || null });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true, message: "Đã thêm nội dung (nháp, chờ phê duyệt)." };
}

export async function setMaterialClaimStatusAction(code: string, id: string, status: "APPROVED" | "ARCHIVED"): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await setMaterialClaimStatus(supabase, id, status);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true };
}

// Material Library JSON import V1.0 / V2.0 (preview first; the server recomputes the plan when applying).
export async function previewMaterialImportAction(raw: string, opt: ImportOptions) {
  const { supabase, role } = await requireMember();
  const isFounder = role === "FOUNDER";
  return previewMaterialImport(supabase, raw, { ...opt, canApprove: isFounder, approveContent: Boolean(opt.approveContent) && isFounder });
}

export async function applyMaterialImportAction(raw: string, opt: ImportOptions & { confirmReplace?: boolean }): Promise<ActionState> {
  const { supabase, role } = await requireMember();
  if (role === "VIEWER") return { ok: false, message: "Bạn có quyền chỉ xem." };
  let r;
  try {
    r = await applyMaterialImport(supabase, raw, { ...opt, isFounder: role === "FOUNDER" });
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/smart-template/chat-lieu");
  for (const c of ["BALI", "CUU", "SILICON"]) revalidatePath(materialPath(c));
  const parts = [`${r.sections} nhóm nội dung được cập nhật`];
  if (r.approvals) parts.push(`${r.approvals} nhóm ghi nhận duyệt câu chữ theo tệp`);
  if (r.specs) parts.push(`${r.specs} thông số (chờ xác minh)`);
  if (r.taglines) parts.push(`${r.taglines} khẩu hiệu (nháp)`);
  return { ok: true, message: `Đã nhập: ${parts.join(" · ")}. Xác minh kỹ thuật vẫn ở trạng thái Chờ xác minh.` };
}

// ---------------------------------------------------------------------------
// ST-A.2: content groups
// ---------------------------------------------------------------------------
export async function updateSectionContentAction(code: string, id: string, input: SectionEditInput, revision?: number): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateSectionContent(supabase, id, input, revision);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true, message: "Đã lưu. Nhóm nội dung trở về Nháp và Chờ xác minh." };
}

export async function setSectionContentApprovalAction(code: string, id: string, approved: boolean): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await setSectionContentApproval(supabase, id, approved);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true };
}

export async function setSectionTechnicalAction(code: string, id: string, status: "VERIFIED" | "REJECTED" | "PENDING", note: string | null): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await setSectionTechnicalVerification(supabase, id, status, note);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true };
}

export async function setSectionImageAction(code: string, id: string, imageId: string | null): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await setSectionImage(supabase, id, imageId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true };
}

export async function replaceSectionImageAction(formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const code = str(formData.get("materialCode")) ?? "";
  try {
    const file = await readFile(formData);
    if (!file) throw new DomainError("Chưa chọn ảnh.");
    await replaceSectionImage(supabase, str(formData.get("sectionId")) ?? "", file);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true, message: "Đã gắn ảnh mới (chờ duyệt). Ảnh cũ vẫn trong thư viện." };
}

export async function setSpecificationAction(code: string, kind: "SPEC" | "FEATURE", key: string, raw: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  const v = raw.trim();
  const value = v === "có" || v === "true" ? true : v === "không" || v === "false" ? false : v !== "" && !Number.isNaN(Number(v.replace(",", "."))) ? Number(v.replace(",", ".")) : v;
  try {
    await setSpecificationValue(supabase, { materialCode: code, kind, key, value });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true };
}

export async function verifySpecificationAction(code: string, id: string, status: "VERIFIED" | "REJECTED" | "PENDING", note: string | null): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await verifySpecification(supabase, id, status, note);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(materialPath(code));
  return { ok: true };
}

// ---------------------------------------------------------------------------
// ST-A.3: Commercial Image Packs (no AI call anywhere)
// ---------------------------------------------------------------------------
const packPath = (code: string) => `/smart-template/chat-lieu/${code}`;
async function packAction(code: string, fn: (c: Awaited<ReturnType<typeof requireMember>>) => Promise<unknown>, message?: string): Promise<ActionState> {
  const member = await requireMember();
  try {
    await fn(member);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(packPath(code));
  return { ok: true, ...(message ? { message } : {}) };
}

export async function createImagePackAction(code: string, input: { themeCode: string; customTheme?: string | null; name: string }): Promise<ActionState & { id?: string }> {
  const { supabase } = await requireMember();
  let id: string;
  try {
    id = (await createImagePack(supabase, { materialCode: code, ...input })).id;
  } catch (e) {
    return toState(e);
  }
  revalidatePath(packPath(code));
  return { ok: true, id };
}

export async function updateImagePackMetaAction(code: string, id: string, input: { name?: string; customTheme?: string | null; shapes?: string[]; compatibilityNote?: string | null }, revision?: number): Promise<ActionState & { revision?: number }> {
  const { supabase } = await requireMember();
  let rev: number;
  try {
    rev = (await updateImagePackMeta(supabase, id, input, revision)).revision;
  } catch (e) {
    return toState(e);
  }
  revalidatePath(packPath(code));
  return { ok: true, revision: rev };
}

export async function setDefaultImagePackAction(code: string, id: string): Promise<ActionState> {
  return packAction(code, (m) => setDefaultImagePack(m.supabase, id), "Đã đặt làm bộ mặc định.");
}
export async function archiveImagePackAction(code: string, id: string, archive: boolean): Promise<ActionState> {
  return packAction(code, (m) => archiveImagePack(m.supabase, id, archive), archive ? "Đã lưu trữ bộ ảnh (không xóa)." : "Đã khôi phục bộ ảnh.");
}
export async function setImagePackCoverAction(code: string, id: string, imageId: string): Promise<ActionState> {
  return packAction(code, (m) => setImagePackCover(m.supabase, id, imageId));
}
export async function newImagePackVersionAction(code: string, id: string): Promise<ActionState> {
  return packAction(code, (m) => newImagePackVersion(m.supabase, id), "Đã tạo phiên bản nháp mới từ phiên bản trước.");
}
export async function approveImagePackVersionAction(code: string, versionId: string, note: string | null): Promise<ActionState> {
  return packAction(code, (m) => approveImagePackVersion(m.supabase, versionId, note), "Đã duyệt bộ ảnh. Xác minh công năng vẫn là bước riêng.");
}
export async function assignImagePackSlotAction(code: string, packId: string, slotCode: string, imageId: string | null): Promise<ActionState> {
  return packAction(code, (m) => assignImagePackSlot(m.supabase, packId, slotCode, imageId));
}
export async function saveImageManualQcAction(code: string, imageId: string, qc: ManualQc): Promise<ActionState> {
  return packAction(code, (m) => saveImageManualQc(m.supabase, imageId, qc), "Đã lưu QC thủ công.");
}
export async function reviewImagePackImageAction(code: string, imageId: string, decision: "APPROVED" | "REJECTED" | "PENDING", note: string | null): Promise<ActionState> {
  return packAction(code, (m) => reviewImagePackImage(m.supabase, imageId, decision, note));
}
export async function saveSlotCopyAction(code: string, slotId: string, copy: CopyOverride | null): Promise<ActionState> {
  return packAction(code, (m) => saveSlotCopy(m.supabase, slotId, copy));
}
export async function approveSlotCopyAction(code: string, slotId: string, approved: boolean): Promise<ActionState> {
  return packAction(code, (m) => approveSlotCopy(m.supabase, slotId, approved));
}

export async function duplicateImagePackAction(code: string, id: string, input: { name: string; themeCode: string; customTheme?: string | null }): Promise<ActionState & { id?: string }> {
  const { supabase } = await requireMember();
  let newId: string;
  try {
    newId = (await duplicateImagePack(supabase, id, input)).id;
  } catch (e) {
    return toState(e);
  }
  revalidatePath(packPath(code));
  return { ok: true, id: newId, message: "Đã nhân bản (ảnh dùng lại tệp gốc, chờ duyệt lại)." };
}

/** One file per call (the client uploads files one by one, shows real progress and can retry a failed file). */
export async function uploadImagePackImageAction(formData: FormData): Promise<ActionState & { reused?: boolean }> {
  const { supabase } = await requireMember();
  const code = str(formData.get("materialCode")) ?? "";
  let reused = false;
  try {
    const file = await readFile(formData);
    if (!file) throw new DomainError("Chưa chọn ảnh.");
    reused = (await uploadImagePackImage(supabase, { packId: str(formData.get("packId")) ?? "", slotCode: str(formData.get("slotCode")) ?? "", detectedSlot: str(formData.get("detectedSlot")) || null }, file)).reused;
  } catch (e) {
    return toState(e);
  }
  revalidatePath(packPath(code));
  return { ok: true, reused };
}

export async function confirmProjectImagePackAction(
  projectId: string,
  materialCode: string,
  versionId: string,
  mode: "DIRECT_REUSE" | "SMART_PATTERN_SYNC",
  reason: string | null,
  usage: "PRODUCTION" | "PREVIEW" = "PRODUCTION",
): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await confirmProjectImagePack(supabase, { projectId, materialCode, versionId, productionMode: mode, reason, usage });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/smart-template/du-an/${projectId}`);
  if (usage === "PREVIEW") return { ok: true, message: "Đã chọn bản nháp để xem trước / chuẩn bị dự án (chưa đủ điều kiện xuất bản)." };
  return { ok: true, message: mode === "DIRECT_REUSE" ? "Đã xác nhận dùng trực tiếp bộ ảnh đã duyệt." : "Đã ghi nhận yêu cầu Smart Pattern Sync (chức năng chưa triển khai; không gọi AI)." };
}

// ---------------------------------------------------------------------------
// ST-B Smart Theme Sync (no AI call: presets, local colour measurement, Manual AI JSON import)
// ---------------------------------------------------------------------------
export async function measureThemePaletteAction(projectId: string, assetIds: string[]): Promise<ActionState & { dominant?: ThemeColor[]; accent?: ThemeColor[] }> {
  const { supabase } = await requireMember();
  try {
    const r = await measureThemePalette(supabase, projectId, assetIds);
    return { ok: true, message: `Đã đo màu trên ${r.measured} ảnh (toàn ảnh, gồm cả nền và đạo cụ). Hãy chỉnh lại nếu cần.`, dominant: r.dominant, accent: r.accent };
  } catch (e) {
    return toState(e);
  }
}

export async function validateThemeJsonAction(text: string): Promise<ActionState & { dna?: ThemeDna }> {
  await requireMember();
  try {
    return { ok: true, message: "JSON hợp lệ. Kiểm tra, chỉnh sửa rồi lưu hoặc xác nhận.", dna: validateThemeJson(text) };
  } catch (e) {
    return toState(e);
  }
}

export async function saveThemeVersionAction(
  projectId: string,
  input: { origin: ThemeOrigin; dna: unknown; sourceAssetIds: string[]; basedOnVersionId: string | null; confirm: boolean },
): Promise<ActionState & { versionId?: string; versionNumber?: number }> {
  const { supabase } = await requireMember();
  let v;
  try {
    v = await saveThemeVersion(supabase, projectId, input);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/smart-template/du-an/${projectId}`);
  return { ok: true, message: input.confirm ? `Đã lưu và xác nhận chủ đề v${v.versionNumber}.` : `Đã lưu bản nháp chủ đề v${v.versionNumber}.`, versionId: v.id, versionNumber: v.versionNumber };
}

export async function confirmThemeVersionAction(projectId: string, versionId: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await confirmThemeVersion(supabase, projectId, versionId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/smart-template/du-an/${projectId}`);
  return { ok: true, message: "Đã xác nhận phiên bản chủ đề." };
}

// ---------------------------------------------------------------------------
// V1.4 PT-01 Template Editor (deterministic renders, no AI call; the source image is never modified)
// ---------------------------------------------------------------------------
function jsonField(formData: FormData, name: string): unknown {
  try {
    return JSON.parse(str(formData.get(name)) || "null");
  } catch {
    throw new DomainError("Dữ liệu gửi lên không hợp lệ.");
  }
}

/** Test artwork of a request: an uploaded file (never stored) or an approved Kho Artwork file read in place. */
async function artworkOf(supabase: Awaited<ReturnType<typeof requireMember>>["supabase"], formData: FormData): Promise<Buffer | null> {
  const masterId = str(formData.get("masterArtworkId"));
  if (masterId) return loadLibraryArtwork(supabase, masterId);
  const file = await readFile(formData, "artwork");
  return file ? readArtwork(file) : null;
}

export async function listArtworkChoicesAction(q: string | null): Promise<ActionState & { items?: ArtworkChoice[] }> {
  const { supabase } = await requireMember();
  try {
    return { ok: true, items: await listArtworkChoices(supabase, q) };
  } catch (e) {
    return toState(e);
  }
}

export async function previewTemplateAction(formData: FormData): Promise<ActionState & { dataUrl?: string; stats?: RenderStats }> {
  const { supabase } = await requireMember();
  try {
    const art = await artworkOf(supabase, formData);
    if (!art) return { ok: false, message: "Chọn một artwork thử nghiệm (PNG / JPG / WebP hoặc từ Kho Artwork)." };
    const r = await previewTemplate(supabase, str(formData.get("imageId")) ?? "", jsonField(formData, "config"), jsonField(formData, "placement"), art);
    return { ok: true, message: `Xem trước ${r.stats.width} × ${r.stats.height} px · ${r.stats.fitNote} · ${r.stats.ms} ms · 0 điểm ảnh ngoài vùng bị thay đổi.`, dataUrl: `data:image/png;base64,${r.png.toString("base64")}`, stats: r.stats };
  } catch (e) {
    return toState(e);
  }
}

/** PT-01.2 Smart Auto Fit: plans of the chosen artwork for the given template ratios (nothing stored, no AI). */
export async function planAutoFitAction(formData: FormData): Promise<ActionState & { plans?: AutoFitPlan[] }> {
  const { supabase } = await requireMember();
  try {
    const art = await artworkOf(supabase, formData);
    if (!art) return { ok: false, message: "Chọn một Artwork." };
    const aspects = z.array(z.number().min(0.2).max(5)).min(1).max(60).parse(jsonField(formData, "aspects"));
    return { ok: true, plans: await planAutoFit(art, aspects) };
  } catch (e) {
    return toState(e);
  }
}

/** PT-01.2: Smart Auto Surface Detection (local, no AI call, nothing stored). The result is applied in the editor only. */
export async function detectSurfaceAction(imageId: string, config: unknown, useHint: boolean): Promise<ActionState & { result?: SurfaceDetectResult }> {
  const { supabase } = await requireMember();
  try {
    const result = await detectTemplateSurface(supabase, imageId, config, { useHint: useHint === true });
    const d = result.detection;
    const head = `${DETECT_STATUS_LABEL[d.status]}${d.status === "FAILED" ? "" : ` · độ tin cậy ${Math.round(d.confidence * 100)}%`} · ${result.ms} ms.`;
    return { ok: d.status !== "FAILED", message: d.status === "FAILED" ? `${head} ${d.notes[0] ?? ""}`.trim() : `${head} Chưa lưu: hãy kiểm tra vùng trên ảnh rồi lưu.`, result };
  } catch (e) {
    return toState(e);
  }
}

export async function saveTemplateVersionAction(imageId: string, config: unknown, basedOnId: string | null, note: string | null): Promise<ActionState & { id?: string; versionNumber?: number }> {
  const { supabase } = await requireMember();
  let row;
  try {
    row = await saveTemplateVersion(supabase, imageId, config, { basedOnId, note });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/smart-template/master-template/${imageId}`);
  revalidatePath("/smart-template/master-template");
  return { ok: true, message: `Đã lưu Template phiên bản ${row.versionNumber}.`, id: row.id, versionNumber: row.versionNumber };
}

export async function storeTestRenderAction(formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const imageId = str(formData.get("imageId"));
  try {
    const art = await artworkOf(supabase, formData);
    if (!art) return { ok: false, message: "Chọn một artwork thử nghiệm (PNG / JPG / WebP hoặc từ Kho Artwork)." };
    const r = await storeTestRender(supabase, str(formData.get("templateId")) ?? "", jsonField(formData, "placement"), art);
    revalidatePath(`/smart-template/master-template/${imageId}`);
    return { ok: true, message: `Đã lưu ảnh render thử ${r.stats.width} × ${r.stats.height} px (${r.stats.ms} ms). Hãy xem và đánh giá Đạt / Chưa đạt.` };
  } catch (e) {
    return toState(e);
  }
}

export async function setRenderCheckAction(imageId: string, templateId: string, result: "PASS" | "FAIL" | "NOT_CHECKED", note: string | null): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await setRenderCheck(supabase, templateId, result, note);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/smart-template/master-template/${imageId}`);
  revalidatePath("/smart-template/master-template");
  return { ok: true, message: result === "PASS" ? "Đã ghi nhận: render thử Đạt." : result === "FAIL" ? "Đã ghi nhận: render thử Chưa đạt." : "Đã bỏ đánh giá." };
}
