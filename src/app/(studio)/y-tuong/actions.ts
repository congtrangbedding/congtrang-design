"use server";

import { revalidatePath } from "next/cache";
import { advance } from "@/lib/advance";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { ARTWORK_DEFAULTS, PRODUCT_TYPE_COUNT, type ProductTypeCode } from "@/modules/creative/constants";
import {
  approveBrief,
  editConcept,
  generatePrompts,
  importManualBrief,
  importManualConcepts,
  rejectAllConcepts,
  runBrief,
  runConcepts,
  saveBriefEdit,
  selectConcept,
  type ExecutableProvider,
} from "@/modules/creative/engine";
import { createProject, saveContextSelection, updateProject } from "@/modules/creative/projects";
import { briefSelectionsSchema, selectionsToProjectFields } from "@/modules/creative/brief-options";
import { getSettings } from "@/modules/settings/settings";
import type { ProjectInput } from "@/modules/creative/schemas";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { parseNumberField } from "@/modules/knowledge/schemas";

const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : undefined;
};

function toState(e: unknown): ActionState {
  if (e instanceof DomainError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
  throw e;
}

function readProject(fd: FormData): ProjectInput {
  const productType = (s(fd, "productType") ?? "SINGLE_MAT") as ProductTypeCode;
  const fixed = PRODUCT_TYPE_COUNT[productType];
  const lines = (s(fd, "exactTexts") ?? "").split(/\r?\n/).map((l) => l.trim());
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return {
    name: s(fd, "name") ?? "",
    productLineCode: s(fd, "productLineCode") as ProjectInput["productLineCode"],
    collectionName: s(fd, "collectionName"),
    theme: s(fd, "theme") ?? "",
    targetCustomer: s(fd, "targetCustomer"),
    productType,
    artworkCount: fixed ?? (parseNumberField(fd.get("artworkCount")) as number),
    exactTexts: lines,
    shape: (s(fd, "shape") ?? ARTWORK_DEFAULTS.shape) as ProjectInput["shape"],
    widthCm: parseNumberField(fd.get("widthCm")) as number,
    heightCm: parseNumberField(fd.get("heightCm")) as number,
    aspectRatio: s(fd, "aspectRatio") ?? ARTWORK_DEFAULTS.aspectRatio,
    preferredStyle: s(fd, "preferredStyle"),
    colorPreferences: s(fd, "colorPreferences"),
    personalization: s(fd, "personalization"),
    commercialObjectives: s(fd, "commercialObjectives"),
    additionalRequirements: s(fd, "additionalRequirements"),
    qualityTarget: parseNumberField(fd.get("qualityTarget")) as number,
  };
}

const refresh = (id: string) => revalidatePath(`/y-tuong/${id}`);

export async function createProjectAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  let id: string;
  try {
    id = (await createProject(supabase, readProject(fd))).id;
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/y-tuong");
  redirect(`/y-tuong/${id}?buoc=2`);
}

/**
 * V1.2 Smart Creative Brief (Chọn nhanh / AI đề xuất): structured selections → the SAME project fields and validation,
 * plus the selections snapshot. Saved → step 2 (existing workflow). Nothing is generated here (no AI call).
 */
export async function createGuidedProjectAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  let id: string;
  try {
    let raw: unknown;
    try {
      raw = JSON.parse(s(fd, "selections") ?? "");
    } catch {
      return { ok: false, message: "Thiếu dữ liệu lựa chọn. Hãy thử lại." };
    }
    const parsed = briefSelectionsSchema.safeParse(raw);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return { ok: false, message: first?.message ?? "Yêu cầu thiết kế chưa hợp lệ.", fieldErrors: Object.fromEntries(parsed.error.issues.slice(0, 10).map((i) => [i.path.join("."), i.message])) };
    }
    const settings = await getSettings(supabase);
    const sel = parsed.data;
    const project = await createProject(supabase, selectionsToProjectFields(sel, settings.qualityTargetScore), {
      briefMode: sel.mode,
      briefSelections: sel,
      contextReferenceIds: sel.memoryReferenceIds.length ? sel.memoryReferenceIds : null,
    });
    id = project.id;
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/y-tuong");
  redirect(`/y-tuong/${id}?buoc=2`);
}

export async function updateProjectAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateProject(supabase, id, readProject(fd));
  } catch (e) {
    return toState(e);
  }
  refresh(id);
  redirect(`/y-tuong/${id}?buoc=1`);
}

export async function saveContextAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    if (s(fd, "mode") === "auto") {
      await saveContextSelection(supabase, id, null, null);
    } else {
      const refs = fd.getAll("ref").filter((v): v is string => typeof v === "string" && v !== "");
      const rules = fd.getAll("rule").filter((v): v is string => typeof v === "string");
      await saveContextSelection(supabase, id, refs, rules);
    }
  } catch (e) {
    return toState(e);
  }
  refresh(id);
  // Auto advance (V1.1): context saved → step 3. Opening step 3 never generates concepts by itself.
  return advance(fd, { ok: true, message: s(fd, "mode") === "auto" ? "Đã quay về gợi ý tự động." : "Đã lưu ngữ cảnh. Lựa chọn này sẽ được ghi lại cho mỗi lần tạo.", next: s(fd, "mode") === "auto" ? undefined : `/y-tuong/${id}?buoc=3` });
}

const provider = (fd: FormData) => (s(fd, "provider") ?? "MOCK") as ExecutableProvider;

export async function runConceptsAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await runConcepts(supabase, { projectId: id, providerId: provider(fd), requestKey: s(fd, "requestKey") ?? "", confirmPaid: s(fd, "confirmPaid") === "1" });
  } catch (e) {
    refresh(id);
    return toState(e);
  }
  refresh(id);
  return { ok: true, message: "Đã tạo 3 ý tưởng." };
}

export async function importConceptsAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await importManualConcepts(supabase, { projectId: id, json: s(fd, "json") ?? "", requestKey: s(fd, "requestKey") ?? "" });
  } catch (e) {
    return toState(e);
  }
  refresh(id);
  return { ok: true, message: "Đã nhập ý tưởng thủ công." };
}

export async function selectConceptAction(projectId: string, conceptId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await selectConcept(supabase, conceptId, s(fd, "reason") ?? "");
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  // The user selected the concept (never automatic) → step 4. The brief is generated only on explicit request.
  return advance(fd, { ok: true, message: "Đã chọn ý tưởng.", next: `/y-tuong/${projectId}?buoc=4` });
}

export async function rejectConceptsAction(projectId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const n = await rejectAllConcepts(supabase, projectId, s(fd, "reason") ?? "");
    refresh(projectId);
    return { ok: true, message: `Đã từ chối ${n} ý tưởng. Bạn có thể tạo ý tưởng mới.` };
  } catch (e) {
    return toState(e);
  }
}

export async function editConceptAction(projectId: string, conceptId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await editConcept(supabase, conceptId, {
      title: s(fd, "title"),
      designStory: s(fd, "designStory"),
      mainSubject: s(fd, "mainSubject"),
      layoutDescription: s(fd, "layoutDescription"),
      typographyDirection: s(fd, "typographyDirection"),
    });
  } catch (e) {
    return toState(e);
  }
  refresh(projectId);
  return { ok: true, message: "Đã lưu bản chỉnh sửa thành ý tưởng mới (bản gốc được giữ nguyên)." };
}

export async function runBriefAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await runBrief(supabase, { projectId: id, providerId: provider(fd), requestKey: s(fd, "requestKey") ?? "", confirmPaid: s(fd, "confirmPaid") === "1" });
  } catch (e) {
    refresh(id);
    return toState(e);
  }
  refresh(id);
  return { ok: true, message: "Đã tạo Master Design Brief (bản nháp)." };
}

export async function importBriefAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await importManualBrief(supabase, { projectId: id, json: s(fd, "json") ?? "", requestKey: s(fd, "requestKey") ?? "" });
  } catch (e) {
    return toState(e);
  }
  refresh(id);
  return { ok: true, message: "Đã nhập brief thủ công." };
}

const lines = (v: string | undefined) => (v === undefined ? undefined : v.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));

export async function editBriefAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const palette = lines(s(fd, "colorPalette"))?.map((l) => {
      const [hex = "", name = "", ...role] = l.split("|").map((x) => x.trim());
      return { hex, name, role: role.join(" | ") || name };
    });
    const artworkPositions = fd.getAll("artworkPosition").map((v) => Number(v));
    await saveBriefEdit(supabase, {
      projectId: id,
      changeNote: s(fd, "changeNote") ?? "",
      edit: {
        designStory: s(fd, "designStory"),
        commercialObjective: s(fd, "commercialObjective"),
        mainSubject: s(fd, "mainSubject"),
        compositionLayout: s(fd, "compositionLayout"),
        typographyStyle: s(fd, "typographyStyle"),
        colorPalette: palette,
        negativeRequirements: lines(s(fd, "negativeRequirements")),
        qualityChecklist: lines(s(fd, "qualityChecklist")),
        artworks: artworkPositions.map((pos) => ({ position: pos, layout: s(fd, `artwork-${pos}-layout`), uniqueMessage: s(fd, `artwork-${pos}-message`) })),
      },
    });
  } catch (e) {
    return toState(e);
  }
  refresh(id);
  return { ok: true, message: "Đã lưu phiên bản brief mới (cần duyệt lại)." };
}

export async function approveBriefAction(id: string, briefId: string, _p: ActionState, fd?: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await approveBrief(supabase, briefId);
  } catch (e) {
    return toState(e);
  }
  refresh(id);
  // Approved by the founder → step 5 (prompts are prepared only when the user asks).
  return advance(fd, { ok: true, message: "Đã duyệt brief.", next: `/y-tuong/${id}?buoc=5` });
}

export async function generatePromptsAction(id: string, _p: ActionState): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const n = await generatePrompts(supabase, id);
    refresh(id);
    return { ok: true, message: `Đã tạo ${n} prompt.` };
  } catch (e) {
    return toState(e);
  }
}
