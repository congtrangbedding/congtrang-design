-- HOMIES Phase 01 — Supabase platform adaptation, access control and write functions.
--
-- Security model
--   * The browser/app only ever uses the PUBLISHABLE key plus the signed-in user's session.
--   * Every application table has RLS enabled. Only users listed in "AppMember" can read or
--     write HOMIES data. Being merely "authenticated" grants nothing.
--   * The anon role has no table privileges at all.
--   * History is enforced by triggers (apply to every role, including service_role):
--     evaluations are append-only, rule versions are immutable, uploaded originals are fixed.
--   * Multi-step writes run in SECURITY INVOKER functions (RLS still applies), each in one transaction.

-- ---------------------------------------------------------------------------
-- 1. Defaults that Prisma previously generated client-side
-- ---------------------------------------------------------------------------
ALTER TABLE "ProductLine"      ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "ReferenceArtwork" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "ExpertEvaluation" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "ExpertRule"       ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;

-- Timestamps become timestamptz (existing values were written in UTC by Prisma).
ALTER TABLE "ProductLine"
  ALTER COLUMN "createdAt" TYPE timestamptz USING "createdAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "createdAt" SET DEFAULT now();
ALTER TABLE "ReferenceArtwork"
  ALTER COLUMN "createdAt" TYPE timestamptz USING "createdAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "createdAt" SET DEFAULT now(),
  ALTER COLUMN "updatedAt" TYPE timestamptz USING "updatedAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "updatedAt" SET DEFAULT now(),
  ALTER COLUMN "uploadedAt" TYPE timestamptz USING "uploadedAt" AT TIME ZONE 'UTC';
ALTER TABLE "ExpertEvaluation"
  ALTER COLUMN "createdAt" TYPE timestamptz USING "createdAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "createdAt" SET DEFAULT now();
ALTER TABLE "ExpertRule"
  ALTER COLUMN "createdAt" TYPE timestamptz USING "createdAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "createdAt" SET DEFAULT now();
ALTER TABLE "ApplicationSetting"
  ALTER COLUMN "updatedAt" TYPE timestamptz USING "updatedAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "updatedAt" SET DEFAULT now();

CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;

CREATE TRIGGER "ReferenceArtwork_set_updated_at" BEFORE UPDATE ON "ReferenceArtwork"
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER "ApplicationSetting_set_updated_at" BEFORE UPDATE ON "ApplicationSetting"
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Stored WebP previews (Supabase bucket "homies-previews")
-- ---------------------------------------------------------------------------
ALTER TABLE "ReferenceArtwork"
  ADD COLUMN "previewKey" TEXT,
  ADD COLUMN "thumbKey" TEXT,
  ADD COLUMN "previewSizeBytes" INTEGER;
CREATE UNIQUE INDEX "ReferenceArtwork_previewKey_key" ON "ReferenceArtwork" ("previewKey");
CREATE UNIQUE INDEX "ReferenceArtwork_thumbKey_key" ON "ReferenceArtwork" ("thumbKey");
CREATE UNIQUE INDEX "ReferenceArtwork_sha256_key" ON "ReferenceArtwork" ("sha256");

ALTER TABLE "ReferenceArtwork" DROP CONSTRAINT "ReferenceArtwork_uploaded_has_file";
ALTER TABLE "ReferenceArtwork" ADD CONSTRAINT "ReferenceArtwork_uploaded_has_file" CHECK (
  "imageStatus" <> 'UPLOADED' OR (
    "storageKey" IS NOT NULL AND "sha256" IS NOT NULL AND "width" IS NOT NULL AND "height" IS NOT NULL
    AND "mimeType" IS NOT NULL AND "fileSizeBytes" IS NOT NULL
    AND "previewKey" IS NOT NULL AND "thumbKey" IS NOT NULL
  )
);

-- ---------------------------------------------------------------------------
-- 3. Membership allowlist
-- ---------------------------------------------------------------------------
CREATE TABLE "AppMember" (
  "userId"    uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  "role"      text NOT NULL DEFAULT 'FOUNDER' CHECK ("role" IN ('FOUNDER', 'EDITOR')),
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.is_app_member() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public."AppMember" m WHERE m."userId" = (SELECT auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.is_app_member() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_app_member() TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Row Level Security
-- ---------------------------------------------------------------------------
ALTER TABLE "ProductLine"              ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReferenceArtwork"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ExpertEvaluation"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ExpertRule"               ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ApplicationSetting"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_ExpertRuleToProductLine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_RuleSourceEvaluations"   ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppMember"                ENABLE ROW LEVEL SECURITY;

-- anon gets nothing; authenticated gets only what policies allow (no DELETE anywhere).
REVOKE ALL ON "ProductLine", "ReferenceArtwork", "ExpertEvaluation", "ExpertRule", "ApplicationSetting",
  "_ExpertRuleToProductLine", "_RuleSourceEvaluations", "AppMember" FROM anon;
REVOKE DELETE, TRUNCATE ON "ProductLine", "ReferenceArtwork", "ExpertEvaluation", "ExpertRule", "ApplicationSetting",
  "_ExpertRuleToProductLine", "_RuleSourceEvaluations", "AppMember" FROM authenticated;
REVOKE INSERT, UPDATE ON "ProductLine", "AppMember" FROM authenticated;

CREATE POLICY "members read product lines" ON "ProductLine" FOR SELECT TO authenticated
  USING ((SELECT public.is_app_member()));

CREATE POLICY "members read references" ON "ReferenceArtwork" FOR SELECT TO authenticated
  USING ((SELECT public.is_app_member()));
CREATE POLICY "members create references" ON "ReferenceArtwork" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members update references" ON "ReferenceArtwork" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));

CREATE POLICY "members read evaluations" ON "ExpertEvaluation" FOR SELECT TO authenticated
  USING ((SELECT public.is_app_member()));
-- App users may only add FOUNDER evaluations; historical AI rows come from migrations/admin only.
CREATE POLICY "members create founder evaluations" ON "ExpertEvaluation" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_member()) AND "evaluatorType" = 'FOUNDER');

CREATE POLICY "members read rules" ON "ExpertRule" FOR SELECT TO authenticated
  USING ((SELECT public.is_app_member()));
CREATE POLICY "members create rules" ON "ExpertRule" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members supersede rules" ON "ExpertRule" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));

CREATE POLICY "members read settings" ON "ApplicationSetting" FOR SELECT TO authenticated
  USING ((SELECT public.is_app_member()));
CREATE POLICY "members create settings" ON "ApplicationSetting" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members update settings" ON "ApplicationSetting" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));

CREATE POLICY "members read rule product lines" ON "_ExpertRuleToProductLine" FOR SELECT TO authenticated
  USING ((SELECT public.is_app_member()));
CREATE POLICY "members link rule product lines" ON "_ExpertRuleToProductLine" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members read rule sources" ON "_RuleSourceEvaluations" FOR SELECT TO authenticated
  USING ((SELECT public.is_app_member()));
CREATE POLICY "members link rule sources" ON "_RuleSourceEvaluations" FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_app_member()));
REVOKE UPDATE ON "_ExpertRuleToProductLine", "_RuleSourceEvaluations", "ExpertEvaluation" FROM authenticated;

-- A user may see only their own membership row. Membership is managed by an admin (SQL editor / secret key).
CREATE POLICY "users read own membership" ON "AppMember" FOR SELECT TO authenticated
  USING ("userId" = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- 5. History protection (applies to all roles)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.forbid_evaluation_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'Đánh giá chỉ được thêm mới, không được sửa hoặc xóa.' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER "ExpertEvaluation_append_only" BEFORE UPDATE OR DELETE ON "ExpertEvaluation"
  FOR EACH ROW EXECUTE FUNCTION public.forbid_evaluation_change();

CREATE OR REPLACE FUNCTION public.guard_rule_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Phiên bản quy tắc không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  -- The only permitted change: superseding the current version (isCurrent true -> false).
  IF OLD."isCurrent" AND NOT NEW."isCurrent"
     AND (to_jsonb(NEW) - 'isCurrent') = (to_jsonb(OLD) - 'isCurrent') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Phiên bản quy tắc là bất biến. Hãy tạo phiên bản mới.' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER "ExpertRule_versions_immutable" BEFORE UPDATE OR DELETE ON "ExpertRule"
  FOR EACH ROW EXECUTE FUNCTION public.guard_rule_version();

CREATE OR REPLACE FUNCTION public.guard_reference_original() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."imageStatus" = 'UPLOADED' THEN
      RAISE EXCEPTION 'Tham chiếu đã có ảnh gốc không được xóa.' USING ERRCODE = 'P0001';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."imageStatus" = 'UPLOADED' AND (
       NEW."imageStatus" IS DISTINCT FROM OLD."imageStatus"
    OR NEW."storageKey" IS DISTINCT FROM OLD."storageKey"
    OR NEW."sha256" IS DISTINCT FROM OLD."sha256"
    OR NEW."width" IS DISTINCT FROM OLD."width"
    OR NEW."height" IS DISTINCT FROM OLD."height"
    OR NEW."mimeType" IS DISTINCT FROM OLD."mimeType"
    OR NEW."fileSizeBytes" IS DISTINCT FROM OLD."fileSizeBytes"
    OR NEW."originalFilename" IS DISTINCT FROM OLD."originalFilename"
    OR NEW."uploadedAt" IS DISTINCT FROM OLD."uploadedAt"
    OR NEW."previewKey" IS DISTINCT FROM OLD."previewKey"
    OR NEW."thumbKey" IS DISTINCT FROM OLD."thumbKey"
  ) THEN
    RAISE EXCEPTION 'Ảnh gốc được bảo toàn và không thể thay thế.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ReferenceArtwork_protect_original" BEFORE UPDATE OR DELETE ON "ReferenceArtwork"
  FOR EACH ROW EXECUTE FUNCTION public.guard_reference_original();

-- ---------------------------------------------------------------------------
-- 6. Code generators (private schema: not exposed through the Data API)
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.next_evaluation_code() RETURNS text
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('HM-EXP-'));
  SELECT COALESCE(MAX(substring(code FROM 8)::integer), 0) + 1 INTO n
    FROM public."ExpertEvaluation" WHERE code ~ '^HM-EXP-[0-9]+$';
  RETURN 'HM-EXP-' || lpad(n::text, 4, '0');
END $$;

CREATE OR REPLACE FUNCTION private.next_rule_code() RETURNS text
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('HM-RULE-'));
  SELECT COALESCE(MAX(substring("ruleCode" FROM 9)::integer), 0) + 1 INTO n
    FROM public."ExpertRule" WHERE "ruleCode" ~ '^HM-RULE-[0-9]+$';
  RETURN 'HM-RULE-' || lpad(n::text, 4, '0');
END $$;

CREATE OR REPLACE FUNCTION private.next_golden_code(p_line text) RETURNS text
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE prefix text := 'HM-GOLDEN-' || p_line || '-'; n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(prefix));
  SELECT COALESCE(MAX(substring("goldenCode" FROM length(prefix) + 1)::integer), 0) + 1 INTO n
    FROM public."ReferenceArtwork" WHERE "goldenCode" LIKE prefix || '%' AND substring("goldenCode" FROM length(prefix) + 1) ~ '^[0-9]+$';
  RETURN prefix || lpad(n::text, 3, '0');
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Write functions (SECURITY INVOKER → RLS applies; each call is one transaction)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_reference(
  p_title text,
  p_product_line_code text,
  p_classification "ReferenceClassification",
  p_style text DEFAULT NULL,
  p_tags text[] DEFAULT '{}',
  p_collection text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_image jsonb DEFAULT NULL
) RETURNS SETOF "ReferenceArtwork"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_line_id text; v_golden text;
BEGIN
  SELECT id INTO v_line_id FROM public."ProductLine" WHERE code = p_product_line_code;
  IF v_line_id IS NULL THEN
    RAISE EXCEPTION 'Dòng sản phẩm không hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  IF p_classification = 'GOLDEN_REFERENCE' THEN
    v_golden := private.next_golden_code(p_product_line_code);
  END IF;
  RETURN QUERY
  INSERT INTO public."ReferenceArtwork" (
    "title", "productLineId", "classification", "goldenCode", "style", "tags", "collection", "notes",
    "imageStatus", "storageKey", "originalFilename", "mimeType", "width", "height", "fileSizeBytes",
    "sha256", "uploadedAt", "previewKey", "thumbKey", "previewSizeBytes"
  ) VALUES (
    p_title, v_line_id, p_classification, v_golden, p_style, COALESCE(p_tags, '{}'), p_collection, p_notes,
    CASE WHEN p_image IS NULL THEN 'AWAITING_UPLOAD' ELSE 'UPLOADED' END::public."ImageStatus",
    p_image->>'storageKey', p_image->>'originalFilename', p_image->>'mimeType',
    (p_image->>'width')::integer, (p_image->>'height')::integer, (p_image->>'fileSizeBytes')::integer,
    p_image->>'sha256', CASE WHEN p_image IS NULL THEN NULL ELSE now() END,
    p_image->>'previewKey', p_image->>'thumbKey', (p_image->>'previewSizeBytes')::integer
  ) RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.attach_original_image(p_id text, p_image jsonb) RETURNS SETOF "ReferenceArtwork"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_status public."ImageStatus";
BEGIN
  SELECT "imageStatus" INTO v_status FROM public."ReferenceArtwork" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy tham chiếu.' USING ERRCODE = 'P0001';
  END IF;
  IF v_status <> 'AWAITING_UPLOAD' THEN
    RAISE EXCEPTION 'Tham chiếu đã có ảnh gốc. Ảnh gốc được bảo toàn và không thể thay thế.' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY
  UPDATE public."ReferenceArtwork" SET
    "imageStatus" = 'UPLOADED',
    "storageKey" = p_image->>'storageKey',
    "originalFilename" = p_image->>'originalFilename',
    "mimeType" = p_image->>'mimeType',
    "width" = (p_image->>'width')::integer,
    "height" = (p_image->>'height')::integer,
    "fileSizeBytes" = (p_image->>'fileSizeBytes')::integer,
    "sha256" = p_image->>'sha256',
    "uploadedAt" = now(),
    "previewKey" = p_image->>'previewKey',
    "thumbKey" = p_image->>'thumbKey',
    "previewSizeBytes" = (p_image->>'previewSizeBytes')::integer
  WHERE id = p_id
  RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.update_reference_metadata(
  p_id text,
  p_title text,
  p_product_line_code text,
  p_classification "ReferenceClassification",
  p_style text DEFAULT NULL,
  p_tags text[] DEFAULT '{}',
  p_collection text DEFAULT NULL,
  p_notes text DEFAULT NULL
) RETURNS SETOF "ReferenceArtwork"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_line_id text; v_current_golden text; v_found boolean;
BEGIN
  SELECT true, "goldenCode" INTO v_found, v_current_golden FROM public."ReferenceArtwork" WHERE id = p_id FOR UPDATE;
  IF v_found IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy tham chiếu.' USING ERRCODE = 'P0001';
  END IF;
  SELECT id INTO v_line_id FROM public."ProductLine" WHERE code = p_product_line_code;
  IF v_line_id IS NULL THEN
    RAISE EXCEPTION 'Dòng sản phẩm không hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  -- A Golden Reference code is assigned once and then kept stable, even if reclassified.
  IF p_classification = 'GOLDEN_REFERENCE' AND v_current_golden IS NULL THEN
    v_current_golden := private.next_golden_code(p_product_line_code);
  END IF;
  RETURN QUERY
  UPDATE public."ReferenceArtwork" SET
    "title" = p_title, "productLineId" = v_line_id, "classification" = p_classification,
    "goldenCode" = v_current_golden, "style" = p_style, "tags" = COALESCE(p_tags, '{}'),
    "collection" = p_collection, "notes" = p_notes
  WHERE id = p_id
  RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.create_founder_evaluation(
  p_reference_id text,
  p_aesthetic_score integer,
  p_commercial_score integer,
  p_confidence "Confidence",
  p_positive_signals text[] DEFAULT '{}',
  p_negative_signals text[] DEFAULT '{}',
  p_comment text DEFAULT NULL
) RETURNS SETOF "ExpertEvaluation"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public."ReferenceArtwork" WHERE id = p_reference_id) THEN
    RAISE EXCEPTION 'Không tìm thấy tham chiếu.' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY
  INSERT INTO public."ExpertEvaluation" (
    "code", "referenceArtworkId", "evaluatorType", "aestheticScore", "commercialScore",
    "confidence", "positiveSignals", "negativeSignals", "comment"
  ) VALUES (
    private.next_evaluation_code(), p_reference_id, 'FOUNDER', p_aesthetic_score, p_commercial_score,
    p_confidence, COALESCE(p_positive_signals, '{}'), COALESCE(p_negative_signals, '{}'), p_comment
  ) RETURNING *;
END $$;

-- Internal: insert one rule version with its links.
CREATE OR REPLACE FUNCTION private.insert_rule_version(
  p_rule_code text, p_version integer, p_statement text, p_rationale text, p_status public."RuleStatus",
  p_change_note text, p_product_line_codes text[], p_source_evaluation_ids text[]
) RETURNS public."ExpertRule"
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_rule public."ExpertRule"; v_missing integer;
BEGIN
  SELECT COUNT(*) INTO v_missing FROM unnest(COALESCE(p_source_evaluation_ids, '{}')) AS s(id)
    WHERE NOT EXISTS (SELECT 1 FROM public."ExpertEvaluation" e WHERE e.id = s.id);
  IF v_missing > 0 THEN
    RAISE EXCEPTION 'Một số đánh giá nguồn không tồn tại.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public."ExpertRule" ("ruleCode", "version", "isCurrent", "statement", "rationale", "status", "changeNote")
  VALUES (p_rule_code, p_version, true, p_statement, p_rationale, p_status, p_change_note)
  RETURNING * INTO v_rule;
  INSERT INTO public."_ExpertRuleToProductLine" ("A", "B")
    SELECT v_rule.id, pl.id FROM public."ProductLine" pl WHERE pl.code = ANY (COALESCE(p_product_line_codes, '{}'));
  INSERT INTO public."_RuleSourceEvaluations" ("A", "B")
    SELECT DISTINCT s.id, v_rule.id FROM unnest(COALESCE(p_source_evaluation_ids, '{}')) AS s(id);
  RETURN v_rule;
END $$;
REVOKE ALL ON FUNCTION private.insert_rule_version(text, integer, text, text, public."RuleStatus", text, text[], text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.insert_rule_version(text, integer, text, text, public."RuleStatus", text, text[], text[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_rule(
  p_statement text,
  p_rationale text DEFAULT NULL,
  p_product_line_codes text[] DEFAULT '{}',
  p_source_evaluation_ids text[] DEFAULT '{}'
) RETURNS SETOF "ExpertRule"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  RETURN NEXT private.insert_rule_version(
    private.next_rule_code(), 1, p_statement, p_rationale, 'PROPOSED', 'Tạo mới', p_product_line_codes, p_source_evaluation_ids);
END $$;

CREATE OR REPLACE FUNCTION public.revise_rule(
  p_rule_code text,
  p_statement text,
  p_change_note text,
  p_rationale text DEFAULT NULL,
  p_product_line_codes text[] DEFAULT '{}',
  p_source_evaluation_ids text[] DEFAULT '{}'
) RETURNS SETOF "ExpertRule"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_current public."ExpertRule";
BEGIN
  SELECT * INTO v_current FROM public."ExpertRule" WHERE "ruleCode" = p_rule_code AND "isCurrent" FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy quy tắc.' USING ERRCODE = 'P0001';
  END IF;
  IF v_current.status = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Quy tắc đã lưu trữ không thể chỉnh sửa.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public."ExpertRule" SET "isCurrent" = false WHERE id = v_current.id;
  -- Editing business knowledge always requires re-approval.
  RETURN NEXT private.insert_rule_version(
    p_rule_code, v_current.version + 1, p_statement, p_rationale, 'PROPOSED', p_change_note,
    p_product_line_codes, p_source_evaluation_ids);
END $$;

CREATE OR REPLACE FUNCTION public.set_rule_status(p_rule_code text, p_status "RuleStatus") RETURNS SETOF "ExpertRule"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_current public."ExpertRule"; v_lines text[]; v_sources text[]; v_note text;
BEGIN
  SELECT * INTO v_current FROM public."ExpertRule" WHERE "ruleCode" = p_rule_code AND "isCurrent" FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy quy tắc.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT (
       (p_status = 'CONFIRMED' AND v_current.status = 'PROPOSED')
    OR (p_status = 'ARCHIVED' AND v_current.status IN ('PROPOSED', 'CONFIRMED'))
  ) THEN
    RAISE EXCEPTION 'Không thể chuyển quy tắc từ trạng thái % sang %.', v_current.status, p_status USING ERRCODE = 'P0001';
  END IF;
  SELECT COALESCE(array_agg(pl.code), '{}') INTO v_lines
    FROM public."_ExpertRuleToProductLine" j JOIN public."ProductLine" pl ON pl.id = j."B" WHERE j."A" = v_current.id;
  SELECT COALESCE(array_agg(j."A"), '{}') INTO v_sources FROM public."_RuleSourceEvaluations" j WHERE j."B" = v_current.id;
  v_note := CASE p_status WHEN 'CONFIRMED' THEN 'Nhà sáng lập phê duyệt' ELSE 'Lưu trữ' END;
  UPDATE public."ExpertRule" SET "isCurrent" = false WHERE id = v_current.id;
  RETURN NEXT private.insert_rule_version(
    p_rule_code, v_current.version + 1, v_current.statement, v_current.rationale, p_status, v_note, v_lines, v_sources);
END $$;

-- Safe, parameterised search (avoids building PostgREST filter strings from user input).
CREATE OR REPLACE FUNCTION public.search_references(
  p_q text DEFAULT NULL,
  p_product_line text DEFAULT NULL,
  p_classification "ReferenceClassification" DEFAULT NULL,
  p_image_status "ImageStatus" DEFAULT NULL
) RETURNS SETOF "ReferenceArtwork"
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT r.* FROM public."ReferenceArtwork" r
  JOIN public."ProductLine" pl ON pl.id = r."productLineId"
  WHERE (p_product_line IS NULL OR pl.code = p_product_line)
    AND (p_classification IS NULL OR r.classification = p_classification)
    AND (p_image_status IS NULL OR r."imageStatus" = p_image_status)
    AND (
      p_q IS NULL OR btrim(p_q) = ''
      OR r.title ILIKE '%' || btrim(p_q) || '%'
      OR r.style ILIKE '%' || btrim(p_q) || '%'
      OR r.collection ILIKE '%' || btrim(p_q) || '%'
      OR r."goldenCode" ILIKE '%' || btrim(p_q) || '%'
      OR lower(btrim(p_q)) = ANY (r.tags)
    )
  ORDER BY r.classification, r."createdAt" DESC;
$$;

-- Dashboard counts in one round trip (RLS applies: non-members see zeros).
CREATE OR REPLACE FUNCTION public.knowledge_stats() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'founderEvaluations', (SELECT COUNT(*) FROM public."ExpertEvaluation" WHERE "evaluatorType" = 'FOUNDER'),
    'goldenReferences',   (SELECT COUNT(*) FROM public."ReferenceArtwork" WHERE classification = 'GOLDEN_REFERENCE'),
    'references',         (SELECT COUNT(*) FROM public."ReferenceArtwork"),
    'awaitingUpload',     (SELECT COUNT(*) FROM public."ReferenceArtwork" WHERE "imageStatus" = 'AWAITING_UPLOAD'),
    'confirmedRules',     (SELECT COUNT(*) FROM public."ExpertRule" WHERE "isCurrent" AND status = 'CONFIRMED'),
    'proposedRules',      (SELECT COUNT(*) FROM public."ExpertRule" WHERE "isCurrent" AND status = 'PROPOSED'),
    'originalBytes',      (SELECT COALESCE(SUM("fileSizeBytes"), 0) FROM public."ReferenceArtwork"),
    'previewBytes',       (SELECT COALESCE(SUM("previewSizeBytes"), 0) FROM public."ReferenceArtwork")
  );
$$;

REVOKE ALL ON FUNCTION public.create_reference(text, text, "ReferenceClassification", text, text[], text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.attach_original_image(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_reference_metadata(text, text, text, "ReferenceClassification", text, text[], text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_founder_evaluation(text, integer, integer, "Confidence", text[], text[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_rule(text, text, text[], text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revise_rule(text, text, text, text, text[], text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_rule_status(text, "RuleStatus") FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.search_references(text, text, "ReferenceClassification", "ImageStatus") FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.knowledge_stats() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.forbid_evaluation_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_rule_version() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_reference_original() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_reference(text, text, "ReferenceClassification", text, text[], text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attach_original_image(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_reference_metadata(text, text, text, "ReferenceClassification", text, text[], text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_founder_evaluation(text, integer, integer, "Confidence", text[], text[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_rule(text, text, text[], text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revise_rule(text, text, text, text, text[], text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_rule_status(text, "RuleStatus") TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_references(text, text, "ReferenceClassification", "ImageStatus") TO authenticated;
GRANT EXECUTE ON FUNCTION public.knowledge_stats() TO authenticated;
