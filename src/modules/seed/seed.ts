import type { PrismaClient } from "@/generated/prisma/client";
import { PRODUCT_LINE_SEED } from "@/modules/knowledge/constants";
import { ensureDefaultSettings } from "@/modules/settings/settings";

/** Genuine founder evaluation supplied in the project brief (docs/FOUNDER_KNOWLEDGE.md). */
export const HM_EXP_0001 = {
  evaluationCode: "HM-EXP-0001",
  goldenCode: "HM-GOLDEN-SEASONAL-001",
  title: "Dê mang lộc về",
  productLine: "SEASONAL",
  collection: "Tết Đinh Mùi 2027",
  founder: {
    aestheticScore: 100,
    commercialScore: 100,
    confidence: "VERY_HIGH",
    comment:
      "màu sắc bắt mắt dễ tạo ấn tượng cho khách hàng ngay cái nhìn đầu tiên, mẫu mã độc quyền không dễ bị sao chép, đúng xu hướng mùa vụ sắp tới.",
    positiveSignals: [
      "Strong first impression",
      "Eye-catching colors",
      "Beautiful composition",
      "Vietnamese market fit",
      "Artistic typography",
      "Adorable character",
      "Commercial message",
      "Seasonal relevance",
      "Perceived design differentiation",
      "Expert intuition",
    ],
  },
  historicalAi: { aestheticScore: 94, commercialScore: 90, overallScore: 92 },
} as const;

export type SeedReport = { productLines: number; referenceCreated: boolean; founderEvaluationCreated: boolean; aiEvaluationCreated: boolean };

/**
 * Idempotent: safe to run repeatedly. Never overwrites founder edits, uploaded images,
 * or settings, and never creates a placeholder/fake image.
 */
export async function seedDatabase(db: PrismaClient): Promise<SeedReport> {
  for (const [i, line] of PRODUCT_LINE_SEED.entries()) {
    await db.productLine.upsert({
      where: { code: line.code },
      create: { code: line.code, nameVi: line.nameVi, description: line.description, sortOrder: i + 1 },
      update: { sortOrder: i + 1 },
    });
  }

  await ensureDefaultSettings(db);

  const seasonal = await db.productLine.findUniqueOrThrow({ where: { code: HM_EXP_0001.productLine } });

  let reference = await db.referenceArtwork.findUnique({ where: { goldenCode: HM_EXP_0001.goldenCode } });
  const referenceCreated = !reference;
  if (!reference) {
    reference = await db.referenceArtwork.create({
      data: {
        title: HM_EXP_0001.title,
        productLineId: seasonal.id,
        classification: "GOLDEN_REFERENCE",
        goldenCode: HM_EXP_0001.goldenCode,
        collection: HM_EXP_0001.collection,
        tags: ["tết", "đinh mùi 2027", "con dê", "lộc"],
        imageStatus: "AWAITING_UPLOAD",
        notes: "Ảnh gốc do nhà sáng lập tải lên. Không tạo ảnh thay thế.",
        salesValidation: "PENDING",
        legalExclusivity: "PENDING",
        technicalPrintStatus: "PENDING",
      },
    });
  }

  const existingFounder = await db.expertEvaluation.findUnique({ where: { code: HM_EXP_0001.evaluationCode } });
  if (!existingFounder) {
    await db.expertEvaluation.create({
      data: {
        code: HM_EXP_0001.evaluationCode,
        referenceArtworkId: reference.id,
        evaluatorType: "FOUNDER",
        aestheticScore: HM_EXP_0001.founder.aestheticScore,
        commercialScore: HM_EXP_0001.founder.commercialScore,
        confidence: HM_EXP_0001.founder.confidence,
        positiveSignals: [...HM_EXP_0001.founder.positiveSignals],
        negativeSignals: [],
        comment: HM_EXP_0001.founder.comment,
      },
    });
  }

  const existingAi = await db.expertEvaluation.findFirst({
    where: { referenceArtworkId: reference.id, evaluatorType: "AI_HISTORICAL" },
  });
  if (!existingAi) {
    await db.expertEvaluation.create({
      data: {
        referenceArtworkId: reference.id,
        evaluatorType: "AI_HISTORICAL",
        aestheticScore: HM_EXP_0001.historicalAi.aestheticScore,
        commercialScore: HM_EXP_0001.historicalAi.commercialScore,
        overallScore: HM_EXP_0001.historicalAi.overallScore,
        positiveSignals: [],
        negativeSignals: [],
        comment: "Điểm AI lịch sử ghi nhận cùng đánh giá HM-EXP-0001 (không do ứng dụng tạo ra).",
      },
    });
  }

  return {
    productLines: await db.productLine.count(),
    referenceCreated,
    founderEvaluationCreated: !existingFounder,
    aiEvaluationCreated: !existingAi,
  };
}
