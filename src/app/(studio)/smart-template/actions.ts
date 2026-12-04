"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { SOURCE_TYPES, type MaterialSize, type ProjectInput, type SourceType, parseSizeList } from "@/modules/commercial/constants";
import {
  addMaterialClaim,
  addMaterialImage,
  applyMaterialImport,
  approveMaterialProfile,
  previewMaterialImport,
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

// ST-A.1: Material Library JSON import (preview first; the server recomputes the plan when applying).
export async function previewMaterialImportAction(raw: string) {
  const { supabase } = await requireMember();
  return previewMaterialImport(supabase, raw);
}

export async function applyMaterialImportAction(raw: string): Promise<ActionState> {
  const { supabase, role } = await requireMember();
  if (role === "VIEWER") return { ok: false, message: "Bạn có quyền chỉ xem." };
  let r;
  try {
    r = await applyMaterialImport(supabase, raw);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/smart-template/chat-lieu");
  for (const m of r.plan) revalidatePath(materialPath(m.code));
  return { ok: true, message: `Đã nhập ${r.fields} nội dung hồ sơ và ${r.claims} tiêu đề ở trạng thái Nháp. Nhà sáng lập cần phê duyệt trước khi dùng.` };
}
