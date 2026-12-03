-- HOMIES AI Design Studio — LEAN PREMIUM V1.1 (Phase 05.1 — Lean Premium optimization)
--
-- ADDITIVE ONLY. Existing analyses, references, founder evaluations, Golden References, Master Artwork, projects,
-- storage objects and cost history are not modified. Existing analysis rows become analysisMode = 'DEEP' (the full
-- DNA analyzer they were made with) through the column default; no row is rewritten by an UPDATE.
--
-- 1. ReferenceArtworkAnalysis gains the LEAN mode (compact DNA + HOMIES Smart Score in one request) and the scoring
--    summary used by the library (filters / sorting), plus cost metadata (provider request id, reasoning tokens,
--    pricing snapshot) and the image actually analysed (original, normalized product, or a confirmed upload region).
-- 2. Consistency is enforced in the database too: the total equals the sum of the available criteria only when all
--    criteria are present (coverage 1), the rank follows the fixed bands and exists only for complete evaluations.
--    The AI never provides a total; the application computes it.
-- 3. Founder evaluations (ExpertEvaluation) stay independent: nothing here reads or writes them. No market score.

ALTER TABLE "ReferenceArtworkAnalysis"
  ADD COLUMN "analysisMode"      TEXT NOT NULL DEFAULT 'DEEP' CHECK ("analysisMode" IN ('DEEP', 'LEAN')),
  ADD COLUMN "rubricVersion"     TEXT CHECK ("rubricVersion" IS NULL OR length("rubricVersion") <= 40),
  ADD COLUMN "smartTotal"        INTEGER CHECK ("smartTotal" BETWEEN 0 AND 100),
  ADD COLUMN "smartAvailable"    INTEGER CHECK ("smartAvailable" BETWEEN 0 AND 100),
  ADD COLUMN "smartCoverage"     NUMERIC(4, 3) CHECK ("smartCoverage" BETWEEN 0 AND 1),
  ADD COLUMN "smartRank"         TEXT CHECK ("smartRank" IN ('S', 'A', 'B', 'C', 'D')),
  ADD COLUMN "learningValue"     INTEGER CHECK ("learningValue" BETWEEN 0 AND 10),
  ADD COLUMN "confidence"        TEXT CHECK ("confidence" IN ('LOW', 'MEDIUM', 'HIGH')),
  ADD COLUMN "imageSource"       TEXT CHECK ("imageSource" IN ('ORIGINAL', 'NORMALIZED_PRODUCT', 'UPLOAD_REGION')),
  ADD COLUMN "normalizationId"   TEXT REFERENCES "ReferenceNormalization" ("id") ON DELETE RESTRICT,
  ADD COLUMN "providerRequestId" TEXT CHECK ("providerRequestId" IS NULL OR length("providerRequestId") <= 200),
  ADD COLUMN "reasoningTokens"   INTEGER CHECK ("reasoningTokens" >= 0),
  ADD COLUMN "pricingSnapshot"   JSONB CHECK ("pricingSnapshot" IS NULL OR jsonb_typeof("pricingSnapshot") = 'object');

ALTER TABLE "ReferenceArtworkAnalysis"
  -- A completed LEAN analysis always carries its rubric version and score summary.
  ADD CONSTRAINT "ReferenceArtworkAnalysis_lean_summary" CHECK (
    "analysisMode" = 'DEEP' OR "status" = 'INCOMPLETE'
    OR ("rubricVersion" IS NOT NULL AND "smartAvailable" IS NOT NULL AND "smartCoverage" IS NOT NULL)),
  -- Scores belong to LEAN analyses only (DEEP rows never get a fabricated score).
  ADD CONSTRAINT "ReferenceArtworkAnalysis_deep_no_score" CHECK (
    "analysisMode" = 'LEAN' OR ("smartTotal" IS NULL AND "smartAvailable" IS NULL AND "smartCoverage" IS NULL AND "smartRank" IS NULL)),
  -- A total exists only for a complete evaluation, and then equals the sum of the criteria.
  ADD CONSTRAINT "ReferenceArtworkAnalysis_total_complete" CHECK (
    "smartTotal" IS NULL OR ("smartCoverage" = 1 AND "smartTotal" = "smartAvailable")),
  -- Official rank only with a total, and always the band of that total.
  ADD CONSTRAINT "ReferenceArtworkAnalysis_rank_band" CHECK (
    ("smartTotal" IS NULL) = ("smartRank" IS NULL)
    AND ("smartRank" IS NULL OR "smartRank" = CASE
      WHEN "smartTotal" >= 95 THEN 'S' WHEN "smartTotal" >= 85 THEN 'A' WHEN "smartTotal" >= 75 THEN 'B'
      WHEN "smartTotal" >= 65 THEN 'C' ELSE 'D' END));

CREATE INDEX "ReferenceArtworkAnalysis_lean_idx" ON "ReferenceArtworkAnalysis" ("referenceArtworkId", "analysisMode", "status", "createdAt");

-- Health: V1.1 columns present.
CREATE OR REPLACE FUNCTION public.app_health() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'database', true,
    'productLines', (SELECT COUNT(*) FROM public."ProductLine"),
    'rlsEnabled', (
      SELECT bool_and(c.relrowsecurity) FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
    ),
    'phase02', (SELECT COUNT(*) = 10 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('EvaluationRubric', 'DesignProject', 'CreativeContextSnapshot',
                  'AiUsageLog', 'CreativeRun', 'CreativeConcept', 'DesignBrief', 'ArtworkPlan', 'GenerationPrompt', 'RuleProposal')),
    'phase03', (SELECT COUNT(*) = 8 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('ArtworkContextConfirmation', 'ArtworkGenerationJob', 'ArtworkCandidate',
                  'ArtworkGenerationAttempt', 'ArtworkRefinementRequest', 'ArtworkVersion', 'ArtworkSelectionEvent', 'ArtworkTechnicalCheck')),
    'phase04', (SELECT COUNT(*) = 9 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('ArtworkQcReport', 'ArtworkHumanCheck', 'ArtworkAiEvaluation',
                  'FounderArtworkEvaluation', 'ArtworkPairwisePreference', 'QualityLoopRun', 'ArtworkApproval', 'CollectionApproval',
                  'GoldenPromotion')),
    'phase05', (SELECT COUNT(*) = 4 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('MasterCollection', 'MasterArtwork', 'MasterArtworkEvent', 'ArtworkExportEvent')),
    'dnaAnalyzer', (SELECT COUNT(*) = 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'ReferenceArtworkAnalysis'),
    'phase051', (SELECT COUNT(*) = 2 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('ReferenceRegionDetection', 'ReferenceNormalization')),
    'v110', (SELECT COUNT(*) = 3 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'ReferenceArtworkAnalysis'
                  AND column_name IN ('analysisMode', 'smartTotal', 'rubricVersion')),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
