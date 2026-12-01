-- HOMIES Phase 03 — Premium Artwork Engine. ADDITIVE ONLY.
-- Same security model as Phases 01–02: RLS on every table (members only, anon nothing, no DELETE),
-- history rows immutable (triggers), multi-step writes are SECURITY INVOKER functions (one transaction).
-- Image binaries live in the private "homies-candidates" bucket, never in PostgreSQL.

-- ---------------------------------------------------------------------------
-- 1. Shared budget: failed requests that may have been charged still count.
-- ---------------------------------------------------------------------------
ALTER TABLE "AiUsageLog" ADD COLUMN "chargeAssumed" BOOLEAN NOT NULL DEFAULT false;

-- Spend for the current month (Asia/Ho_Chi_Minh): reservations (PENDING) + successes + failures that
-- may have been charged. Shared by the Creative Director, image generation and image editing.
CREATE OR REPLACE FUNCTION private.ai_spent_month() RETURNS numeric
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(SUM(COALESCE(u."actualCostVnd", u."estimatedCostVnd")), 0)
  FROM public."AiUsageLog" u
  WHERE u."createdAt" >= (date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
    AND u.provider IN ('OPENAI', 'GEMINI')
    AND (u.status IN ('PENDING', 'SUCCEEDED') OR (u.status = 'FAILED' AND u."chargeAssumed"));
$$;
REVOKE ALL ON FUNCTION private.ai_spent_month() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.ai_spent_month() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.ai_budget_vnd() RETURNS numeric
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE((SELECT (value #>> '{}')::numeric FROM public."ApplicationSetting" WHERE key = 'monthlyAiBudgetVnd'), 2000000);
$$;
REVOKE ALL ON FUNCTION private.ai_budget_vnd() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.ai_budget_vnd() TO authenticated, service_role;

-- Phase 02 reservation now uses the shared spend definition (behaviour otherwise unchanged).
CREATE OR REPLACE FUNCTION public.reserve_ai_usage(
  p_provider "AiProvider",
  p_model text,
  p_operation text,
  p_project_id text,
  p_request_key text,
  p_estimated_cost_vnd integer
) RETURNS SETOF "AiUsageLog"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_budget numeric; v_spent numeric; v_paid boolean := p_provider IN ('OPENAI', 'GEMINI');
BEGIN
  IF p_request_key IS NULL OR length(p_request_key) < 8 THEN
    RAISE EXCEPTION 'Thiếu mã yêu cầu.' USING ERRCODE = 'P0001';
  END IF;
  IF v_paid AND (p_estimated_cost_vnd IS NULL OR p_estimated_cost_vnd <= 0) THEN
    RAISE EXCEPTION 'Chưa ước tính được chi phí. Hãy cấu hình giá nhà cung cấp trong Cài đặt.' USING ERRCODE = 'P0001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('homies-ai-budget'));
  IF EXISTS (SELECT 1 FROM public."AiUsageLog" WHERE "requestKey" = p_request_key) THEN
    RAISE EXCEPTION 'Yêu cầu này đã được gửi. Không chạy lặp lại.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public."AiUsageLog"
    WHERE status = 'PENDING' AND operation = p_operation AND "projectId" IS NOT DISTINCT FROM p_project_id
      AND "createdAt" > now() - interval '10 minutes'
  ) THEN
    RAISE EXCEPTION 'Một yêu cầu giống hệt đang được xử lý. Vui lòng chờ kết quả.' USING ERRCODE = 'P0001';
  END IF;

  IF v_paid THEN
    v_budget := private.ai_budget_vnd();
    v_spent := private.ai_spent_month();
    IF v_spent + p_estimated_cost_vnd > v_budget THEN
      RETURN QUERY INSERT INTO public."AiUsageLog"
        ("provider", "model", "operation", "projectId", "requestKey", "estimatedCostVnd", "costStatus", "status", "errorCode", "errorMessage", "completedAt")
      VALUES (p_provider, p_model, p_operation, p_project_id, p_request_key, p_estimated_cost_vnd, 'ESTIMATED', 'BLOCKED',
              'BUDGET_EXCEEDED', format('Vượt ngân sách tháng: đã dùng %s / %s VND, yêu cầu ước tính %s VND.', v_spent, v_budget, p_estimated_cost_vnd), now())
      RETURNING *;
      RETURN;
    END IF;
  END IF;

  RETURN QUERY INSERT INTO public."AiUsageLog"
    ("provider", "model", "operation", "projectId", "requestKey", "estimatedCostVnd", "costStatus", "status")
  VALUES (p_provider, p_model, p_operation, p_project_id, p_request_key, CASE WHEN v_paid THEN p_estimated_cost_vnd ELSE 0 END,
          CASE WHEN v_paid THEN 'ESTIMATED' ELSE 'NONE' END::public."CostStatus", 'PENDING')
  RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.ai_usage_month() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH m AS (SELECT date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh' AS start)
  SELECT jsonb_build_object(
    'spentVnd', private.ai_spent_month(),
    'budgetVnd', private.ai_budget_vnd(),
    'reservedVnd', (SELECT COALESCE(SUM("estimatedCostVnd"), 0) FROM public."AiUsageLog", m
                    WHERE "createdAt" >= m.start AND status = 'PENDING' AND provider IN ('OPENAI', 'GEMINI')),
    'actualVnd', (SELECT COALESCE(SUM("actualCostVnd"), 0) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start),
    'succeeded', (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND status = 'SUCCEEDED'),
    'failed',    (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND status = 'FAILED'),
    'blocked',   (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND status = 'BLOCKED'),
    'pending',   (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND status = 'PENDING'),
    'paidRequests', (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND provider IN ('OPENAI', 'GEMINI'))
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Enums
-- ---------------------------------------------------------------------------
CREATE TYPE "ArtworkJobMode" AS ENUM ('MANUAL', 'SINGLE', 'PREMIUM', 'REFINEMENT');
CREATE TYPE "ArtworkJobStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'PARTIALLY_SUCCEEDED', 'FAILED', 'CANCELLED', 'UNKNOWN_PROVIDER_STATUS');
CREATE TYPE "ArtworkAttemptStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'UNKNOWN_PROVIDER_STATUS', 'RECOVERY_PENDING');
CREATE TYPE "TypographyMode" AS ENUM ('AI_TEXT', 'TEXT_LAYER');
CREATE TYPE "CandidateStatus" AS ENUM ('ACTIVE', 'SHORTLISTED', 'REJECTED', 'ARCHIVED', 'SELECTED_FOR_REVIEW');
CREATE TYPE "ArtworkVersionKind" AS ENUM ('GENERATED', 'MANUAL_IMPORT', 'PROVIDER_EDIT', 'MANUAL_REVISION', 'TEXT_LAYER', 'SIGNATURE', 'CROP_PAD');
CREATE TYPE "TechnicalCheckStatus" AS ENUM ('PASSED', 'WARNING', 'FAILED');

-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------
-- Founder confirmation of exactly what will be generated for one artwork plan (immutable snapshot).
CREATE TABLE "ArtworkContextConfirmation" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"           TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"             TEXT NOT NULL REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "artworkPlanId"       TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "typographyMode"      "TypographyMode" NOT NULL,
  "referenceIds"        TEXT[] NOT NULL DEFAULT '{}',
  "referenceVersionIds" TEXT[] NOT NULL DEFAULT '{}',
  "snapshot"            JSONB NOT NULL,
  "confirmedBy"         uuid DEFAULT auth.uid(),
  "createdAt"           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "ArtworkContextConfirmation_plan_idx" ON "ArtworkContextConfirmation" ("artworkPlanId", "createdAt");

CREATE TABLE "ArtworkGenerationJob" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"        TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"          TEXT NOT NULL REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "artworkPlanId"    TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "confirmationId"   TEXT NOT NULL REFERENCES "ArtworkContextConfirmation" ("id") ON DELETE RESTRICT,
  "mode"             "ArtworkJobMode" NOT NULL,
  "status"           "ArtworkJobStatus" NOT NULL DEFAULT 'PENDING',
  "requestKey"       TEXT NOT NULL UNIQUE CHECK (length("requestKey") >= 8),
  "requestedCount"   INTEGER NOT NULL CHECK ("requestedCount" BETWEEN 1 AND 6),
  "estimatedCostVnd" INTEGER NOT NULL DEFAULT 0 CHECK ("estimatedCostVnd" >= 0),
  "settings"         JSONB NOT NULL DEFAULT '{}',
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  "updatedAt"        timestamptz NOT NULL DEFAULT now(),
  "completedAt"      timestamptz
);
CREATE INDEX "ArtworkGenerationJob_plan_idx" ON "ArtworkGenerationJob" ("artworkPlanId", "createdAt");
CREATE INDEX "ArtworkGenerationJob_project_idx" ON "ArtworkGenerationJob" ("projectId");

CREATE TABLE "ArtworkCandidate" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "code"             TEXT NOT NULL UNIQUE,
  "projectId"        TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"          TEXT NOT NULL REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "artworkPlanId"    TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "jobId"            TEXT REFERENCES "ArtworkGenerationJob" ("id") ON DELETE RESTRICT,
  "sourceProvider"   "AiProvider" NOT NULL,
  "sourceModel"      TEXT,
  "status"           "CandidateStatus" NOT NULL DEFAULT 'ACTIVE',
  "favorite"         BOOLEAN NOT NULL DEFAULT false,
  "currentVersionId" TEXT,
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  "updatedAt"        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "ArtworkCandidate_plan_idx" ON "ArtworkCandidate" ("artworkPlanId", "createdAt");
-- At most one candidate per artwork plan is handed to Phase 04 review at a time.
CREATE UNIQUE INDEX "ArtworkCandidate_one_review_per_plan" ON "ArtworkCandidate" ("artworkPlanId") WHERE "status" = 'SELECTED_FOR_REVIEW';

CREATE TABLE "ArtworkGenerationAttempt" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "jobId"            TEXT NOT NULL REFERENCES "ArtworkGenerationJob" ("id") ON DELETE RESTRICT,
  "projectId"        TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "artworkPlanId"    TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "slot"             INTEGER NOT NULL CHECK ("slot" >= 1),
  "provider"         "AiProvider" NOT NULL CHECK ("provider" <> 'MANUAL'),
  "model"            TEXT,
  "operation"        TEXT NOT NULL CHECK ("operation" IN ('GENERATE', 'EDIT')),
  "status"           "ArtworkAttemptStatus" NOT NULL DEFAULT 'PENDING',
  "params"           JSONB NOT NULL DEFAULT '{}',
  "promptSnapshot"   TEXT NOT NULL,
  "referenceIds"     TEXT[] NOT NULL DEFAULT '{}',
  "baseVersionId"    TEXT,
  "retryOfAttemptId" TEXT UNIQUE REFERENCES "ArtworkGenerationAttempt" ("id") ON DELETE RESTRICT,
  "usageLogId"       TEXT REFERENCES "AiUsageLog" ("id") ON DELETE RESTRICT,
  "estimatedCostVnd" INTEGER NOT NULL DEFAULT 0 CHECK ("estimatedCostVnd" >= 0),
  "providerRequestId" TEXT,
  "errorCode"        TEXT,
  "errorMessage"     TEXT,
  "possiblyCharged"  BOOLEAN NOT NULL DEFAULT false,
  "recoveryRef"      TEXT,
  "resultVersionId"  TEXT,
  "startedAt"        timestamptz,
  "completedAt"      timestamptz,
  "durationMs"       INTEGER,
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  CHECK (("operation" = 'EDIT') = ("baseVersionId" IS NOT NULL))
);
CREATE INDEX "ArtworkGenerationAttempt_job_idx" ON "ArtworkGenerationAttempt" ("jobId", "slot");
CREATE INDEX "ArtworkGenerationAttempt_running_idx" ON "ArtworkGenerationAttempt" ("status") WHERE "status" IN ('RUNNING', 'PENDING');

CREATE TABLE "ArtworkRefinementRequest" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "candidateId"     TEXT NOT NULL REFERENCES "ArtworkCandidate" ("id") ON DELETE RESTRICT,
  "baseVersionId"   TEXT NOT NULL,
  "instructions"    TEXT NOT NULL CHECK (length(btrim("instructions")) > 0),
  "method"          TEXT NOT NULL CHECK ("method" IN ('PROVIDER_EDIT', 'MANUAL_IMPORT')),
  "provider"        "AiProvider",
  "jobId"           TEXT REFERENCES "ArtworkGenerationJob" ("id") ON DELETE RESTRICT,
  "status"          TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'COMPLETED', 'FAILED', 'CANCELLED')),
  "resultVersionId" TEXT,
  "createdBy"       uuid DEFAULT auth.uid(),
  "createdAt"       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "ArtworkVersion" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "candidateId"         TEXT NOT NULL REFERENCES "ArtworkCandidate" ("id") ON DELETE RESTRICT,
  "projectId"           TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "artworkPlanId"       TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "versionNumber"       INTEGER NOT NULL CHECK ("versionNumber" >= 1),
  "parentVersionId"     TEXT REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "kind"                "ArtworkVersionKind" NOT NULL,
  "attemptId"           TEXT REFERENCES "ArtworkGenerationAttempt" ("id") ON DELETE RESTRICT,
  "refinementRequestId" TEXT REFERENCES "ArtworkRefinementRequest" ("id") ON DELETE RESTRICT,
  "provider"            "AiProvider",
  "model"               TEXT,
  "externalSource"      TEXT,
  "storageKey"          TEXT NOT NULL UNIQUE,
  "previewKey"          TEXT NOT NULL UNIQUE,
  "mimeType"            TEXT NOT NULL CHECK ("mimeType" IN ('image/png', 'image/jpeg', 'image/webp')),
  "width"               INTEGER NOT NULL CHECK ("width" > 0),
  "height"              INTEGER NOT NULL CHECK ("height" > 0),
  "fileSizeBytes"       INTEGER NOT NULL CHECK ("fileSizeBytes" > 0),
  "previewSizeBytes"    INTEGER NOT NULL CHECK ("previewSizeBytes" > 0),
  "sha256"              TEXT NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "prompt"              TEXT,
  "instructions"        TEXT,
  "notes"               TEXT,
  "derivation"          JSONB,
  "createdBy"           uuid DEFAULT auth.uid(),
  "createdAt"           timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("candidateId", "versionNumber"),
  CHECK (("versionNumber" = 1) = ("parentVersionId" IS NULL))
);
CREATE INDEX "ArtworkVersion_candidate_idx" ON "ArtworkVersion" ("candidateId", "versionNumber");
ALTER TABLE "ArtworkCandidate" ADD CONSTRAINT "ArtworkCandidate_currentVersionId_fkey"
  FOREIGN KEY ("currentVersionId") REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT;
ALTER TABLE "ArtworkGenerationAttempt" ADD CONSTRAINT "ArtworkGenerationAttempt_baseVersionId_fkey"
  FOREIGN KEY ("baseVersionId") REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT;
ALTER TABLE "ArtworkGenerationAttempt" ADD CONSTRAINT "ArtworkGenerationAttempt_resultVersionId_fkey"
  FOREIGN KEY ("resultVersionId") REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT;
ALTER TABLE "ArtworkRefinementRequest" ADD CONSTRAINT "ArtworkRefinementRequest_baseVersionId_fkey"
  FOREIGN KEY ("baseVersionId") REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT;
ALTER TABLE "ArtworkRefinementRequest" ADD CONSTRAINT "ArtworkRefinementRequest_resultVersionId_fkey"
  FOREIGN KEY ("resultVersionId") REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT;

CREATE TABLE "ArtworkSelectionEvent" (
  "id"          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "candidateId" TEXT NOT NULL REFERENCES "ArtworkCandidate" ("id") ON DELETE RESTRICT,
  "versionId"   TEXT REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "action"      TEXT NOT NULL CHECK ("action" IN ('FAVORITE', 'UNFAVORITE', 'SHORTLIST', 'UNSHORTLIST', 'REJECT', 'RESTORE',
                                                  'ARCHIVE', 'SELECT_VERSION', 'SELECT_FOR_REVIEW', 'UNSELECT_FOR_REVIEW')),
  "reason"      TEXT,
  "blind"       BOOLEAN NOT NULL DEFAULT false,
  "createdBy"   uuid DEFAULT auth.uid(),
  "createdAt"   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "ArtworkSelectionEvent_candidate_idx" ON "ArtworkSelectionEvent" ("candidateId", "createdAt");

-- Basic technical validation of one stored version (Phase 04 adds AI cross-checks and the final gate).
CREATE TABLE "ArtworkTechnicalCheck" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "versionId" TEXT NOT NULL UNIQUE REFERENCES "ArtworkVersion" ("id") ON DELETE RESTRICT,
  "status"    "TechnicalCheckStatus" NOT NULL,
  "checks"    JSONB NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 4. RLS (members only; no DELETE anywhere; anon nothing)
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ArtworkContextConfirmation', 'ArtworkGenerationJob', 'ArtworkCandidate', 'ArtworkGenerationAttempt',
                           'ArtworkRefinementRequest', 'ArtworkVersion', 'ArtworkSelectionEvent', 'ArtworkTechnicalCheck'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    EXECUTE format('REVOKE DELETE, TRUNCATE ON %I FROM authenticated', t);
    EXECUTE format('CREATE POLICY "members read" ON %I FOR SELECT TO authenticated USING ((SELECT public.is_app_member()))', t);
    EXECUTE format('CREATE POLICY "members insert" ON %I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_member()))', t);
  END LOOP;
END $$;

CREATE POLICY "members update" ON "ArtworkGenerationJob" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members update" ON "ArtworkGenerationAttempt" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members update" ON "ArtworkCandidate" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members update" ON "ArtworkRefinementRequest" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
REVOKE UPDATE ON "ArtworkContextConfirmation", "ArtworkVersion", "ArtworkSelectionEvent", "ArtworkTechnicalCheck" FROM authenticated;

-- ---------------------------------------------------------------------------
-- 5. Protection triggers
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ArtworkContextConfirmation', 'ArtworkVersion', 'ArtworkSelectionEvent', 'ArtworkTechnicalCheck'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION public.forbid_change()', t || '_immutable', t);
  END LOOP;
END $$;

-- Confirmations: only for the CURRENT, APPROVED brief and one of its artwork plans.
CREATE OR REPLACE FUNCTION public.guard_artwork_confirmation() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."DesignBrief" b JOIN public."ArtworkPlan" p ON p."briefId" = b.id
    WHERE b.id = NEW."briefId" AND p.id = NEW."artworkPlanId" AND b."projectId" = NEW."projectId"
      AND b.status = 'APPROVED' AND b."isCurrent"
  ) THEN
    RAISE EXCEPTION 'Chỉ tạo artwork từ brief hiện tại đã được duyệt.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkContextConfirmation_guard" BEFORE INSERT ON "ArtworkContextConfirmation"
  FOR EACH ROW EXECUTE FUNCTION public.guard_artwork_confirmation();

-- Attempts: identity and request fields never change; status only moves forward.
CREATE OR REPLACE FUNCTION public.guard_artwork_attempt() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Lượt tạo ảnh không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."jobId" <> OLD."jobId" OR NEW.provider <> OLD.provider OR NEW."promptSnapshot" <> OLD."promptSnapshot"
     OR NEW.params <> OLD.params OR NEW.operation <> OLD.operation OR NEW.slot <> OLD.slot
     OR NEW."baseVersionId" IS DISTINCT FROM OLD."baseVersionId" OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Không được thay đổi nội dung yêu cầu tạo ảnh.' USING ERRCODE = 'P0001';
  END IF;
  IF OLD."resultVersionId" IS NOT NULL AND NEW."resultVersionId" IS DISTINCT FROM OLD."resultVersionId" THEN
    RAISE EXCEPTION 'Kết quả của lượt tạo ảnh không được thay đổi.' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.status IN ('SUCCEEDED', 'FAILED', 'CANCELLED') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'Lượt tạo ảnh đã kết thúc.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkGenerationAttempt_guard" BEFORE UPDATE OR DELETE ON "ArtworkGenerationAttempt"
  FOR EACH ROW EXECUTE FUNCTION public.guard_artwork_attempt();

-- Candidates: only decision fields may change; the current version must belong to the candidate;
-- review selection requires a version whose technical check did not fail.
CREATE OR REPLACE FUNCTION public.guard_artwork_candidate() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Phương án artwork không được xóa (có thể lưu trữ).' USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'favorite' - 'currentVersionId' - 'updatedAt')
     <> (to_jsonb(OLD) - 'status' - 'favorite' - 'currentVersionId' - 'updatedAt') THEN
    RAISE EXCEPTION 'Chỉ được đổi trạng thái, yêu thích hoặc phiên bản đang chọn.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."currentVersionId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public."ArtworkVersion" v WHERE v.id = NEW."currentVersionId" AND v."candidateId" = NEW.id
  ) THEN
    RAISE EXCEPTION 'Phiên bản không thuộc phương án này.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status = 'SELECTED_FOR_REVIEW' AND OLD.status <> 'SELECTED_FOR_REVIEW' AND EXISTS (
    SELECT 1 FROM public."ArtworkTechnicalCheck" c WHERE c."versionId" = NEW."currentVersionId" AND c.status = 'FAILED'
  ) THEN
    RAISE EXCEPTION 'Phiên bản này không đạt kiểm tra kỹ thuật cơ bản. Hãy chọn hoặc sửa phiên bản khác.' USING ERRCODE = 'P0001';
  END IF;
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkCandidate_guard" BEFORE UPDATE OR DELETE ON "ArtworkCandidate"
  FOR EACH ROW EXECUTE FUNCTION public.guard_artwork_candidate();

CREATE OR REPLACE FUNCTION public.guard_artwork_job() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Lệnh tạo ảnh không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'updatedAt' - 'completedAt') <> (to_jsonb(OLD) - 'status' - 'updatedAt' - 'completedAt') THEN
    RAISE EXCEPTION 'Không được thay đổi nội dung lệnh tạo ảnh.' USING ERRCODE = 'P0001';
  END IF;
  NEW."updatedAt" := now();
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkGenerationJob_guard" BEFORE UPDATE OR DELETE ON "ArtworkGenerationJob"
  FOR EACH ROW EXECUTE FUNCTION public.guard_artwork_job();

CREATE OR REPLACE FUNCTION public.guard_artwork_refinement() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Yêu cầu chỉnh sửa không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'resultVersionId' - 'jobId') <> (to_jsonb(OLD) - 'status' - 'resultVersionId' - 'jobId')
     OR (OLD."resultVersionId" IS NOT NULL AND NEW."resultVersionId" IS DISTINCT FROM OLD."resultVersionId") THEN
    RAISE EXCEPTION 'Yêu cầu chỉnh sửa là bất biến.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ArtworkRefinementRequest_guard" BEFORE UPDATE OR DELETE ON "ArtworkRefinementRequest"
  FOR EACH ROW EXECUTE FUNCTION public.guard_artwork_refinement();

REVOKE ALL ON FUNCTION public.guard_artwork_confirmation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_artwork_attempt() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_artwork_candidate() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_artwork_job() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_artwork_refinement() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Settings helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.setting_int(p_key text, p_default integer) RETURNS integer
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE((SELECT (value #>> '{}')::integer FROM public."ApplicationSetting" WHERE key = p_key), p_default);
$$;
REVOKE ALL ON FUNCTION private.setting_int(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.setting_int(text, integer) TO authenticated, service_role;

-- Image operations already used by a project (generation + edits; mock included, manual imports excluded).
-- Blocked requests never ran; everything else (including failures) counts.
CREATE OR REPLACE FUNCTION private.project_image_ops(p_project_id text) RETURNS integer
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COUNT(*)::integer FROM public."ArtworkGenerationAttempt"
  WHERE "projectId" = p_project_id AND status NOT IN ('PENDING', 'CANCELLED')
    AND NOT (status = 'FAILED' AND "errorCode" IN ('BUDGET_EXCEEDED', 'PROJECT_LIMIT', 'CONCURRENCY_LIMIT', 'NOT_STARTED'));
$$;
REVOKE ALL ON FUNCTION private.project_image_ops(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.project_image_ops(text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Job lifecycle
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.refresh_artwork_job(p_job_id text) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  n_total integer; n_ok integer; n_failed integer; n_unknown integer; n_open integer; n_cancel integer; v_status public."ArtworkJobStatus";
BEGIN
  SELECT COUNT(*),
         COUNT(*) FILTER (WHERE status IN ('SUCCEEDED', 'RECOVERY_PENDING')),
         COUNT(*) FILTER (WHERE status = 'FAILED' AND NOT EXISTS (
           SELECT 1 FROM public."ArtworkGenerationAttempt" r WHERE r."retryOfAttemptId" = a.id)),
         COUNT(*) FILTER (WHERE status = 'UNKNOWN_PROVIDER_STATUS'),
         COUNT(*) FILTER (WHERE status IN ('PENDING', 'RUNNING')),
         COUNT(*) FILTER (WHERE status = 'CANCELLED')
    INTO n_total, n_ok, n_failed, n_unknown, n_open, n_cancel
    FROM public."ArtworkGenerationAttempt" a WHERE a."jobId" = p_job_id;
  v_status := CASE
    WHEN n_open > 0 AND EXISTS (SELECT 1 FROM public."ArtworkGenerationAttempt" WHERE "jobId" = p_job_id AND status = 'RUNNING') THEN 'RUNNING'
    WHEN n_open > 0 THEN 'PENDING'
    WHEN n_unknown > 0 THEN 'UNKNOWN_PROVIDER_STATUS'
    WHEN n_ok > 0 AND n_failed = 0 AND n_cancel = 0 THEN 'SUCCEEDED'
    WHEN n_ok > 0 THEN 'PARTIALLY_SUCCEEDED'
    WHEN n_cancel > 0 AND n_failed = 0 THEN 'CANCELLED'
    ELSE 'FAILED' END;
  UPDATE public."ArtworkGenerationJob"
     SET status = v_status,
         "completedAt" = CASE WHEN v_status IN ('PENDING', 'RUNNING') THEN NULL ELSE COALESCE("completedAt", now()) END
   WHERE id = p_job_id AND status IS DISTINCT FROM v_status;
END $$;
REVOKE ALL ON FUNCTION private.refresh_artwork_job(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.refresh_artwork_job(text) TO authenticated, service_role;

-- Creates a job with one PENDING attempt per slot. Nothing is charged here; limits are checked again
-- (atomically) when each attempt starts.
CREATE OR REPLACE FUNCTION public.create_artwork_job(
  p_confirmation_id text,
  p_mode "ArtworkJobMode",
  p_request_key text,
  p_slots jsonb,
  p_settings jsonb,
  p_base_version_id text DEFAULT NULL
) RETURNS SETOF "ArtworkGenerationJob"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_conf public."ArtworkContextConfirmation"; v_job public."ArtworkGenerationJob"; v_item jsonb; v_slot integer := 0;
  v_n integer; v_cost integer := 0; v_ops integer; v_limit integer; v_new_ops integer;
BEGIN
  SELECT * INTO v_conf FROM public."ArtworkContextConfirmation" WHERE id = p_confirmation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chưa xác nhận yêu cầu artwork (bước 2).' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."DesignBrief" WHERE id = v_conf."briefId" AND status = 'APPROVED' AND "isCurrent") THEN
    RAISE EXCEPTION 'Brief đã thay đổi sau khi xác nhận. Hãy xác nhận lại yêu cầu artwork.' USING ERRCODE = 'P0001';
  END IF;
  IF p_mode = 'MANUAL' THEN
    RAISE EXCEPTION 'Chế độ thủ công không tạo lệnh gọi API. Hãy tải ảnh lên trực tiếp.' USING ERRCODE = 'P0001';
  END IF;
  IF (p_mode = 'REFINEMENT') <> (p_base_version_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Chỉnh sửa cần một phiên bản gốc.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_slots) <> 'array' THEN
    RAISE EXCEPTION 'Danh sách phương án không hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  v_n := jsonb_array_length(p_slots);
  IF v_n < 1 OR v_n > 6 THEN
    RAISE EXCEPTION 'Số phương án mỗi lần phải từ 1 đến 6 (yêu cầu %).', v_n USING ERRCODE = 'P0001';
  END IF;
  IF p_mode = 'PREMIUM' AND (SELECT COUNT(DISTINCT s->>'provider') FROM jsonb_array_elements(p_slots) s) < 2 THEN
    RAISE EXCEPTION 'Chế độ Premium cần cả OpenAI và Gemini.' USING ERRCODE = 'P0001';
  END IF;
  IF p_mode = 'SINGLE' AND (SELECT COUNT(DISTINCT s->>'provider') FROM jsonb_array_elements(p_slots) s) <> 1 THEN
    RAISE EXCEPTION 'Chế độ một nhà cung cấp chỉ dùng một nhà cung cấp.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('homies-ai-budget'));
  IF EXISTS (SELECT 1 FROM public."ArtworkGenerationJob" WHERE "requestKey" = p_request_key) THEN
    RAISE EXCEPTION 'Yêu cầu này đã được gửi. Không tạo lặp lại.' USING ERRCODE = 'P0001';
  END IF;
  v_ops := private.project_image_ops(v_conf."projectId");
  v_limit := private.setting_int('maxImageOperationsPerProject', 12);
  SELECT COUNT(*) INTO v_new_ops FROM public."ArtworkGenerationAttempt"
    WHERE "projectId" = v_conf."projectId" AND status = 'PENDING';
  IF v_ops + v_new_ops + v_n > v_limit THEN
    RAISE EXCEPTION 'Vượt giới hạn % lượt tạo/chỉnh ảnh cho dự án (đã dùng %, đang chờ %, yêu cầu thêm %).',
      v_limit, v_ops, v_new_ops, v_n USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(SUM((s->>'estimatedCostVnd')::integer), 0) INTO v_cost FROM jsonb_array_elements(p_slots) s;
  INSERT INTO public."ArtworkGenerationJob" ("projectId", "briefId", "artworkPlanId", "confirmationId", "mode", "requestKey",
                                             "requestedCount", "estimatedCostVnd", "settings")
  VALUES (v_conf."projectId", v_conf."briefId", v_conf."artworkPlanId", v_conf.id, p_mode, p_request_key, v_n, v_cost, COALESCE(p_settings, '{}'))
  RETURNING * INTO v_job;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_slots) LOOP
    v_slot := v_slot + 1;
    INSERT INTO public."ArtworkGenerationAttempt" ("jobId", "projectId", "artworkPlanId", "slot", "provider", "model", "operation",
                                                   "params", "promptSnapshot", "referenceIds", "baseVersionId", "estimatedCostVnd")
    VALUES (v_job.id, v_conf."projectId", v_conf."artworkPlanId", v_slot, (v_item->>'provider')::public."AiProvider",
            NULLIF(v_item->>'model', ''), CASE WHEN p_base_version_id IS NULL THEN 'GENERATE' ELSE 'EDIT' END,
            COALESCE(v_item->'params', '{}'), v_item->>'prompt',
            COALESCE(ARRAY(SELECT jsonb_array_elements_text(v_item->'referenceIds')), '{}'), p_base_version_id,
            COALESCE((v_item->>'estimatedCostVnd')::integer, 0));
  END LOOP;
  RETURN NEXT v_job;
END $$;

-- Marks attempts that have been RUNNING for too long (the request that ran them is gone) as
-- UNKNOWN_PROVIDER_STATUS. They keep their budget reservation until the founder reconciles them.
CREATE OR REPLACE FUNCTION public.mark_stale_artwork_attempts() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE n integer; r record;
BEGIN
  n := 0;
  FOR r IN SELECT id, "jobId" FROM public."ArtworkGenerationAttempt"
           WHERE status = 'RUNNING' AND "startedAt" < now() - make_interval(mins => private.setting_int('imageAttemptStaleMinutes', 15))
           FOR UPDATE LOOP
    UPDATE public."ArtworkGenerationAttempt"
       SET status = 'UNKNOWN_PROVIDER_STATUS', "errorCode" = 'STALE_RUNNING', "possiblyCharged" = true,
           "errorMessage" = 'Không nhận được kết quả (yêu cầu bị gián đoạn). Cần đối soát với nhà cung cấp.'
     WHERE id = r.id;
    PERFORM private.refresh_artwork_job(r."jobId");
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Atomically starts one attempt: duplicate/cancel checks, concurrency limit, project operation limit,
-- and (for paid providers) a monthly budget reservation in AiUsageLog. Returns the attempt; if a limit
-- blocks it, the attempt is returned as FAILED with the reason (nothing is sent to the provider).
CREATE OR REPLACE FUNCTION public.start_artwork_attempt(p_attempt_id text) RETURNS SETOF "ArtworkGenerationAttempt"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_a public."ArtworkGenerationAttempt"; v_job public."ArtworkGenerationJob"; v_paid boolean; v_running integer; v_limit integer;
  v_ops integer; v_budget numeric; v_spent numeric; v_usage public."AiUsageLog"; v_reason text; v_code text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('homies-ai-budget'));
  SELECT * INTO v_a FROM public."ArtworkGenerationAttempt" WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy lượt tạo ảnh.' USING ERRCODE = 'P0001';
  END IF;
  IF v_a.status <> 'PENDING' THEN
    RETURN NEXT v_a;  -- already started or finished: never send twice
    RETURN;
  END IF;
  SELECT * INTO v_job FROM public."ArtworkGenerationJob" WHERE id = v_a."jobId";
  IF NOT EXISTS (SELECT 1 FROM public."DesignBrief" WHERE id = v_job."briefId" AND status = 'APPROVED' AND "isCurrent") THEN
    v_code := 'NOT_STARTED'; v_reason := 'Brief không còn là phiên bản đã duyệt hiện tại.';
  END IF;
  v_paid := v_a.provider IN ('OPENAI', 'GEMINI');

  IF v_code IS NULL THEN
    SELECT COUNT(*) INTO v_running FROM public."ArtworkGenerationAttempt" WHERE status = 'RUNNING';
    v_limit := private.setting_int('imageConcurrencyLimit', 2);
    IF v_running >= v_limit THEN
      RETURN NEXT v_a;  -- stays PENDING; caller retries later (no charge, no state change)
      RETURN;
    END IF;
    v_ops := private.project_image_ops(v_a."projectId");
    IF v_ops >= private.setting_int('maxImageOperationsPerProject', 12) THEN
      v_code := 'PROJECT_LIMIT';
      v_reason := format('Dự án đã dùng hết %s lượt tạo/chỉnh ảnh.', private.setting_int('maxImageOperationsPerProject', 12));
    END IF;
  END IF;

  IF v_code IS NULL AND v_paid THEN
    IF v_a."estimatedCostVnd" <= 0 THEN
      v_code := 'NOT_STARTED'; v_reason := 'Chưa cấu hình chi phí tối đa mỗi ảnh. Không gọi API khi chưa ước tính được chi phí.';
    ELSE
      v_budget := private.ai_budget_vnd();
      v_spent := private.ai_spent_month();
      IF v_spent + v_a."estimatedCostVnd" > v_budget THEN
        INSERT INTO public."AiUsageLog" ("provider", "model", "operation", "projectId", "requestKey", "estimatedCostVnd",
                                         "costStatus", "status", "errorCode", "errorMessage", "completedAt")
        VALUES (v_a.provider, v_a.model, CASE WHEN v_a.operation = 'EDIT' THEN 'IMAGE_EDIT' ELSE 'IMAGE_GENERATE' END, v_a."projectId",
                'attempt:' || v_a.id, v_a."estimatedCostVnd", 'ESTIMATED', 'BLOCKED', 'BUDGET_EXCEEDED',
                format('Vượt ngân sách tháng: đã dùng %s / %s VND, yêu cầu ước tính %s VND.', v_spent, v_budget, v_a."estimatedCostVnd"), now())
        RETURNING * INTO v_usage;
        v_code := 'BUDGET_EXCEEDED'; v_reason := v_usage."errorMessage";
      END IF;
    END IF;
  END IF;

  IF v_code IS NOT NULL THEN
    UPDATE public."ArtworkGenerationAttempt"
       SET status = 'FAILED', "errorCode" = v_code, "errorMessage" = v_reason, "completedAt" = now(), "usageLogId" = v_usage.id
     WHERE id = v_a.id RETURNING * INTO v_a;
    PERFORM private.refresh_artwork_job(v_a."jobId");
    RETURN NEXT v_a;
    RETURN;
  END IF;

  INSERT INTO public."AiUsageLog" ("provider", "model", "operation", "projectId", "requestKey", "estimatedCostVnd", "costStatus", "status")
  VALUES (v_a.provider, v_a.model, CASE WHEN v_a.operation = 'EDIT' THEN 'IMAGE_EDIT' ELSE 'IMAGE_GENERATE' END, v_a."projectId",
          'attempt:' || v_a.id, CASE WHEN v_paid THEN v_a."estimatedCostVnd" ELSE 0 END,
          CASE WHEN v_paid THEN 'ESTIMATED' ELSE 'NONE' END::public."CostStatus", 'PENDING')
  RETURNING * INTO v_usage;
  UPDATE public."ArtworkGenerationAttempt" SET status = 'RUNNING', "startedAt" = now(), "usageLogId" = v_usage.id
   WHERE id = v_a.id RETURNING * INTO v_a;
  PERFORM private.refresh_artwork_job(v_a."jobId");
  RETURN NEXT v_a;
END $$;

-- Records the provider outcome. SUCCEEDED/RECOVERY_PENDING: provider returned an image (charged).
-- FAILED: provider error (p_possibly_charged decides whether the estimate still counts against the budget).
-- UNKNOWN_PROVIDER_STATUS: outcome unknown (e.g. timeout after sending) — reservation is kept until reconciled.
CREATE OR REPLACE FUNCTION public.finish_artwork_attempt(
  p_attempt_id text,
  p_status "ArtworkAttemptStatus",
  p_model text DEFAULT NULL,
  p_request_id text DEFAULT NULL,
  p_input_tokens integer DEFAULT NULL,
  p_output_tokens integer DEFAULT NULL,
  p_actual_cost_vnd integer DEFAULT NULL,
  p_error_code text DEFAULT NULL,
  p_error_message text DEFAULT NULL,
  p_possibly_charged boolean DEFAULT false,
  p_recovery_ref text DEFAULT NULL
) RETURNS SETOF "ArtworkGenerationAttempt"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_a public."ArtworkGenerationAttempt";
BEGIN
  IF p_status NOT IN ('SUCCEEDED', 'FAILED', 'UNKNOWN_PROVIDER_STATUS', 'RECOVERY_PENDING') THEN
    RAISE EXCEPTION 'Trạng thái kết thúc không hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_a FROM public."ArtworkGenerationAttempt" WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND OR v_a.status NOT IN ('RUNNING', 'RECOVERY_PENDING') THEN
    RAISE EXCEPTION 'Lượt tạo ảnh không ở trạng thái đang chạy.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public."ArtworkGenerationAttempt" SET
    status = p_status,
    model = COALESCE(p_model, model),
    "providerRequestId" = COALESCE(p_request_id, "providerRequestId"),
    "errorCode" = p_error_code,
    "errorMessage" = left(p_error_message, 2000),
    "possiblyCharged" = (p_status IN ('SUCCEEDED', 'RECOVERY_PENDING', 'UNKNOWN_PROVIDER_STATUS') OR p_possibly_charged),
    "recoveryRef" = COALESCE(p_recovery_ref, "recoveryRef"),
    "completedAt" = CASE WHEN p_status IN ('SUCCEEDED', 'FAILED') THEN now() ELSE "completedAt" END,
    "durationMs" = CASE WHEN "startedAt" IS NOT NULL THEN (EXTRACT(EPOCH FROM (now() - "startedAt")) * 1000)::integer ELSE NULL END
  WHERE id = v_a.id RETURNING * INTO v_a;

  IF v_a."usageLogId" IS NOT NULL AND EXISTS (SELECT 1 FROM public."AiUsageLog" WHERE id = v_a."usageLogId" AND status = 'PENDING') THEN
    IF p_status IN ('SUCCEEDED', 'RECOVERY_PENDING') THEN
      UPDATE public."AiUsageLog" SET status = 'SUCCEEDED', "inputTokens" = p_input_tokens, "outputTokens" = p_output_tokens,
        "actualCostVnd" = p_actual_cost_vnd,
        "costStatus" = CASE WHEN p_actual_cost_vnd IS NOT NULL THEN 'ACTUAL'::public."CostStatus" ELSE "costStatus" END,
        "completedAt" = now()
      WHERE id = v_a."usageLogId";
    ELSIF p_status = 'FAILED' THEN
      UPDATE public."AiUsageLog" SET status = 'FAILED', "errorCode" = p_error_code, "errorMessage" = left(p_error_message, 2000),
        "chargeAssumed" = p_possibly_charged, "completedAt" = now()
      WHERE id = v_a."usageLogId";
    END IF;
    -- UNKNOWN_PROVIDER_STATUS: the PENDING reservation stays and keeps counting against the budget.
  END IF;
  PERFORM private.refresh_artwork_job(v_a."jobId");
  RETURN NEXT v_a;
END $$;

-- Closes a PENDING attempt that was never sent (provider not configured, inputs unreadable). Not counted
-- against the project operation limit and never charged.
CREATE OR REPLACE FUNCTION public.skip_artwork_attempt(p_attempt_id text, p_message text) RETURNS SETOF "ArtworkGenerationAttempt"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_a public."ArtworkGenerationAttempt";
BEGIN
  UPDATE public."ArtworkGenerationAttempt"
     SET status = 'FAILED', "errorCode" = 'NOT_STARTED', "errorMessage" = left(p_message, 2000), "completedAt" = now()
   WHERE id = p_attempt_id AND status = 'PENDING' RETURNING * INTO v_a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lượt tạo ảnh không còn ở trạng thái chờ.' USING ERRCODE = 'P0001';
  END IF;
  PERFORM private.refresh_artwork_job(v_a."jobId");
  RETURN NEXT v_a;
END $$;

-- Founder reconciliation of an unknown outcome after checking the provider dashboard.
CREATE OR REPLACE FUNCTION public.reconcile_artwork_attempt(
  p_attempt_id text, p_charged boolean, p_actual_cost_vnd integer, p_note text
) RETURNS SETOF "ArtworkGenerationAttempt"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_a public."ArtworkGenerationAttempt";
BEGIN
  IF p_note IS NULL OR length(btrim(p_note)) = 0 THEN
    RAISE EXCEPTION 'Hãy ghi chú kết quả đối soát.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_a FROM public."ArtworkGenerationAttempt" WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND OR v_a.status <> 'UNKNOWN_PROVIDER_STATUS' THEN
    RAISE EXCEPTION 'Chỉ đối soát lượt tạo ảnh có kết quả chưa rõ.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public."ArtworkGenerationAttempt"
     SET status = 'FAILED', "errorCode" = 'RECONCILED', "possiblyCharged" = p_charged,
         "errorMessage" = left('Đối soát: ' || p_note, 2000), "completedAt" = now()
   WHERE id = v_a.id RETURNING * INTO v_a;
  IF v_a."usageLogId" IS NOT NULL THEN
    UPDATE public."AiUsageLog" SET status = 'FAILED', "chargeAssumed" = p_charged, "errorCode" = 'RECONCILED',
      "actualCostVnd" = CASE WHEN p_charged THEN p_actual_cost_vnd ELSE 0 END,
      "costStatus" = CASE WHEN p_charged AND p_actual_cost_vnd IS NULL THEN "costStatus" ELSE 'ACTUAL'::public."CostStatus" END,
      "errorMessage" = left('Đối soát: ' || p_note, 2000), "completedAt" = now()
    WHERE id = v_a."usageLogId" AND status = 'PENDING';
  END IF;
  PERFORM private.refresh_artwork_job(v_a."jobId");
  RETURN NEXT v_a;
END $$;

CREATE OR REPLACE FUNCTION public.cancel_artwork_job(p_job_id text) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  UPDATE public."ArtworkGenerationAttempt" SET status = 'CANCELLED', "completedAt" = now(), "errorCode" = 'CANCELLED',
         "errorMessage" = 'Đã dừng theo yêu cầu (chưa gửi tới nhà cung cấp).'
   WHERE "jobId" = p_job_id AND status = 'PENDING';
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM private.refresh_artwork_job(p_job_id);
  RETURN n;
END $$;

-- Retries ONLY failed attempts (never succeeded, running, unknown or cancelled ones), each at most once
-- per failure. Limits are checked again when the new attempts start.
CREATE OR REPLACE FUNCTION public.retry_failed_artwork_attempts(p_job_id text) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE n integer := 0; r public."ArtworkGenerationAttempt"; v_max integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('homies-ai-budget'));
  IF NOT EXISTS (SELECT 1 FROM public."ArtworkGenerationJob" j JOIN public."DesignBrief" b ON b.id = j."briefId"
                 WHERE j.id = p_job_id AND b.status = 'APPROVED' AND b."isCurrent") THEN
    RAISE EXCEPTION 'Brief đã thay đổi. Hãy xác nhận lại và tạo lệnh mới.' USING ERRCODE = 'P0001';
  END IF;
  SELECT COALESCE(MAX(slot), 0) INTO v_max FROM public."ArtworkGenerationAttempt" WHERE "jobId" = p_job_id;
  FOR r IN SELECT * FROM public."ArtworkGenerationAttempt" a
           WHERE a."jobId" = p_job_id AND a.status = 'FAILED'
             AND NOT EXISTS (SELECT 1 FROM public."ArtworkGenerationAttempt" x WHERE x."retryOfAttemptId" = a.id)
           ORDER BY a.slot LOOP
    v_max := v_max + 1;
    INSERT INTO public."ArtworkGenerationAttempt" ("jobId", "projectId", "artworkPlanId", "slot", "provider", "model", "operation",
      "params", "promptSnapshot", "referenceIds", "baseVersionId", "estimatedCostVnd", "retryOfAttemptId")
    VALUES (r."jobId", r."projectId", r."artworkPlanId", v_max, r.provider, r.model, r.operation, r.params, r."promptSnapshot",
            r."referenceIds", r."baseVersionId", r."estimatedCostVnd", r.id);
    n := n + 1;
  END LOOP;
  PERFORM private.refresh_artwork_job(p_job_id);
  RETURN n;
END $$;

-- ---------------------------------------------------------------------------
-- 8. Candidates and versions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.next_candidate_code(p_plan_id text) RETURNS text
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_code text; n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('homies-candidate-' || p_plan_id));
  SELECT "designCode" INTO v_code FROM public."ArtworkPlan" WHERE id = p_plan_id;
  SELECT COUNT(*) + 1 INTO n FROM public."ArtworkCandidate" WHERE "artworkPlanId" = p_plan_id;
  RETURN v_code || '-C' || lpad(n::text, 2, '0');
END $$;
REVOKE ALL ON FUNCTION private.next_candidate_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.next_candidate_code(text) TO authenticated, service_role;

-- Stores a new version (and, when p_candidate_id is NULL, a new candidate) with its technical check.
--   p_meta: storageKey, previewKey, mimeType, width, height, fileSizeBytes, previewSizeBytes, sha256,
--           kind, provider, model, externalSource, prompt, instructions, notes, derivation
CREATE OR REPLACE FUNCTION public.save_artwork_version(
  p_plan_id text,
  p_candidate_id text,
  p_parent_version_id text,
  p_attempt_id text,
  p_refinement_id text,
  p_meta jsonb,
  p_check_status "TechnicalCheckStatus",
  p_checks jsonb
) RETURNS SETOF "ArtworkVersion"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_plan public."ArtworkPlan"; v_brief public."DesignBrief"; v_cand public."ArtworkCandidate"; v_parent public."ArtworkVersion";
  v_ver public."ArtworkVersion"; v_kind public."ArtworkVersionKind"; v_num integer; v_attempt public."ArtworkGenerationAttempt";
  v_provider public."AiProvider";
BEGIN
  v_kind := (p_meta->>'kind')::public."ArtworkVersionKind";
  v_provider := NULLIF(p_meta->>'provider', '')::public."AiProvider";
  SELECT * INTO v_plan FROM public."ArtworkPlan" WHERE id = p_plan_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy kế hoạch artwork.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_brief FROM public."DesignBrief" WHERE id = v_plan."briefId";
  IF v_brief.status <> 'APPROVED' OR NOT v_brief."isCurrent" THEN
    RAISE EXCEPTION 'Kế hoạch artwork không thuộc brief hiện tại đã được duyệt.' USING ERRCODE = 'P0001';
  END IF;

  IF p_attempt_id IS NOT NULL THEN
    SELECT * INTO v_attempt FROM public."ArtworkGenerationAttempt" WHERE id = p_attempt_id FOR UPDATE;
    IF NOT FOUND OR v_attempt.status NOT IN ('SUCCEEDED', 'RECOVERY_PENDING') OR v_attempt."resultVersionId" IS NOT NULL
       OR v_attempt."artworkPlanId" <> p_plan_id THEN
      RAISE EXCEPTION 'Lượt tạo ảnh không hợp lệ để lưu phiên bản.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_candidate_id IS NULL THEN
    IF p_parent_version_id IS NOT NULL OR v_kind NOT IN ('GENERATED', 'MANUAL_IMPORT') THEN
      RAISE EXCEPTION 'Phương án mới phải bắt đầu từ ảnh tạo ra hoặc ảnh nhập thủ công.' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO public."ArtworkCandidate" ("code", "projectId", "briefId", "artworkPlanId", "jobId", "sourceProvider", "sourceModel")
    VALUES (private.next_candidate_code(p_plan_id), v_plan."projectId", v_plan."briefId", p_plan_id, v_attempt."jobId",
            COALESCE(v_provider, 'MANUAL'), NULLIF(p_meta->>'model', ''))
    RETURNING * INTO v_cand;
    v_num := 1;
  ELSE
    SELECT * INTO v_cand FROM public."ArtworkCandidate" WHERE id = p_candidate_id FOR UPDATE;
    IF NOT FOUND OR v_cand."artworkPlanId" <> p_plan_id THEN
      RAISE EXCEPTION 'Phương án không thuộc kế hoạch artwork này.' USING ERRCODE = 'P0001';
    END IF;
    SELECT * INTO v_parent FROM public."ArtworkVersion" WHERE id = p_parent_version_id AND "candidateId" = v_cand.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Phiên bản gốc không thuộc phương án này.' USING ERRCODE = 'P0001';
    END IF;
    IF v_kind IN ('GENERATED', 'MANUAL_IMPORT') THEN
      RAISE EXCEPTION 'Loại phiên bản không hợp lệ cho chỉnh sửa.' USING ERRCODE = 'P0001';
    END IF;
    IF v_kind = 'SIGNATURE' AND EXISTS (
      WITH RECURSIVE chain AS (
        SELECT id, "parentVersionId", kind FROM public."ArtworkVersion" WHERE id = p_parent_version_id
        UNION ALL
        SELECT v.id, v."parentVersionId", v.kind FROM public."ArtworkVersion" v JOIN chain c ON v.id = c."parentVersionId"
      ) SELECT 1 FROM chain WHERE kind = 'SIGNATURE'
    ) THEN
      RAISE EXCEPTION 'Phiên bản này đã có chữ ký HOMIES. Không thêm lần thứ hai.' USING ERRCODE = 'P0001';
    END IF;
    SELECT COALESCE(MAX("versionNumber"), 0) + 1 INTO v_num FROM public."ArtworkVersion" WHERE "candidateId" = v_cand.id;
  END IF;

  INSERT INTO public."ArtworkVersion" ("id", "candidateId", "projectId", "artworkPlanId", "versionNumber", "parentVersionId", "kind",
    "attemptId", "refinementRequestId", "provider", "model", "externalSource", "storageKey", "previewKey", "mimeType",
    "width", "height", "fileSizeBytes", "previewSizeBytes", "sha256", "prompt", "instructions", "notes", "derivation")
  VALUES (COALESCE(NULLIF(p_meta->>'id', ''), gen_random_uuid()::text), v_cand.id, v_plan."projectId", p_plan_id, v_num,
    p_parent_version_id, v_kind, p_attempt_id, p_refinement_id,
    v_provider, NULLIF(p_meta->>'model', ''), NULLIF(p_meta->>'externalSource', ''), p_meta->>'storageKey', p_meta->>'previewKey',
    p_meta->>'mimeType', (p_meta->>'width')::integer, (p_meta->>'height')::integer, (p_meta->>'fileSizeBytes')::integer,
    (p_meta->>'previewSizeBytes')::integer, p_meta->>'sha256', p_meta->>'prompt', p_meta->>'instructions', p_meta->>'notes',
    p_meta->'derivation')
  RETURNING * INTO v_ver;

  INSERT INTO public."ArtworkTechnicalCheck" ("versionId", "status", "checks") VALUES (v_ver.id, p_check_status, p_checks);
  UPDATE public."ArtworkCandidate" SET "currentVersionId" = v_ver.id WHERE id = v_cand.id;

  IF p_attempt_id IS NOT NULL THEN
    UPDATE public."ArtworkGenerationAttempt"
       SET "resultVersionId" = v_ver.id,
           status = 'SUCCEEDED',
           "completedAt" = COALESCE("completedAt", now())
     WHERE id = p_attempt_id;
    PERFORM private.refresh_artwork_job(v_attempt."jobId");
  END IF;
  IF p_refinement_id IS NOT NULL THEN
    UPDATE public."ArtworkRefinementRequest" SET status = 'COMPLETED', "resultVersionId" = v_ver.id
     WHERE id = p_refinement_id AND status = 'PENDING' AND "candidateId" = v_cand.id;
  END IF;
  RETURN NEXT v_ver;
END $$;

-- Founder decisions on a candidate (append-only event + state change in one transaction).
CREATE OR REPLACE FUNCTION public.artwork_candidate_action(
  p_candidate_id text, p_action text, p_reason text, p_version_id text DEFAULT NULL, p_blind boolean DEFAULT false
) RETURNS SETOF "ArtworkCandidate"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_c public."ArtworkCandidate"; v_version text;
BEGIN
  SELECT * INTO v_c FROM public."ArtworkCandidate" WHERE id = p_candidate_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy phương án.' USING ERRCODE = 'P0001';
  END IF;
  IF p_action IN ('REJECT', 'SELECT_FOR_REVIEW', 'ARCHIVE') AND (p_reason IS NULL OR length(btrim(p_reason)) = 0) THEN
    RAISE EXCEPTION 'Hãy ghi lý do.' USING ERRCODE = 'P0001';
  END IF;
  v_version := COALESCE(p_version_id, v_c."currentVersionId");
  CASE p_action
    WHEN 'FAVORITE' THEN UPDATE public."ArtworkCandidate" SET favorite = true WHERE id = v_c.id;
    WHEN 'UNFAVORITE' THEN UPDATE public."ArtworkCandidate" SET favorite = false WHERE id = v_c.id;
    WHEN 'SHORTLIST' THEN
      IF v_c.status NOT IN ('ACTIVE', 'SHORTLISTED') THEN RAISE EXCEPTION 'Chỉ đưa phương án đang hoạt động vào danh sách chọn.' USING ERRCODE = 'P0001'; END IF;
      UPDATE public."ArtworkCandidate" SET status = 'SHORTLISTED' WHERE id = v_c.id;
    WHEN 'UNSHORTLIST' THEN UPDATE public."ArtworkCandidate" SET status = 'ACTIVE' WHERE id = v_c.id AND status = 'SHORTLISTED';
    WHEN 'REJECT' THEN UPDATE public."ArtworkCandidate" SET status = 'REJECTED' WHERE id = v_c.id;
    WHEN 'RESTORE' THEN UPDATE public."ArtworkCandidate" SET status = 'ACTIVE' WHERE id = v_c.id AND status IN ('REJECTED', 'ARCHIVED');
    WHEN 'ARCHIVE' THEN
      IF v_c.status <> 'REJECTED' THEN RAISE EXCEPTION 'Chỉ lưu trữ phương án đã loại.' USING ERRCODE = 'P0001'; END IF;
      UPDATE public."ArtworkCandidate" SET status = 'ARCHIVED' WHERE id = v_c.id;
    WHEN 'SELECT_VERSION' THEN
      IF p_version_id IS NULL THEN RAISE EXCEPTION 'Hãy chọn phiên bản.' USING ERRCODE = 'P0001'; END IF;
      IF v_c.status = 'SELECTED_FOR_REVIEW' THEN RAISE EXCEPTION 'Phương án đang chờ kiểm duyệt. Hãy rút lại trước khi đổi phiên bản.' USING ERRCODE = 'P0001'; END IF;
      UPDATE public."ArtworkCandidate" SET "currentVersionId" = p_version_id WHERE id = v_c.id;
    WHEN 'SELECT_FOR_REVIEW' THEN
      IF v_c.status IN ('REJECTED', 'ARCHIVED') THEN RAISE EXCEPTION 'Phương án đã bị loại.' USING ERRCODE = 'P0001'; END IF;
      IF EXISTS (SELECT 1 FROM public."ArtworkCandidate" WHERE "artworkPlanId" = v_c."artworkPlanId" AND status = 'SELECTED_FOR_REVIEW' AND id <> v_c.id) THEN
        RAISE EXCEPTION 'Artwork này đã có một phương án chờ kiểm duyệt. Hãy rút phương án đó trước.' USING ERRCODE = 'P0001';
      END IF;
      UPDATE public."ArtworkCandidate" SET status = 'SELECTED_FOR_REVIEW' WHERE id = v_c.id;
    WHEN 'UNSELECT_FOR_REVIEW' THEN UPDATE public."ArtworkCandidate" SET status = 'SHORTLISTED' WHERE id = v_c.id AND status = 'SELECTED_FOR_REVIEW';
    ELSE RAISE EXCEPTION 'Thao tác không hợp lệ.' USING ERRCODE = 'P0001';
  END CASE;
  INSERT INTO public."ArtworkSelectionEvent" ("candidateId", "versionId", "action", "reason", "blind")
  VALUES (v_c.id, v_version, p_action, NULLIF(btrim(p_reason), ''), p_blind);
  RETURN QUERY SELECT * FROM public."ArtworkCandidate" WHERE id = v_c.id;
END $$;

-- ---------------------------------------------------------------------------
-- 9. Storage: private candidates bucket + usage
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('homies-candidates', 'homies-candidates', false, 31457280, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "homies members read candidates" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'homies-candidates' AND (SELECT public.is_app_member()));
CREATE POLICY "homies members upload candidates" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'homies-candidates' AND (SELECT public.is_app_member()));
CREATE POLICY "homies members remove unreferenced candidates" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'homies-candidates'
    AND (SELECT public.is_app_member())
    AND NOT EXISTS (
      SELECT 1 FROM public."ArtworkVersion" v
      WHERE v."storageKey" = storage.objects.name OR v."previewKey" = storage.objects.name
    )
  );

-- Bytes stored per HOMIES bucket (members only; storage RLS applies).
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
    'quotaBytes', private.setting_int('storageQuotaMb', 1024)::bigint * 1048576
  );
$$;

-- ---------------------------------------------------------------------------
-- 10. Health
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
        'ArtworkRefinementRequest', 'ArtworkVersion', 'ArtworkSelectionEvent', 'ArtworkTechnicalCheck')
    ),
    'phase02', (SELECT COUNT(*) = 10 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('EvaluationRubric', 'DesignProject', 'CreativeContextSnapshot',
                  'AiUsageLog', 'CreativeRun', 'CreativeConcept', 'DesignBrief', 'ArtworkPlan', 'GenerationPrompt', 'RuleProposal')),
    'phase03', (SELECT COUNT(*) = 8 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname IN ('ArtworkContextConfirmation', 'ArtworkGenerationJob', 'ArtworkCandidate',
                  'ArtworkGenerationAttempt', 'ArtworkRefinementRequest', 'ArtworkVersion', 'ArtworkSelectionEvent', 'ArtworkTechnicalCheck')),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews', 'homies-candidates')
    )
  );
$$;
REVOKE ALL ON FUNCTION public.app_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_health() TO anon, authenticated;
