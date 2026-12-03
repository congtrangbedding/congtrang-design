-- =============================================================================
-- Phase 05.1: Product background removal / perspective normalization of REFERENCE images (additive).
--
-- Deterministic image processing only (no generative AI): the founder confirms a product region (quad, rectangle,
-- ellipse, polygon or "already flat"), the server renders a normalized PNG (transparent outside the product) from the
-- untouched original. Originals are never overwritten; every region and output is an immutable history row.
-- The output is a normalized REFERENCE artwork, never an approved Master Artwork.
-- =============================================================================

-- AI region suggestions (existing vision providers). Immutable; cached by checksum + configuration.
CREATE TABLE "ReferenceRegionDetection" (
  "id"                 TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "referenceArtworkId" TEXT NOT NULL REFERENCES "ReferenceArtwork" ("id") ON DELETE RESTRICT,
  "sourceSha256"       TEXT NOT NULL CHECK ("sourceSha256" ~ '^[0-9a-f]{64}$'),
  "provider"           "AiProvider" NOT NULL,
  "model"              TEXT,
  "promptVersion"      TEXT NOT NULL,
  "configKey"          TEXT NOT NULL,
  "status"             TEXT NOT NULL CHECK ("status" IN ('COMPLETED', 'INCOMPLETE')),
  "incompleteReason"   TEXT,
  "result"             JSONB NOT NULL DEFAULT '{}',
  "rawRejected"        TEXT,
  "usageLogId"         TEXT REFERENCES "AiUsageLog" ("id") ON DELETE RESTRICT,
  "createdBy"          uuid DEFAULT auth.uid(),
  "createdAt"          timestamptz NOT NULL DEFAULT now(),
  CHECK ("status" = 'COMPLETED' OR "incompleteReason" IS NOT NULL)
);
CREATE INDEX "ReferenceRegionDetection_ref_idx" ON "ReferenceRegionDetection" ("referenceArtworkId", "createdAt");
CREATE INDEX "ReferenceRegionDetection_sha_idx" ON "ReferenceRegionDetection" ("sourceSha256", "configKey");

-- Confirmed regions and their rendered outputs.
CREATE TABLE "ReferenceNormalization" (
  "id"                 TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "referenceArtworkId" TEXT NOT NULL REFERENCES "ReferenceArtwork" ("id") ON DELETE RESTRICT,
  "sourceSha256"       TEXT NOT NULL CHECK ("sourceSha256" ~ '^[0-9a-f]{64}$'),
  "method"             TEXT NOT NULL CHECK ("method" IN ('PERSPECTIVE_QUAD', 'RECT_CROP', 'ELLIPSE_MASK', 'POLYGON_MASK', 'FLAT_COPY')),
  "region"             JSONB NOT NULL,
  "options"            JSONB NOT NULL DEFAULT '{}',
  "detectionId"        TEXT REFERENCES "ReferenceRegionDetection" ("id") ON DELETE RESTRICT,
  "status"             TEXT NOT NULL CHECK ("status" IN ('REGION_CONFIRMED', 'PROCESSED')),
  "storageKey"         TEXT,
  "previewKey"         TEXT,
  "thumbKey"           TEXT,
  "width"              INTEGER CHECK ("width" > 0),
  "height"             INTEGER CHECK ("height" > 0),
  "fileSizeBytes"      INTEGER CHECK ("fileSizeBytes" > 0),
  "sha256"             TEXT CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "palette"            JSONB,
  "processedAt"        timestamptz,
  "confirmedBy"        uuid DEFAULT auth.uid(),
  "createdAt"          timestamptz NOT NULL DEFAULT now(),
  CHECK ("status" = 'REGION_CONFIRMED' OR ("storageKey" IS NOT NULL AND "sha256" IS NOT NULL AND "width" IS NOT NULL))
);
CREATE INDEX "ReferenceNormalization_ref_idx" ON "ReferenceNormalization" ("referenceArtworkId", "createdAt");

ALTER TABLE "ReferenceArtwork"
  ADD COLUMN "normalizationId" TEXT REFERENCES "ReferenceNormalization" ("id") ON DELETE RESTRICT;

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_region_detection() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_sha text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Kết quả phát hiện vùng là bất biến.' USING ERRCODE = 'P0001';
  END IF;
  SELECT sha256 INTO v_sha FROM public."ReferenceArtwork" WHERE id = NEW."referenceArtworkId";
  IF v_sha IS DISTINCT FROM NEW."sourceSha256" THEN
    RAISE EXCEPTION 'Ảnh đã phân tích không khớp ảnh gốc của tham chiếu.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ReferenceRegionDetection_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ReferenceRegionDetection"
  FOR EACH ROW EXECUTE FUNCTION public.guard_region_detection();

-- Insert: always REGION_CONFIRMED, checksum of the reference original. Update: only REGION_CONFIRMED → PROCESSED,
-- setting the output fields once; region, method, options and authorship never change. No delete.
CREATE OR REPLACE FUNCTION public.guard_reference_normalization() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_sha text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Lịch sử chuẩn hóa ảnh không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'REGION_CONFIRMED' OR NEW."storageKey" IS NOT NULL THEN
      RAISE EXCEPTION 'Vùng chọn mới phải ở trạng thái REGION_CONFIRMED.' USING ERRCODE = 'P0001';
    END IF;
    SELECT sha256 INTO v_sha FROM public."ReferenceArtwork" WHERE id = NEW."referenceArtworkId";
    IF v_sha IS NULL OR v_sha <> NEW."sourceSha256" THEN
      RAISE EXCEPTION 'Tham chiếu chưa có ảnh gốc hoặc ảnh gốc không khớp.' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'REGION_CONFIRMED' OR NEW.status <> 'PROCESSED' THEN
    RAISE EXCEPTION 'Kết quả chuẩn hóa là bất biến. Hãy tạo vùng chọn mới.' USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'storageKey' - 'previewKey' - 'thumbKey' - 'width' - 'height' - 'fileSizeBytes' - 'sha256' - 'palette' - 'processedAt')
     <> (to_jsonb(OLD) - 'status' - 'storageKey' - 'previewKey' - 'thumbKey' - 'width' - 'height' - 'fileSizeBytes' - 'sha256' - 'palette' - 'processedAt') THEN
    RAISE EXCEPTION 'Vùng chọn đã xác nhận không được sửa.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ReferenceNormalization_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ReferenceNormalization"
  FOR EACH ROW EXECUTE FUNCTION public.guard_reference_normalization();

-- The displayed normalization must be a PROCESSED row of the same reference.
CREATE OR REPLACE FUNCTION public.guard_reference_normalization_pointer() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW."normalizationId" IS DISTINCT FROM OLD."normalizationId" AND NEW."normalizationId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."ReferenceNormalization" n
     WHERE n.id = NEW."normalizationId" AND n."referenceArtworkId" = NEW.id AND n.status = 'PROCESSED') THEN
    RAISE EXCEPTION 'Ảnh chuẩn hóa không hợp lệ cho tham chiếu này.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ReferenceArtwork_normalization_guard" BEFORE UPDATE OF "normalizationId" ON "ReferenceArtwork"
  FOR EACH ROW EXECUTE FUNCTION public.guard_reference_normalization_pointer();

REVOKE ALL ON FUNCTION public.guard_region_detection() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_reference_normalization() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_reference_normalization_pointer() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS: members read; writers (FOUNDER / EDITOR) insert; processing updates by writers (guarded); nobody deletes
-- ---------------------------------------------------------------------------
ALTER TABLE "ReferenceRegionDetection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReferenceNormalization" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON "ReferenceRegionDetection" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "ReferenceRegionDetection" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "members read" ON "ReferenceNormalization" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "ReferenceNormalization" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "confirmedBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "ReferenceNormalization" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
REVOKE ALL ON "ReferenceRegionDetection", "ReferenceNormalization" FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE ON "ReferenceRegionDetection" FROM authenticated;
REVOKE DELETE, TRUNCATE ON "ReferenceNormalization" FROM authenticated;
GRANT SELECT, INSERT ON "ReferenceRegionDetection" TO authenticated;
GRANT SELECT, INSERT, UPDATE ON "ReferenceNormalization" TO authenticated;

-- ---------------------------------------------------------------------------
-- Storage: normalized outputs and their previews are protected like originals once referenced.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "homies members remove unreferenced uploads" ON storage.objects;
CREATE POLICY "homies members remove unreferenced uploads" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id IN ('homies-references', 'homies-previews')
    AND (SELECT public.is_app_writer())
    AND NOT EXISTS (
      SELECT 1 FROM public."ReferenceArtwork" r
      WHERE r."storageKey" = storage.objects.name
         OR r."previewKey" = storage.objects.name
         OR r."thumbKey" = storage.objects.name
    )
    AND NOT EXISTS (
      SELECT 1 FROM public."ReferenceNormalization" n
      WHERE n."storageKey" = storage.objects.name
         OR n."previewKey" = storage.objects.name
         OR n."thumbKey" = storage.objects.name
    )
  );

-- ---------------------------------------------------------------------------
-- Write functions (SECURITY INVOKER)
-- ---------------------------------------------------------------------------
-- Records the rendered output of a confirmed region and makes it the displayed normalization (atomic).
CREATE OR REPLACE FUNCTION public.complete_reference_normalization(p_id text, p_output jsonb) RETURNS SETOF "ReferenceNormalization"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE n public."ReferenceNormalization";
BEGIN
  SELECT * INTO n FROM public."ReferenceNormalization" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy vùng chọn.' USING ERRCODE = 'P0001'; END IF;
  IF n.status <> 'REGION_CONFIRMED' THEN RAISE EXCEPTION 'Vùng chọn này đã được xử lý.' USING ERRCODE = 'P0001'; END IF;
  UPDATE public."ReferenceNormalization" SET
    status = 'PROCESSED',
    "storageKey" = p_output->>'storageKey', "previewKey" = p_output->>'previewKey', "thumbKey" = p_output->>'thumbKey',
    width = (p_output->>'width')::integer, height = (p_output->>'height')::integer,
    "fileSizeBytes" = (p_output->>'fileSizeBytes')::integer, sha256 = p_output->>'sha256',
    palette = p_output->'palette', "processedAt" = now()
  WHERE id = p_id;
  UPDATE public."ReferenceArtwork" SET "normalizationId" = p_id WHERE id = n."referenceArtworkId";
  RETURN QUERY SELECT * FROM public."ReferenceNormalization" WHERE id = p_id;
END $$;

-- Chooses which processed output is displayed (or none: show the original).
CREATE OR REPLACE FUNCTION public.set_reference_normalization(p_reference_id text, p_normalization_id text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public."ReferenceArtwork" SET "normalizationId" = p_normalization_id WHERE id = p_reference_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy tham chiếu.' USING ERRCODE = 'P0001'; END IF;
END $$;

REVOKE ALL ON FUNCTION public.complete_reference_normalization(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_reference_normalization(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_reference_normalization(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_reference_normalization(text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Health (adds Phase 05.1)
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
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
