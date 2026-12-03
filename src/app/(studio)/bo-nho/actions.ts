"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { applyDna, linkAnalyses } from "@/modules/dna/analyze";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { createFounderEvaluation } from "@/modules/knowledge/evaluations";
import { createReference, updateReferenceMetadata, uploadOriginalImage, type UploadedFile } from "@/modules/knowledge/references";
import { parseNumberField, splitList, type ReferenceMetadataInput } from "@/modules/knowledge/schemas";
import { confirmAndProcess, setImageProfile } from "@/modules/normalize/normalize";

function str(v: FormDataEntryValue | null): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function readMetadata(formData: FormData): ReferenceMetadataInput {
  return {
    title: str(formData.get("title")) ?? "",
    productLineCode: str(formData.get("productLineCode")) as ReferenceMetadataInput["productLineCode"],
    classification: str(formData.get("classification")) as ReferenceMetadataInput["classification"],
    style: str(formData.get("style")),
    tags: splitList(formData.get("tags")),
    collection: str(formData.get("collection")),
    notes: str(formData.get("notes")),
  };
}

async function readFile(formData: FormData): Promise<UploadedFile | undefined> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return undefined;
  return { data: Buffer.from(await file.arrayBuffer()), filename: file.name };
}

function toState(e: unknown): ActionState {
  if (e instanceof DomainError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
  throw e;
}

export async function createReferenceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  let id: string;
  let dnaFailed = false;
  let normalizeFailed = false;
  try {
    const meta = readMetadata(formData);
    const created = await createReference(supabase, meta, await readFile(formData));
    id = created.id;
    // V1.0.1: analyses made before saving (same image checksum) join the reference's history; the fields the user kept
    // are recorded as confirmed. A failure here never undoes the saved reference.
    if (created.sha256) {
      try {
        await linkAnalyses(supabase, id);
        const analysisId = str(formData.get("dnaAnalysisId"));
        const fields = splitList(formData.get("dnaFields"), /,/);
        if (analysisId && fields.length) {
          await applyDna(supabase, {
            referenceId: id,
            analysisId,
            fields,
            values: {
              ...meta,
              title: created.title,
              tags: created.tags ?? [],
              mainSubject: str(formData.get("mainSubject")),
              secondaryStyles: splitList(formData.get("secondaryStyles"), /,/),
              decorativeMotifs: splitList(formData.get("decorativeMotifs"), /,/),
            },
          });
        }
      } catch {
        dnaFailed = true;
      }
      // V1.1: the product region confirmed during creation becomes a normalized reference (rendered from the stored
      // original, which is never modified). A failure keeps the saved reference; the region can be redone later.
      // V1.2: the user-confirmed image profile (type + product shape) is stored with the reference.
      const profileText = str(formData.get("imageProfile"));
      if (profileText) {
        try {
          await setImageProfile(supabase, { referenceId: id, ...JSON.parse(profileText) });
        } catch {
          normalizeFailed = true;
        }
      }
      const regionText = str(formData.get("region"));
      if (regionText) {
        try {
          const profile = str(formData.get("regionProfile"));
          await confirmAndProcess(supabase, { referenceId: id, region: JSON.parse(regionText), profile: profile ? JSON.parse(profile) : undefined });
        } catch {
          normalizeFailed = true;
        }
      }
    }
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/", "layout");
  const flags = [dnaFailed ? "dna=chua-luu" : null, normalizeFailed ? "chuanhoa=loi" : null].filter(Boolean);
  // Auto advance: after a successful save, back to the library with the new reference highlighted (or the detail page
  // when the user turned auto advance off).
  if (str(formData.get("autoAdvance")) === "off") redirect(`/bo-nho/${id}${flags.length ? `?${flags.join("&")}` : ""}`);
  redirect(`/bo-nho?moi=${id}${flags.length ? `&${flags.join("&")}` : ""}`);
}

export async function updateReferenceAction(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateReferenceMetadata(supabase, id, readMetadata(formData));
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã cập nhật thông tin tham chiếu." };
}

export async function uploadOriginalAction(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const file = await readFile(formData);
    if (!file) return { ok: false, message: "Chọn một tệp ảnh.", fieldErrors: { file: "Chọn một tệp ảnh." } };
    await uploadOriginalImage(supabase, id, file);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã tải lên ảnh gốc." };
}

export async function createEvaluationAction(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const evaluation = await createFounderEvaluation(supabase, {
      referenceArtworkId: id,
      aestheticScore: parseNumberField(formData.get("aestheticScore")) as number,
      commercialScore: parseNumberField(formData.get("commercialScore")) as number,
      confidence: str(formData.get("confidence")) as "LOW",
      positiveSignals: splitList(formData.get("positiveSignals"), /\n/),
      negativeSignals: splitList(formData.get("negativeSignals"), /\n/),
      comment: str(formData.get("comment")),
    });
    revalidatePath("/", "layout");
    return { ok: true, message: `Đã lưu đánh giá ${evaluation.code}.` };
  } catch (e) {
    return toState(e);
  }
}
