import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk } from "./errors";
import { fieldErrors, founderEvaluationSchema, type FounderEvaluationInput } from "./schemas";

/**
 * Records a new founder evaluation. Evaluations are append-only (enforced by a DB trigger):
 * re-evaluating inserts a new row; earlier rows and AI rows are never touched.
 * Scores are required and explicit; there is no default value.
 */
export async function createFounderEvaluation(client: HomiesClient, input: FounderEvaluationInput) {
  const parsed = founderEvaluationSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Đánh giá chưa hợp lệ.", fieldErrors(parsed.error));
  const d = parsed.data;
  return assertOk(
    await client
      .rpc("create_founder_evaluation", {
        p_reference_id: d.referenceArtworkId,
        p_aesthetic_score: d.aestheticScore,
        p_commercial_score: d.commercialScore,
        p_confidence: d.confidence,
        p_positive_signals: d.positiveSignals,
        p_negative_signals: d.negativeSignals,
        p_comment: d.comment,
      })
      .single(),
  );
}

export async function listFounderEvaluationOptions(client: HomiesClient) {
  return assertOk(
    await client
      .from("ExpertEvaluation")
      .select("id, code, referenceArtwork:ReferenceArtwork(title)")
      .eq("evaluatorType", "FOUNDER")
      .order("createdAt", { ascending: false }),
  ).map((e) => ({ id: e.id, code: e.code, title: e.referenceArtwork?.title ?? "" }));
}
