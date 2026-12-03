-- HOMIES AI Design Studio — Phase 05.3 ECOMMERCE LEAN CORE RULES V3.0 (Lean Premium V1.3)
--
-- ADDITIVE ONLY. Nothing existing is rewritten or deleted: earlier Smart Scores (rubric smart-1.0) stay as stored and
-- are never re-scored; founder expert rules (ExpertRule) are untouched; print specifications and earlier QC reports
-- are kept (the print / production features are only retired from the interface).
--
-- CoreRuleVersion: auditable record of the core rule set and its Smart Score rubric. The application computes scores
-- from the same definitions (a test keeps code and this table in sync). Read-only for every app role.
-- No "V2.0" exists in this repository's history, so none is recorded (nothing is invented).

CREATE TABLE "CoreRuleVersion" (
  "version"       TEXT PRIMARY KEY CHECK ("version" ~ '^V[0-9]+\.[0-9]+$'),
  "rubricVersion" TEXT NOT NULL UNIQUE,
  "status"        TEXT NOT NULL CHECK ("status" IN ('ACTIVE', 'RETIRED')),
  "rules"         JSONB NOT NULL CHECK (jsonb_typeof("rules") = 'array'),
  "criteria"      JSONB NOT NULL CHECK (jsonb_typeof("criteria") = 'array'),
  "notes"         TEXT NOT NULL DEFAULT '',
  "createdAt"     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "CoreRuleVersion_one_active" ON "CoreRuleVersion" ("status") WHERE "status" = 'ACTIVE';
ALTER TABLE "CoreRuleVersion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON "CoreRuleVersion" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
REVOKE ALL ON "CoreRuleVersion" FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "CoreRuleVersion" FROM authenticated;
GRANT SELECT ON "CoreRuleVersion" TO authenticated;

INSERT INTO "CoreRuleVersion" ("version", "rubricVersion", "status", "rules", "criteria", "notes") VALUES
('V1.0', 'smart-1.0', 'RETIRED', '[]'::jsonb,
 '[{"key":"visualImpact","label":"Sức hút thị giác","max":25},{"key":"artisticQuality","label":"Chất lượng nghệ thuật","max":20},{"key":"creativeDifferentiation","label":"Sáng tạo và khác biệt","max":20},{"key":"commercialPotential","label":"Tiềm năng thương mại","max":25},{"key":"learningValue","label":"Giá trị học hỏi","max":10}]'::jsonb,
 'Lean Premium V1.1 Smart Score. Kept as history; scores are not re-scored or compared directly with later versions.'),
('V3.0', 'smart-3.0', 'ACTIVE',
 '[{"code":"HM-R01","name":"Sức hút thị giác","kind":"SOFT_RULE","criterion":"visualImpact"},{"code":"HM-R02","name":"Chất lượng thẩm mỹ","kind":"SOFT_RULE","criterion":"artisticQuality"},{"code":"HM-R03","name":"Sáng tạo khác biệt","kind":"SOFT_RULE","criterion":"creativeDifferentiation"},{"code":"HM-R04","name":"Tiềm năng thương mại","kind":"SOFT_RULE","criterion":"commercialPotential"},{"code":"HM-R05","name":"Tiêu chuẩn HOMIES","kind":"HARD_RULE","criterion":null}]'::jsonb,
 '[{"key":"visualImpact","label":"Sức hút thị giác","max":30},{"key":"artisticQuality","label":"Chất lượng thẩm mỹ","max":20},{"key":"creativeDifferentiation","label":"Sáng tạo khác biệt","max":20},{"key":"commercialPotential","label":"Tiềm năng thương mại","max":30}]'::jsonb,
 'Ecommerce Lean Core Rules V3.0. HM-R05 applies to HOMIES designs only (no HOMIES logo required on external references). Learning value: comment only.')
ON CONFLICT ("version") DO NOTHING;

-- V3.0 scores never carry a learning-value score (comment only); smart-1.0 rows are unaffected.
ALTER TABLE "ReferenceArtworkAnalysis"
  ADD CONSTRAINT "ReferenceArtworkAnalysis_v3_no_learning_score" CHECK ("rubricVersion" IS DISTINCT FROM 'smart-3.0' OR "learningValue" IS NULL);

-- Health: V1.3 schema present.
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
    'v120', (SELECT COUNT(*) = 2 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('CreativeOption', 'CreativeAutoBrief'))
            AND (SELECT COUNT(*) = 2 FROM information_schema.columns WHERE table_schema = 'public'
                AND ((table_name = 'ReferenceNormalization' AND column_name = 'productShape') OR (table_name = 'DesignProject' AND column_name = 'briefSelections'))),
    'v130', (SELECT COUNT(*) = 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'CoreRuleVersion')
            AND EXISTS (SELECT 1 FROM public."CoreRuleVersion" WHERE version = 'V3.0' AND status = 'ACTIVE'),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
