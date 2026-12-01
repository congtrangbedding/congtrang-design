-- =============================================================================
-- V1.0.1: HOMIES Artwork DNA Analyzer (additive migration; preserves all existing data)
--
-- 1. ReferenceArtwork gains CONFIRMED DNA fields (secondary styles, main subject, decorative motifs, measured palette).
--    They are written only by apply_reference_dna() after an explicit field-by-field confirmation; existing rows keep
--    their values (new columns default to empty).
-- 2. ReferenceArtworkAnalysis: immutable analysis history (deterministic measurements + validated AI / manual DNA).
--    Only two changes are allowed after insert: linking an unlinked analysis to the reference with the same image
--    checksum, and appending a confirmation record.
-- 3. Founder scores, comments, expert rules, Golden classification / codes, validation statuses and originals are
--    never touched by this migration or by its functions.
-- =============================================================================

CREATE TABLE "ReferenceArtworkAnalysis" (
  "id"                 TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "referenceArtworkId" TEXT REFERENCES "ReferenceArtwork" ("id") ON DELETE RESTRICT,
  "sourceSha256"       TEXT NOT NULL CHECK ("sourceSha256" ~ '^[0-9a-f]{64}$'),
  "mode"               TEXT NOT NULL CHECK ("mode" IN ('MANUAL_IMPORT', 'AI_STANDARD', 'AI_CROSS_CHECK')),
  "provider"           "AiProvider" NOT NULL,
  "model"              TEXT,
  "promptVersion"      TEXT NOT NULL,
  "configKey"          TEXT NOT NULL,
  "crossCheckKey"      TEXT,
  "status"             TEXT NOT NULL CHECK ("status" IN ('COMPLETED', 'INCOMPLETE')),
  "incompleteReason"   TEXT,
  "technical"          JSONB NOT NULL DEFAULT '{}',
  "palette"            JSONB NOT NULL DEFAULT '[]',
  "result"             JSONB NOT NULL DEFAULT '{}',
  "rawRejected"        TEXT,
  "usageLogId"         TEXT REFERENCES "AiUsageLog" ("id") ON DELETE RESTRICT,
  "confirmations"      JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof("confirmations") = 'array'),
  "createdBy"          uuid DEFAULT auth.uid(),
  "createdAt"          timestamptz NOT NULL DEFAULT now(),
  CHECK ("status" = 'COMPLETED' OR "incompleteReason" IS NOT NULL)
);
CREATE INDEX "ReferenceArtworkAnalysis_ref_idx" ON "ReferenceArtworkAnalysis" ("referenceArtworkId", "createdAt");
CREATE INDEX "ReferenceArtworkAnalysis_sha_idx" ON "ReferenceArtworkAnalysis" ("sourceSha256", "configKey");

ALTER TABLE "ReferenceArtwork"
  ADD COLUMN "secondaryStyles"  TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN "mainSubject"      TEXT,
  ADD COLUMN "decorativeMotifs" TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN "colorPalette"     JSONB,
  ADD COLUMN "dnaAnalysisId"    TEXT REFERENCES "ReferenceArtworkAnalysis" ("id") ON DELETE RESTRICT,
  ADD COLUMN "dnaConfirmedAt"   timestamptz;

-- ---------------------------------------------------------------------------
-- Immutability guard
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_reference_analysis() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_old_len integer; v_ref_sha text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Lịch sử phân tích không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF jsonb_array_length(NEW."confirmations") <> 0 THEN
      RAISE EXCEPTION 'Phân tích mới chưa được xác nhận.' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    IF (to_jsonb(NEW) - 'referenceArtworkId' - 'confirmations') <> (to_jsonb(OLD) - 'referenceArtworkId' - 'confirmations') THEN
      RAISE EXCEPTION 'Kết quả phân tích là bất biến. Hãy chạy phân tích mới.' USING ERRCODE = 'P0001';
    END IF;
    IF OLD."referenceArtworkId" IS NOT NULL AND NEW."referenceArtworkId" IS DISTINCT FROM OLD."referenceArtworkId" THEN
      RAISE EXCEPTION 'Phân tích đã gắn với một tham chiếu khác.' USING ERRCODE = 'P0001';
    END IF;
    v_old_len := jsonb_array_length(OLD."confirmations");
    IF NEW."confirmations" <> OLD."confirmations" AND (
         jsonb_array_length(NEW."confirmations") <> v_old_len + 1
         OR COALESCE((SELECT jsonb_agg(e ORDER BY i) FROM jsonb_array_elements(NEW."confirmations") WITH ORDINALITY AS t(e, i) WHERE i <= v_old_len), '[]'::jsonb)
            <> OLD."confirmations") THEN
      RAISE EXCEPTION 'Chỉ được thêm xác nhận mới; lịch sử xác nhận không được sửa.' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF NEW."referenceArtworkId" IS NOT NULL THEN
    SELECT sha256 INTO v_ref_sha FROM public."ReferenceArtwork" WHERE id = NEW."referenceArtworkId";
    IF v_ref_sha IS DISTINCT FROM NEW."sourceSha256" THEN
      RAISE EXCEPTION 'Ảnh đã phân tích không khớp ảnh gốc của tham chiếu.' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ReferenceArtworkAnalysis_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ReferenceArtworkAnalysis"
  FOR EACH ROW EXECUTE FUNCTION public.guard_reference_analysis();
REVOKE ALL ON FUNCTION public.guard_reference_analysis() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS: members read; writers (FOUNDER / EDITOR) insert and confirm; nobody deletes
-- ---------------------------------------------------------------------------
ALTER TABLE "ReferenceArtworkAnalysis" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON "ReferenceArtworkAnalysis" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "ReferenceArtworkAnalysis" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "ReferenceArtworkAnalysis" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
REVOKE ALL ON "ReferenceArtworkAnalysis" FROM anon;
REVOKE DELETE, TRUNCATE ON "ReferenceArtworkAnalysis" FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON "ReferenceArtworkAnalysis" TO authenticated;

-- ---------------------------------------------------------------------------
-- Write functions (SECURITY INVOKER: RLS + triggers apply)
-- ---------------------------------------------------------------------------

-- Links analyses made before the reference was saved (same image checksum) to the new reference.
CREATE OR REPLACE FUNCTION public.link_reference_analyses(p_reference_id text) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_sha text; v_count integer;
BEGIN
  SELECT sha256 INTO v_sha FROM public."ReferenceArtwork" WHERE id = p_reference_id;
  IF v_sha IS NULL THEN RETURN 0; END IF;
  UPDATE public."ReferenceArtworkAnalysis" SET "referenceArtworkId" = p_reference_id
   WHERE "referenceArtworkId" IS NULL AND "sourceSha256" = v_sha;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

-- Applies founder-selected fields. Only descriptive / DNA fields can be written here; classification, Golden code,
-- validation statuses, evaluations, rules and image fields are never touched. Values were validated by the app (Zod)
-- and are checked again here.
CREATE OR REPLACE FUNCTION public.apply_reference_dna(
  p_id text, p_analysis_id text, p_fields text[], p_values jsonb
) RETURNS SETOF "ReferenceArtwork"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  r public."ReferenceArtwork"; a public."ReferenceArtworkAnalysis"; v_line_id text; f text;
  v_allowed text[] := ARRAY['title', 'productLineCode', 'style', 'secondaryStyles', 'tags', 'collection', 'notes',
                            'mainSubject', 'decorativeMotifs', 'colorPalette'];
BEGIN
  IF p_fields IS NULL OR cardinality(p_fields) = 0 THEN
    RAISE EXCEPTION 'Chưa chọn trường nào để áp dụng.' USING ERRCODE = 'P0001';
  END IF;
  FOREACH f IN ARRAY p_fields LOOP
    IF NOT f = ANY (v_allowed) THEN
      RAISE EXCEPTION 'Trường "%" không được áp dụng từ phân tích.', f USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  SELECT * INTO r FROM public."ReferenceArtwork" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy tham chiếu.' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO a FROM public."ReferenceArtworkAnalysis" WHERE id = p_analysis_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy kết quả phân tích.' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'COMPLETED' THEN RAISE EXCEPTION 'Phân tích chưa hoàn tất, không thể áp dụng.' USING ERRCODE = 'P0001'; END IF;
  IF r.sha256 IS DISTINCT FROM a."sourceSha256" THEN
    RAISE EXCEPTION 'Phân tích đã lỗi thời: ảnh gốc của tham chiếu khác ảnh đã phân tích.' USING ERRCODE = 'P0001';
  END IF;
  IF a."referenceArtworkId" IS NOT NULL AND a."referenceArtworkId" <> p_id THEN
    RAISE EXCEPTION 'Phân tích thuộc tham chiếu khác.' USING ERRCODE = 'P0001';
  END IF;
  IF 'title' = ANY (p_fields) AND COALESCE(btrim(p_values->>'title'), '') = '' THEN
    RAISE EXCEPTION 'Tên tham chiếu không được để trống.' USING ERRCODE = 'P0001';
  END IF;
  IF 'productLineCode' = ANY (p_fields) THEN
    SELECT id INTO v_line_id FROM public."ProductLine" WHERE code = p_values->>'productLineCode';
    IF v_line_id IS NULL THEN RAISE EXCEPTION 'Dòng sản phẩm không hợp lệ.' USING ERRCODE = 'P0001'; END IF;
  END IF;

  UPDATE public."ReferenceArtworkAnalysis" SET
    "referenceArtworkId" = p_id,
    "confirmations" = "confirmations" || jsonb_build_array(jsonb_build_object(
      'fields', to_jsonb(p_fields),
      'values', (SELECT COALESCE(jsonb_object_agg(k, v), '{}'::jsonb) FROM jsonb_each(p_values) AS e(k, v) WHERE k = ANY (p_fields)),
      'confirmedBy', auth.uid(), 'confirmedAt', now()))
  WHERE id = p_analysis_id;

  RETURN QUERY
  UPDATE public."ReferenceArtwork" SET
    "title"            = CASE WHEN 'title' = ANY (p_fields) THEN btrim(p_values->>'title') ELSE "title" END,
    "productLineId"    = CASE WHEN 'productLineCode' = ANY (p_fields) THEN v_line_id ELSE "productLineId" END,
    "style"            = CASE WHEN 'style' = ANY (p_fields) THEN NULLIF(btrim(p_values->>'style'), '') ELSE "style" END,
    "collection"       = CASE WHEN 'collection' = ANY (p_fields) THEN NULLIF(btrim(p_values->>'collection'), '') ELSE "collection" END,
    "notes"            = CASE WHEN 'notes' = ANY (p_fields) THEN NULLIF(btrim(p_values->>'notes'), '') ELSE "notes" END,
    "mainSubject"      = CASE WHEN 'mainSubject' = ANY (p_fields) THEN NULLIF(btrim(p_values->>'mainSubject'), '') ELSE "mainSubject" END,
    "tags"             = CASE WHEN 'tags' = ANY (p_fields) THEN ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_values->'tags', '[]'))) ELSE "tags" END,
    "secondaryStyles"  = CASE WHEN 'secondaryStyles' = ANY (p_fields) THEN ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_values->'secondaryStyles', '[]'))) ELSE "secondaryStyles" END,
    "decorativeMotifs" = CASE WHEN 'decorativeMotifs' = ANY (p_fields) THEN ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_values->'decorativeMotifs', '[]'))) ELSE "decorativeMotifs" END,
    "colorPalette"     = CASE WHEN 'colorPalette' = ANY (p_fields) THEN a."palette" ELSE "colorPalette" END,
    "dnaAnalysisId"    = p_analysis_id,
    "dnaConfirmedAt"   = now()
  WHERE id = p_id
  RETURNING *;
END $$;

REVOKE ALL ON FUNCTION public.link_reference_analyses(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_reference_dna(text, text, text[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_reference_analyses(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_reference_dna(text, text, text[], jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- Health (adds the DNA analyzer)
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
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
