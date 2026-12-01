-- HOMIES Phase 05 — Master Artwork Library & Release. ADDITIVE ONLY.
-- The library is derived from Phase 04 approvals (no second approval workflow): an ACTIVE ArtworkApproval creates or
-- re-points a MasterArtwork (stable code per artwork plan). Revocation clears the pointer; history is kept.

-- ---------------------------------------------------------------------------
-- 1. Roles: FOUNDER (founder/admin), EDITOR (designer/staff), VIEWER (read only)
-- ---------------------------------------------------------------------------
ALTER TABLE "AppMember" DROP CONSTRAINT IF EXISTS "AppMember_role_check";
ALTER TABLE "AppMember" ADD CONSTRAINT "AppMember_role_check" CHECK ("role" IN ('FOUNDER', 'EDITOR', 'VIEWER'));

CREATE OR REPLACE FUNCTION public.is_app_writer() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public."AppMember" m WHERE m."userId" = (SELECT auth.uid()) AND m.role IN ('FOUNDER', 'EDITOR'));
$$;
REVOKE ALL ON FUNCTION public.is_app_writer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_app_writer() TO authenticated;

CREATE OR REPLACE FUNCTION public.app_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT m.role FROM public."AppMember" m WHERE m."userId" = (SELECT auth.uid());
$$;
REVOKE ALL ON FUNCTION public.app_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_role() TO authenticated;

-- Every write policy that only required membership now requires a writer (VIEWER becomes read-only, including
-- storage uploads and AI budget reservations). Read policies are unchanged.
DO $$
DECLARE p record; q text; w text;
BEGIN
  FOR p IN SELECT schemaname, tablename, policyname, cmd, qual, with_check FROM pg_policies
           WHERE schemaname IN ('public', 'storage') AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
             AND (COALESCE(qual, '') LIKE '%is_app_member()%' OR COALESCE(with_check, '') LIKE '%is_app_member()%') LOOP
    q := replace(p.qual, 'is_app_member()', 'is_app_writer()');
    w := replace(p.with_check, 'is_app_member()', 'is_app_writer()');
    IF p.cmd = 'INSERT' THEN
      EXECUTE format('ALTER POLICY %I ON %I.%I WITH CHECK (%s)', p.policyname, p.schemaname, p.tablename, w);
    ELSIF p.cmd = 'DELETE' THEN
      EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)', p.policyname, p.schemaname, p.tablename, q);
    ELSE
      EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s) WITH CHECK (%s)', p.policyname, p.schemaname, p.tablename, q, COALESCE(w, q));
    END IF;
  END LOOP;
END $$;

-- Protected settings and founder knowledge: founder only.
ALTER POLICY "members update settings" ON "ApplicationSetting" USING ((SELECT public.is_app_founder())) WITH CHECK ((SELECT public.is_app_founder()));
ALTER POLICY "members create settings" ON "ApplicationSetting" WITH CHECK ((SELECT public.is_app_founder()));
ALTER POLICY "members update product line profiles" ON "ProductLine" USING ((SELECT public.is_app_founder())) WITH CHECK ((SELECT public.is_app_founder()));
ALTER POLICY "members create founder evaluations" ON "ExpertEvaluation" WITH CHECK ((SELECT public.is_app_founder()) AND "evaluatorType" = 'FOUNDER');

-- Only a founder confirms an expert rule (proposals by anyone stay PROPOSED).
CREATE OR REPLACE FUNCTION public.guard_rule_confirmation() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'CONFIRMED' AND NOT public.is_app_founder() AND (SELECT auth.uid()) IS NOT NULL THEN
    RAISE EXCEPTION 'Chỉ nhà sáng lập được xác nhận quy tắc chuyên gia.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ExpertRule_confirm_guard" BEFORE INSERT ON "ExpertRule" FOR EACH ROW EXECUTE FUNCTION public.guard_rule_confirmation();

-- ---------------------------------------------------------------------------
-- 2. Stable identifiers (counter rows: atomic under concurrency, never renumbered)
-- ---------------------------------------------------------------------------
CREATE TABLE private."IdentifierCounter" ("prefix" TEXT PRIMARY KEY, "last" INTEGER NOT NULL);
REVOKE ALL ON private."IdentifierCounter" FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON private."IdentifierCounter" TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.next_identifier(p_prefix text) RETURNS text
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO private."IdentifierCounter" ("prefix", "last") VALUES (p_prefix, 1)
  ON CONFLICT ("prefix") DO UPDATE SET "last" = private."IdentifierCounter"."last" + 1
  RETURNING p_prefix || '-' || lpad("last"::text, 4, '0');
$$;
REVOKE ALL ON FUNCTION private.next_identifier(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.next_identifier(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.line_prefix(p_code text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT 'HM-' || CASE p_code WHEN 'LIVING_SET' THEN 'LIVING' ELSE p_code END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Library tables
-- ---------------------------------------------------------------------------
CREATE TABLE "MasterCollection" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "code"            TEXT NOT NULL UNIQUE,
  "projectId"       TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"         TEXT NOT NULL UNIQUE REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "name"            TEXT NOT NULL,
  "productLineCode" TEXT NOT NULL,
  "productType"     TEXT NOT NULL,
  "expectedCount"   INTEGER NOT NULL CHECK ("expectedCount" >= 2),
  "identity"        JSONB,
  "createdAt"       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "MasterArtwork" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "code"             TEXT NOT NULL UNIQUE,
  "artworkPlanId"    TEXT NOT NULL UNIQUE REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "projectId"        TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"          TEXT NOT NULL REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "collectionId"     TEXT REFERENCES "MasterCollection" ("id") ON DELETE RESTRICT,
  "productLineCode"  TEXT NOT NULL,
  "title"            TEXT NOT NULL CHECK (length(btrim("title")) > 0),
  "style"            TEXT,
  "tags"             TEXT[] NOT NULL DEFAULT '{}',
  "currentApprovalId" TEXT UNIQUE REFERENCES "ArtworkApproval" ("id") ON DELETE RESTRICT,
  "status"           TEXT NOT NULL DEFAULT 'ACTIVE' CHECK ("status" IN ('ACTIVE', 'REVOKED', 'ARCHIVED')),
  "printStatus"      TEXT NOT NULL DEFAULT 'DIGITAL_QC_PASSED'
                     CHECK ("printStatus" IN ('DIGITAL_QC_PASSED', 'PRINT_SPEC_CHECKED', 'PRINT_SAMPLE_PENDING', 'PRINT_SAMPLE_APPROVED')),
  "statusReason"     TEXT,
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  "updatedAt"        timestamptz NOT NULL DEFAULT now(),
  CHECK (("status" = 'ACTIVE') <= ("currentApprovalId" IS NOT NULL))
);
CREATE INDEX "MasterArtwork_line_idx" ON "MasterArtwork" ("productLineCode", "status");
CREATE INDEX "MasterArtwork_collection_idx" ON "MasterArtwork" ("collectionId");

CREATE TABLE "MasterArtworkEvent" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "masterArtworkId" TEXT NOT NULL REFERENCES "MasterArtwork" ("id") ON DELETE RESTRICT,
  "action"          TEXT NOT NULL CHECK ("action" IN ('APPROVED', 'NEW_APPROVED_VERSION', 'REVOKED', 'METADATA_UPDATED', 'PRINT_STATUS', 'ARCHIVED', 'RESTORED')),
  "approvalId"      TEXT REFERENCES "ArtworkApproval" ("id") ON DELETE RESTRICT,
  "detail"          JSONB NOT NULL DEFAULT '{}',
  "createdBy"       uuid DEFAULT auth.uid(),
  "createdAt"       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "MasterArtworkEvent_master_idx" ON "MasterArtworkEvent" ("masterArtworkId", "createdAt");

CREATE TABLE "ArtworkExportEvent" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "kind"            TEXT NOT NULL CHECK ("kind" IN ('ORIGINAL', 'PREVIEW', 'PRODUCTION', 'COLLECTION_PACKAGE', 'HANDOVER')),
  "profile"         TEXT NOT NULL CHECK ("profile" IN ('INTERNAL', 'EXTERNAL')),
  "masterArtworkId" TEXT REFERENCES "MasterArtwork" ("id") ON DELETE RESTRICT,
  "collectionId"    TEXT REFERENCES "MasterCollection" ("id") ON DELETE RESTRICT,
  "files"           JSONB NOT NULL DEFAULT '[]',
  "manifest"        JSONB,
  "status"          TEXT NOT NULL CHECK ("status" IN ('COMPLETED', 'FAILED')),
  "errorMessage"    TEXT,
  "createdBy"       uuid DEFAULT auth.uid(),
  "createdAt"       timestamptz NOT NULL DEFAULT now(),
  CHECK ("masterArtworkId" IS NOT NULL OR "collectionId" IS NOT NULL)
);
CREATE INDEX "ArtworkExportEvent_master_idx" ON "ArtworkExportEvent" ("masterArtworkId", "createdAt");
CREATE INDEX "ArtworkExportEvent_collection_idx" ON "ArtworkExportEvent" ("collectionId", "createdAt");

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['MasterCollection', 'MasterArtwork', 'MasterArtworkEvent', 'ArtworkExportEvent'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    EXECUTE format('REVOKE DELETE, TRUNCATE ON %I FROM authenticated', t);
    EXECUTE format('CREATE POLICY "members read" ON %I FOR SELECT TO authenticated USING ((SELECT public.is_app_member()))', t);
    EXECUTE format('CREATE POLICY "founders insert" ON %I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_founder()))', t);
  END LOOP;
END $$;
CREATE POLICY "founders update" ON "MasterArtwork" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_founder())) WITH CHECK ((SELECT public.is_app_founder()));
REVOKE UPDATE ON "MasterCollection", "MasterArtworkEvent", "ArtworkExportEvent" FROM authenticated;
CREATE TRIGGER "MasterCollection_immutable" BEFORE UPDATE OR DELETE ON "MasterCollection" FOR EACH ROW EXECUTE FUNCTION public.forbid_change();
CREATE TRIGGER "MasterArtworkEvent_immutable" BEFORE UPDATE OR DELETE ON "MasterArtworkEvent" FOR EACH ROW EXECUTE FUNCTION public.forbid_change();
CREATE TRIGGER "ArtworkExportEvent_immutable" BEFORE UPDATE OR DELETE ON "ArtworkExportEvent" FOR EACH ROW EXECUTE FUNCTION public.forbid_change();

-- Identity never changes; the approval pointer may only reference an ACTIVE approval of the same artwork plan.
CREATE OR REPLACE FUNCTION public.guard_master_artwork() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Master Artwork không được xóa (có thể lưu trữ).' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.code <> OLD.code OR NEW."artworkPlanId" <> OLD."artworkPlanId" OR NEW."projectId" <> OLD."projectId"
     OR NEW."briefId" <> OLD."briefId" OR NEW."productLineCode" <> OLD."productLineCode" OR NEW."createdAt" <> OLD."createdAt"
     OR NEW."collectionId" IS DISTINCT FROM OLD."collectionId" THEN
    RAISE EXCEPTION 'Mã và nguồn gốc của Master Artwork là bất biến.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."currentApprovalId" IS NOT NULL AND NEW."currentApprovalId" IS DISTINCT FROM OLD."currentApprovalId" AND NOT EXISTS (
    SELECT 1 FROM public."ArtworkApproval" a WHERE a.id = NEW."currentApprovalId" AND a."artworkPlanId" = NEW."artworkPlanId" AND a.status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Chỉ trỏ tới phê duyệt đang hiệu lực của đúng artwork.' USING ERRCODE = 'P0001';
  END IF;
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "MasterArtwork_guard" BEFORE UPDATE OR DELETE ON "MasterArtwork" FOR EACH ROW EXECUTE FUNCTION public.guard_master_artwork();

-- ---------------------------------------------------------------------------
-- 4. Library sync from Phase 04 approvals (runs inside the approval transaction)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.library_on_approval(p_approval_id text) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE a public."ArtworkApproval"; p public."ArtworkPlan"; pr public."DesignProject"; b public."DesignBrief";
  line text; n_plans integer; col_id text; m public."MasterArtwork";
BEGIN
  SELECT * INTO a FROM public."ArtworkApproval" WHERE id = p_approval_id;
  SELECT * INTO p FROM public."ArtworkPlan" WHERE id = a."artworkPlanId";
  SELECT * INTO pr FROM public."DesignProject" WHERE id = a."projectId";
  SELECT * INTO b FROM public."DesignBrief" WHERE id = a."briefId";
  SELECT code INTO line FROM public."ProductLine" WHERE id = pr."productLineId";
  SELECT COUNT(*) INTO n_plans FROM public."ArtworkPlan" WHERE "briefId" = a."briefId";
  PERFORM pg_advisory_xact_lock(hashtext('homies-library-' || a."briefId"));
  IF n_plans >= 2 THEN
    SELECT id INTO col_id FROM public."MasterCollection" WHERE "briefId" = a."briefId";
    IF col_id IS NULL THEN
      INSERT INTO public."MasterCollection" ("code", "projectId", "briefId", "name", "productLineCode", "productType", "expectedCount", "identity")
      VALUES (private.next_identifier('HM-CB'), pr.id, b.id, COALESCE(NULLIF(pr."collectionName", ''), pr.name), line, pr."productType"::text, n_plans,
              b.content->'collectionIdentity')
      RETURNING id INTO col_id;
    END IF;
  END IF;
  SELECT * INTO m FROM public."MasterArtwork" WHERE "artworkPlanId" = a."artworkPlanId" FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public."MasterArtwork" ("code", "artworkPlanId", "projectId", "briefId", "collectionId", "productLineCode", "title", "style", "currentApprovalId")
    VALUES (private.next_identifier(private.line_prefix(line)), p.id, pr.id, b.id, col_id, line,
            CASE WHEN n_plans >= 2 THEN pr.name || ' — ' || p."exactText" ELSE pr.name END, pr."preferredStyle", a.id)
    RETURNING * INTO m;
    INSERT INTO public."MasterArtworkEvent" ("masterArtworkId", "action", "approvalId", "detail")
    VALUES (m.id, 'APPROVED', a.id, jsonb_build_object('versionId', a."versionId", 'sha256', a.sha256));
  ELSE
    -- A new approved version re-points the stable master; print checks restart for the new pixels.
    UPDATE public."MasterArtwork" SET "currentApprovalId" = a.id, status = 'ACTIVE', "printStatus" = 'DIGITAL_QC_PASSED', "statusReason" = NULL
     WHERE id = m.id;
    INSERT INTO public."MasterArtworkEvent" ("masterArtworkId", "action", "approvalId", "detail")
    VALUES (m.id, 'NEW_APPROVED_VERSION', a.id, jsonb_build_object('versionId', a."versionId", 'sha256', a.sha256));
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.library_on_approval(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.library_on_approval(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.approval_library_sync() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE m public."MasterArtwork";
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'ACTIVE' THEN
    PERFORM private.library_on_approval(NEW.id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'ACTIVE' AND NEW.status = 'REVOKED' THEN
    SELECT * INTO m FROM public."MasterArtwork" WHERE "currentApprovalId" = NEW.id;
    IF FOUND THEN
      UPDATE public."MasterArtwork" SET "currentApprovalId" = NULL,
             status = CASE WHEN status = 'ARCHIVED' THEN 'ARCHIVED' ELSE 'REVOKED' END, "statusReason" = NEW."revokeReason"
       WHERE id = m.id;
      INSERT INTO public."MasterArtworkEvent" ("masterArtworkId", "action", "approvalId", "detail")
      VALUES (m.id, 'REVOKED', NEW.id, jsonb_build_object('reason', NEW."revokeReason"));
    END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "ArtworkApproval_library" AFTER INSERT OR UPDATE ON "ArtworkApproval" FOR EACH ROW EXECUTE FUNCTION public.approval_library_sync();

-- Backfill existing ACTIVE approvals (oldest first, so codes follow approval order).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public."ArtworkApproval" WHERE status = 'ACTIVE' ORDER BY "approvedAt" LOOP
    PERFORM private.library_on_approval(r.id);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Founder operations (SECURITY INVOKER; RLS + triggers apply)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_master_metadata(p_id text, p_title text, p_style text, p_tags text[]) RETURNS SETOF "MasterArtwork"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE old public."MasterArtwork";
BEGIN
  SELECT * INTO old FROM public."MasterArtwork" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy Master Artwork.' USING ERRCODE = 'P0001'; END IF;
  IF p_title IS NULL OR length(btrim(p_title)) = 0 THEN RAISE EXCEPTION 'Tên artwork không được trống.' USING ERRCODE = 'P0001'; END IF;
  UPDATE public."MasterArtwork" SET title = btrim(p_title), style = NULLIF(btrim(p_style), ''),
         tags = COALESCE((SELECT array_agg(DISTINCT btrim(x)) FROM unnest(p_tags) x WHERE length(btrim(x)) > 0), '{}')
   WHERE id = p_id;
  INSERT INTO public."MasterArtworkEvent" ("masterArtworkId", "action", "detail")
  VALUES (p_id, 'METADATA_UPDATED', jsonb_build_object('before', jsonb_build_object('title', old.title, 'style', old.style, 'tags', old.tags)));
  RETURN QUERY SELECT * FROM public."MasterArtwork" WHERE id = p_id;
END $$;

-- Print validation: physical sample approval needs a written human confirmation.
CREATE OR REPLACE FUNCTION public.set_master_print_status(p_id text, p_status text, p_note text, p_detail jsonb DEFAULT '{}') RETURNS SETOF "MasterArtwork"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE m public."MasterArtwork";
BEGIN
  SELECT * INTO m FROM public."MasterArtwork" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy Master Artwork.' USING ERRCODE = 'P0001'; END IF;
  IF m.status <> 'ACTIVE' THEN RAISE EXCEPTION 'Chỉ cập nhật kiểm tra in cho artwork đang được phê duyệt.' USING ERRCODE = 'P0001'; END IF;
  IF p_status NOT IN ('DIGITAL_QC_PASSED', 'PRINT_SPEC_CHECKED', 'PRINT_SAMPLE_PENDING', 'PRINT_SAMPLE_APPROVED') THEN
    RAISE EXCEPTION 'Trạng thái in không hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  IF p_status = 'PRINT_SAMPLE_APPROVED' AND (p_note IS NULL OR length(btrim(p_note)) < 5) THEN
    RAISE EXCEPTION 'Hãy ghi bằng chứng in thử (nhà cung cấp, chất liệu, ngày, nhận xét).' USING ERRCODE = 'P0001';
  END IF;
  IF p_status = 'PRINT_SAMPLE_APPROVED' AND m."printStatus" NOT IN ('PRINT_SPEC_CHECKED', 'PRINT_SAMPLE_PENDING') THEN
    RAISE EXCEPTION 'Hãy kiểm tra thông số nhà in trước khi xác nhận mẫu in.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public."MasterArtwork" SET "printStatus" = p_status WHERE id = p_id;
  INSERT INTO public."MasterArtworkEvent" ("masterArtworkId", "action", "approvalId", "detail")
  VALUES (p_id, 'PRINT_STATUS', m."currentApprovalId", COALESCE(p_detail, '{}') || jsonb_build_object('from', m."printStatus", 'to', p_status, 'note', NULLIF(btrim(p_note), '')));
  RETURN QUERY SELECT * FROM public."MasterArtwork" WHERE id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.archive_master_artwork(p_id text, p_archive boolean, p_reason text) RETURNS SETOF "MasterArtwork"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE m public."MasterArtwork";
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN RAISE EXCEPTION 'Hãy ghi lý do.' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO m FROM public."MasterArtwork" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy Master Artwork.' USING ERRCODE = 'P0001'; END IF;
  UPDATE public."MasterArtwork"
     SET status = CASE WHEN p_archive THEN 'ARCHIVED' WHEN "currentApprovalId" IS NOT NULL THEN 'ACTIVE' ELSE 'REVOKED' END,
         "statusReason" = btrim(p_reason)
   WHERE id = p_id;
  INSERT INTO public."MasterArtworkEvent" ("masterArtworkId", "action", "detail")
  VALUES (p_id, CASE WHEN p_archive THEN 'ARCHIVED' ELSE 'RESTORED' END, jsonb_build_object('reason', btrim(p_reason)));
  RETURN QUERY SELECT * FROM public."MasterArtwork" WHERE id = p_id;
END $$;

-- Export audit. Official exports (completed) require ACTIVE masters with an ACTIVE approval; a collection package
-- requires every artwork of the collection (no duplicate may fill a missing slot).
CREATE OR REPLACE FUNCTION public.record_export(
  p_kind text, p_profile text, p_master_id text, p_collection_id text, p_files jsonb, p_manifest jsonb, p_status text, p_error text DEFAULT NULL
) RETURNS SETOF "ArtworkExportEvent"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE c public."MasterCollection"; n_ok integer;
BEGIN
  IF p_status = 'COMPLETED' THEN
    IF p_master_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public."MasterArtwork" m JOIN public."ArtworkApproval" a ON a.id = m."currentApprovalId"
      WHERE m.id = p_master_id AND m.status = 'ACTIVE' AND a.status = 'ACTIVE'
    ) THEN
      RAISE EXCEPTION 'Artwork không ở trạng thái đã phê duyệt: không thể bàn giao chính thức.' USING ERRCODE = 'P0001';
    END IF;
    IF p_collection_id IS NOT NULL THEN
      SELECT * INTO c FROM public."MasterCollection" WHERE id = p_collection_id;
      SELECT COUNT(DISTINCT m."artworkPlanId") INTO n_ok FROM public."MasterArtwork" m JOIN public."ArtworkApproval" a ON a.id = m."currentApprovalId"
       WHERE m."collectionId" = c.id AND m.status = 'ACTIVE' AND a.status = 'ACTIVE';
      IF n_ok <> c."expectedCount" THEN
        RAISE EXCEPTION 'Bộ sưu tập chưa đầy đủ: %/% artwork đã phê duyệt.', n_ok, c."expectedCount" USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;
  RETURN QUERY INSERT INTO public."ArtworkExportEvent" ("kind", "profile", "masterArtworkId", "collectionId", "files", "manifest", "status", "errorMessage")
  VALUES (p_kind, p_profile, p_master_id, p_collection_id, COALESCE(p_files, '[]'), p_manifest, p_status, NULLIF(left(p_error, 1000), ''))
  RETURNING *;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.update_master_metadata(text, text, text, text[])',
    'public.set_master_print_status(text, text, text, jsonb)',
    'public.archive_master_artwork(text, boolean, text)',
    'public.record_export(text, text, text, text, jsonb, jsonb, text, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['guard_rule_confirmation', 'guard_master_artwork', 'approval_library_sync'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I() FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 6. Storage usage (adds approved / rejected breakdowns) and health
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.homies_storage_usage() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'buckets', COALESCE((
      SELECT jsonb_object_agg(bucket_id, jsonb_build_object('bytes', bytes, 'objects', n))
      FROM (SELECT bucket_id, SUM(COALESCE((metadata->>'size')::bigint, 0)) AS bytes, COUNT(*) AS n
            FROM storage.objects WHERE bucket_id IN ('homies-references', 'homies-previews', 'homies-candidates')
            GROUP BY bucket_id) s), '{}'::jsonb),
    'candidateOriginalBytes', (SELECT COALESCE(SUM("fileSizeBytes"), 0) FROM public."ArtworkVersion"),
    'candidatePreviewBytes', (SELECT COALESCE(SUM("previewSizeBytes"), 0) FROM public."ArtworkVersion"),
    'approvedOriginalBytes', (SELECT COALESCE(SUM(v."fileSizeBytes"), 0) FROM public."ArtworkVersion" v
                              WHERE EXISTS (SELECT 1 FROM public."ArtworkApproval" a WHERE a."versionId" = v.id AND a.status = 'ACTIVE')),
    'rejectedCandidateBytes', (SELECT COALESCE(SUM(v."fileSizeBytes" + v."previewSizeBytes"), 0) FROM public."ArtworkVersion" v
                               JOIN public."ArtworkCandidate" c ON c.id = v."candidateId"
                               WHERE c.status IN ('REJECTED', 'ARCHIVED')
                                 AND NOT EXISTS (SELECT 1 FROM public."ArtworkApproval" a WHERE a."versionId" = v.id)),
    'quotaBytes', private.setting_int('storageQuotaMb', 1024)::bigint * 1048576
  );
$$;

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
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
