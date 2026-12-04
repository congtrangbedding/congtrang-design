-- HOMIES Phase 05.3 — Smart Artwork Extractor V2.0 (Lean Premium V1.3.5). ADDITIVE ONLY.
--
-- Round / oval products get a dedicated method: ELLIPSE_RECTIFY (fitted, rotated ellipse; modes CROP_ONLY,
-- AFFINE (approximation) and PERSPECTIVE (only with a concentric-ring constraint)). Parameters live in the immutable
-- "region" JSON; transform matrix, QC status (PASS / NEEDS_REVIEW / INSUFFICIENT_EVIDENCE / INVALID), measurements,
-- limitations, processing version and the user's acceptance live in "qcReport" (written once with the output).
-- Existing rows, methods (incl. the legacy ELLIPSE_MASK) and the generated "variant" are unchanged.

ALTER TABLE "ReferenceNormalization" DROP CONSTRAINT "ReferenceNormalization_method_check";
ALTER TABLE "ReferenceNormalization" ADD CONSTRAINT "ReferenceNormalization_method_check"
  CHECK ("method" IN ('PERSPECTIVE_QUAD', 'RECT_CROP', 'ELLIPSE_MASK', 'POLYGON_MASK', 'FLAT_COPY', 'MANUAL_UPLOAD', 'ELLIPSE_RECTIFY'));

-- Health: V1.3.5 schema present.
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
    'v135', EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'ReferenceNormalization_method_check'
                AND pg_catalog.pg_get_constraintdef(oid) LIKE '%ELLIPSE_RECTIFY%'),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
