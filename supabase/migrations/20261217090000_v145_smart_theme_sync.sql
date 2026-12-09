-- Phase 06 — Smart Template V1.3 FINAL · ST-B Smart Theme Sync (additive).
--   ThemeDnaVersion            immutable Theme DNA versions per commercial project (preset / local palette / Manual AI / edited)
--   CommercialProject          + "themeDnaVersionId" (the confirmed version), "themeConfirmedAt", "themeConfirmedBy"
--   CommercialProjectImagePack + "usage": PRODUCTION (approved version only, unchanged rule) | PREVIEW (a draft version may be
--                                used to preview / prepare a project; never publishable)
-- Theme DNA describes the presentation around the product only; it never changes product pixels or artwork.
-- No existing row is modified: existing pack confirmations keep usage = PRODUCTION. No AI call is made by the database.

-- ---------------------------------------------------------------------------
-- 1. Tables / columns
-- ---------------------------------------------------------------------------
CREATE TABLE "ThemeDnaVersion" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"        TEXT NOT NULL REFERENCES "CommercialProject" ("id") ON DELETE RESTRICT,
  "versionNumber"    INTEGER NOT NULL CHECK ("versionNumber" > 0),
  "origin"           TEXT NOT NULL CHECK ("origin" IN ('PRESET', 'LOCAL_PALETTE', 'MANUAL_AI', 'EDITED')),
  "presetCode"       TEXT NOT NULL CHECK ("presetCode" IN ('NEUTRAL_LIVING', 'CHRISTMAS', 'LUNAR_NEW_YEAR', 'KIDS', 'FAMILY', 'JAPANDI', 'CUSTOM')),
  "schemaVersion"    TEXT NOT NULL CHECK ("schemaVersion" = 'theme-dna-1.0'),
  -- Validated by the application (Zod, strict) before insert; the database checks the shape it relies on.
  "dna"              JSONB NOT NULL CHECK (jsonb_typeof("dna") = 'object' AND jsonb_typeof("dna" -> 'dominantColors') = 'array'),
  "sourceAssetIds"   TEXT[] NOT NULL DEFAULT '{}',
  "basedOnVersionId" TEXT REFERENCES "ThemeDnaVersion" ("id") ON DELETE RESTRICT,
  "note"             TEXT CHECK ("note" IS NULL OR length("note") <= 500),
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("projectId", "versionNumber")
);
CREATE INDEX "ThemeDnaVersion_project_idx" ON "ThemeDnaVersion" ("projectId", "versionNumber" DESC);

ALTER TABLE "CommercialProject"
  ADD COLUMN "themeDnaVersionId" TEXT REFERENCES "ThemeDnaVersion" ("id") ON DELETE RESTRICT,
  ADD COLUMN "themeConfirmedAt"  timestamptz,
  ADD COLUMN "themeConfirmedBy"  uuid;

ALTER TABLE "CommercialProjectImagePack"
  ADD COLUMN "usage" TEXT NOT NULL DEFAULT 'PRODUCTION' CHECK ("usage" IN ('PRODUCTION', 'PREVIEW'));
ALTER TABLE "CommercialProjectImagePack"
  ADD CONSTRAINT "CommercialProjectImagePack_preview_direct" CHECK ("usage" = 'PRODUCTION' OR "productionMode" = 'DIRECT_REUSE');

-- ---------------------------------------------------------------------------
-- 2. Guards (SECURITY INVOKER)
-- ---------------------------------------------------------------------------
-- Insert only (no UPDATE / DELETE grant): version number assigned under a project row lock; sources and the base
-- version must belong to the same project.
CREATE OR REPLACE FUNCTION public.guard_theme_dna_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public."CommercialProject" c WHERE c.id = NEW."projectId" FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy dự án.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW."sourceAssetIds") s(id)
             WHERE NOT EXISTS (SELECT 1 FROM public."SourceAsset" a WHERE a.id = s.id AND a."projectId" = NEW."projectId")) THEN
    RAISE EXCEPTION 'Ảnh nguồn không thuộc dự án này.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."basedOnVersionId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."ThemeDnaVersion" t WHERE t.id = NEW."basedOnVersionId" AND t."projectId" = NEW."projectId") THEN
    RAISE EXCEPTION 'Phiên bản gốc không thuộc dự án này.' USING ERRCODE = 'P0001';
  END IF;
  NEW."versionNumber" := COALESCE((SELECT max(t."versionNumber") FROM public."ThemeDnaVersion" t WHERE t."projectId" = NEW."projectId"), 0) + 1;
  NEW."createdBy" := auth.uid();
  NEW."createdAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "ThemeDnaVersion_guard" BEFORE INSERT ON "ThemeDnaVersion"
  FOR EACH ROW EXECUTE FUNCTION public.guard_theme_dna_version();

-- Confirmed pointer: a version of the same project; confirmation time / user set by the database only.
CREATE OR REPLACE FUNCTION public.guard_project_theme() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW."themeDnaVersionId" IS DISTINCT FROM OLD."themeDnaVersionId" THEN
    IF NEW."themeDnaVersionId" IS NULL THEN
      RAISE EXCEPTION 'Không bỏ được chủ đề đã xác nhận; hãy xác nhận một phiên bản khác.' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public."ThemeDnaVersion" t WHERE t.id = NEW."themeDnaVersionId" AND t."projectId" = NEW.id) THEN
      RAISE EXCEPTION 'Phiên bản chủ đề không thuộc dự án này.' USING ERRCODE = 'P0001';
    END IF;
    NEW."themeConfirmedAt" := now();
    NEW."themeConfirmedBy" := auth.uid();
  ELSE
    NEW."themeConfirmedAt" := OLD."themeConfirmedAt";
    NEW."themeConfirmedBy" := OLD."themeConfirmedBy";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "CommercialProject_theme_guard" BEFORE UPDATE ON "CommercialProject"
  FOR EACH ROW EXECUTE FUNCTION public.guard_project_theme();

-- Pack selection of a project: PRODUCTION keeps the ST-A.3 rule (approved version only). PREVIEW also accepts the
-- DRAFT version; never another material, never an archived pack.
CREATE OR REPLACE FUNCTION public.guard_project_image_pack() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."CommercialImagePackVersion" v JOIN public."CommercialImagePack" p ON p.id = v."packId"
     WHERE v.id = NEW."versionId" AND p."materialCode" = NEW."materialCode" AND p.status = 'ACTIVE'
       AND (v.status = 'APPROVED' OR (NEW."usage" = 'PREVIEW' AND v.status = 'DRAFT'))) THEN
    IF NEW."usage" = 'PREVIEW' THEN
      RAISE EXCEPTION 'Chỉ xem trước được bản nháp hoặc phiên bản đã duyệt của bộ ảnh cùng chất liệu.' USING ERRCODE = 'P0001';
    END IF;
    RAISE EXCEPTION 'Chỉ chọn được phiên bản đã duyệt của bộ ảnh cùng chất liệu.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."CommercialProject" c WHERE c.id = NEW."projectId" AND NEW."materialCode" = ANY (c."materialCodes")) THEN
    RAISE EXCEPTION 'Dự án chưa chọn chất liệu này.' USING ERRCODE = 'P0001';
  END IF;
  NEW."confirmedBy" := auth.uid();
  NEW."confirmedAt" := now();
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.guard_theme_dna_version() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_project_theme() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_project_image_pack() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. RLS: members read, writers insert; versions are immutable (no UPDATE, no DELETE)
-- ---------------------------------------------------------------------------
ALTER TABLE "ThemeDnaVersion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON "ThemeDnaVersion" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "ThemeDnaVersion" FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_writer()));
REVOKE ALL ON "ThemeDnaVersion" FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE ON "ThemeDnaVersion" FROM authenticated;
GRANT SELECT, INSERT ON "ThemeDnaVersion" TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Health: "smartTemplateB"
-- ---------------------------------------------------------------------------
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
    'smartTemplateA', (SELECT COUNT(*) = 7 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('CommercialProject', 'ProductDesign', 'SourceAsset', 'MaterialProfile',
                  'MaterialProfileEvent', 'MaterialImage', 'MaterialClaim'))
            AND (SELECT COUNT(*) = 3 FROM public."MaterialProfile"),
    'smartTemplateA1', (SELECT COUNT(*) = 2 FROM information_schema.columns WHERE table_schema = 'public'
                AND ((table_name = 'CommercialProject' AND column_name = 'sizes') OR (table_name = 'MaterialClaim' AND column_name = 'section'))),
    'smartTemplateA2', (SELECT COUNT(*) = 3 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('MaterialContentSection', 'MaterialSpecification', 'MaterialContentEvent'))
            AND (SELECT COUNT(*) = 24 FROM public."MaterialContentSection"),
    'smartTemplateA3', (SELECT COUNT(*) = 5 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('CommercialImagePack', 'CommercialImagePackVersion', 'CommercialImagePackImage',
                  'CommercialImagePackSlot', 'CommercialProjectImagePack')),
    'smartTemplateB', (SELECT COUNT(*) = 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'ThemeDnaVersion')
            AND (SELECT COUNT(*) = 2 FROM information_schema.columns WHERE table_schema = 'public'
                AND ((table_name = 'CommercialProject' AND column_name = 'themeDnaVersionId') OR (table_name = 'CommercialProjectImagePack' AND column_name = 'usage'))),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates', 'homies-commercial')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
