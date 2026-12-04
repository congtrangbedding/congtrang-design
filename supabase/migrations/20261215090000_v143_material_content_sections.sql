-- HOMIES Phase 06 — Smart Template ST-A.2: HOMIES MATERIAL LIBRARY V2.0 (8 content groups per material). ADDITIVE ONLY.
--
-- MaterialContentSection: the canonical commercial content of a material, one row per group F01–F08:
--   F01 SURFACE · F02 ABSORPTION · F03 BACKING_GRIP · F04 EDGE · F05 THICKNESS_CONSTRUCTION · F06 DIMENSIONS ·
--   F07 FEATURES_USAGE · F08 CLEANING_CARE   (3 materials × 8 = 24 rows, seeded with names only)
-- Two INDEPENDENT states per group:
--   contentApproval        DRAFT | APPROVED   — the founder approved the commercial wording
--   technicalVerification  PENDING | VERIFIED | REJECTED — function / specification verified (founder, separately)
-- Content approval never implies technical verification. Any wording change returns BOTH to DRAFT / PENDING.
-- MaterialSpecification: technical values / verified features per material; a value exists only when supplied
--   (null in a file = unknown = no row, never false / 0); a VERIFIED value is never overwritten by an import.
-- MaterialContentEvent: immutable history (before / after) of every section and specification change.
-- Existing tables / rows are untouched (MaterialProfile texts, MaterialClaim, MaterialImage stay as they are).

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
CREATE TABLE "MaterialContentSection" (
  "id"                     TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "materialCode"           TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "code"                   TEXT NOT NULL CHECK ("code" IN ('F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F07', 'F08')),
  "section"                TEXT NOT NULL CHECK ("section" IN ('SURFACE', 'ABSORPTION', 'BACKING_GRIP', 'EDGE', 'THICKNESS_CONSTRUCTION',
                             'DIMENSIONS', 'FEATURES_USAGE', 'CLEANING_CARE')),
  "name"                   TEXT NOT NULL CHECK (length(btrim("name")) BETWEEN 1 AND 120),
  "legacyDisplayCode"      TEXT CHECK ("legacyDisplayCode" IS NULL OR "legacyDisplayCode" ~ '^[A-Z]{1,3}[0-9]{1,3}$'),
  "headline"               TEXT CHECK ("headline" IS NULL OR length("headline") <= 200),
  "emphasis"               TEXT CHECK ("emphasis" IS NULL OR length("emphasis") <= 200),
  "shortDescription"       TEXT CHECK ("shortDescription" IS NULL OR length("shortDescription") <= 1000),
  "detailedDescription"    TEXT CHECK ("detailedDescription" IS NULL OR length("detailedDescription") <= 2000),
  "requiredImage"          TEXT CHECK ("requiredImage" IS NULL OR length("requiredImage") <= 500),
  "patternSync"            TEXT CHECK ("patternSync" IS NULL OR "patternSync" IN ('ALLOWED', 'CONDITIONAL', 'DISABLED')),
  "verificationRequired"   TEXT[] NOT NULL DEFAULT '{}',
  "imageId"                TEXT REFERENCES "MaterialImage" ("id") ON DELETE RESTRICT,
  "contentApproval"        TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("contentApproval" IN ('DRAFT', 'APPROVED')),
  "contentApprovedBy"      uuid,
  "contentApprovedAt"      timestamptz,
  "contentApprovalSource"  TEXT CHECK ("contentApprovalSource" IS NULL OR "contentApprovalSource" IN ('IN_APP', 'IMPORT_FILE')),
  "contentApprovalRef"     TEXT CHECK ("contentApprovalRef" IS NULL OR length("contentApprovalRef") <= 200),
  "technicalVerification"  TEXT NOT NULL DEFAULT 'PENDING' CHECK ("technicalVerification" IN ('PENDING', 'VERIFIED', 'REJECTED')),
  "technicalVerifiedBy"    uuid,
  "technicalVerifiedAt"    timestamptz,
  "technicalNote"          TEXT CHECK ("technicalNote" IS NULL OR length("technicalNote") <= 1000),
  "revision"               INTEGER NOT NULL DEFAULT 1,
  "updatedBy"              uuid DEFAULT auth.uid(),
  "createdAt"              timestamptz NOT NULL DEFAULT now(),
  "updatedAt"              timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("materialCode", "code"),
  UNIQUE ("materialCode", "section"),
  CHECK ("contentApproval" = 'DRAFT' OR ("contentApprovedBy" IS NOT NULL AND "contentApprovedAt" IS NOT NULL AND "contentApprovalSource" IS NOT NULL)),
  CHECK ("technicalVerification" = 'PENDING' OR ("technicalVerifiedBy" IS NOT NULL AND "technicalVerifiedAt" IS NOT NULL))
);

CREATE TABLE "MaterialSpecification" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "materialCode" TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "key"          TEXT NOT NULL CHECK ("key" ~ '^[a-zA-Z][a-zA-Z0-9]{0,59}$'),
  "kind"         TEXT NOT NULL CHECK ("kind" IN ('SPEC', 'FEATURE')),
  "value"        JSONB NOT NULL CHECK ("value" <> 'null'::jsonb),
  "status"       TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'VERIFIED', 'REJECTED')),
  "source"       TEXT NOT NULL DEFAULT 'IN_APP' CHECK ("source" IN ('IN_APP', 'IMPORT_FILE')),
  "note"         TEXT CHECK ("note" IS NULL OR length("note") <= 1000),
  "verifiedBy"   uuid,
  "verifiedAt"   timestamptz,
  "createdBy"    uuid DEFAULT auth.uid(),
  "createdAt"    timestamptz NOT NULL DEFAULT now(),
  "updatedAt"    timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("materialCode", "kind", "key"),
  CHECK ("status" = 'PENDING' OR ("verifiedBy" IS NOT NULL AND "verifiedAt" IS NOT NULL))
);

CREATE TABLE "MaterialContentEvent" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "entity"       TEXT NOT NULL CHECK ("entity" IN ('SECTION', 'SPECIFICATION')),
  "entityId"     TEXT NOT NULL,
  "materialCode" TEXT NOT NULL REFERENCES "MaterialProfile" ("code") ON DELETE RESTRICT,
  "action"       TEXT NOT NULL CHECK ("action" IN ('CREATED', 'EDITED', 'CONTENT_APPROVED', 'CONTENT_REOPENED', 'TECH_VERIFIED', 'TECH_REJECTED',
                   'TECH_REOPENED', 'IMAGE_SET', 'VALUE_SET')),
  "before"       JSONB,
  "after"        JSONB NOT NULL,
  "actorId"      uuid DEFAULT auth.uid(),
  "createdAt"    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "MaterialContentEvent_entity_idx" ON "MaterialContentEvent" ("entity", "entityId", "createdAt");
CREATE INDEX "MaterialContentEvent_material_idx" ON "MaterialContentEvent" ("materialCode", "createdAt");

-- ---------------------------------------------------------------------------
-- 2. Guards (SECURITY INVOKER triggers)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_material_content_section() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_content_changed boolean;
BEGIN
  IF NEW."materialCode" <> OLD."materialCode" OR NEW.code <> OLD.code OR NEW.section <> OLD.section OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Mã nhóm nội dung không được đổi.' USING ERRCODE = 'P0001';
  END IF;
  v_content_changed := (NEW.name, NEW."legacyDisplayCode", NEW.headline, NEW.emphasis, NEW."shortDescription", NEW."detailedDescription",
                        NEW."requiredImage", NEW."patternSync", NEW."verificationRequired")
                       IS DISTINCT FROM
                       (OLD.name, OLD."legacyDisplayCode", OLD.headline, OLD.emphasis, OLD."shortDescription", OLD."detailedDescription",
                        OLD."requiredImage", OLD."patternSync", OLD."verificationRequired");
  IF v_content_changed THEN
    -- New wording = not approved and not verified any more (approval and verification are never carried over).
    NEW."contentApproval" := 'DRAFT';
    NEW."contentApprovedBy" := NULL; NEW."contentApprovedAt" := NULL; NEW."contentApprovalSource" := NULL; NEW."contentApprovalRef" := NULL;
    NEW."technicalVerification" := 'PENDING';
    NEW."technicalVerifiedBy" := NULL; NEW."technicalVerifiedAt" := NULL; NEW."technicalNote" := NULL;
  ELSE
    IF NEW."contentApproval" IS DISTINCT FROM OLD."contentApproval" THEN
      IF NOT public.is_app_founder() THEN
        RAISE EXCEPTION 'Chỉ nhà sáng lập được duyệt câu chữ.' USING ERRCODE = 'P0001';
      END IF;
      IF NEW."contentApproval" = 'APPROVED' THEN
        IF NEW.headline IS NULL OR NEW."shortDescription" IS NULL THEN
          RAISE EXCEPTION 'Nhóm nội dung chưa có tiêu đề và mô tả ngắn để duyệt.' USING ERRCODE = 'P0001';
        END IF;
        IF COALESCE(NEW."contentApprovalSource", 'IN_APP') = 'IMPORT_FILE' AND NEW."contentApprovalRef" IS NULL THEN
          RAISE EXCEPTION 'Duyệt theo tệp cần ghi rõ tệp và ngày duyệt.' USING ERRCODE = 'P0001';
        END IF;
        NEW."contentApprovedBy" := auth.uid(); NEW."contentApprovedAt" := now();
        NEW."contentApprovalSource" := COALESCE(NEW."contentApprovalSource", 'IN_APP');
      ELSE
        NEW."contentApprovedBy" := NULL; NEW."contentApprovedAt" := NULL; NEW."contentApprovalSource" := NULL; NEW."contentApprovalRef" := NULL;
      END IF;
    ELSE
      NEW."contentApprovedBy" := OLD."contentApprovedBy"; NEW."contentApprovedAt" := OLD."contentApprovedAt";
      NEW."contentApprovalSource" := OLD."contentApprovalSource"; NEW."contentApprovalRef" := OLD."contentApprovalRef";
    END IF;
    IF NEW."technicalVerification" IS DISTINCT FROM OLD."technicalVerification" THEN
      IF NOT public.is_app_founder() THEN
        RAISE EXCEPTION 'Chỉ nhà sáng lập được xác minh thông số kỹ thuật.' USING ERRCODE = 'P0001';
      END IF;
      IF NEW."technicalVerification" = 'PENDING' THEN
        NEW."technicalVerifiedBy" := NULL; NEW."technicalVerifiedAt" := NULL;
      ELSE
        NEW."technicalVerifiedBy" := auth.uid(); NEW."technicalVerifiedAt" := now();
      END IF;
    ELSE
      NEW."technicalVerifiedBy" := OLD."technicalVerifiedBy"; NEW."technicalVerifiedAt" := OLD."technicalVerifiedAt";
      IF NEW."technicalNote" IS DISTINCT FROM OLD."technicalNote" AND NOT public.is_app_founder() THEN
        RAISE EXCEPTION 'Chỉ nhà sáng lập được sửa ghi chú xác minh.' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;
  IF NEW."imageId" IS DISTINCT FROM OLD."imageId" AND NEW."imageId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."MaterialImage" i WHERE i.id = NEW."imageId" AND i."materialCode" = NEW."materialCode" AND i."archivedAt" IS NULL) THEN
    RAISE EXCEPTION 'Ảnh phải là ảnh đang dùng của chính chất liệu này.' USING ERRCODE = 'P0001';
  END IF;
  NEW.revision := OLD.revision + 1;
  NEW."updatedBy" := auth.uid();
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "MaterialContentSection_guard" BEFORE UPDATE ON "MaterialContentSection"
  FOR EACH ROW EXECUTE FUNCTION public.guard_material_content_section();

CREATE OR REPLACE FUNCTION public.log_material_content_section() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_action text;
BEGIN
  v_action := CASE
    WHEN (NEW.name, NEW.headline, NEW.emphasis, NEW."shortDescription", NEW."detailedDescription", NEW."requiredImage", NEW."patternSync", NEW."verificationRequired", NEW."legacyDisplayCode")
         IS DISTINCT FROM (OLD.name, OLD.headline, OLD.emphasis, OLD."shortDescription", OLD."detailedDescription", OLD."requiredImage", OLD."patternSync", OLD."verificationRequired", OLD."legacyDisplayCode") THEN 'EDITED'
    WHEN NEW."contentApproval" <> OLD."contentApproval" THEN CASE WHEN NEW."contentApproval" = 'APPROVED' THEN 'CONTENT_APPROVED' ELSE 'CONTENT_REOPENED' END
    WHEN NEW."technicalVerification" <> OLD."technicalVerification" THEN
      CASE NEW."technicalVerification" WHEN 'VERIFIED' THEN 'TECH_VERIFIED' WHEN 'REJECTED' THEN 'TECH_REJECTED' ELSE 'TECH_REOPENED' END
    WHEN NEW."imageId" IS DISTINCT FROM OLD."imageId" THEN 'IMAGE_SET'
    ELSE 'EDITED' END;
  INSERT INTO public."MaterialContentEvent" ("entity", "entityId", "materialCode", "action", "before", "after")
  VALUES ('SECTION', NEW.id, NEW."materialCode", v_action, to_jsonb(OLD), to_jsonb(NEW));
  RETURN NULL;
END $$;
CREATE TRIGGER "MaterialContentSection_log" AFTER UPDATE ON "MaterialContentSection"
  FOR EACH ROW EXECUTE FUNCTION public.log_material_content_section();

-- Specification: a changed value returns to PENDING; VERIFIED / REJECTED by the founder only.
CREATE OR REPLACE FUNCTION public.guard_material_specification() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'PENDING' THEN RAISE EXCEPTION 'Thông số mới luôn ở trạng thái chờ xác minh.' USING ERRCODE = 'P0001'; END IF;
    RETURN NEW;
  END IF;
  IF NEW."materialCode" <> OLD."materialCode" OR NEW.key <> OLD.key OR NEW.kind <> OLD.kind OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Khóa thông số không được đổi.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.value IS DISTINCT FROM OLD.value THEN
    NEW.status := 'PENDING'; NEW."verifiedBy" := NULL; NEW."verifiedAt" := NULL;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT public.is_app_founder() THEN
      RAISE EXCEPTION 'Chỉ nhà sáng lập được xác minh thông số kỹ thuật.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.status = 'PENDING' THEN NEW."verifiedBy" := NULL; NEW."verifiedAt" := NULL;
    ELSE NEW."verifiedBy" := auth.uid(); NEW."verifiedAt" := now(); END IF;
  ELSE
    NEW."verifiedBy" := OLD."verifiedBy"; NEW."verifiedAt" := OLD."verifiedAt";
  END IF;
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "MaterialSpecification_guard" BEFORE INSERT OR UPDATE ON "MaterialSpecification"
  FOR EACH ROW EXECUTE FUNCTION public.guard_material_specification();

CREATE OR REPLACE FUNCTION public.log_material_specification() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  INSERT INTO public."MaterialContentEvent" ("entity", "entityId", "materialCode", "action", "before", "after")
  VALUES ('SPECIFICATION', NEW.id, NEW."materialCode",
          CASE WHEN TG_OP = 'INSERT' THEN 'CREATED'
               WHEN NEW.value IS DISTINCT FROM OLD.value THEN 'VALUE_SET'
               WHEN NEW.status = 'VERIFIED' THEN 'TECH_VERIFIED'
               WHEN NEW.status = 'REJECTED' THEN 'TECH_REJECTED'
               ELSE 'TECH_REOPENED' END,
          CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END, to_jsonb(NEW));
  RETURN NULL;
END $$;
CREATE TRIGGER "MaterialSpecification_log" AFTER INSERT OR UPDATE ON "MaterialSpecification"
  FOR EACH ROW EXECUTE FUNCTION public.log_material_specification();

CREATE TRIGGER "MaterialContentEvent_immutable" BEFORE UPDATE OR DELETE ON "MaterialContentEvent"
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_event();

REVOKE ALL ON FUNCTION public.guard_material_content_section() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_material_content_section() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_material_specification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_material_specification() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Import write function (SECURITY INVOKER, atomic): new wording (→ DRAFT / PENDING by the guard), then — only when
--    the caller asks for it — the founder's approval of that wording recorded with its source file. RLS + guard apply.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.import_material_section(p_id text, p_fields jsonb, p_approve boolean, p_ref text)
RETURNS SETOF "MaterialContentSection"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_fields IS NOT NULL AND p_fields <> '{}'::jsonb THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_fields) k WHERE k NOT IN
        ('name', 'legacyDisplayCode', 'headline', 'emphasis', 'shortDescription', 'detailedDescription', 'requiredImage', 'patternSync', 'verificationRequired')) THEN
      RAISE EXCEPTION 'Trường nhập không hợp lệ.' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public."MaterialContentSection" SET
      name = COALESCE(p_fields->>'name', name),
      "legacyDisplayCode" = COALESCE(p_fields->>'legacyDisplayCode', "legacyDisplayCode"),
      headline = COALESCE(p_fields->>'headline', headline),
      emphasis = COALESCE(p_fields->>'emphasis', emphasis),
      "shortDescription" = COALESCE(p_fields->>'shortDescription', "shortDescription"),
      "detailedDescription" = COALESCE(p_fields->>'detailedDescription', "detailedDescription"),
      "requiredImage" = COALESCE(p_fields->>'requiredImage', "requiredImage"),
      "patternSync" = COALESCE(p_fields->>'patternSync', "patternSync"),
      "verificationRequired" = CASE WHEN p_fields ? 'verificationRequired'
        THEN ARRAY(SELECT jsonb_array_elements_text(p_fields->'verificationRequired')) ELSE "verificationRequired" END
    WHERE id = p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy nhóm nội dung.' USING ERRCODE = 'P0001'; END IF;
  END IF;
  IF p_approve THEN
    UPDATE public."MaterialContentSection"
       SET "contentApproval" = 'APPROVED', "contentApprovalSource" = 'IMPORT_FILE', "contentApprovalRef" = p_ref
     WHERE id = p_id AND "contentApproval" <> 'APPROVED';
  END IF;
  RETURN QUERY SELECT * FROM public."MaterialContentSection" WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION public.import_material_section(text, jsonb, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_material_section(text, jsonb, boolean, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS: members read; writers update sections / write specifications; nobody deletes; history read-only
-- ---------------------------------------------------------------------------
ALTER TABLE "MaterialContentSection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MaterialSpecification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MaterialContentEvent" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "members read" ON "MaterialContentSection" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers update" ON "MaterialContentSection" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "members read" ON "MaterialSpecification" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "MaterialSpecification" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "createdBy" = (SELECT auth.uid()));
CREATE POLICY "writers update" ON "MaterialSpecification" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_writer())) WITH CHECK ((SELECT public.is_app_writer()));
CREATE POLICY "members read" ON "MaterialContentEvent" FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "writers insert" ON "MaterialContentEvent" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_writer()) AND "actorId" = (SELECT auth.uid()));

REVOKE ALL ON "MaterialContentSection", "MaterialSpecification", "MaterialContentEvent" FROM anon;
REVOKE DELETE, TRUNCATE ON "MaterialContentSection", "MaterialSpecification", "MaterialContentEvent" FROM authenticated;
REVOKE INSERT ON "MaterialContentSection" FROM authenticated;
REVOKE UPDATE ON "MaterialContentEvent" FROM authenticated;
GRANT SELECT, UPDATE ON "MaterialContentSection" TO authenticated;
GRANT SELECT, INSERT, UPDATE ON "MaterialSpecification" TO authenticated;
GRANT SELECT, INSERT ON "MaterialContentEvent" TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Identity rows: 3 materials × 8 groups, names only (no wording, no approval, no specification)
-- ---------------------------------------------------------------------------
INSERT INTO "MaterialContentSection" ("materialCode", "code", "section", "name", "updatedBy")
SELECT m.code, s.code, s.section, s.name, NULL
FROM (VALUES ('BALI'), ('CUU'), ('SILICON')) AS m(code)
CROSS JOIN (VALUES
  ('F01', 'SURFACE', 'Chất liệu bề mặt'),
  ('F02', 'ABSORPTION', 'Khả năng thấm hút'),
  ('F03', 'BACKING_GRIP', 'Mặt đế & độ bám sàn'),
  ('F04', 'EDGE', 'Đường viền & mép thảm'),
  ('F05', 'THICKNESS_CONSTRUCTION', 'Độ dày & kết cấu'),
  ('F06', 'DIMENSIONS', 'Kích thước sản phẩm'),
  ('F07', 'FEATURES_USAGE', 'Tính năng & công dụng'),
  ('F08', 'CLEANING_CARE', 'Vệ sinh & bảo quản')) AS s(code, section, name)
ON CONFLICT ("materialCode", "code") DO NOTHING;

-- ---------------------------------------------------------------------------
-- 6. Health: "smartTemplateA2" = the 3 tables exist and the 24 groups are present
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
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates', 'homies-commercial')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
