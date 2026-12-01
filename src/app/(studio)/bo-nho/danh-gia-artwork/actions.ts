"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { proposeRulesFromArtworkEvaluations } from "@/modules/quality/rules";

export async function proposeArtworkRulesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const provider = String(fd.get("provider") ?? "MOCK");
  try {
    const rows = await proposeRulesFromArtworkEvaluations(supabase, {
      evaluationIds: fd.getAll("evaluationIds").map(String),
      providerId: provider === "OPENAI" || provider === "GEMINI" ? provider : "MOCK",
      requestKey: String(fd.get("requestKey") ?? ""),
      confirmPaid: fd.has("confirmPaid"),
    });
    revalidatePath("/bo-nho/danh-gia-artwork");
    revalidatePath("/bo-nho/quy-tac");
    return { ok: true, message: `AI đề xuất ${rows.length} quy tắc (PROPOSED). Nhà sáng lập duyệt ở tab Quy tắc chuyên gia.` };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
}
