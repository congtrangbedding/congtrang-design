import type { PrismaClient } from "@/generated/prisma/client";
import { nextEvaluationCode } from "./codes";
import { DomainError } from "./errors";
import { fieldErrors, founderEvaluationSchema, type FounderEvaluationInput } from "./schemas";

/**
 * Records a new founder evaluation. Evaluations are append-only: re-evaluating
 * the same artwork inserts a new row; earlier rows (and any AI rows) are untouched.
 * Scores are required and explicit — there is no default value.
 */
export async function createFounderEvaluation(db: PrismaClient, input: FounderEvaluationInput) {
  const parsed = founderEvaluationSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Đánh giá chưa hợp lệ.", fieldErrors(parsed.error));
  const data = parsed.data;

  return db.$transaction(async (tx) => {
    const exists = await tx.referenceArtwork.findUnique({ where: { id: data.referenceArtworkId }, select: { id: true } });
    if (!exists) throw new DomainError("Không tìm thấy tham chiếu.");
    return tx.expertEvaluation.create({
      data: {
        code: await nextEvaluationCode(tx),
        referenceArtworkId: data.referenceArtworkId,
        evaluatorType: "FOUNDER",
        aestheticScore: data.aestheticScore,
        commercialScore: data.commercialScore,
        confidence: data.confidence,
        positiveSignals: data.positiveSignals,
        negativeSignals: data.negativeSignals,
        comment: data.comment,
      },
    });
  });
}

export async function listFounderEvaluationOptions(db: PrismaClient) {
  return db.expertEvaluation.findMany({
    where: { evaluatorType: "FOUNDER" },
    orderBy: { createdAt: "desc" },
    select: { id: true, code: true, referenceArtwork: { select: { title: true } } },
  });
}
