-- V1.4 Artwork Transfer Edition · PT-01 Template Editor MVP (additive).
--   CommercialPackTemplate  versioned template metadata on an existing Commercial Image Pack image: where the printed
--                           surface is and how an artwork maps onto it (perspective quad, surface mask, locked areas,
--                           lighting / texture settings). The image file itself is never modified.
-- Versions are insert-only (a change = a new version); only the render check of a version may be recorded afterwards.
-- No existing row is modified. No AI call.

CREATE TABLE "CommercialPackTemplate" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "imageId"          TEXT NOT NULL REFERENCES "CommercialImagePackImage" ("id") ON DELETE RESTRICT,
  "versionNumber"    INTEGER NOT NULL CHECK ("versionNumber" > 0),
  "schemaVersion"    TEXT NOT NULL CHECK ("schemaVersion" = 'pack-template-1.0'),
  -- Validated by the application (Zod, strict): normalised coordinates (x / width, y / height of the source image).
  "config"           JSONB NOT NULL CHECK (jsonb_typeof("config") = 'object' AND jsonb_typeof("config" -> 'quad') = 'array'),
  "mappingMode"      TEXT NOT NULL DEFAULT 'PERSPECTIVE' CHECK ("mappingMode" IN ('PERSPECTIVE')),
  -- Identity of the source the template was drawn on (copied from the image row by the database).
  "sourceSha256"     TEXT NOT NULL,
  "sourceWidth"      INTEGER NOT NULL,
  "sourceHeight"     INTEGER NOT NULL,
  "basedOnId"        TEXT REFERENCES "CommercialPackTemplate" ("id") ON DELETE RESTRICT,
  "note"             TEXT CHECK ("note" IS NULL OR length("note") <= 500),
  -- Render check: a person looked at a test render of THIS version (never automatic).
  "renderCheck"      TEXT NOT NULL DEFAULT 'NOT_CHECKED' CHECK ("renderCheck" IN ('NOT_CHECKED', 'PASS', 'FAIL')),
  "renderCheckNote"  TEXT CHECK ("renderCheckNote" IS NULL OR length("renderCheckNote") <= 1000),
  "renderCheckedBy"  uuid,
  "renderCheckedAt"  timestamptz,
  -- Stored test render (bucket homies-commercial, key templates/…); written once.
  "testRenderKey"    TEXT,
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("imageId", "versionNumber")
);
CREATE INDEX "CommercialPackTemplate_image_idx" ON "CommercialPackTemplate" ("imageId", "versionNumber" DESC);

CREATE OR REPLACE FUNCTION public.guard_pack_template() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE img record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT i.id, i.sha256, i.width, i.height INTO img FROM public."CommercialImagePackImage" i WHERE i.id = NEW."imageId" FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Không tìm thấy ảnh của bộ.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW."basedOnId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public."CommercialPackTemplate" t WHERE t.id = NEW."basedOnId") THEN
      RAISE EXCEPTION 'Không tìm thấy cấu hình gốc.' USING ERRCODE = 'P0001';
    END IF;
    NEW."versionNumber" := COALESCE((SELECT max(t."versionNumber") FROM public."CommercialPackTemplate" t WHERE t."imageId" = NEW."imageId"), 0) + 1;
    NEW."sourceSha256" := img.sha256;
    NEW."sourceWidth" := img.width;
    NEW."sourceHeight" := img.height;
    NEW."renderCheck" := 'NOT_CHECKED';
    NEW."renderCheckNote" := NULL;
    NEW."renderCheckedBy" := NULL;
    NEW."renderCheckedAt" := NULL;
    NEW."testRenderKey" := NULL;
    NEW."createdBy" := auth.uid();
    NEW."createdAt" := now();
    RETURN NEW;
  END IF;
  -- UPDATE: the template itself is immutable.
  IF NEW."imageId" <> OLD."imageId" OR NEW."versionNumber" <> OLD."versionNumber" OR NEW."schemaVersion" <> OLD."schemaVersion"
     OR NEW."config" <> OLD."config" OR NEW."mappingMode" <> OLD."mappingMode" OR NEW."sourceSha256" <> OLD."sourceSha256"
     OR NEW."sourceWidth" <> OLD."sourceWidth" OR NEW."sourceHeight" <> OLD."sourceHeight"
     OR NEW."basedOnId" IS DISTINCT FROM OLD."basedOnId" OR NEW."note" IS DISTINCT FROM OLD."note"
     OR NEW."createdBy" IS DISTINCT FROM OLD."createdBy" OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Cấu hình Template đã lưu không sửa được; hãy lưu phiên bản mới.' USING ERRCODE = 'P0001';
  END IF;
  IF OLD."testRenderKey" IS NOT NULL AND NEW."testRenderKey" IS DISTINCT FROM OLD."testRenderKey" THEN
    RAISE EXCEPTION 'Ảnh render thử đã lưu không thay được.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."renderCheck" IS DISTINCT FROM OLD."renderCheck" OR NEW."renderCheckNote" IS DISTINCT FROM OLD."renderCheckNote" THEN
    IF NEW."renderCheck" <> 'NOT_CHECKED' AND NEW."testRenderKey" IS NULL THEN
      RAISE EXCEPTION 'Cần lưu ảnh render thử trước khi đánh giá.' USING ERRCODE = 'P0001';
    END IF;
    NEW."renderCheckedBy" := CASE WHEN NEW."renderCheck" = 'NOT_CHECKED' THEN NULL ELSE auth.uid() END;
    NEW."renderCheckedAt" := CASE WHEN NEW."renderCheck" = 'NOT_CHECKED' THEN NULL ELSE now() END;
  ELSE
    NEW."renderCheckedBy" := OLD."renderCheckedBy";
    NEW."renderCheckedAt" := OLD."renderCheckedAt";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "CommercialPackTemplate_guard" BEFORE INSERT OR UPDATE ON "CommercialPackTemplate"
  FOR EACH ROW EXECUTE FUNCTION public.guard_pack_template();
REVOKE ALL ON FUNCTION public.guard_pack_template() FROM PUBLIC, anon, authenticated;

ALTER TABLE "CommercialPackTemplate" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON "CommercialPackTemplate" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CommercialPackTemplate" FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "writers update" ON "CommercialPackTemplate" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
REVOKE ALL ON "CommercialPackTemplate" FROM anon;
REVOKE DELETE, TRUNCATE ON "CommercialPackTemplate" FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON "CommercialPackTemplate" TO authenticated;

-- Storage: stored test renders can never be removed either.
DROP POLICY IF EXISTS "homies writers remove unreferenced commercial" ON storage.objects;
CREATE POLICY "homies writers remove unreferenced commercial" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'homies-commercial'
    AND (SELECT public.is_app_writer())
    AND NOT EXISTS (SELECT 1 FROM public."SourceAsset" a WHERE a."storageBucket" = 'homies-commercial'
      AND (a."storageKey" = storage.objects.name OR a."previewKey" = storage.objects.name OR a."thumbKey" = storage.objects.name))
    AND NOT EXISTS (SELECT 1 FROM public."MaterialImage" m
      WHERE m."storageKey" = storage.objects.name OR m."previewKey" = storage.objects.name OR m."thumbKey" = storage.objects.name)
    AND NOT EXISTS (SELECT 1 FROM public."CommercialImagePackImage" c
      WHERE c."storageKey" = storage.objects.name OR c."previewKey" = storage.objects.name OR c."thumbKey" = storage.objects.name
         OR c."standardKey" = storage.objects.name)
    AND NOT EXISTS (SELECT 1 FROM public."CommercialPackTemplate" t WHERE t."testRenderKey" = storage.objects.name)
  );

-- Health: "v14Pt01"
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
    'v14Pt01', (SELECT COUNT(*) = 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'CommercialPackTemplate'),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates', 'homies-commercial')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
