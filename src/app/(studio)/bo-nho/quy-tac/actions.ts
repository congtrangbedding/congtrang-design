"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import type { ProductLineCode } from "@/modules/knowledge/constants";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { approveRule, archiveRule, createRule, reviseRule } from "@/modules/knowledge/rules";
import { importManualRules, runRuleExtraction } from "@/modules/creative/engine";

function readContent(formData: FormData) {
  const s = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return {
    statement: s("statement") ?? "",
    rationale: s("rationale"),
    productLineCodes: formData.getAll("productLineCodes").filter((v): v is string => typeof v === "string") as ProductLineCode[],
    sourceEvaluationIds: formData.getAll("sourceEvaluationIds").filter((v): v is string => typeof v === "string" && v !== ""),
    changeNote: s("changeNote") ?? "",
  };
}

function toState(e: unknown): ActionState {
  if (e instanceof DomainError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
  throw e;
}

export async function createRuleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  let code: string;
  try {
    const { statement, rationale, productLineCodes, sourceEvaluationIds } = readContent(formData);
    code = (await createRule(supabase, { statement, rationale, productLineCodes, sourceEvaluationIds })).ruleCode;
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/", "layout");
  redirect(`/bo-nho/quy-tac/${code}`);
}

export async function reviseRuleAction(ruleCode: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const rule = await reviseRule(supabase, ruleCode, readContent(formData));
    revalidatePath("/", "layout");
    return { ok: true, message: `Đã tạo phiên bản ${rule.version}. Quy tắc cần được phê duyệt lại.` };
  } catch (e) {
    return toState(e);
  }
}

export async function approveRuleAction(ruleCode: string, _prev: ActionState): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await approveRule(supabase, ruleCode);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã phê duyệt quy tắc." };
}

export async function archiveRuleAction(ruleCode: string, _prev: ActionState): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await archiveRule(supabase, ruleCode);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu trữ quy tắc." };
}

// ---------------------------------------------------------------------------
// Phase 02: AI rule extraction (always PROPOSED; never auto-confirmed)
// ---------------------------------------------------------------------------
export async function runRuleExtractionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const evaluationIds = formData.getAll("evaluationId").filter((v): v is string => typeof v === "string");
  const provider = (formData.get("provider") as "MOCK" | "OPENAI" | "GEMINI" | null) ?? "MOCK";
  try {
    const created = await runRuleExtraction(supabase, {
      evaluationIds,
      providerId: provider,
      requestKey: String(formData.get("requestKey") ?? ""),
      confirmPaid: formData.get("confirmPaid") === "1",
    });
    revalidatePath("/", "layout");
    return { ok: true, message: `Đã tạo ${created.length} quy tắc ở trạng thái Đề xuất. Hãy xem và phê duyệt từng quy tắc.` };
  } catch (e) {
    return toState(e);
  }
}

export async function importRuleProposalsAction(evaluationIds: string[], _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const created = await importManualRules(supabase, { evaluationIds, json: String(formData.get("json") ?? ""), requestKey: String(formData.get("requestKey") ?? "") });
    revalidatePath("/", "layout");
    return { ok: true, message: `Đã nhập ${created.length} quy tắc đề xuất.` };
  } catch (e) {
    return toState(e);
  }
}
