"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { createFounderEvaluation } from "@/modules/knowledge/evaluations";
import { createReference, updateReferenceMetadata, uploadOriginalImage, type UploadedFile } from "@/modules/knowledge/references";
import { parseNumberField, splitList, type ReferenceMetadataInput } from "@/modules/knowledge/schemas";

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
  try {
    const created = await createReference(supabase, readMetadata(formData), await readFile(formData));
    id = created.id;
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/", "layout");
  redirect(`/bo-nho/${id}`);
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
