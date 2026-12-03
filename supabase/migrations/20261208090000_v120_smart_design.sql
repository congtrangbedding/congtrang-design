-- HOMIES AI Design Studio — LEAN PREMIUM V1.2 (Phase 05.2 — Smart Design Experience)
--
-- ADDITIVE ONLY. No existing row is rewritten: references, originals, normalizations, DNA analyses, Smart Scores,
-- founder evaluations, Golden codes, projects, briefs, plans and cost history keep their values.
--
-- A. Image normalization: product shape, image type, detection source/confidence, review status, QC report and a
--    derived variant label on ReferenceNormalization; MANUAL_UPLOAD (a flat reference supplied by the user, e.g. for an
--    occluded product) joins the allowed methods. The user-confirmed image profile lives on ReferenceArtwork.
-- B. Smart Creative Brief: CreativeOption catalog (13 categories, relations, aliases, sources prepared for later
--    evidence phases), CreativeAutoBrief history (optional AI request), DesignProject.briefMode / briefSelections
--    (structured snapshot: names are copied, so catalog edits never change an existing project), per-artwork size
--    overrides honoured when a brief creates its artwork plans.

-- ---------------------------------------------------------------------------
-- A. Image normalization
-- ---------------------------------------------------------------------------
ALTER TABLE "ReferenceNormalization" DROP CONSTRAINT "ReferenceNormalization_method_check";
ALTER TABLE "ReferenceNormalization" ADD CONSTRAINT "ReferenceNormalization_method_check"
  CHECK ("method" IN ('PERSPECTIVE_QUAD', 'RECT_CROP', 'ELLIPSE_MASK', 'POLYGON_MASK', 'FLAT_COPY', 'MANUAL_UPLOAD'));

ALTER TABLE "ReferenceNormalization"
  ADD COLUMN "variant" TEXT GENERATED ALWAYS AS (CASE "method"
      WHEN 'FLAT_COPY' THEN 'ORIGINAL_FLAT' WHEN 'RECT_CROP' THEN 'CROP_ONLY' WHEN 'PERSPECTIVE_QUAD' THEN 'PERSPECTIVE_CORRECTED'
      WHEN 'MANUAL_UPLOAD' THEN 'MANUAL_UPLOAD' ELSE 'MASK_EXTRACTED' END) STORED,
  ADD COLUMN "productShape"        TEXT CHECK ("productShape" IN ('RECTANGLE', 'SQUARE', 'ROUND', 'OVAL', 'IRREGULAR', 'UNKNOWN')),
  ADD COLUMN "imageType"           TEXT CHECK ("imageType" IN ('FLAT_ARTWORK', 'COMMERCIAL_PHOTO', 'PRODUCT_MOCKUP', 'UNKNOWN')),
  ADD COLUMN "detectionSource"     TEXT CHECK ("detectionSource" IN ('USER', 'LOCAL', 'AI', 'REGION_HISTORY')),
  ADD COLUMN "detectionConfidence" NUMERIC(4, 3) CHECK ("detectionConfidence" BETWEEN 0 AND 1),
  ADD COLUMN "incomplete"          BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "reviewStatus"        TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK ("reviewStatus" IN ('CONFIRMED', 'NEEDS_REVIEW')),
  ADD COLUMN "qcReport"            JSONB CHECK ("qcReport" IS NULL OR jsonb_typeof("qcReport") = 'object');

-- Processing may now also record the QC report and the resulting review status (once, with the output).
CREATE OR REPLACE FUNCTION public.guard_reference_normalization() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_sha text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Lịch sử chuẩn hóa ảnh không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'REGION_CONFIRMED' OR NEW."storageKey" IS NOT NULL OR NEW."qcReport" IS NOT NULL THEN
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
  -- "variant" is a generated column (NULL in NEW inside a BEFORE trigger); it derives from "method", compared here.
  IF (to_jsonb(NEW) - 'status' - 'storageKey' - 'previewKey' - 'thumbKey' - 'width' - 'height' - 'fileSizeBytes' - 'sha256' - 'palette' - 'processedAt' - 'qcReport' - 'reviewStatus' - 'variant')
     <> (to_jsonb(OLD) - 'status' - 'storageKey' - 'previewKey' - 'thumbKey' - 'width' - 'height' - 'fileSizeBytes' - 'sha256' - 'palette' - 'processedAt' - 'qcReport' - 'reviewStatus' - 'variant') THEN
    RAISE EXCEPTION 'Vùng chọn đã xác nhận không được sửa.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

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
    palette = p_output->'palette', "processedAt" = now(),
    "qcReport" = CASE WHEN jsonb_typeof(p_output->'qcReport') = 'object' THEN p_output->'qcReport' ELSE NULL END,
    "reviewStatus" = CASE WHEN p_output->>'reviewStatus' = 'NEEDS_REVIEW' THEN 'NEEDS_REVIEW' ELSE n."reviewStatus" END
  WHERE id = p_id;
  UPDATE public."ReferenceArtwork" SET "normalizationId" = p_id WHERE id = n."referenceArtworkId";
  RETURN QUERY SELECT * FROM public."ReferenceNormalization" WHERE id = p_id;
END $$;

-- User-confirmed image profile of a reference (never inferred from the photo frame).
ALTER TABLE "ReferenceArtwork"
  ADD COLUMN "imageType"          TEXT CHECK ("imageType" IN ('FLAT_ARTWORK', 'COMMERCIAL_PHOTO', 'PRODUCT_MOCKUP', 'UNKNOWN')),
  ADD COLUMN "productShape"       TEXT CHECK ("productShape" IN ('RECTANGLE', 'SQUARE', 'ROUND', 'OVAL', 'IRREGULAR', 'UNKNOWN')),
  ADD COLUMN "profileSource"      TEXT CHECK ("profileSource" IN ('USER', 'LOCAL', 'AI')),
  ADD COLUMN "profileConfidence"  NUMERIC(4, 3) CHECK ("profileConfidence" BETWEEN 0 AND 1),
  ADD COLUMN "profileConfirmedAt" timestamptz;

CREATE OR REPLACE FUNCTION public.set_reference_image_profile(p_reference_id text, p_image_type text, p_product_shape text, p_source text, p_confidence numeric)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT (SELECT public.is_app_writer()) THEN RAISE EXCEPTION 'Tài khoản chỉ xem không cập nhật tham chiếu.' USING ERRCODE = 'P0001'; END IF;
  UPDATE public."ReferenceArtwork" SET "imageType" = p_image_type, "productShape" = p_product_shape, "profileSource" = p_source,
    "profileConfidence" = p_confidence, "profileConfirmedAt" = CASE WHEN p_source = 'USER' THEN now() ELSE "profileConfirmedAt" END
  WHERE id = p_reference_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy tham chiếu.' USING ERRCODE = 'P0001'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_reference_image_profile(text, text, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_reference_image_profile(text, text, text, text, numeric) TO authenticated;

-- ---------------------------------------------------------------------------
-- B. Smart Creative Brief catalog
-- ---------------------------------------------------------------------------
CREATE TABLE "CreativeOption" (
  "id"                 TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "category"           TEXT NOT NULL CHECK ("category" IN ('DESIGN_THEME', 'TARGET_CUSTOMER', 'DESIGN_STYLE', 'COLOR_PALETTE', 'CHARACTER',
                         'DECORATIVE_MOTIF', 'ARTWORK_MESSAGE', 'PRODUCT_SHAPE', 'PRODUCT_SIZE', 'PERSONALIZATION', 'EMOTIONAL_DIRECTION',
                         'PRODUCT_POSITIONING', 'DESIGN_OBJECTIVE')),
  "key"                TEXT NOT NULL CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("key") <= 120),
  "nameVi"             TEXT NOT NULL CHECK (length(btrim("nameVi")) BETWEEN 1 AND 160),
  "description"        TEXT NOT NULL DEFAULT '' CHECK (length("description") <= 500),
  "productLines"       TEXT[] NOT NULL DEFAULT '{}',
  "relatedThemes"      TEXT[] NOT NULL DEFAULT '{}',
  "relatedStyles"      TEXT[] NOT NULL DEFAULT '{}',
  "tags"               TEXT[] NOT NULL DEFAULT '{}',
  "aliases"            TEXT[] NOT NULL DEFAULT '{}',
  "attributes"         JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof("attributes") = 'object'),
  "source"             TEXT NOT NULL DEFAULT 'SYSTEM' CHECK ("source" IN ('SYSTEM', 'USER', 'APPROVED_REFERENCE', 'TREND_EVIDENCE', 'SALES_EVIDENCE')),
  "status"             TEXT NOT NULL DEFAULT 'ACTIVE' CHECK ("status" IN ('ACTIVE', 'PENDING_REVIEW', 'ARCHIVED', 'REJECTED')),
  "sortOrder"          INTEGER NOT NULL DEFAULT 0,
  "referenceArtworkId" TEXT REFERENCES "ReferenceArtwork" ("id") ON DELETE RESTRICT,
  "sourceUrl"          TEXT CHECK ("sourceUrl" IS NULL OR "sourceUrl" ~ '^https?://'),
  "confidence"         NUMERIC(4, 3) CHECK ("confidence" BETWEEN 0 AND 1),
  "createdBy"          uuid DEFAULT auth.uid(),
  "createdAt"          timestamptz NOT NULL DEFAULT now(),
  "updatedAt"          timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("category", "key"),
  -- Evidence-based sources (Phase 06 / 08) must point to their evidence; nothing fictional is stored.
  CHECK ("source" NOT IN ('TREND_EVIDENCE', 'SALES_EVIDENCE') OR "sourceUrl" IS NOT NULL)
);
CREATE INDEX "CreativeOption_cat_idx" ON "CreativeOption" ("category", "status", "sortOrder");
CREATE TRIGGER "CreativeOption_set_updated_at" BEFORE UPDATE ON "CreativeOption" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE "CreativeOption" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON "CreativeOption" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CreativeOption" FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "writers update" ON "CreativeOption" FOR UPDATE TO authenticated USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
REVOKE ALL ON "CreativeOption" FROM anon;
REVOKE DELETE, TRUNCATE ON "CreativeOption" FROM authenticated;  -- archive instead: snapshots may reference options
GRANT SELECT, INSERT, UPDATE ON "CreativeOption" TO authenticated;

-- Optional AI Auto Brief: immutable history (also the cache: same input + configuration → reuse).
CREATE TABLE "CreativeAutoBrief" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "provider"         "AiProvider" NOT NULL,
  "model"            TEXT,
  "promptVersion"    TEXT NOT NULL,
  "configKey"        TEXT NOT NULL,
  "inputHash"        TEXT NOT NULL CHECK ("inputHash" ~ '^[0-9a-f]{64}$'),
  "input"            JSONB NOT NULL,
  "status"           TEXT NOT NULL CHECK ("status" IN ('COMPLETED', 'INCOMPLETE')),
  "incompleteReason" TEXT,
  "result"           JSONB NOT NULL DEFAULT '{}',
  "rawRejected"      TEXT,
  "usageLogId"       TEXT REFERENCES "AiUsageLog" ("id") ON DELETE RESTRICT,
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  CHECK ("status" = 'COMPLETED' OR "incompleteReason" IS NOT NULL)
);
CREATE INDEX "CreativeAutoBrief_cache_idx" ON "CreativeAutoBrief" ("inputHash", "configKey", "status");
CREATE OR REPLACE FUNCTION public.guard_creative_auto_brief() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'Lịch sử AI đề xuất yêu cầu là bất biến.' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER "CreativeAutoBrief_guard" BEFORE UPDATE OR DELETE ON "CreativeAutoBrief" FOR EACH ROW EXECUTE FUNCTION public.guard_creative_auto_brief();
REVOKE ALL ON FUNCTION public.guard_creative_auto_brief() FROM PUBLIC, anon, authenticated;
ALTER TABLE "CreativeAutoBrief" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read" ON "CreativeAutoBrief" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "CreativeAutoBrief" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
REVOKE ALL ON "CreativeAutoBrief" FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE ON "CreativeAutoBrief" FROM authenticated;
GRANT SELECT, INSERT ON "CreativeAutoBrief" TO authenticated;

-- Structured brief snapshot on the project (existing manual projects keep NULL / 'MANUAL').
ALTER TABLE "DesignProject"
  ADD COLUMN "briefMode"       TEXT NOT NULL DEFAULT 'MANUAL' CHECK ("briefMode" IN ('GUIDED', 'AI_AUTO', 'MANUAL')),
  ADD COLUMN "briefSelections" JSONB CHECK ("briefSelections" IS NULL OR jsonb_typeof("briefSelections") = 'object');

-- Per-artwork size / shape of a combo (briefSelections.artworks[i]) when the brief creates its plans; otherwise the
-- project values exactly as before.
CREATE OR REPLACE FUNCTION public.save_brief_version(
  p_project_id text,
  p_concept_id text,
  p_source text,
  p_run_id text,
  p_content jsonb,
  p_artworks jsonb,
  p_change_note text
) RETURNS SETOF "DesignBrief"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_project public."DesignProject"; v_current public."DesignBrief"; v_brief public."DesignBrief";
  v_item jsonb; v_pos integer := 0; v_art jsonb; v_w numeric; v_h numeric; v_ratio text; v_shape text;
BEGIN
  SELECT * INTO v_project FROM public."DesignProject" WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy dự án.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_artworks) <> 'array' OR jsonb_array_length(p_artworks) <> v_project."artworkCount" THEN
    RAISE EXCEPTION 'Số artwork trong brief (%) khác số artwork yêu cầu (%).',
      COALESCE(jsonb_array_length(p_artworks), 0), v_project."artworkCount" USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_current FROM public."DesignBrief" WHERE "projectId" = p_project_id AND "isCurrent" FOR UPDATE;
  IF FOUND THEN
    UPDATE public."DesignBrief" SET "isCurrent" = false WHERE id = v_current.id;
  END IF;
  INSERT INTO public."DesignBrief" ("projectId", "conceptId", "version", "isCurrent", "status", "source", "runId", "content", "changeNote")
  VALUES (p_project_id, p_concept_id, COALESCE(v_current.version, 0) + 1, true, 'DRAFT', p_source, p_run_id, p_content, p_change_note)
  RETURNING * INTO v_brief;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_artworks) LOOP
    v_pos := v_pos + 1;
    v_art := v_project."briefSelections"->'artworks'->(v_pos - 1);
    v_w := v_project."widthCm"; v_h := v_project."heightCm"; v_ratio := v_project."aspectRatio"; v_shape := v_project.shape::text;
    IF jsonb_typeof(v_art) = 'object' AND (v_art->>'widthCm') ~ '^[0-9]+(\.[0-9]+)?$' AND (v_art->>'heightCm') ~ '^[0-9]+(\.[0-9]+)?$'
       AND (v_art->>'widthCm')::numeric > 0 AND (v_art->>'heightCm')::numeric > 0 THEN
      v_w := (v_art->>'widthCm')::numeric; v_h := (v_art->>'heightCm')::numeric;
      v_ratio := COALESCE(NULLIF(v_art->>'aspectRatio', ''), v_ratio);
      IF v_art->>'shape' IN ('RECTANGLE', 'SQUARE', 'ROUND', 'OVAL', 'CUSTOM') THEN v_shape := v_art->>'shape'; END IF;
    END IF;
    -- Exact text always comes from the project, never from AI output.
    INSERT INTO public."ArtworkPlan" ("projectId", "briefId", "position", "designCode", "exactText", "plan",
                                      "widthCm", "heightCm", "aspectRatio", "shape")
    VALUES (p_project_id, v_brief.id, v_pos, v_project.code || '-A' || lpad(v_pos::text, 2, '0'),
            v_project."exactTexts"[v_pos], v_item, v_w, v_h, v_ratio, v_shape::public."ArtworkShape");
  END LOOP;
  UPDATE public."DesignProject" SET status = 'BRIEF_DRAFT' WHERE id = p_project_id;
  RETURN NEXT v_brief;
END $$;

-- Initial editable catalog (SYSTEM). Creative options only: not verified market trends, not production SKUs.
INSERT INTO "CreativeOption" ("category","key","nameVi","description","productLines","relatedThemes","relatedStyles","tags","attributes","sortOrder") VALUES
('DESIGN_THEME','nha-minh-binh-yen','Nhà mình bình yên','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,0),
('DESIGN_THEME','to-am-yeu-thuong','Tổ ấm yêu thương','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,1),
('DESIGN_THEME','nha-minh-co-ten','Nhà mình có tên','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,2),
('DESIGN_THEME','bep-nha-minh','Bếp nhà mình','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,3),
('DESIGN_THEME','thien-nhien-trong-nha','Thiên nhiên trong nhà','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,4),
('DESIGN_THEME','gia-dinh-hanh-phuc','Gia đình hạnh phúc','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,5),
('DESIGN_THEME','the-gioi-dong-vat','Thế giới động vật','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,0),
('DESIGN_THEME','vuong-quoc-co-tich','Vương quốc cổ tích','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,1),
('DESIGN_THEME','vu-tru-ky-thu','Vũ trụ kỳ thú','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,2),
('DESIGN_THEME','khung-long-nho','Khủng long nhỏ','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,3),
('DESIGN_THEME','cong-chua-nho','Công chúa nhỏ','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,4),
('DESIGN_THEME','khu-vui-choi-ca-nhan-hoa','Khu vui chơi cá nhân hóa','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,5),
('DESIGN_THEME','japandi-living','Japandi Living','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,0),
('DESIGN_THEME','modern-botanical','Modern Botanical','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,1),
('DESIGN_THEME','scandinavian-home','Scandinavian Home','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,2),
('DESIGN_THEME','contemporary-geometry','Contemporary Geometry','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,3),
('DESIGN_THEME','signature-kitchen','Signature Kitchen','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,4),
('DESIGN_THEME','khong-gian-song-toi-gian','Không gian sống tối giản','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,5),
('DESIGN_THEME','tet-viet-nam','Tết Việt Nam','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,0),
('DESIGN_THEME','giang-sinh','Giáng sinh','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,1),
('DESIGN_THEME','halloween','Halloween','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,2),
('DESIGN_THEME','trung-thu','Trung thu','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,3),
('DESIGN_THEME','valentine','Valentine','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,4),
('DESIGN_THEME','chu-de-mua-xuan','Chủ đề mùa xuân','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,5),
('DESIGN_THEME','chu-de-mua-he','Chủ đề mùa hè','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,6),
('DESIGN_THEME','chu-de-mua-thu','Chủ đề mùa thu','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,7),
('DESIGN_THEME','chu-de-mua-dong','Chủ đề mùa đông','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],ARRAY['seasonal']::text[],'{"seasonal": true}'::jsonb,8),
('DESIGN_THEME','qua-tan-gia','Quà tân gia','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,0),
('DESIGN_THEME','qua-sinh-nhat','Quà sinh nhật','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,1),
('DESIGN_THEME','qua-cuoi','Quà cưới','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,2),
('DESIGN_THEME','qua-ky-niem','Quà kỷ niệm','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,3),
('DESIGN_THEME','qua-ca-nhan-hoa','Quà cá nhân hóa','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,4),
('DESIGN_THEME','oriental-art-deco','Oriental Art Deco','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,0),
('DESIGN_THEME','modern-luxury','Modern Luxury','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,1),
('DESIGN_THEME','vietnamese-heritage','Vietnamese Heritage','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,2),
('DESIGN_THEME','premium-botanical','Premium Botanical','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,3),
('DESIGN_THEME','contemporary-art','Contemporary Art','Chủ đề khởi tạo (lựa chọn sáng tạo, không phải xu hướng đã xác minh).',ARRAY['SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"seasonal": false}'::jsonb,4),
('TARGET_CUSTOMER','gia-dinh-tre','Gia đình trẻ','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['FAMILY','KIDS','SEASONAL','GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,0),
('TARGET_CUSTOMER','gia-dinh-nhieu-the-he','Gia đình nhiều thế hệ','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['FAMILY','SEASONAL']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,1),
('TARGET_CUSTOMER','phu-huynh-co-con-nho','Phụ huynh có con nhỏ','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['KIDS','FAMILY','SEASONAL']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,2),
('TARGET_CUSTOMER','nguoi-yeu-thich-trang-tri-nha','Người yêu thích trang trí nhà','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['LIVING_SET','SEASONAL','SIGNATURE','FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,3),
('TARGET_CUSTOMER','nguoi-tre-song-doc-lap','Người trẻ sống độc lập','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['LIVING_SET','GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,4),
('TARGET_CUSTOMER','nguoi-mua-qua-tang','Người mua quà tặng','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['GIFT','SEASONAL']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,5),
('TARGET_CUSTOMER','khach-hang-cao-cap','Khách hàng cao cấp','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['SIGNATURE','LIVING_SET']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,6),
('TARGET_CUSTOMER','khach-thich-thiet-ke-de-thuong','Khách thích thiết kế dễ thương','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['KIDS','SEASONAL','GIFT']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,7),
('TARGET_CUSTOMER','khach-thich-noi-that-toi-gian','Khách thích nội thất tối giản','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['LIVING_SET','SIGNATURE']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,8),
('TARGET_CUSTOMER','khach-yeu-thich-van-hoa-viet-nam','Khách yêu thích văn hóa Việt Nam','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['SEASONAL','SIGNATURE','FAMILY']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,9),
('TARGET_CUSTOMER','khach-trang-tri-nha-theo-mua-vu','Khách trang trí nhà theo mùa vụ','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['SEASONAL']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,10),
('TARGET_CUSTOMER','khach-thich-san-pham-ca-nhan-hoa','Khách thích sản phẩm cá nhân hóa','Phân khúc gợi ý (giả thuyết, chưa có dữ liệu thị trường).',ARRAY['FAMILY','GIFT','KIDS']::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,11),
('DESIGN_STYLE','christmas-classic','Christmas Classic','Giáng sinh truyền thống đỏ – xanh – vàng.',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#B3121B", "#1E5631", "#D4AF37", "#FFF8E7"]}'::jsonb,0),
('DESIGN_STYLE','kawaii-christmas','Kawaii Christmas','Nhân vật tròn trịa dễ thương, nét mềm.',ARRAY['SEASONAL','KIDS']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F28B82", "#A8D5BA", "#FFF4E6", "#E53935"]}'::jsonb,1),
('DESIGN_STYLE','scandinavian-christmas','Scandinavian Christmas','Tối giản Bắc Âu, nhiều khoảng trắng, đỏ trầm.',ARRAY['SEASONAL','LIVING_SET']::text[],ARRAY['giang-sinh','scandinavian-home']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFFFFF", "#8B1E2D", "#2F4F4F", "#D9CBB0"]}'::jsonb,2),
('DESIGN_STYLE','festive-signature','Festive Signature','Sang trọng lễ hội, chi tiết tinh xảo.',ARRAY['SEASONAL','SIGNATURE']::text[],ARRAY['giang-sinh','tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#7A0C12", "#C9A227", "#1B1B1B", "#F5E6C8"]}'::jsonb,3),
('DESIGN_STYLE','vintage-christmas','Vintage Christmas','Giáng sinh hoài cổ, màu ngả cũ.',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#9E2A2B", "#335C3E", "#E0C9A6", "#5E3B2E"]}'::jsonb,4),
('DESIGN_STYLE','modern-illustration','Modern Illustration','Minh hoạ hiện đại, mảng phẳng, đường nét rõ.',ARRAY['SEASONAL','KIDS','FAMILY','GIFT']::text[],ARRAY['giang-sinh','halloween','trung-thu','tet-viet-nam','the-gioi-dong-vat']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#264653", "#2A9D8F", "#E9C46A", "#E76F51"]}'::jsonb,5),
('DESIGN_STYLE','tet-truyen-thong','Tết truyền thống','Đỏ – vàng, hoạ tiết dân gian, câu chúc Tết.',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#C1121F", "#FFC300", "#FFF1D0", "#7A0C12"]}'::jsonb,6),
('DESIGN_STYLE','tet-hien-dai-toi-gian','Tết hiện đại tối giản','Tết nhẹ nhàng, ít chi tiết, pastel ấm.',ARRAY['SEASONAL','LIVING_SET']::text[],ARRAY['tet-viet-nam','chu-de-mua-xuan']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F4A6A6", "#FFE5B4", "#FFFFFF", "#C08552"]}'::jsonb,7),
('DESIGN_STYLE','kawaii','Kawaii','Dễ thương, nhân vật tròn, biểu cảm vui.',ARRAY['KIDS','SEASONAL','GIFT']::text[],ARRAY['the-gioi-dong-vat','khung-long-nho','cong-chua-nho','tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFD6E0", "#C1E1C1", "#FFF5BA", "#A0C4FF"]}'::jsonb,8),
('DESIGN_STYLE','co-tich-pastel','Cổ tích pastel','Thế giới cổ tích màu pastel mềm.',ARRAY['KIDS']::text[],ARRAY['vuong-quoc-co-tich','cong-chua-nho']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#E7C6FF", "#FFC6FF", "#BDE0FE", "#FFFFFC"]}'::jsonb,9),
('DESIGN_STYLE','vu-tru-phang','Vũ trụ phẳng','Hành tinh, tên lửa, màu đêm tương phản.',ARRAY['KIDS']::text[],ARRAY['vu-tru-ky-thu']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#14213D", "#FCA311", "#E5E5E5", "#6A4C93"]}'::jsonb,10),
('DESIGN_STYLE','japandi','Japandi','Nhật – Bắc Âu: mộc, trung tính, tối giản.',ARRAY['LIVING_SET','SIGNATURE']::text[],ARRAY['japandi-living','khong-gian-song-toi-gian']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#E8E1D9", "#A79E8B", "#5F6F52", "#2F2F2F"]}'::jsonb,11),
('DESIGN_STYLE','botanical-hien-dai','Botanical hiện đại','Lá cây khổ lớn, xanh trầm.',ARRAY['LIVING_SET','SIGNATURE','FAMILY']::text[],ARRAY['modern-botanical','premium-botanical','thien-nhien-trong-nha']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#2D6A4F", "#95D5B2", "#F1FAEE", "#1B4332"]}'::jsonb,12),
('DESIGN_STYLE','hinh-hoc-duong-dai','Hình học đương đại','Mảng hình học, cân bằng âm – dương.',ARRAY['LIVING_SET','SIGNATURE']::text[],ARRAY['contemporary-geometry','contemporary-art']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#003049", "#D62828", "#F77F00", "#EAE2B7"]}'::jsonb,13),
('DESIGN_STYLE','art-deco-phuong-dong','Art Deco phương Đông','Đường nét Art Deco kết hợp hoạ tiết Á Đông.',ARRAY['SIGNATURE']::text[],ARRAY['oriental-art-deco']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#0B3D2E", "#C9A227", "#1A1A1A", "#F4EBD0"]}'::jsonb,14),
('DESIGN_STYLE','di-san-viet','Di sản Việt','Hoạ tiết truyền thống Việt Nam, đường nét chọn lọc.',ARRAY['SIGNATURE','SEASONAL','FAMILY']::text[],ARRAY['vietnamese-heritage','tet-viet-nam','trung-thu']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#8C1C13", "#E4B363", "#2E4057", "#F6E8D6"]}'::jsonb,15),
('DESIGN_STYLE','am-ap-gia-dinh','Ấm áp gia đình','Gam ấm, chữ thân thiện, cảm giác tổ ấm.',ARRAY['FAMILY','GIFT']::text[],ARRAY['nha-minh-binh-yen','to-am-yeu-thuong','nha-minh-co-ten','gia-dinh-hanh-phuc','qua-tan-gia']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#E07A5F", "#F2CC8F", "#81B29A", "#F4F1DE"]}'::jsonb,16),
('DESIGN_STYLE','halloween-de-thuong','Halloween dễ thương','Bí ngô, ma nhỏ dễ thương, cam – tím.',ARRAY['SEASONAL','KIDS']::text[],ARRAY['halloween']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FF7518", "#4B0082", "#1C1C1C", "#F5F5DC"]}'::jsonb,17),
('COLOR_PALETTE','classic-christmas','Classic Christmas','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#B3121B", "#1E5631", "#D4AF37", "#FFFFFF"]}'::jsonb,0),
('COLOR_PALETTE','luxury-red-and-gold','Luxury Red and Gold','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['SEASONAL','SIGNATURE']::text[],ARRAY['giang-sinh','tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#7A0C12", "#C9A227", "#1B1B1B", "#F5E6C8"]}'::jsonb,1),
('COLOR_PALETTE','winter-blue','Winter Blue','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['SEASONAL','LIVING_SET']::text[],ARRAY['giang-sinh','chu-de-mua-dong']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#1D3557", "#A8DADC", "#F1FAEE", "#457B9D"]}'::jsonb,2),
('COLOR_PALETTE','pastel-christmas','Pastel Christmas','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['SEASONAL','KIDS']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#F7CAD0", "#CDE8D5", "#FFF1E6", "#E5989B"]}'::jsonb,3),
('COLOR_PALETTE','do-vang-tet','Đỏ vàng Tết','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#C1121F", "#FFC300", "#FFF1D0", "#7A0C12"]}'::jsonb,4),
('COLOR_PALETTE','xuan-pastel','Xuân pastel','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['SEASONAL','FAMILY']::text[],ARRAY['tet-viet-nam','chu-de-mua-xuan']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FADADD", "#FFE5B4", "#D8F3DC", "#FFFFFF"]}'::jsonb,5),
('COLOR_PALETTE','trung-thu-den-long','Trung thu đèn lồng','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['SEASONAL']::text[],ARRAY['trung-thu']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#D00000", "#FFBA08", "#03071E", "#F48C06"]}'::jsonb,6),
('COLOR_PALETTE','moc-trung-tinh','Mộc trung tính','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['LIVING_SET','SIGNATURE']::text[],ARRAY['japandi-living','khong-gian-song-toi-gian','scandinavian-home']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#E8E1D9", "#C9B79C", "#7D6E57", "#2F2F2F"]}'::jsonb,7),
('COLOR_PALETTE','xanh-botanical','Xanh botanical','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['LIVING_SET','SIGNATURE','FAMILY']::text[],ARRAY['modern-botanical','premium-botanical','thien-nhien-trong-nha']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#1B4332", "#2D6A4F", "#95D5B2", "#F1FAEE"]}'::jsonb,8),
('COLOR_PALETTE','keo-ngot-tre-em','Kẹo ngọt trẻ em','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['KIDS','GIFT']::text[],ARRAY['the-gioi-dong-vat','khu-vui-choi-ca-nhan-hoa','qua-sinh-nhat']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#FFADAD", "#FFD6A5", "#CAFFBF", "#9BF6FF", "#BDB2FF"]}'::jsonb,9),
('COLOR_PALETTE','am-ap-to-am','Ấm áp tổ ấm','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['FAMILY','GIFT']::text[],ARRAY['to-am-yeu-thuong','nha-minh-binh-yen','qua-tan-gia']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#E07A5F", "#F2CC8F", "#81B29A", "#F4F1DE"]}'::jsonb,10),
('COLOR_PALETTE','den-vang-sang-trong','Đen vàng sang trọng','Bảng màu gợi ý (HEX chỉnh sửa được).',ARRAY['SIGNATURE']::text[],ARRAY['modern-luxury','oriental-art-deco']::text[],'{}'::text[],'{}'::text[],'{"hex": ["#111111", "#C9A227", "#F4EBD0", "#5C4033"]}'::jsonb,11),
('CHARACTER','ong-gia-noel','Ông già Noel','',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,0),
('CHARACTER','tuan-loc','Tuần lộc','',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,1),
('CHARACTER','nguoi-tuyet','Người tuyết','',ARRAY['SEASONAL']::text[],ARRAY['giang-sinh','chu-de-mua-dong']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,2),
('CHARACTER','gau-giang-sinh','Gấu Giáng sinh','',ARRAY['SEASONAL','KIDS']::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,3),
('CHARACTER','linh-vat-con-giap','Linh vật con giáp','',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,4),
('CHARACTER','ong-do','Ông Đồ','',ARRAY['SEASONAL']::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,5),
('CHARACTER','chu-cuoi-chi-hang','Chú Cuội – chị Hằng','',ARRAY['SEASONAL']::text[],ARRAY['trung-thu']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,6),
('CHARACTER','tho-ngoc','Thỏ ngọc','',ARRAY['SEASONAL','KIDS']::text[],ARRAY['trung-thu']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,7),
('CHARACTER','bi-ngo-de-thuong','Bí ngô dễ thương','',ARRAY['SEASONAL','KIDS']::text[],ARRAY['halloween']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,8),
('CHARACTER','khung-long-con','Khủng long con','',ARRAY['KIDS']::text[],ARRAY['khung-long-nho']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,9),
('CHARACTER','cong-chua','Công chúa','',ARRAY['KIDS']::text[],ARRAY['cong-chua-nho','vuong-quoc-co-tich']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,10),
('CHARACTER','phi-hanh-gia-nhi','Phi hành gia nhí','',ARRAY['KIDS']::text[],ARRAY['vu-tru-ky-thu']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,11),
('CHARACTER','thu-rung-de-thuong','Thú rừng dễ thương','',ARRAY['KIDS']::text[],ARRAY['the-gioi-dong-vat']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,12),
('CHARACTER','cun-va-meo','Cún và mèo','',ARRAY['FAMILY','KIDS']::text[],ARRAY['gia-dinh-hanh-phuc','the-gioi-dong-vat']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,13),
('DECORATIVE_MOTIF','cay-thong','Cây thông','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,0),
('DECORATIVE_MOTIF','bong-tuyet','Bông tuyết','','{}'::text[],ARRAY['giang-sinh','chu-de-mua-dong']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,1),
('DECORATIVE_MOTIF','chuong-vang','Chuông vàng','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,2),
('DECORATIVE_MOTIF','keo-gay','Kẹo gậy','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,3),
('DECORATIVE_MOTIF','hop-qua','Hộp quà','','{}'::text[],ARRAY['giang-sinh','qua-sinh-nhat']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,4),
('DECORATIVE_MOTIF','hoa-tiet-caro','Họa tiết caro','','{}'::text[],ARRAY['giang-sinh','scandinavian-home']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,5),
('DECORATIVE_MOTIF','hoa-mai','Hoa mai','','{}'::text[],ARRAY['tet-viet-nam','chu-de-mua-xuan']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,6),
('DECORATIVE_MOTIF','hoa-dao','Hoa đào','','{}'::text[],ARRAY['tet-viet-nam','chu-de-mua-xuan']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,7),
('DECORATIVE_MOTIF','bao-li-xi','Bao lì xì','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,8),
('DECORATIVE_MOTIF','cau-doi','Câu đối','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,9),
('DECORATIVE_MOTIF','may-cat-tuong','Mây cát tường','','{}'::text[],ARRAY['tet-viet-nam','vietnamese-heritage','oriental-art-deco']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,10),
('DECORATIVE_MOTIF','den-long','Đèn lồng','','{}'::text[],ARRAY['trung-thu','tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,11),
('DECORATIVE_MOTIF','trang-ram','Trăng rằm','','{}'::text[],ARRAY['trung-thu']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,12),
('DECORATIVE_MOTIF','mang-nhen','Mạng nhện','','{}'::text[],ARRAY['halloween']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,13),
('DECORATIVE_MOTIF','la-nhiet-doi','Lá nhiệt đới','','{}'::text[],ARRAY['modern-botanical','premium-botanical','thien-nhien-trong-nha','chu-de-mua-he']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,14),
('DECORATIVE_MOTIF','la-phong','Lá phong','','{}'::text[],ARRAY['chu-de-mua-thu']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,15),
('DECORATIVE_MOTIF','hinh-hoc-toi-gian','Hình học tối giản','','{}'::text[],ARRAY['contemporary-geometry','khong-gian-song-toi-gian','japandi-living']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,16),
('DECORATIVE_MOTIF','trai-tim','Trái tim','','{}'::text[],ARRAY['valentine','qua-cuoi','qua-ky-niem','to-am-yeu-thuong']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,17),
('DECORATIVE_MOTIF','sao-va-hanh-tinh','Sao và hành tinh','','{}'::text[],ARRAY['vu-tru-ky-thu']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,18),
('DECORATIVE_MOTIF','lau-dai','Lâu đài','','{}'::text[],ARRAY['vuong-quoc-co-tich','cong-chua-nho']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,19),
('DECORATIVE_MOTIF','mai-nha-va-cua-so','Mái nhà và cửa sổ','','{}'::text[],ARRAY['nha-minh-binh-yen','nha-minh-co-ten','qua-tan-gia']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,20),
('DECORATIVE_MOTIF','dung-cu-bep','Dụng cụ bếp','','{}'::text[],ARRAY['bep-nha-minh','signature-kitchen']::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,21),
('ARTWORK_MESSAGE','merry-christmas','Merry Christmas','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,0),
('ARTWORK_MESSAGE','warm-wishes','Warm Wishes','','{}'::text[],ARRAY['giang-sinh','qua-tan-gia']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,1),
('ARTWORK_MESSAGE','let-it-snow','Let it Snow','','{}'::text[],ARRAY['giang-sinh','chu-de-mua-dong']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,2),
('ARTWORK_MESSAGE','christmas-at-home','Christmas at Home','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,3),
('ARTWORK_MESSAGE','giang-sinh-an-lanh','Giáng sinh an lành','','{}'::text[],ARRAY['giang-sinh']::text[],'{}'::text[],'{}'::text[],'{"language": "VI"}'::jsonb,4),
('ARTWORK_MESSAGE','an-khang-thinh-vuong','An khang thịnh vượng','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"language": "VI"}'::jsonb,5),
('ARTWORK_MESSAGE','van-su-nhu-y','Vạn sự như ý','','{}'::text[],ARRAY['tet-viet-nam']::text[],'{}'::text[],'{}'::text[],'{"language": "VI"}'::jsonb,6),
('ARTWORK_MESSAGE','phuc-loc-day-nha','Phúc lộc đầy nhà','','{}'::text[],ARRAY['tet-viet-nam','qua-tan-gia']::text[],'{}'::text[],'{}'::text[],'{"language": "VI"}'::jsonb,7),
('ARTWORK_MESSAGE','trung-thu-doan-vien','Trung thu đoàn viên','','{}'::text[],ARRAY['trung-thu']::text[],'{}'::text[],'{}'::text[],'{"language": "VI"}'::jsonb,8),
('ARTWORK_MESSAGE','home-sweet-home','Home Sweet Home','','{}'::text[],ARRAY['nha-minh-binh-yen','to-am-yeu-thuong','qua-tan-gia']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,9),
('ARTWORK_MESSAGE','welcome-home','Welcome Home','','{}'::text[],ARRAY['nha-minh-binh-yen','qua-tan-gia']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,10),
('ARTWORK_MESSAGE','nha-la-noi-de-ve','Nhà là nơi để về','','{}'::text[],ARRAY['nha-minh-binh-yen','to-am-yeu-thuong','gia-dinh-hanh-phuc']::text[],'{}'::text[],'{}'::text[],'{"language": "VI"}'::jsonb,11),
('ARTWORK_MESSAGE','happy-halloween','Happy Halloween','','{}'::text[],ARRAY['halloween']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,12),
('ARTWORK_MESSAGE','happy-birthday','Happy Birthday','','{}'::text[],ARRAY['qua-sinh-nhat']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,13),
('ARTWORK_MESSAGE','love-story','Love Story','','{}'::text[],ARRAY['valentine','qua-cuoi','qua-ky-niem']::text[],'{}'::text[],'{}'::text[],'{"language": "EN"}'::jsonb,14),
('PRODUCT_SHAPE','chu-nhat','Chữ nhật','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"shape": "RECTANGLE"}'::jsonb,0),
('PRODUCT_SHAPE','vuong','Vuông','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"shape": "SQUARE"}'::jsonb,1),
('PRODUCT_SHAPE','tron','Tròn','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"shape": "ROUND"}'::jsonb,2),
('PRODUCT_SHAPE','oval','Oval','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"shape": "OVAL"}'::jsonb,3),
('PRODUCT_SHAPE','hinh-dac-biet','Hình đặc biệt','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"shape": "CUSTOM"}'::jsonb,4),
('PRODUCT_SIZE','60-40-cm','60 × 40 cm','Ứng viên quy cách: CHƯA xác minh với danh mục SKU sản xuất của HOMIES.','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"widthCm": 60, "heightCm": 40, "shape": "RECTANGLE", "verified": false}'::jsonb,0),
('PRODUCT_SIZE','80-50-cm','80 × 50 cm','Ứng viên quy cách: CHƯA xác minh với danh mục SKU sản xuất của HOMIES.','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"widthCm": 80, "heightCm": 50, "shape": "RECTANGLE", "verified": false}'::jsonb,1),
('PRODUCT_SIZE','120-40-cm','120 × 40 cm','Ứng viên quy cách: CHƯA xác minh với danh mục SKU sản xuất của HOMIES.','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"widthCm": 120, "heightCm": 40, "shape": "RECTANGLE", "verified": false}'::jsonb,2),
('PRODUCT_SIZE','120-80-cm','120 × 80 cm','Ứng viên quy cách: CHƯA xác minh với danh mục SKU sản xuất của HOMIES.','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"widthCm": 120, "heightCm": 80, "shape": "RECTANGLE", "verified": false}'::jsonb,3),
('PRODUCT_SIZE','160-120-cm','160 × 120 cm','Ứng viên quy cách: CHƯA xác minh với danh mục SKU sản xuất của HOMIES.','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"widthCm": 160, "heightCm": 120, "shape": "RECTANGLE", "verified": false}'::jsonb,4),
('PRODUCT_SIZE','tron-60-cm','Tròn Ø 60 cm','Ứng viên quy cách: CHƯA xác minh với danh mục SKU sản xuất của HOMIES.','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"widthCm": 60, "heightCm": 60, "shape": "ROUND", "verified": false}'::jsonb,5),
('PRODUCT_SIZE','tron-80-cm','Tròn Ø 80 cm','Ứng viên quy cách: CHƯA xác minh với danh mục SKU sản xuất của HOMIES.','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"widthCm": 80, "heightCm": 80, "shape": "ROUND", "verified": false}'::jsonb,6),
('PRODUCT_SIZE','tron-100-cm','Tròn Ø 100 cm','Ứng viên quy cách: CHƯA xác minh với danh mục SKU sản xuất của HOMIES.','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"widthCm": 100, "heightCm": 100, "shape": "ROUND", "verified": false}'::jsonb,7),
('PERSONALIZATION','khong-ca-nhan-hoa','Không cá nhân hóa','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"needsInput": false}'::jsonb,0),
('PERSONALIZATION','ten-gia-dinh','Tên gia đình','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"needsInput": true}'::jsonb,1),
('PERSONALIZATION','ten-be','Tên bé','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"needsInput": true}'::jsonb,2),
('PERSONALIZATION','ngay-ky-niem','Ngày kỷ niệm','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"needsInput": true}'::jsonb,3),
('PERSONALIZATION','loi-chuc-rieng','Lời chúc riêng','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"needsInput": true}'::jsonb,4),
('PERSONALIZATION','noi-dung-tuy-chinh','Nội dung tùy chỉnh','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{"needsInput": true}'::jsonb,5),
('EMOTIONAL_DIRECTION','am-ap','Ấm áp','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,0),
('EMOTIONAL_DIRECTION','vui-tuoi','Vui tươi','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,1),
('EMOTIONAL_DIRECTION','sang-trong','Sang trọng','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,2),
('EMOTIONAL_DIRECTION','binh-yen','Bình yên','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,3),
('EMOTIONAL_DIRECTION','hoai-niem','Hoài niệm','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,4),
('EMOTIONAL_DIRECTION','nang-dong','Năng động','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,5),
('PRODUCT_POSITIONING','pho-thong-de-mua','Phổ thông dễ mua','Định vị mong muốn (không phải giá đã xác minh).','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,0),
('PRODUCT_POSITIONING','tam-trung-chat-luong','Tầm trung chất lượng','Định vị mong muốn (không phải giá đã xác minh).','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,1),
('PRODUCT_POSITIONING','cao-cap','Cao cấp','Định vị mong muốn (không phải giá đã xác minh).','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,2),
('PRODUCT_POSITIONING','qua-tang','Quà tặng','Định vị mong muốn (không phải giá đã xác minh).','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,3),
('DESIGN_OBJECTIVE','mo-rong-bo-suu-tap-theo-mua','Mở rộng bộ sưu tập theo mùa','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,0),
('DESIGN_OBJECTIVE','ra-mat-dong-moi','Ra mắt dòng mới','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,1),
('DESIGN_OBJECTIVE','lam-moi-mau-ban-chay-hien-co','Làm mới mẫu bán chạy hiện có','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,2),
('DESIGN_OBJECTIVE','tao-mau-khac-biet-noi-bat','Tạo mẫu khác biệt nổi bật','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,3),
('DESIGN_OBJECTIVE','san-pham-qua-tang','Sản phẩm quà tặng','','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'{}'::jsonb,4)
ON CONFLICT ("category", "key") DO NOTHING;

-- Health: V1.2 schema present.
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
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
