import type { PrismaClient } from "@/generated/prisma/client";
import { getSettings } from "@/modules/settings/settings";

/** Real counts only. Nothing here is estimated or simulated. */
export async function getDashboardData(db: PrismaClient) {
  const [productLines, founderEvaluations, goldenReferences, references, confirmedRules, proposedRules, awaitingUpload, settings] =
    await Promise.all([
      db.productLine.findMany({
        orderBy: { sortOrder: "asc" },
        include: { _count: { select: { references: true } } },
      }),
      db.expertEvaluation.count({ where: { evaluatorType: "FOUNDER" } }),
      db.referenceArtwork.count({ where: { classification: "GOLDEN_REFERENCE" } }),
      db.referenceArtwork.count(),
      db.expertRule.count({ where: { isCurrent: true, status: "CONFIRMED" } }),
      db.expertRule.count({ where: { isCurrent: true, status: "PROPOSED" } }),
      db.referenceArtwork.count({ where: { imageStatus: "AWAITING_UPLOAD" } }),
      getSettings(db),
    ]);

  return {
    productLines,
    founderEvaluations,
    goldenReferences,
    references,
    confirmedRules,
    proposedRules,
    awaitingUpload,
    settings,
    // Phase 01 has no AI integration: no AI operation has been recorded.
    recordedAiUsageVnd: 0,
  };
}
