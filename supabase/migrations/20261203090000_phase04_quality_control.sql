-- HOMIES Phase 04 — Quality Control & Approval. ADDITIVE ONLY.
-- Same security model as Phases 01–03: RLS on every table (members only, anon nothing, no DELETE), history rows
-- immutable (triggers), multi-step writes are SECURITY INVOKER functions. Protected transitions (approval, revocation,
-- collection approval, golden promotion, rubric activation) are validated by BEFORE triggers, so a direct REST insert
-- or update cannot bypass the gate. Approvals reference existing immutable objects: no image is copied or moved.

-- ---------------------------------------------------------------------------
-- 1. Roles
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_app_founder() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public."AppMember" m WHERE m."userId" = (SELECT auth.uid()) AND m.role = 'FOUNDER');
$$;
REVOKE ALL ON FUNCTION public.is_app_founder() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_app_founder() TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Types
-- ---------------------------------------------------------------------------
CREATE TYPE "QcStatus" AS ENUM ('PASS', 'FAIL', 'WARNING', 'NOT_CHECKED', 'REQUIRES_HUMAN_REVIEW');

-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------
-- Deterministic technical QC of ONE immutable version (measured values stored in "checks"). Re-running creates a new
-- report; reports never transfer to another version (a new image = new version id = no report).
CREATE TABLE "ArtworkQcReport" (
  "id"            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "versionId"     TEXT NOT NULL REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "projectId"     TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "artworkPlanId" TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "sha256"        TEXT CHECK ("sha256" IS NULL OR "sha256" ~ '^[0-9a-f]{64}$'),
  "status"        "QcStatus" NOT NULL,
  "textMethod"    TEXT NOT NULL CHECK ("textMethod" IN ('TEXT_LAYER', 'AI_TEXT')),
  "checks"        JSONB NOT NULL CHECK (jsonb_typeof("checks") = 'array'),
  "requirements"  JSONB NOT NULL DEFAULT '{}',
  "createdBy"     uuid DEFAULT auth.uid(),
  "createdAt"     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "ArtworkQcReport_version_idx" ON "ArtworkQcReport" ("versionId", "createdAt");

-- Human visual confirmations (append-only; the latest row per key counts).
CREATE TABLE "ArtworkHumanCheck" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "versionId"    TEXT NOT NULL REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "checkKey"     TEXT NOT NULL CHECK ("checkKey" IN ('EXACT_TEXT', 'SIGNATURE', 'VISUAL_DEFECTS')),
  "status"       TEXT NOT NULL CHECK ("status" IN ('PASS', 'FAIL')),
  "note"         TEXT,
  "observedText" TEXT,
  "createdBy"    uuid DEFAULT auth.uid(),
  "createdAt"    timestamptz NOT NULL DEFAULT now(),
  CHECK ("status" = 'PASS' OR length(btrim(COALESCE("note", ''))) > 0)
);
CREATE INDEX "ArtworkHumanCheck_version_idx" ON "ArtworkHumanCheck" ("versionId", "checkKey", "createdAt");

-- AI (or manual-import, or mock) visual + commercial evaluation of ONE version. Raw scores are immutable.
CREATE TABLE "ArtworkAiEvaluation" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "versionId"        TEXT NOT NULL REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "projectId"        TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "artworkPlanId"    TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "sha256"           TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "provider"         "AiProvider" NOT NULL,
  "model"            TEXT,
  "mode"             TEXT NOT NULL CHECK ("mode" IN ('STANDARD', 'PREMIUM', 'ADJUDICATION', 'MANUAL_IMPORT')),
  "crossCheckKey"    TEXT,
  "independent"      BOOLEAN NOT NULL DEFAULT true,
  "status"           TEXT NOT NULL CHECK ("status" IN ('COMPLETED', 'INCOMPLETE')),
  "aestheticScore"   INTEGER CHECK ("aestheticScore" BETWEEN 0 AND 100),
  "commercialScore"  INTEGER CHECK ("commercialScore" BETWEEN 0 AND 100),
  "confidence"       "Confidence",
  "rubricId"         TEXT REFERENCES "EvaluationRubric" ("id") ON DELETE RESTRICT,
  "rubricVersion"    TEXT,
  "rubricTotal"      INTEGER CHECK ("rubricTotal" BETWEEN 0 AND 100),
  "criteria"         JSONB NOT NULL DEFAULT '[]',
  "result"           JSONB NOT NULL DEFAULT '{}',
  "knowledgeContext" JSONB NOT NULL DEFAULT '{}',
  "incompleteReason" TEXT,
  "usageLogId"       TEXT REFERENCES "AiUsageLog" ("id") ON DELETE RESTRICT,
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  CHECK (("status" = 'COMPLETED') = ("aestheticScore" IS NOT NULL AND "commercialScore" IS NOT NULL AND "confidence" IS NOT NULL)),
  CHECK ("status" = 'COMPLETED' OR length(btrim(COALESCE("incompleteReason", ''))) > 0)
);
CREATE INDEX "ArtworkAiEvaluation_version_idx" ON "ArtworkAiEvaluation" ("versionId", "createdAt");
CREATE INDEX "ArtworkAiEvaluation_cross_idx" ON "ArtworkAiEvaluation" ("crossCheckKey") WHERE "crossCheckKey" IS NOT NULL;

-- Founder assessment of ONE version (explicit scores, no defaults). Never overwrites AI scores.
CREATE TABLE "FounderArtworkEvaluation" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "versionId"           TEXT NOT NULL REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "projectId"           TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "artworkPlanId"       TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "sha256"              TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "aestheticScore"      INTEGER NOT NULL CHECK ("aestheticScore" BETWEEN 0 AND 100),
  "commercialScore"     INTEGER NOT NULL CHECK ("commercialScore" BETWEEN 0 AND 100),
  "confidence"          "Confidence" NOT NULL,
  "firstImpression"     TEXT,
  "positiveSignals"     TEXT[] NOT NULL DEFAULT '{}',
  "negativeSignals"     TEXT[] NOT NULL DEFAULT '{}',
  "commercialRationale" TEXT,
  "recommendations"     TEXT,
  "decision"            TEXT NOT NULL CHECK ("decision" IN ('APPROVE', 'NEEDS_REFINEMENT', 'REJECT', 'UNDECIDED')),
  "comments"            TEXT,
  "aiScoresVisible"     BOOLEAN NOT NULL,
  "createdBy"           uuid NOT NULL DEFAULT auth.uid(),
  "createdAt"           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "FounderArtworkEvaluation_version_idx" ON "FounderArtworkEvaluation" ("versionId", "createdAt");

CREATE TABLE "ArtworkPairwisePreference" (
  "id"         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"  TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "versionAId" TEXT NOT NULL REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "versionBId" TEXT NOT NULL REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "preference" TEXT NOT NULL CHECK ("preference" IN ('A', 'B', 'BOTH', 'NEITHER')),
  "reason"     TEXT NOT NULL CHECK (length(btrim("reason")) > 0),
  "blind"      BOOLEAN NOT NULL DEFAULT true,
  "createdBy"  uuid DEFAULT auth.uid(),
  "createdAt"  timestamptz NOT NULL DEFAULT now(),
  CHECK ("versionAId" <> "versionBId")
);

-- Optional bounded automatic refinement (explicit opt-in, ≤ 2 cycles, cost ceiling). Never approves anything.
CREATE TABLE "QualityLoopRun" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "candidateId"     TEXT NOT NULL REFERENCES "ArtworkCandidate" ("id") ON DELETE RESTRICT,
  "projectId"       TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "startVersionId"  TEXT NOT NULL REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "imageProvider"   "AiProvider" NOT NULL CHECK ("imageProvider" <> 'MANUAL'),
  "visionProvider"  "AiProvider" NOT NULL CHECK ("visionProvider" <> 'MANUAL'),
  "maxCycles"       INTEGER NOT NULL CHECK ("maxCycles" BETWEEN 1 AND 2),
  "costCeilingVnd"  INTEGER NOT NULL CHECK ("costCeilingVnd" >= 0),
  "minImprovement"  INTEGER NOT NULL DEFAULT 2 CHECK ("minImprovement" BETWEEN 0 AND 50),
  "status"          TEXT NOT NULL DEFAULT 'RUNNING' CHECK ("status" IN ('RUNNING', 'COMPLETED', 'STOPPED', 'CANCELLED')),
  "cycles"          JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof("cycles") = 'array'),
  "stopReason"      TEXT,
  "requestKey"      TEXT NOT NULL UNIQUE CHECK (length("requestKey") >= 8),
  "createdBy"       uuid DEFAULT auth.uid(),
  "createdAt"       timestamptz NOT NULL DEFAULT now(),
  "updatedAt"       timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_array_length("cycles") <= "maxCycles")
);
CREATE UNIQUE INDEX "QualityLoopRun_one_running" ON "QualityLoopRun" ("candidateId") WHERE "status" = 'RUNNING';

-- Version-specific approval record. Inserted only through the gate trigger; revocable with reason; never deleted.
CREATE TABLE "ArtworkApproval" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "versionId"           TEXT NOT NULL REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "candidateId"         TEXT NOT NULL REFERENCES "ArtworkCandidate" ("id") ON DELETE RESTRICT,
  "artworkPlanId"       TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "projectId"           TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"             TEXT NOT NULL REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "sha256"              TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "storageKey"          TEXT NOT NULL,
  "qcReportId"          TEXT NOT NULL REFERENCES "ArtworkQcReport" ("id") ON DELETE RESTRICT,
  "founderEvaluationId" TEXT NOT NULL REFERENCES "FounderArtworkEvaluation" ("id") ON DELETE RESTRICT,
  "aiEvaluationIds"     TEXT[] NOT NULL DEFAULT '{}',
  "humanCheckIds"       TEXT[] NOT NULL DEFAULT '{}',
  "qualityTarget"       INTEGER NOT NULL,
  "overrideReason"      TEXT,
  "notes"               TEXT,
  "printValidation"     TEXT NOT NULL DEFAULT 'PENDING' CHECK ("printValidation" IN ('PENDING', 'PASSED', 'FAILED')),
  "status"              TEXT NOT NULL DEFAULT 'ACTIVE' CHECK ("status" IN ('ACTIVE', 'REVOKED')),
  "requestKey"          TEXT NOT NULL UNIQUE CHECK (length("requestKey") >= 8),
  "approvedBy"          uuid NOT NULL DEFAULT auth.uid(),
  "approvedAt"          timestamptz NOT NULL DEFAULT now(),
  "revokedBy"           uuid,
  "revokedAt"           timestamptz,
  "revokeReason"        TEXT,
  CHECK (("status" = 'REVOKED') = ("revokedAt" IS NOT NULL))
);
CREATE UNIQUE INDEX "ArtworkApproval_one_active_per_plan" ON "ArtworkApproval" ("artworkPlanId") WHERE "status" = 'ACTIVE';
CREATE INDEX "ArtworkApproval_version_idx" ON "ArtworkApproval" ("versionId");

-- Combo / custom collection: approved only when every artwork of the approved brief has an ACTIVE approval.
CREATE TABLE "CollectionApproval" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"    TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"      TEXT NOT NULL REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "approvalIds"  TEXT[] NOT NULL,
  "checks"       JSONB NOT NULL,
  "notes"        TEXT,
  "status"       TEXT NOT NULL DEFAULT 'ACTIVE' CHECK ("status" IN ('ACTIVE', 'REVOKED')),
  "requestKey"   TEXT NOT NULL UNIQUE CHECK (length("requestKey") >= 8),
  "approvedBy"   uuid NOT NULL DEFAULT auth.uid(),
  "approvedAt"   timestamptz NOT NULL DEFAULT now(),
  "revokedBy"    uuid,
  "revokedAt"    timestamptz,
  "revokeReason" TEXT
);
CREATE UNIQUE INDEX "CollectionApproval_one_active_per_brief" ON "CollectionApproval" ("briefId") WHERE "status" = 'ACTIVE';

-- Golden Reference promotion of an approved version (re-uses the stored original; no file duplicate).
ALTER TABLE "ReferenceArtwork" ADD COLUMN "sourceArtworkVersionId" TEXT REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT;
CREATE UNIQUE INDEX "ReferenceArtwork_sourceArtworkVersionId_key" ON "ReferenceArtwork" ("sourceArtworkVersionId") WHERE "sourceArtworkVersionId" IS NOT NULL;

CREATE TABLE "GoldenPromotion" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "versionId"           TEXT NOT NULL UNIQUE REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "approvalId"          TEXT NOT NULL REFERENCES "ArtworkApproval" ("id") ON DELETE RESTRICT,
  "founderEvaluationId" TEXT NOT NULL REFERENCES "FounderArtworkEvaluation" ("id") ON DELETE RESTRICT,
  "referenceId"         TEXT NOT NULL REFERENCES "ReferenceArtwork" ("id") ON DELETE RESTRICT,
  "productLineCode"     TEXT NOT NULL,
  "style"               TEXT,
  "reason"              TEXT NOT NULL CHECK (length(btrim("reason")) > 0),
  "meetsSuggestion"     BOOLEAN NOT NULL,
  "createdBy"           uuid DEFAULT auth.uid(),
  "createdAt"           timestamptz NOT NULL DEFAULT now()
);

-- Expert-knowledge feedback from founder ARTWORK evaluations (rules stay PROPOSED until the founder confirms them).
ALTER TABLE "RuleProposal" ADD COLUMN "sourceArtworkEvaluationIds" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "RuleProposal" ADD COLUMN "details" JSONB;

-- ---------------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ArtworkQcReport', 'ArtworkHumanCheck', 'ArtworkAiEvaluation', 'FounderArtworkEvaluation',
                           'ArtworkPairwisePreference', 'QualityLoopRun', 'ArtworkApproval', 'CollectionApproval', 'GoldenPromotion'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    EXECUTE format('REVOKE DELETE, TRUNCATE ON %I FROM authenticated', t);
    EXECUTE format('CREATE POLICY "members read" ON %I FOR SELECT TO authenticated USING ((SELECT public.is_app_member()))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['ArtworkQcReport', 'ArtworkHumanCheck', 'ArtworkAiEvaluation', 'ArtworkPairwisePreference', 'QualityLoopRun'] LOOP
    EXECUTE format('CREATE POLICY "members insert" ON %I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_member()))', t);
  END LOOP;
  -- Founder-only decisions.
  FOREACH t IN ARRAY ARRAY['FounderArtworkEvaluation', 'ArtworkApproval', 'CollectionApproval', 'GoldenPromotion'] LOOP
    EXECUTE format('CREATE POLICY "founders insert" ON %I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_founder()))', t);
  END LOOP;
END $$;

CREATE POLICY "members update" ON "QualityLoopRun" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "founders update" ON "ArtworkApproval" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_founder())) WITH CHECK ((SELECT public.is_app_founder()));
CREATE POLICY "founders update" ON "CollectionApproval" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_founder())) WITH CHECK ((SELECT public.is_app_founder()));
REVOKE UPDATE ON "ArtworkQcReport", "ArtworkHumanCheck", "ArtworkAiEvaluation", "FounderArtworkEvaluation",
  "ArtworkPairwisePreference", "GoldenPromotion" FROM authenticated;

-- Rubric activation: founders may change ONLY the status column (trigger below validates the transition).
GRANT UPDATE ("status") ON "EvaluationRubric" TO authenticated;
CREATE POLICY "founders update status" ON "EvaluationRubric" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_founder())) WITH CHECK ((SELECT public.is_app_founder()));

-- ---------------------------------------------------------------------------
-- 5. Protection triggers
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ArtworkQcReport', 'ArtworkHumanCheck', 'ArtworkAiEvaluation', 'FounderArtworkEvaluation',
                           'ArtworkPairwisePreference', 'GoldenPromotion'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION public.forbid_change()', t || '_immutable', t);
  END LOOP;
END $$;

-- Evaluations, checks and preferences must describe the exact stored bytes of their version.
CREATE OR REPLACE FUNCTION public.guard_version_record() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v public."ArtworkVersion";
BEGIN
  SELECT * INTO v FROM public."ArtworkVersion" WHERE id = NEW."versionId";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy phiên bản artwork.' USING ERRCODE = 'P0001';
  END IF;
  -- Field access is per table (PL/pgSQL does not short-circuit references to missing record fields).
  IF TG_TABLE_NAME = 'ArtworkHumanCheck' THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME IN ('ArtworkAiEvaluation', 'FounderArtworkEvaluation') THEN
    IF to_jsonb(NEW)->>'sha256' IS DISTINCT FROM v.sha256 THEN
      RAISE EXCEPTION 'Đánh giá không khớp mã băm của phiên bản (ảnh đã thay đổi).' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF to_jsonb(NEW)->>'projectId' IS DISTINCT FROM v."projectId" OR to_jsonb(NEW)->>'artworkPlanId' IS DISTINCT FROM v."artworkPlanId" THEN
    RAISE EXCEPTION 'Bản ghi không thuộc đúng dự án / artwork của phiên bản.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkQcReport_version" BEFORE INSERT ON "ArtworkQcReport" FOR EACH ROW EXECUTE FUNCTION public.guard_version_record();
CREATE TRIGGER "ArtworkHumanCheck_version" BEFORE INSERT ON "ArtworkHumanCheck" FOR EACH ROW EXECUTE FUNCTION public.guard_version_record();
CREATE TRIGGER "ArtworkAiEvaluation_version" BEFORE INSERT ON "ArtworkAiEvaluation" FOR EACH ROW EXECUTE FUNCTION public.guard_version_record();
CREATE TRIGGER "FounderArtworkEvaluation_version" BEFORE INSERT ON "FounderArtworkEvaluation" FOR EACH ROW EXECUTE FUNCTION public.guard_version_record();

CREATE OR REPLACE FUNCTION public.guard_pairwise() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT COUNT(*) FROM public."ArtworkVersion" WHERE id IN (NEW."versionAId", NEW."versionBId") AND "projectId" = NEW."projectId") <> 2 THEN
    RAISE EXCEPTION 'Hai phiên bản phải thuộc cùng dự án.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkPairwisePreference_guard" BEFORE INSERT ON "ArtworkPairwisePreference" FOR EACH ROW EXECUTE FUNCTION public.guard_pairwise();

CREATE OR REPLACE FUNCTION public.guard_quality_loop() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Vòng lặp chất lượng không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'cycles' - 'stopReason' - 'updatedAt') <> (to_jsonb(OLD) - 'status' - 'cycles' - 'stopReason' - 'updatedAt') THEN
    RAISE EXCEPTION 'Không được thay đổi cấu hình vòng lặp đã bắt đầu.' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.status <> 'RUNNING' THEN
    RAISE EXCEPTION 'Vòng lặp đã kết thúc.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_array_length(NEW.cycles) < jsonb_array_length(OLD.cycles) THEN
    RAISE EXCEPTION 'Lịch sử vòng lặp không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "QualityLoopRun_guard" BEFORE UPDATE OR DELETE ON "QualityLoopRun" FOR EACH ROW EXECUTE FUNCTION public.guard_quality_loop();

-- An approved candidate cannot be rejected or archived while its approval is active (revoke first).
CREATE OR REPLACE FUNCTION public.guard_candidate_approval() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status IN ('REJECTED', 'ARCHIVED') AND OLD.status NOT IN ('REJECTED', 'ARCHIVED') AND EXISTS (
    SELECT 1 FROM public."ArtworkApproval" a WHERE a."candidateId" = NEW.id AND a.status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Phương án này có phiên bản đã được phê duyệt. Hãy thu hồi phê duyệt (có lý do) trước.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkCandidate_approval_guard" BEFORE UPDATE ON "ArtworkCandidate" FOR EACH ROW EXECUTE FUNCTION public.guard_candidate_approval();

-- The source of a promoted Golden Reference never changes.
CREATE OR REPLACE FUNCTION public.guard_reference_source() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW."sourceArtworkVersionId" IS DISTINCT FROM OLD."sourceArtworkVersionId" THEN
    RAISE EXCEPTION 'Nguồn của Golden Reference không thể thay đổi.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ReferenceArtwork_source_guard" BEFORE UPDATE ON "ReferenceArtwork" FOR EACH ROW EXECUTE FUNCTION public.guard_reference_source();

-- Rubric versions: criteria immutable; status PROPOSED→ACTIVE→RETIRED (or PROPOSED→RETIRED) by a founder.
CREATE OR REPLACE FUNCTION public.guard_rubric() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Phiên bản rubric không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - 'status') <> (to_jsonb(OLD) - 'status') THEN
    RAISE EXCEPTION 'Phiên bản rubric là bất biến. Hãy tạo phiên bản mới.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT ((OLD.status = 'PROPOSED' AND NEW.status IN ('ACTIVE', 'RETIRED')) OR (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED')
          OR NEW.status = OLD.status) THEN
    RAISE EXCEPTION 'Không thể chuyển rubric từ % sang %.', OLD.status, NEW.status USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "EvaluationRubric_guard" BEFORE UPDATE OR DELETE ON "EvaluationRubric" FOR EACH ROW EXECUTE FUNCTION public.guard_rubric();

-- ---------------------------------------------------------------------------
-- 6. Final quality gate (single source of truth; used by the UI and enforced by the approval trigger)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approval_gate(p_version_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v public."ArtworkVersion"; c public."ArtworkCandidate"; p public."ArtworkPlan"; b public."DesignBrief";
  r public."ArtworkQcReport"; f public."FounderArtworkEvaluation";
  blockers text[] := '{}'; reasons text[] := '{}'; k text; item jsonb; st text;
  h_text public."ArtworkHumanCheck"; h_sig public."ArtworkHumanCheck"; h_vis public."ArtworkHumanCheck";
  last_blocking_ai timestamptz; target integer; ai_ids text[]; human_ids text[] := '{}';
  mandatory text[] := ARRAY['file_exists', 'file_integrity', 'decode', 'mime_type', 'format', 'file_size', 'dimensions',
                            'aspect_ratio', 'orientation', 'artwork_identifier', 'brief_linkage', 'version_integrity', 'storage'];
BEGIN
  SELECT * INTO v FROM public."ArtworkVersion" WHERE id = p_version_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('blockers', jsonb_build_array('Không tìm thấy phiên bản artwork.'), 'needsOverride', false, 'eligible', false);
  END IF;
  SELECT * INTO c FROM public."ArtworkCandidate" WHERE id = v."candidateId";
  SELECT * INTO p FROM public."ArtworkPlan" WHERE id = v."artworkPlanId";
  SELECT * INTO b FROM public."DesignBrief" WHERE id = p."briefId";
  IF b.status <> 'APPROVED' OR NOT b."isCurrent" THEN
    blockers := array_append(blockers, ('Phiên bản không thuộc Master Design Brief hiện tại đã được duyệt.')::text);
  END IF;
  IF c.status IN ('REJECTED', 'ARCHIVED') THEN
    blockers := array_append(blockers, ('Phương án đã bị loại hoặc lưu trữ.')::text);
  END IF;

  -- Technical QC (latest report for THIS version, measured on the same bytes).
  SELECT * INTO r FROM public."ArtworkQcReport" WHERE "versionId" = v.id ORDER BY "createdAt" DESC LIMIT 1;
  IF NOT FOUND THEN
    blockers := array_append(blockers, ('Chưa chạy kiểm tra kỹ thuật cho phiên bản này.')::text);
  ELSE
    IF r.sha256 IS DISTINCT FROM v.sha256 THEN
      blockers := array_append(blockers, ('Kiểm tra kỹ thuật: tệp đọc được không khớp mã băm SHA-256 đã lưu.')::text);
    END IF;
    FOREACH k IN ARRAY mandatory LOOP
      SELECT e INTO item FROM jsonb_array_elements(r.checks) e WHERE e->>'key' = k LIMIT 1;
      st := COALESCE(item->>'status', 'NOT_CHECKED');
      IF st NOT IN ('PASS', 'WARNING') THEN
        blockers := blockers || format('Kiểm tra kỹ thuật “%s”: %s.', COALESCE(item->>'label', k),
          CASE st WHEN 'FAIL' THEN 'không đạt' WHEN 'NOT_CHECKED' THEN 'chưa kiểm tra' ELSE 'cần người kiểm tra' END);
      END IF;
    END LOOP;
    FOR item IN SELECT e FROM jsonb_array_elements(r.checks) e
                WHERE e->>'status' = 'FAIL' AND NOT (e->>'key' = ANY (mandatory)) AND e->>'key' NOT IN ('exact_text', 'homies_signature') LOOP
      blockers := array_append(blockers, (format('Kiểm tra kỹ thuật “%s”: không đạt.', item->>'label'))::text);
    END LOOP;

    -- Exact Vietnamese text: never automatically correct; a human confirmation is always required.
    SELECT * INTO h_text FROM public."ArtworkHumanCheck" WHERE "versionId" = v.id AND "checkKey" = 'EXACT_TEXT' ORDER BY "createdAt" DESC LIMIT 1;
    SELECT e INTO item FROM jsonb_array_elements(r.checks) e WHERE e->>'key' = 'exact_text' LIMIT 1;
    st := COALESCE(item->>'status', 'NOT_CHECKED');
    IF st = 'FAIL' THEN
      blockers := array_append(blockers, ('Chữ trên artwork không khớp nguyên văn chữ đã duyệt.')::text);
    ELSIF h_text.id IS NULL THEN
      blockers := array_append(blockers, ('Cần xác nhận bằng mắt chữ tiếng Việt (từng dấu).')::text);
    ELSIF h_text.status = 'FAIL' THEN
      blockers := array_append(blockers, ('Chữ đã được xác nhận là SAI.')::text);
    END IF;
    IF h_text.id IS NOT NULL THEN human_ids := array_append(human_ids, h_text.id); END IF;

    -- HOMIES signature: deterministic metadata PASS, otherwise a human confirmation.
    SELECT * INTO h_sig FROM public."ArtworkHumanCheck" WHERE "versionId" = v.id AND "checkKey" = 'SIGNATURE' ORDER BY "createdAt" DESC LIMIT 1;
    SELECT e INTO item FROM jsonb_array_elements(r.checks) e WHERE e->>'key' = 'homies_signature' LIMIT 1;
    st := COALESCE(item->>'status', 'NOT_CHECKED');
    IF h_sig.id IS NOT NULL AND h_sig.status = 'FAIL' THEN
      blockers := array_append(blockers, ('Chữ ký HOMIES đã được xác nhận là chưa đúng.')::text);
    ELSIF st = 'FAIL' THEN
      blockers := array_append(blockers, ('Chữ ký HOMIES không đạt kiểm tra.')::text);
    ELSIF st NOT IN ('PASS', 'WARNING') AND (h_sig.id IS NULL OR h_sig.status <> 'PASS') THEN
      blockers := array_append(blockers, ('Cần xác nhận bằng mắt chữ ký HOMIES.')::text);
    END IF;
    IF h_sig.id IS NOT NULL THEN human_ids := array_append(human_ids, h_sig.id); END IF;
  END IF;

  -- Required human visual inspection (defects, duplicate signature, slogan, watermark, overlap).
  SELECT * INTO h_vis FROM public."ArtworkHumanCheck" WHERE "versionId" = v.id AND "checkKey" = 'VISUAL_DEFECTS' ORDER BY "createdAt" DESC LIMIT 1;
  SELECT MAX("createdAt") INTO last_blocking_ai FROM public."ArtworkAiEvaluation" a
   WHERE a."versionId" = v.id AND a.status = 'COMPLETED' AND EXISTS (
     SELECT 1 FROM jsonb_array_elements(COALESCE(a.result->'technicalIssues', '[]'::jsonb)) i WHERE i->>'severity' = 'BLOCKING');
  IF h_vis.id IS NULL THEN
    blockers := array_append(blockers, ('Cần kiểm tra bằng mắt: lỗi hình ảnh, chữ ký lặp, slogan hoặc watermark lạ.')::text);
  ELSIF h_vis.status = 'FAIL' THEN
    blockers := array_append(blockers, ('Kiểm tra bằng mắt: còn lỗi chưa xử lý.')::text);
  ELSIF last_blocking_ai IS NOT NULL AND h_vis."createdAt" < last_blocking_ai THEN
    blockers := array_append(blockers, ('AI phát hiện lỗi nghiêm trọng sau lần kiểm tra bằng mắt gần nhất: cần xem lại.')::text);
  END IF;
  IF h_vis.id IS NOT NULL THEN human_ids := array_append(human_ids, h_vis.id); END IF;

  -- Founder assessment of this exact version.
  SELECT * INTO f FROM public."FounderArtworkEvaluation" WHERE "versionId" = v.id ORDER BY "createdAt" DESC LIMIT 1;
  IF NOT FOUND THEN
    blockers := array_append(blockers, ('Chưa có đánh giá của nhà sáng lập cho phiên bản này.')::text);
  ELSIF f.decision IN ('NEEDS_REFINEMENT', 'REJECT') THEN
    blockers := array_append(blockers, ('Đánh giá gần nhất của nhà sáng lập: cần chỉnh sửa hoặc loại.')::text);
  END IF;

  -- Suggested target: below it the founder may still approve, with a recorded reason (AI never blocks).
  target := private.setting_int('qualityTargetScore', 95);
  IF f.id IS NOT NULL AND (f."aestheticScore" < target OR f."commercialScore" < target) THEN
    reasons := array_append(reasons, (format('Điểm nhà sáng lập (%s/%s) dưới mục tiêu %s.', f."aestheticScore", f."commercialScore", target))::text);
  END IF;
  SELECT COALESCE(array_agg(a.id ORDER BY a."createdAt"), '{}') INTO ai_ids FROM public."ArtworkAiEvaluation" a
   WHERE a."versionId" = v.id AND a.status = 'COMPLETED';
  IF EXISTS (SELECT 1 FROM public."ArtworkAiEvaluation" a WHERE a."versionId" = v.id AND a.status = 'COMPLETED' AND a.provider <> 'MOCK'
             AND (a."aestheticScore" < target OR a."commercialScore" < target)) THEN
    reasons := array_append(reasons, (format('Có đánh giá AI dưới mục tiêu %s.', target))::text);
  END IF;

  RETURN jsonb_build_object(
    'eligible', cardinality(blockers) = 0,
    'blockers', to_jsonb(blockers),
    'needsOverride', cardinality(reasons) > 0,
    'overrideReasons', to_jsonb(reasons),
    'qualityTarget', target,
    'qcReportId', r.id,
    'founderEvaluationId', f.id,
    'humanCheckIds', to_jsonb(human_ids),
    'aiEvaluationIds', to_jsonb(ai_ids),
    'sha256', v.sha256
  );
END $$;

CREATE OR REPLACE FUNCTION public.guard_artwork_approval() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE g jsonb; v public."ArtworkVersion"; p public."ArtworkPlan";
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Phê duyệt không được xóa (có thể thu hồi với lý do).' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_app_founder() THEN
    RAISE EXCEPTION 'Chỉ nhà sáng lập được phê duyệt hoặc thu hồi phê duyệt.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'ACTIVE' AND NEW.status = 'REVOKED' AND length(btrim(COALESCE(NEW."revokeReason", ''))) > 0
       AND NEW."revokedBy" = auth.uid() AND NEW."revokedAt" IS NOT NULL
       AND (to_jsonb(NEW) - 'status' - 'revokedBy' - 'revokedAt' - 'revokeReason')
         = (to_jsonb(OLD) - 'status' - 'revokedBy' - 'revokedAt' - 'revokeReason') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Phê duyệt là bất biến; chỉ được thu hồi (kèm lý do).' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v FROM public."ArtworkVersion" WHERE id = NEW."versionId";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy phiên bản artwork.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO p FROM public."ArtworkPlan" WHERE id = v."artworkPlanId";
  g := public.approval_gate(v.id);
  IF jsonb_array_length(g->'blockers') > 0 THEN
    RAISE EXCEPTION 'Chưa đủ điều kiện phê duyệt: %', (SELECT string_agg(x, ' | ') FROM jsonb_array_elements_text(g->'blockers') x)
      USING ERRCODE = 'P0001';
  END IF;
  IF (g->>'needsOverride')::boolean AND length(btrim(COALESCE(NEW."overrideReason", ''))) = 0 THEN
    RAISE EXCEPTION 'Điểm dưới mục tiêu chất lượng: hãy ghi lý do phê duyệt vượt mục tiêu.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status <> 'ACTIVE' OR NEW."printValidation" <> 'PENDING' OR NEW."revokedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'Phê duyệt mới phải ở trạng thái hiệu lực; kiểm tra in thực tế luôn bắt đầu là PENDING.' USING ERRCODE = 'P0001';
  END IF;
  -- Identity fields are taken from the database, never from the client.
  NEW."candidateId" := v."candidateId";
  NEW."artworkPlanId" := v."artworkPlanId";
  NEW."projectId" := v."projectId";
  NEW."briefId" := p."briefId";
  NEW.sha256 := v.sha256;
  NEW."storageKey" := v."storageKey";
  NEW."qcReportId" := g->>'qcReportId';
  NEW."founderEvaluationId" := g->>'founderEvaluationId';
  NEW."aiEvaluationIds" := ARRAY(SELECT jsonb_array_elements_text(g->'aiEvaluationIds'));
  NEW."humanCheckIds" := ARRAY(SELECT jsonb_array_elements_text(g->'humanCheckIds'));
  NEW."qualityTarget" := (g->>'qualityTarget')::integer;
  NEW."approvedBy" := auth.uid();
  NEW."approvedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkApproval_guard" BEFORE INSERT OR UPDATE OR DELETE ON "ArtworkApproval"
  FOR EACH ROW EXECUTE FUNCTION public.guard_artwork_approval();

CREATE OR REPLACE FUNCTION public.guard_collection_approval() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n_plans integer; n_ok integer; k text;
  required text[] := ARRAY['characterConsistency', 'paletteConsistency', 'typographyConsistency', 'decorativeConsistency',
                           'brandConsistency', 'individualVariation', 'collectionIdentity', 'exactMessages'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Phê duyệt bộ sưu tập không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.is_app_founder() THEN
    RAISE EXCEPTION 'Chỉ nhà sáng lập được phê duyệt bộ sưu tập.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'ACTIVE' AND NEW.status = 'REVOKED' AND length(btrim(COALESCE(NEW."revokeReason", ''))) > 0
       AND NEW."revokedAt" IS NOT NULL
       AND (to_jsonb(NEW) - 'status' - 'revokedBy' - 'revokedAt' - 'revokeReason')
         = (to_jsonb(OLD) - 'status' - 'revokedBy' - 'revokedAt' - 'revokeReason') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Phê duyệt bộ sưu tập là bất biến; chỉ được thu hồi (kèm lý do).' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."DesignBrief" WHERE id = NEW."briefId" AND "projectId" = NEW."projectId" AND status = 'APPROVED' AND "isCurrent") THEN
    RAISE EXCEPTION 'Bộ sưu tập phải thuộc brief hiện tại đã duyệt.' USING ERRCODE = 'P0001';
  END IF;
  SELECT COUNT(*) INTO n_plans FROM public."ArtworkPlan" WHERE "briefId" = NEW."briefId";
  IF n_plans < 2 THEN
    RAISE EXCEPTION 'Chỉ áp dụng cho combo / bộ sưu tập (từ 2 artwork).' USING ERRCODE = 'P0001';
  END IF;
  -- Every artwork must be individually approved: one good artwork never hides another's defect.
  SELECT COUNT(DISTINCT a."artworkPlanId") INTO n_ok FROM public."ArtworkApproval" a
   WHERE a."briefId" = NEW."briefId" AND a.status = 'ACTIVE' AND a.id = ANY (NEW."approvalIds");
  IF n_ok <> n_plans OR cardinality(NEW."approvalIds") <> n_plans THEN
    RAISE EXCEPTION 'Bộ sưu tập chưa đầy đủ: %/% artwork đã được phê duyệt riêng.', n_ok, n_plans USING ERRCODE = 'P0001';
  END IF;
  FOREACH k IN ARRAY required LOOP
    IF COALESCE(NEW.checks->>k, '') <> 'PASS' THEN
      RAISE EXCEPTION 'Kiểm tra bộ sưu tập chưa đạt: %.', k USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  NEW."approvedBy" := auth.uid();
  NEW."approvedAt" := now();
  NEW.status := 'ACTIVE';
  RETURN NEW;
END $$;
CREATE TRIGGER "CollectionApproval_guard" BEFORE INSERT OR UPDATE OR DELETE ON "CollectionApproval"
  FOR EACH ROW EXECUTE FUNCTION public.guard_collection_approval();

CREATE OR REPLACE FUNCTION public.guard_golden_promotion() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT public.is_app_founder() THEN
    RAISE EXCEPTION 'Chỉ nhà sáng lập được nâng cấp Golden Reference.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."ArtworkApproval" WHERE id = NEW."approvalId" AND "versionId" = NEW."versionId" AND status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Chỉ phiên bản đang được phê duyệt mới có thể thành Golden Reference.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."FounderArtworkEvaluation" WHERE id = NEW."founderEvaluationId" AND "versionId" = NEW."versionId") THEN
    RAISE EXCEPTION 'Đánh giá của nhà sáng lập không thuộc phiên bản này.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "GoldenPromotion_guard" BEFORE INSERT ON "GoldenPromotion" FOR EACH ROW EXECUTE FUNCTION public.guard_golden_promotion();

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['guard_version_record', 'guard_pairwise', 'guard_quality_loop', 'guard_candidate_approval',
                           'guard_reference_source', 'guard_rubric', 'guard_artwork_approval', 'guard_collection_approval',
                           'guard_golden_promotion'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I() FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 7. Write functions (SECURITY INVOKER: RLS + triggers apply)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_artwork_version(
  p_version_id text, p_request_key text, p_notes text DEFAULT NULL, p_override_reason text DEFAULT NULL
) RETURNS SETOF "ArtworkApproval"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v public."ArtworkVersion";
BEGIN
  IF EXISTS (SELECT 1 FROM public."ArtworkApproval" WHERE "requestKey" = p_request_key) THEN
    RAISE EXCEPTION 'Yêu cầu phê duyệt này đã được gửi.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v FROM public."ArtworkVersion" WHERE id = p_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy phiên bản artwork.' USING ERRCODE = 'P0001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('homies-approval-' || v."artworkPlanId"));
  IF EXISTS (SELECT 1 FROM public."ArtworkApproval" WHERE "artworkPlanId" = v."artworkPlanId" AND status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Artwork này đã có một phiên bản được phê duyệt. Hãy thu hồi trước khi phê duyệt phiên bản khác.' USING ERRCODE = 'P0001';
  END IF;
  -- Identity / gate fields are filled and verified by the guard trigger.
  RETURN QUERY INSERT INTO public."ArtworkApproval" ("versionId", "candidateId", "artworkPlanId", "projectId", "briefId", "sha256",
    "storageKey", "qcReportId", "founderEvaluationId", "qualityTarget", "overrideReason", "notes", "requestKey")
  SELECT v.id, v."candidateId", v."artworkPlanId", v."projectId", p."briefId", v.sha256, v."storageKey",
         (public.approval_gate(v.id))->>'qcReportId', (public.approval_gate(v.id))->>'founderEvaluationId', 0,
         NULLIF(btrim(p_override_reason), ''), NULLIF(btrim(p_notes), ''), p_request_key
  FROM public."ArtworkPlan" p WHERE p.id = v."artworkPlanId"
  RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.revoke_artwork_approval(p_approval_id text, p_reason text) RETURNS SETOF "ArtworkApproval"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Hãy ghi lý do thu hồi phê duyệt.' USING ERRCODE = 'P0001';
  END IF;
  -- A collection approval that includes this artwork is no longer complete.
  UPDATE public."CollectionApproval" SET status = 'REVOKED', "revokedBy" = auth.uid(), "revokedAt" = now(),
         "revokeReason" = 'Thu hồi tự động: một artwork trong bộ bị thu hồi phê duyệt (' || btrim(p_reason) || ')'
   WHERE status = 'ACTIVE' AND p_approval_id = ANY ("approvalIds");
  RETURN QUERY UPDATE public."ArtworkApproval" SET status = 'REVOKED', "revokedBy" = auth.uid(), "revokedAt" = now(), "revokeReason" = btrim(p_reason)
   WHERE id = p_approval_id AND status = 'ACTIVE'
  RETURNING *;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy phê duyệt đang hiệu lực.' USING ERRCODE = 'P0001';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.approve_collection(p_brief_id text, p_request_key text, p_checks jsonb, p_notes text DEFAULT NULL)
RETURNS SETOF "CollectionApproval"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE b public."DesignBrief";
BEGIN
  SELECT * INTO b FROM public."DesignBrief" WHERE id = p_brief_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy brief.' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY INSERT INTO public."CollectionApproval" ("projectId", "briefId", "approvalIds", "checks", "notes", "requestKey")
  VALUES (b."projectId", b.id,
          COALESCE((SELECT array_agg(a.id) FROM public."ArtworkApproval" a WHERE a."briefId" = b.id AND a.status = 'ACTIVE'), '{}'),
          COALESCE(p_checks, '{}'::jsonb), NULLIF(btrim(p_notes), ''), p_request_key)
  RETURNING *;
END $$;

-- Golden Reference promotion: a new GOLDEN_REFERENCE row that re-uses the approved original (candidates bucket) and
-- small WebP thumb/preview files (homies-previews) generated by the server. The founder's artwork evaluation is
-- recorded as the reference's FOUNDER evaluation (same scores, source noted) so retrieval can use it.
CREATE OR REPLACE FUNCTION public.promote_to_golden(
  p_version_id text, p_title text, p_style text, p_reason text, p_meets_suggestion boolean, p_image jsonb
) RETURNS SETOF "GoldenPromotion"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v public."ArtworkVersion"; a public."ArtworkApproval"; f public."FounderArtworkEvaluation"; pr public."DesignProject";
  line_code text; ref_id text := gen_random_uuid()::text; c_code text;
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Hãy ghi lý do nâng lên Golden Reference.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v FROM public."ArtworkVersion" WHERE id = p_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy phiên bản artwork.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO a FROM public."ArtworkApproval" WHERE "versionId" = v.id AND status = 'ACTIVE';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chỉ phiên bản đang được phê duyệt mới có thể thành Golden Reference.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO f FROM public."FounderArtworkEvaluation" WHERE "versionId" = v.id ORDER BY "createdAt" DESC LIMIT 1;
  SELECT * INTO pr FROM public."DesignProject" WHERE id = v."projectId";
  SELECT code INTO line_code FROM public."ProductLine" WHERE id = pr."productLineId";
  SELECT code INTO c_code FROM public."ArtworkCandidate" WHERE id = v."candidateId";
  IF NOT public.is_app_founder() THEN
    RAISE EXCEPTION 'Chỉ nhà sáng lập được nâng cấp Golden Reference.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public."ReferenceArtwork" ("id", "title", "productLineId", "classification", "goldenCode", "style", "tags", "collection", "notes",
    "imageStatus", "storageKey", "originalFilename", "mimeType", "width", "height", "fileSizeBytes", "sha256", "uploadedAt",
    "previewKey", "thumbKey", "previewSizeBytes", "sourceArtworkVersionId", "updatedAt")
  VALUES (ref_id, btrim(p_title), pr."productLineId", 'GOLDEN_REFERENCE', private.next_golden_code(line_code), NULLIF(btrim(p_style), ''),
    '{}', pr."collectionName", 'Nâng cấp từ artwork đã duyệt ' || c_code || ' v' || v."versionNumber" || '. Lý do: ' || btrim(p_reason),
    'UPLOADED', v."storageKey", c_code || '-v' || v."versionNumber", v."mimeType", v.width, v.height, v."fileSizeBytes", v.sha256, now(),
    p_image->>'previewKey', p_image->>'thumbKey', (p_image->>'previewSizeBytes')::integer, v.id, now());

  INSERT INTO public."ExpertEvaluation" ("id", "code", "referenceArtworkId", "evaluatorType", "aestheticScore", "commercialScore",
    "confidence", "positiveSignals", "negativeSignals", "comment")
  VALUES (gen_random_uuid()::text, private.next_evaluation_code(), ref_id, 'FOUNDER', f."aestheticScore", f."commercialScore", f.confidence,
    f."positiveSignals", f."negativeSignals",
    concat_ws(' ', NULLIF(f."firstImpression", ''), NULLIF(f."commercialRationale", ''), NULLIF(f.comments, ''),
              '(Nguồn: đánh giá artwork ' || f.id || ')'));

  RETURN QUERY INSERT INTO public."GoldenPromotion" ("versionId", "approvalId", "founderEvaluationId", "referenceId", "productLineCode",
    "style", "reason", "meetsSuggestion")
  VALUES (v.id, a.id, f.id, ref_id, line_code, NULLIF(btrim(p_style), ''), btrim(p_reason), COALESCE(p_meets_suggestion, false))
  RETURNING *;
END $$;

-- Rubric versions (weights validated: positive integers, unique keys, total exactly 100).
CREATE OR REPLACE FUNCTION public.create_rubric_version(p_product_line_code text, p_version text, p_criteria jsonb, p_notes text DEFAULT NULL)
RETURNS SETOF "EvaluationRubric"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE line_id text; total integer; n integer; n_keys integer;
BEGIN
  SELECT id INTO line_id FROM public."ProductLine" WHERE code = p_product_line_code;
  IF line_id IS NULL THEN
    RAISE EXCEPTION 'Dòng sản phẩm không hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_criteria) <> 'array' OR jsonb_array_length(p_criteria) = 0 OR jsonb_array_length(p_criteria) > 20 THEN
    RAISE EXCEPTION 'Rubric cần từ 1 đến 20 tiêu chí.' USING ERRCODE = 'P0001';
  END IF;
  SELECT SUM((e->>'weight')::integer), COUNT(*), COUNT(DISTINCT e->>'key') INTO total, n, n_keys FROM jsonb_array_elements(p_criteria) e;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_criteria) e WHERE COALESCE((e->>'weight')::integer, 0) <= 0
             OR length(btrim(COALESCE(e->>'key', ''))) = 0 OR length(btrim(COALESCE(e->>'label', ''))) = 0) THEN
    RAISE EXCEPTION 'Mỗi tiêu chí cần mã, tên và trọng số dương.' USING ERRCODE = 'P0001';
  END IF;
  IF n_keys <> n THEN
    RAISE EXCEPTION 'Mã tiêu chí bị trùng.' USING ERRCODE = 'P0001';
  END IF;
  IF total <> 100 THEN
    RAISE EXCEPTION 'Tổng trọng số phải bằng 100 (hiện là %).', total USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY INSERT INTO public."EvaluationRubric" ("productLineId", "version", "status", "criteria", "notes")
  VALUES (line_id, btrim(p_version), 'PROPOSED', p_criteria, NULLIF(btrim(p_notes), '')) RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.set_rubric_status(p_rubric_id text, p_status text) RETURNS SETOF "EvaluationRubric"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r public."EvaluationRubric";
BEGIN
  IF NOT public.is_app_founder() THEN
    RAISE EXCEPTION 'Chỉ nhà sáng lập được duyệt hoặc ngừng dùng rubric.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO r FROM public."EvaluationRubric" WHERE id = p_rubric_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy rubric.' USING ERRCODE = 'P0001';
  END IF;
  IF p_status = 'ACTIVE' THEN
    UPDATE public."EvaluationRubric" SET status = 'RETIRED' WHERE "productLineId" = r."productLineId" AND status = 'ACTIVE' AND id <> r.id;
  END IF;
  RETURN QUERY UPDATE public."EvaluationRubric" SET status = p_status WHERE id = r.id RETURNING *;
END $$;

-- AI-proposed rules from founder ARTWORK evaluations: always PROPOSED ExpertRule versions + RuleProposal metadata.
CREATE OR REPLACE FUNCTION public.save_artwork_rule_proposals(
  p_provider "AiProvider", p_model text, p_usage_log_id text, p_output jsonb, p_rules jsonb
) RETURNS SETOF "RuleProposal"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_run public."CreativeRun"; v_item jsonb; v_rule public."ExpertRule"; v_lines text[]; v_sources text[]; v_missing integer;
BEGIN
  INSERT INTO public."CreativeRun" ("kind", "provider", "model", "status", "usageLogId", "output")
  VALUES ('RULE_EXTRACTION', p_provider, p_model, 'SUCCEEDED', p_usage_log_id, p_output)
  RETURNING * INTO v_run;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rules) LOOP
    SELECT COALESCE(array_agg(x), '{}') INTO v_lines FROM jsonb_array_elements_text(v_item->'productLineCodes') x;
    SELECT COALESCE(array_agg(x), '{}') INTO v_sources FROM jsonb_array_elements_text(v_item->'sourceEvaluationIds') x;
    SELECT COUNT(*) INTO v_missing FROM unnest(v_sources) s(id)
      WHERE NOT EXISTS (SELECT 1 FROM public."FounderArtworkEvaluation" e WHERE e.id = s.id);
    IF v_missing > 0 OR cardinality(v_sources) = 0 THEN
      RAISE EXCEPTION 'Đề xuất quy tắc tham chiếu đánh giá artwork không tồn tại.' USING ERRCODE = 'P0001';
    END IF;
    v_rule := private.insert_rule_version(
      private.next_rule_code(), 1, v_item->>'description', v_item->>'reasoning', 'PROPOSED',
      'Đề xuất bởi AI (' || p_provider::text || ') từ đánh giá artwork — cần nhà sáng lập duyệt', v_lines, '{}');
    RETURN QUERY INSERT INTO public."RuleProposal" ("ruleCode", "runId", "title", "confidence", "uncertainty", "reasoning",
                                                    "supportingComments", "sourceEvaluationIds", "sourceArtworkEvaluationIds", "details")
    VALUES (v_rule."ruleCode", v_run.id, v_item->>'title', v_item->>'confidence', v_item->>'uncertainty', v_item->>'reasoning',
            COALESCE((SELECT array_agg(x) FROM jsonb_array_elements_text(v_item->'supportingComments') x), '{}'), '{}', v_sources,
            v_item->'details')
    RETURNING *;
  END LOOP;
END $$;

-- Paid evaluation reservation: optional per-project ceiling, then the shared monthly budget (atomic, same lock).
CREATE OR REPLACE FUNCTION public.reserve_quality_usage(
  p_provider "AiProvider", p_model text, p_operation text, p_project_id text, p_request_key text,
  p_estimated_cost_vnd integer, p_project_cap_vnd integer DEFAULT NULL
) RETURNS SETOF "AiUsageLog"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_spent numeric;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('homies-ai-budget'));
  IF p_project_cap_vnd IS NOT NULL AND p_provider IN ('OPENAI', 'GEMINI') THEN
    SELECT COALESCE(SUM(COALESCE("actualCostVnd", "estimatedCostVnd")), 0) INTO v_spent FROM public."AiUsageLog"
     WHERE "projectId" = p_project_id AND provider IN ('OPENAI', 'GEMINI')
       AND (status IN ('PENDING', 'SUCCEEDED') OR (status = 'FAILED' AND "chargeAssumed"));
    IF v_spent + p_estimated_cost_vnd > p_project_cap_vnd THEN
      RETURN QUERY INSERT INTO public."AiUsageLog"
        ("provider", "model", "operation", "projectId", "requestKey", "estimatedCostVnd", "costStatus", "status", "errorCode", "errorMessage", "completedAt")
      VALUES (p_provider, p_model, p_operation, p_project_id, p_request_key, p_estimated_cost_vnd, 'ESTIMATED', 'BLOCKED', 'PROJECT_COST_LIMIT',
              format('Vượt trần chi phí của dự án: đã dùng %s / %s VND, yêu cầu ước tính %s VND.', v_spent, p_project_cap_vnd, p_estimated_cost_vnd), now())
      RETURNING *;
      RETURN;
    END IF;
  END IF;
  RETURN QUERY SELECT * FROM public.reserve_ai_usage(p_provider, p_model, p_operation, p_project_id, p_request_key, p_estimated_cost_vnd);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.approval_gate(text)',
    'public.approve_artwork_version(text, text, text, text)',
    'public.revoke_artwork_approval(text, text)',
    'public.approve_collection(text, text, jsonb, text)',
    'public.promote_to_golden(text, text, text, text, boolean, jsonb)',
    'public.create_rubric_version(text, text, jsonb, text)',
    'public.set_rubric_status(text, text)',
    'public.save_artwork_rule_proposals("AiProvider", text, text, jsonb, jsonb)',
    'public.reserve_quality_usage("AiProvider", text, text, text, text, integer, integer)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 8. Health (adds Phase 04 tables)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.app_health() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'database', true,
    'productLines', (SELECT COUNT(*) FROM public."ProductLine"),
    'rlsEnabled', (
      SELECT bool_and(c.relrowsecurity) FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN (
        'ProductLine', 'ReferenceArtwork', 'ExpertEvaluation', 'ExpertRule', 'ApplicationSetting',
        '_ExpertRuleToProductLine', '_RuleSourceEvaluations', 'AppMember',
        'EvaluationRubric', 'DesignProject', 'CreativeContextSnapshot', 'AiUsageLog', 'CreativeRun',
        'CreativeConcept', 'DesignBrief', 'ArtworkPlan', 'GenerationPrompt', 'RuleProposal',
        'ArtworkContextConfirmation', 'ArtworkGenerationJob', 'ArtworkCandidate', 'ArtworkGenerationAttempt',
        'ArtworkRefinementRequest', 'ArtworkVersion', 'ArtworkSelectionEvent', 'ArtworkTechnicalCheck',
        'ArtworkQcReport', 'ArtworkHumanCheck', 'ArtworkAiEvaluation', 'FounderArtworkEvaluation', 'ArtworkPairwisePreference',
        'QualityLoopRun', 'ArtworkApproval', 'CollectionApproval', 'GoldenPromotion')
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
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
