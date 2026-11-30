-- HOMIES Phase 01 schema.
-- Identical to the original local Prisma migration (prisma/migrations/20261130110557_init),
-- so existing local data maps 1:1 onto Supabase.

-- CreateEnum
CREATE TYPE "ReferenceClassification" AS ENUM ('GOLDEN_REFERENCE', 'POSITIVE_REFERENCE', 'NEGATIVE_REFERENCE', 'GENERAL_REFERENCE');

-- CreateEnum
CREATE TYPE "ImageStatus" AS ENUM ('AWAITING_UPLOAD', 'UPLOADED');

-- CreateEnum
CREATE TYPE "ValidationStatus" AS ENUM ('PENDING', 'PASSED', 'FAILED');

-- CreateEnum
CREATE TYPE "EvaluatorType" AS ENUM ('FOUNDER', 'AI_HISTORICAL');

-- CreateEnum
CREATE TYPE "Confidence" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH');

-- CreateEnum
CREATE TYPE "RuleStatus" AS ENUM ('PROPOSED', 'CONFIRMED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "ProductLine" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameVi" TEXT NOT NULL,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferenceArtwork" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "productLineId" TEXT NOT NULL,
    "classification" "ReferenceClassification" NOT NULL DEFAULT 'GENERAL_REFERENCE',
    "goldenCode" TEXT,
    "style" TEXT,
    "tags" TEXT[],
    "collection" TEXT,
    "notes" TEXT,
    "imageStatus" "ImageStatus" NOT NULL DEFAULT 'AWAITING_UPLOAD',
    "storageKey" TEXT,
    "originalFilename" TEXT,
    "mimeType" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "fileSizeBytes" INTEGER,
    "sha256" TEXT,
    "uploadedAt" TIMESTAMP(3),
    "salesValidation" "ValidationStatus" NOT NULL DEFAULT 'PENDING',
    "legalExclusivity" "ValidationStatus" NOT NULL DEFAULT 'PENDING',
    "technicalPrintStatus" "ValidationStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferenceArtwork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpertEvaluation" (
    "id" TEXT NOT NULL,
    "code" TEXT,
    "referenceArtworkId" TEXT NOT NULL,
    "evaluatorType" "EvaluatorType" NOT NULL,
    "aestheticScore" INTEGER,
    "commercialScore" INTEGER,
    "overallScore" INTEGER,
    "confidence" "Confidence",
    "positiveSignals" TEXT[],
    "negativeSignals" TEXT[],
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpertEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpertRule" (
    "id" TEXT NOT NULL,
    "ruleCode" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "statement" TEXT NOT NULL,
    "rationale" TEXT,
    "status" "RuleStatus" NOT NULL DEFAULT 'PROPOSED',
    "changeNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpertRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApplicationSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "_RuleSourceEvaluations" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_RuleSourceEvaluations_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_ExpertRuleToProductLine" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ExpertRuleToProductLine_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductLine_code_key" ON "ProductLine"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ReferenceArtwork_goldenCode_key" ON "ReferenceArtwork"("goldenCode");

-- CreateIndex
CREATE UNIQUE INDEX "ReferenceArtwork_storageKey_key" ON "ReferenceArtwork"("storageKey");

-- CreateIndex
CREATE INDEX "ReferenceArtwork_productLineId_idx" ON "ReferenceArtwork"("productLineId");

-- CreateIndex
CREATE INDEX "ReferenceArtwork_classification_idx" ON "ReferenceArtwork"("classification");

-- CreateIndex
CREATE UNIQUE INDEX "ExpertEvaluation_code_key" ON "ExpertEvaluation"("code");

-- CreateIndex
CREATE INDEX "ExpertEvaluation_referenceArtworkId_createdAt_idx" ON "ExpertEvaluation"("referenceArtworkId", "createdAt");

-- CreateIndex
CREATE INDEX "ExpertRule_isCurrent_status_idx" ON "ExpertRule"("isCurrent", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ExpertRule_ruleCode_version_key" ON "ExpertRule"("ruleCode", "version");

-- CreateIndex
CREATE INDEX "_RuleSourceEvaluations_B_index" ON "_RuleSourceEvaluations"("B");

-- CreateIndex
CREATE INDEX "_ExpertRuleToProductLine_B_index" ON "_ExpertRuleToProductLine"("B");

-- AddForeignKey
ALTER TABLE "ReferenceArtwork" ADD CONSTRAINT "ReferenceArtwork_productLineId_fkey" FOREIGN KEY ("productLineId") REFERENCES "ProductLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpertEvaluation" ADD CONSTRAINT "ExpertEvaluation_referenceArtworkId_fkey" FOREIGN KEY ("referenceArtworkId") REFERENCES "ReferenceArtwork"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RuleSourceEvaluations" ADD CONSTRAINT "_RuleSourceEvaluations_A_fkey" FOREIGN KEY ("A") REFERENCES "ExpertEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RuleSourceEvaluations" ADD CONSTRAINT "_RuleSourceEvaluations_B_fkey" FOREIGN KEY ("B") REFERENCES "ExpertRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ExpertRuleToProductLine" ADD CONSTRAINT "_ExpertRuleToProductLine_A_fkey" FOREIGN KEY ("A") REFERENCES "ExpertRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ExpertRuleToProductLine" ADD CONSTRAINT "_ExpertRuleToProductLine_B_fkey" FOREIGN KEY ("B") REFERENCES "ProductLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- HOMIES: enforce score range 0–100 at the database level (NULL = not evaluated).
ALTER TABLE "ExpertEvaluation"
  ADD CONSTRAINT "ExpertEvaluation_aestheticScore_range" CHECK ("aestheticScore" IS NULL OR ("aestheticScore" >= 0 AND "aestheticScore" <= 100)),
  ADD CONSTRAINT "ExpertEvaluation_commercialScore_range" CHECK ("commercialScore" IS NULL OR ("commercialScore" >= 0 AND "commercialScore" <= 100)),
  ADD CONSTRAINT "ExpertEvaluation_overallScore_range" CHECK ("overallScore" IS NULL OR ("overallScore" >= 0 AND "overallScore" <= 100)),
  -- Founder evaluations must carry explicit aesthetic and commercial scores.
  ADD CONSTRAINT "ExpertEvaluation_founder_scores_required" CHECK ("evaluatorType" <> 'FOUNDER' OR ("aestheticScore" IS NOT NULL AND "commercialScore" IS NOT NULL));

-- Only one current version per rule.
CREATE UNIQUE INDEX "ExpertRule_one_current_per_code" ON "ExpertRule" ("ruleCode") WHERE "isCurrent";

-- Image metadata must be complete once an original is uploaded.
ALTER TABLE "ReferenceArtwork"
  ADD CONSTRAINT "ReferenceArtwork_uploaded_has_file" CHECK ("imageStatus" <> 'UPLOADED' OR ("storageKey" IS NOT NULL AND "sha256" IS NOT NULL AND "width" IS NOT NULL AND "height" IS NOT NULL));
