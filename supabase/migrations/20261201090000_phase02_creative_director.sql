-- HOMIES Phase 02 — AI Creative Director. ADDITIVE ONLY: no existing table, row or policy is
-- dropped or rewritten. Same security model as Phase 01: RLS on every table, only "AppMember"
-- users can read/write, history rows are immutable (triggers), multi-step writes are
-- SECURITY INVOKER functions (one transaction each, RLS still applies).

-- ---------------------------------------------------------------------------
-- 1. Product-line profiles (founder-editable; empty until the founder fills them in)
-- ---------------------------------------------------------------------------
ALTER TABLE "ProductLine"
  ADD COLUMN "styleCharacteristics" TEXT,
  ADD COLUMN "targetCustomer" TEXT,
  ADD COLUMN "commercialPositioning" TEXT,
  ADD COLUMN "designRestrictions" TEXT;

GRANT UPDATE ("styleCharacteristics", "targetCustomer", "commercialPositioning", "designRestrictions")
  ON "ProductLine" TO authenticated;
CREATE POLICY "members update product line profiles" ON "ProductLine" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));

-- Per-product-line rubrics (never applied across product lines).
CREATE TABLE "EvaluationRubric" (
  "id"            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "productLineId" TEXT NOT NULL REFERENCES "ProductLine" ("id") ON DELETE RESTRICT,
  "version"       TEXT NOT NULL,
  "status"        TEXT NOT NULL DEFAULT 'PROPOSED' CHECK ("status" IN ('PROPOSED', 'ACTIVE', 'RETIRED')),
  "criteria"      JSONB NOT NULL,
  "notes"         TEXT,
  "createdAt"     timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("productLineId", "version")
);

-- ---------------------------------------------------------------------------
-- 2. Enums
-- ---------------------------------------------------------------------------
CREATE TYPE "ProductType" AS ENUM ('SINGLE_MAT', 'COMBO_2', 'COMBO_3', 'CUSTOM_COLLECTION');
CREATE TYPE "ArtworkShape" AS ENUM ('RECTANGLE', 'SQUARE', 'ROUND', 'OVAL', 'CUSTOM');
CREATE TYPE "DesignProjectStatus" AS ENUM ('DRAFT', 'CONCEPTS_READY', 'CONCEPT_SELECTED', 'BRIEF_DRAFT', 'BRIEF_APPROVED', 'PROMPTS_READY');
CREATE TYPE "AiProvider" AS ENUM ('MOCK', 'MANUAL', 'OPENAI', 'GEMINI');
CREATE TYPE "CreativeRunKind" AS ENUM ('CONCEPTS', 'BRIEF', 'RULE_EXTRACTION');
CREATE TYPE "RunStatus" AS ENUM ('SUCCEEDED', 'FAILED');
CREATE TYPE "ConceptStatus" AS ENUM ('CANDIDATE', 'SELECTED', 'REJECTED');
CREATE TYPE "BriefStatus" AS ENUM ('DRAFT', 'APPROVED');
CREATE TYPE "PromptTarget" AS ENUM ('OPENAI_IMAGE', 'GEMINI_IMAGE', 'MANUAL_CHATGPT', 'MANUAL_GEMINI');
CREATE TYPE "UsageStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'BLOCKED');
CREATE TYPE "CostStatus" AS ENUM ('NONE', 'ESTIMATED', 'ACTUAL');

-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------
CREATE TABLE "DesignProject" (
  "id"                     TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "code"                   TEXT NOT NULL UNIQUE,
  "name"                   TEXT NOT NULL CHECK (length(btrim("name")) > 0),
  "productLineId"          TEXT NOT NULL REFERENCES "ProductLine" ("id") ON DELETE RESTRICT,
  "collectionName"         TEXT,
  "theme"                  TEXT NOT NULL CHECK (length(btrim("theme")) > 0),
  "targetCustomer"         TEXT,
  "productType"            "ProductType" NOT NULL,
  "artworkCount"           INTEGER NOT NULL CHECK ("artworkCount" BETWEEN 1 AND 12),
  "exactTexts"             TEXT[] NOT NULL,
  "shape"                  "ArtworkShape" NOT NULL DEFAULT 'RECTANGLE',
  "widthCm"                NUMERIC(6, 1) NOT NULL DEFAULT 60 CHECK ("widthCm" > 0 AND "widthCm" <= 1000),
  "heightCm"               NUMERIC(6, 1) NOT NULL DEFAULT 40 CHECK ("heightCm" > 0 AND "heightCm" <= 1000),
  "aspectRatio"            TEXT NOT NULL DEFAULT '3:2' CHECK ("aspectRatio" ~ '^[0-9]+(\.[0-9]+)?:[0-9]+(\.[0-9]+)?$'),
  "preferredStyle"         TEXT,
  "colorPreferences"       TEXT,
  "personalization"        TEXT,
  "commercialObjectives"   TEXT,
  "additionalRequirements" TEXT,
  "qualityTarget"          INTEGER NOT NULL DEFAULT 95 CHECK ("qualityTarget" BETWEEN 0 AND 100),
  "contextReferenceIds"    TEXT[],
  "contextRuleIds"         TEXT[],
  "status"                 "DesignProjectStatus" NOT NULL DEFAULT 'DRAFT',
  "selectedConceptId"      TEXT,
  "selectionReason"        TEXT,
  "createdBy"              uuid DEFAULT auth.uid(),
  "createdAt"              timestamptz NOT NULL DEFAULT now(),
  "updatedAt"              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "DesignProject_texts_match_count" CHECK (cardinality("exactTexts") = "artworkCount"),
  CONSTRAINT "DesignProject_type_matches_count" CHECK (
    ("productType" = 'SINGLE_MAT' AND "artworkCount" = 1) OR
    ("productType" = 'COMBO_2' AND "artworkCount" = 2) OR
    ("productType" = 'COMBO_3' AND "artworkCount" = 3) OR
    ("productType" = 'CUSTOM_COLLECTION')
  )
);
CREATE INDEX "DesignProject_productLineId_idx" ON "DesignProject" ("productLineId");
CREATE TRIGGER "DesignProject_set_updated_at" BEFORE UPDATE ON "DesignProject"
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- The exact knowledge used for a generation (immutable).
CREATE TABLE "CreativeContextSnapshot" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"      TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "referenceIds"   TEXT[] NOT NULL DEFAULT '{}',
  "ruleIds"        TEXT[] NOT NULL DEFAULT '{}',
  "imagesProvided" TEXT[] NOT NULL DEFAULT '{}',
  "payload"        JSONB NOT NULL,
  "createdAt"      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "CreativeContextSnapshot_projectId_idx" ON "CreativeContextSnapshot" ("projectId");

-- Budget ledger shared with future image generation (Phase 03).
CREATE TABLE "AiUsageLog" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "provider"         "AiProvider" NOT NULL,
  "model"            TEXT,
  "operation"        TEXT NOT NULL,
  "projectId"        TEXT REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "requestKey"       TEXT NOT NULL UNIQUE,
  "inputTokens"      INTEGER CHECK ("inputTokens" >= 0),
  "outputTokens"     INTEGER CHECK ("outputTokens" >= 0),
  "estimatedCostVnd" INTEGER NOT NULL DEFAULT 0 CHECK ("estimatedCostVnd" >= 0),
  "actualCostVnd"    INTEGER CHECK ("actualCostVnd" >= 0),
  "costStatus"       "CostStatus" NOT NULL DEFAULT 'NONE',
  "status"           "UsageStatus" NOT NULL DEFAULT 'PENDING',
  "errorCode"        TEXT,
  "errorMessage"     TEXT,
  "createdBy"        uuid DEFAULT auth.uid(),
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  "completedAt"      timestamptz
);
CREATE INDEX "AiUsageLog_createdAt_idx" ON "AiUsageLog" ("createdAt");
CREATE INDEX "AiUsageLog_projectId_idx" ON "AiUsageLog" ("projectId");

CREATE TABLE "CreativeRun" (
  "id"                TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"         TEXT REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "kind"              "CreativeRunKind" NOT NULL,
  "provider"          "AiProvider" NOT NULL,
  "model"             TEXT,
  "status"            "RunStatus" NOT NULL,
  "contextSnapshotId" TEXT REFERENCES "CreativeContextSnapshot" ("id") ON DELETE RESTRICT,
  "usageLogId"        TEXT REFERENCES "AiUsageLog" ("id") ON DELETE RESTRICT,
  "output"            JSONB,
  "errorMessage"      TEXT,
  "createdAt"         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "CreativeRun_projectId_idx" ON "CreativeRun" ("projectId", "createdAt");

CREATE TABLE "CreativeConcept" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"       TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "runId"           TEXT REFERENCES "CreativeRun" ("id") ON DELETE RESTRICT,
  "parentConceptId" TEXT REFERENCES "CreativeConcept" ("id") ON DELETE RESTRICT,
  "position"        INTEGER NOT NULL,
  "source"          TEXT NOT NULL CHECK ("source" IN ('OPENAI', 'GEMINI', 'MOCK', 'MANUAL', 'FOUNDER_EDIT')),
  "title"           TEXT NOT NULL,
  "content"         JSONB NOT NULL,
  "status"          "ConceptStatus" NOT NULL DEFAULT 'CANDIDATE',
  "decisionNote"    TEXT,
  "decidedAt"       timestamptz,
  "createdAt"       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "CreativeConcept_projectId_idx" ON "CreativeConcept" ("projectId", "createdAt");
ALTER TABLE "DesignProject" ADD CONSTRAINT "DesignProject_selectedConceptId_fkey"
  FOREIGN KEY ("selectedConceptId") REFERENCES "CreativeConcept" ("id") ON DELETE RESTRICT;

CREATE TABLE "DesignBrief" (
  "id"         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"  TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "conceptId"  TEXT NOT NULL REFERENCES "CreativeConcept" ("id") ON DELETE RESTRICT,
  "version"    INTEGER NOT NULL CHECK ("version" >= 1),
  "isCurrent"  BOOLEAN NOT NULL DEFAULT true,
  "status"     "BriefStatus" NOT NULL DEFAULT 'DRAFT',
  "source"     TEXT NOT NULL CHECK ("source" IN ('OPENAI', 'GEMINI', 'MOCK', 'MANUAL', 'FOUNDER_EDIT')),
  "runId"      TEXT REFERENCES "CreativeRun" ("id") ON DELETE RESTRICT,
  "content"    JSONB NOT NULL,
  "changeNote" TEXT,
  "approvedAt" timestamptz,
  "approvedBy" uuid,
  "createdAt"  timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("projectId", "version")
);
CREATE UNIQUE INDEX "DesignBrief_one_current_per_project" ON "DesignBrief" ("projectId") WHERE "isCurrent";

CREATE TABLE "ArtworkPlan" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"    TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"      TEXT NOT NULL REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "position"     INTEGER NOT NULL CHECK ("position" >= 1),
  "designCode"   TEXT NOT NULL,
  "exactText"    TEXT NOT NULL,
  "plan"         JSONB NOT NULL,
  "widthCm"      NUMERIC(6, 1) NOT NULL,
  "heightCm"     NUMERIC(6, 1) NOT NULL,
  "aspectRatio"  TEXT NOT NULL,
  "shape"        "ArtworkShape" NOT NULL,
  "createdAt"    timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("briefId", "position")
);

CREATE TABLE "GenerationPrompt" (
  "id"            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "projectId"     TEXT NOT NULL REFERENCES "DesignProject" ("id") ON DELETE RESTRICT,
  "briefId"       TEXT NOT NULL REFERENCES "DesignBrief" ("id") ON DELETE RESTRICT,
  "artworkPlanId" TEXT NOT NULL REFERENCES "ArtworkPlan" ("id") ON DELETE RESTRICT,
  "target"        "PromptTarget" NOT NULL,
  "prompt"        TEXT NOT NULL,
  "settings"      JSONB NOT NULL DEFAULT '{}',
  "createdAt"     timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("artworkPlanId", "target")
);

-- AI rule-extraction metadata. The rule itself is a normal ExpertRule (always PROPOSED).
CREATE TABLE "RuleProposal" (
  "id"                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "ruleCode"            TEXT NOT NULL UNIQUE,
  "runId"               TEXT REFERENCES "CreativeRun" ("id") ON DELETE RESTRICT,
  "title"               TEXT NOT NULL,
  "confidence"          TEXT NOT NULL CHECK ("confidence" IN ('LOW', 'MEDIUM', 'HIGH')),
  "uncertainty"         TEXT,
  "reasoning"           TEXT NOT NULL,
  "supportingComments"  TEXT[] NOT NULL DEFAULT '{}',
  "sourceEvaluationIds" TEXT[] NOT NULL DEFAULT '{}',
  "createdAt"           timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 4. RLS (members only; no DELETE anywhere; anon has nothing)
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['EvaluationRubric', 'DesignProject', 'CreativeContextSnapshot', 'AiUsageLog', 'CreativeRun',
                           'CreativeConcept', 'DesignBrief', 'ArtworkPlan', 'GenerationPrompt', 'RuleProposal'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    EXECUTE format('REVOKE DELETE, TRUNCATE ON %I FROM authenticated', t);
    EXECUTE format('CREATE POLICY "members read" ON %I FOR SELECT TO authenticated USING ((SELECT public.is_app_member()))', t);
    EXECUTE format('CREATE POLICY "members insert" ON %I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_member()))', t);
  END LOOP;
END $$;

-- Updates only where a workflow needs them (triggers below restrict what may change).
CREATE POLICY "members update" ON "DesignProject" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members update" ON "CreativeConcept" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members update" ON "DesignBrief" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members update" ON "AiUsageLog" FOR UPDATE TO authenticated
  USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
REVOKE UPDATE ON "EvaluationRubric", "CreativeContextSnapshot", "CreativeRun", "ArtworkPlan", "GenerationPrompt", "RuleProposal"
  FROM authenticated;

-- ---------------------------------------------------------------------------
-- 5. History protection
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.forbid_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'Bản ghi lịch sử không được sửa hoặc xóa.' USING ERRCODE = 'P0001';
END $$;
REVOKE ALL ON FUNCTION public.forbid_change() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['CreativeContextSnapshot', 'CreativeRun', 'ArtworkPlan', 'GenerationPrompt', 'RuleProposal'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION public.forbid_change()', t || '_immutable', t);
  END LOOP;
END $$;

-- Concepts: content is immutable; only the founder decision fields may change.
CREATE OR REPLACE FUNCTION public.guard_concept() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Ý tưởng không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'decisionNote' - 'decidedAt') <> (to_jsonb(OLD) - 'status' - 'decisionNote' - 'decidedAt') THEN
    RAISE EXCEPTION 'Nội dung ý tưởng là bất biến. Hãy tạo bản chỉnh sửa mới.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "CreativeConcept_guard" BEFORE UPDATE OR DELETE ON "CreativeConcept"
  FOR EACH ROW EXECUTE FUNCTION public.guard_concept();

-- Briefs: versions are immutable except superseding (isCurrent true→false) and approval (DRAFT→APPROVED).
CREATE OR REPLACE FUNCTION public.guard_brief() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Phiên bản brief không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF OLD."isCurrent" AND NOT NEW."isCurrent"
     AND (to_jsonb(NEW) - 'isCurrent') = (to_jsonb(OLD) - 'isCurrent') THEN
    RETURN NEW;
  END IF;
  IF OLD."isCurrent" AND NEW."isCurrent" AND OLD.status = 'DRAFT' AND NEW.status = 'APPROVED'
     AND NEW."approvedAt" IS NOT NULL AND NEW."approvedBy" IS NOT NULL
     AND (to_jsonb(NEW) - 'status' - 'approvedAt' - 'approvedBy') = (to_jsonb(OLD) - 'status' - 'approvedAt' - 'approvedBy') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Phiên bản brief là bất biến. Hãy tạo phiên bản mới.' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER "DesignBrief_guard" BEFORE UPDATE OR DELETE ON "DesignBrief"
  FOR EACH ROW EXECUTE FUNCTION public.guard_brief();

-- Usage log: a PENDING row may be completed once; completed rows are immutable.
CREATE OR REPLACE FUNCTION public.guard_usage() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Nhật ký chi phí không được xóa.' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Nhật ký chi phí đã hoàn tất không được sửa.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW."requestKey" <> OLD."requestKey" OR NEW.provider <> OLD.provider OR NEW."estimatedCostVnd" <> OLD."estimatedCostVnd"
     OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'Không được thay đổi thông tin gốc của yêu cầu.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "AiUsageLog_guard" BEFORE UPDATE OR DELETE ON "AiUsageLog"
  FOR EACH ROW EXECUTE FUNCTION public.guard_usage();

REVOKE ALL ON FUNCTION public.guard_concept() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_brief() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_usage() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Project code generator
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.next_project_code() RETURNS text
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('HM-PRJ-'));
  SELECT COALESCE(MAX(substring(code FROM 8)::integer), 0) + 1 INTO n
    FROM public."DesignProject" WHERE code ~ '^HM-PRJ-[0-9]+$';
  RETURN 'HM-PRJ-' || lpad(n::text, 4, '0');
END $$;
REVOKE ALL ON FUNCTION private.next_project_code() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.next_project_code() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.assign_project_code() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.code IS NULL OR NEW.code = '' THEN
    NEW.code := private.next_project_code();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_project_code() FROM PUBLIC, anon, authenticated;
ALTER TABLE "DesignProject" ALTER COLUMN "code" SET DEFAULT '';
CREATE TRIGGER "DesignProject_assign_code" BEFORE INSERT ON "DesignProject"
  FOR EACH ROW EXECUTE FUNCTION public.assign_project_code();

-- ---------------------------------------------------------------------------
-- 7. Budget control (server-side, atomic)
-- ---------------------------------------------------------------------------
-- Reserves a request: rejects duplicates, records it, and BLOCKS paid requests that would exceed
-- the monthly budget (shared with Phase 03 image generation). A BLOCKED row is kept for audit.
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
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh';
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
    SELECT COALESCE((value #>> '{}')::numeric, 2000000) INTO v_budget
      FROM public."ApplicationSetting" WHERE key = 'monthlyAiBudgetVnd';
    v_budget := COALESCE(v_budget, 2000000);
    SELECT COALESCE(SUM(COALESCE("actualCostVnd", "estimatedCostVnd")), 0) INTO v_spent
      FROM public."AiUsageLog"
      WHERE "createdAt" >= v_month_start AND status IN ('PENDING', 'SUCCEEDED')
        AND provider IN ('OPENAI', 'GEMINI');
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

CREATE OR REPLACE FUNCTION public.complete_ai_usage(
  p_id text,
  p_status "UsageStatus",
  p_input_tokens integer DEFAULT NULL,
  p_output_tokens integer DEFAULT NULL,
  p_actual_cost_vnd integer DEFAULT NULL,
  p_error_code text DEFAULT NULL,
  p_error_message text DEFAULT NULL
) RETURNS SETOF "AiUsageLog"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_status NOT IN ('SUCCEEDED', 'FAILED') THEN
    RAISE EXCEPTION 'Trạng thái hoàn tất không hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY UPDATE public."AiUsageLog" SET
    status = p_status,
    "inputTokens" = p_input_tokens,
    "outputTokens" = p_output_tokens,
    "actualCostVnd" = p_actual_cost_vnd,
    "costStatus" = CASE WHEN p_actual_cost_vnd IS NOT NULL THEN 'ACTUAL'::public."CostStatus" ELSE "costStatus" END,
    "errorCode" = p_error_code,
    "errorMessage" = p_error_message,
    "completedAt" = now()
  WHERE id = p_id AND status = 'PENDING'
  RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.ai_usage_month() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH m AS (SELECT date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh' AS start)
  SELECT jsonb_build_object(
    'spentVnd', (SELECT COALESCE(SUM(COALESCE("actualCostVnd", "estimatedCostVnd")), 0) FROM public."AiUsageLog", m
                 WHERE "createdAt" >= m.start AND status IN ('PENDING', 'SUCCEEDED') AND provider IN ('OPENAI', 'GEMINI')),
    'actualVnd', (SELECT COALESCE(SUM("actualCostVnd"), 0) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start),
    'succeeded', (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND status = 'SUCCEEDED'),
    'failed',    (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND status = 'FAILED'),
    'blocked',   (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND status = 'BLOCKED'),
    'paidRequests', (SELECT COUNT(*) FROM public."AiUsageLog", m WHERE "createdAt" >= m.start AND provider IN ('OPENAI', 'GEMINI'))
  );
$$;

-- ---------------------------------------------------------------------------
-- 8. Creative workflow functions
-- ---------------------------------------------------------------------------
-- Saves a successful concept run with its concepts (one transaction).
CREATE OR REPLACE FUNCTION public.save_concept_run(
  p_project_id text,
  p_provider "AiProvider",
  p_model text,
  p_snapshot_id text,
  p_usage_log_id text,
  p_output jsonb,
  p_concepts jsonb
) RETURNS SETOF "CreativeRun"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_run public."CreativeRun"; v_item jsonb; v_pos integer := 0;
BEGIN
  IF jsonb_typeof(p_concepts) <> 'array' OR jsonb_array_length(p_concepts) < 1 THEN
    RAISE EXCEPTION 'Kết quả không có ý tưởng hợp lệ.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public."CreativeRun" ("projectId", "kind", "provider", "model", "status", "contextSnapshotId", "usageLogId", "output")
  VALUES (p_project_id, 'CONCEPTS', p_provider, p_model, 'SUCCEEDED', p_snapshot_id, p_usage_log_id, p_output)
  RETURNING * INTO v_run;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_concepts) LOOP
    v_pos := v_pos + 1;
    INSERT INTO public."CreativeConcept" ("projectId", "runId", "position", "source", "title", "content")
    VALUES (p_project_id, v_run.id, v_pos, p_provider::text, v_item->>'title', v_item);
  END LOOP;
  UPDATE public."DesignProject" SET status = 'CONCEPTS_READY'
    WHERE id = p_project_id AND status IN ('DRAFT', 'CONCEPTS_READY');
  RETURN NEXT v_run;
END $$;

CREATE OR REPLACE FUNCTION public.record_failed_run(
  p_project_id text,
  p_kind "CreativeRunKind",
  p_provider "AiProvider",
  p_model text,
  p_snapshot_id text,
  p_usage_log_id text,
  p_error text
) RETURNS SETOF "CreativeRun"
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public."CreativeRun" ("projectId", "kind", "provider", "model", "status", "contextSnapshotId", "usageLogId", "errorMessage")
  VALUES (p_project_id, p_kind, p_provider, p_model, 'FAILED', p_snapshot_id, p_usage_log_id, left(p_error, 2000))
  RETURNING *;
$$;

CREATE OR REPLACE FUNCTION public.select_concept(p_concept_id text, p_reason text) RETURNS SETOF "DesignProject"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_project_id text; v_status public."DesignProjectStatus";
BEGIN
  SELECT c."projectId" INTO v_project_id FROM public."CreativeConcept" c WHERE c.id = p_concept_id;
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy ý tưởng.' USING ERRCODE = 'P0001';
  END IF;
  SELECT status INTO v_status FROM public."DesignProject" WHERE id = v_project_id FOR UPDATE;
  IF v_status IN ('BRIEF_APPROVED', 'PROMPTS_READY') THEN
    RAISE EXCEPTION 'Brief đã được duyệt. Không thể đổi ý tưởng đã chọn.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public."CreativeConcept" SET status = 'CANDIDATE', "decisionNote" = NULL, "decidedAt" = NULL
    WHERE "projectId" = v_project_id AND status = 'SELECTED' AND id <> p_concept_id;
  UPDATE public."CreativeConcept" SET status = 'SELECTED', "decisionNote" = p_reason, "decidedAt" = now()
    WHERE id = p_concept_id;
  RETURN QUERY UPDATE public."DesignProject"
    SET "selectedConceptId" = p_concept_id, "selectionReason" = p_reason,
        status = CASE WHEN status IN ('DRAFT', 'CONCEPTS_READY', 'CONCEPT_SELECTED') THEN 'CONCEPT_SELECTED'::public."DesignProjectStatus" ELSE status END
    WHERE id = v_project_id RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.reject_concepts(p_project_id text, p_reason text) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Hãy ghi lý do từ chối.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public."CreativeConcept" SET status = 'REJECTED', "decisionNote" = p_reason, "decidedAt" = now()
    WHERE "projectId" = p_project_id AND status = 'CANDIDATE';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.save_concept_edit(p_parent_id text, p_title text, p_content jsonb) RETURNS SETOF "CreativeConcept"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_parent public."CreativeConcept"; v_pos integer;
BEGIN
  SELECT * INTO v_parent FROM public."CreativeConcept" WHERE id = p_parent_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy ý tưởng gốc.' USING ERRCODE = 'P0001';
  END IF;
  SELECT COALESCE(MAX(position), 0) + 1 INTO v_pos FROM public."CreativeConcept" WHERE "projectId" = v_parent."projectId";
  RETURN QUERY INSERT INTO public."CreativeConcept" ("projectId", "runId", "parentConceptId", "position", "source", "title", "content")
  VALUES (v_parent."projectId", v_parent."runId", v_parent.id, v_pos, 'FOUNDER_EDIT', p_title, p_content)
  RETURNING *;
END $$;

-- New brief version (+ its artwork plans). Supersedes the current version.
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
  v_item jsonb; v_pos integer := 0;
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
    -- Exact text always comes from the project, never from AI output.
    INSERT INTO public."ArtworkPlan" ("projectId", "briefId", "position", "designCode", "exactText", "plan",
                                      "widthCm", "heightCm", "aspectRatio", "shape")
    VALUES (p_project_id, v_brief.id, v_pos, v_project.code || '-A' || lpad(v_pos::text, 2, '0'),
            v_project."exactTexts"[v_pos], v_item, v_project."widthCm", v_project."heightCm", v_project."aspectRatio", v_project.shape);
  END LOOP;
  UPDATE public."DesignProject" SET status = 'BRIEF_DRAFT' WHERE id = p_project_id;
  RETURN NEXT v_brief;
END $$;

CREATE OR REPLACE FUNCTION public.save_brief_run(
  p_project_id text, p_concept_id text, p_provider "AiProvider", p_model text, p_snapshot_id text,
  p_usage_log_id text, p_output jsonb, p_content jsonb, p_artworks jsonb
) RETURNS SETOF "DesignBrief"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_run public."CreativeRun";
BEGIN
  INSERT INTO public."CreativeRun" ("projectId", "kind", "provider", "model", "status", "contextSnapshotId", "usageLogId", "output")
  VALUES (p_project_id, 'BRIEF', p_provider, p_model, 'SUCCEEDED', p_snapshot_id, p_usage_log_id, p_output)
  RETURNING * INTO v_run;
  RETURN QUERY SELECT * FROM public.save_brief_version(p_project_id, p_concept_id, p_provider::text, v_run.id, p_content, p_artworks, 'Tạo bởi ' || p_provider::text);
END $$;

CREATE OR REPLACE FUNCTION public.approve_brief(p_brief_id text) RETURNS SETOF "DesignBrief"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_brief public."DesignBrief";
BEGIN
  SELECT * INTO v_brief FROM public."DesignBrief" WHERE id = p_brief_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy brief.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT v_brief."isCurrent" THEN
    RAISE EXCEPTION 'Chỉ có thể duyệt phiên bản brief hiện tại.' USING ERRCODE = 'P0001';
  END IF;
  IF v_brief.status = 'APPROVED' THEN
    RAISE EXCEPTION 'Brief này đã được duyệt.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public."DesignProject" SET status = 'BRIEF_APPROVED' WHERE id = v_brief."projectId";
  RETURN QUERY UPDATE public."DesignBrief" SET status = 'APPROVED', "approvedAt" = now(), "approvedBy" = auth.uid()
    WHERE id = p_brief_id RETURNING *;
END $$;

CREATE OR REPLACE FUNCTION public.save_generation_prompts(p_brief_id text, p_prompts jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_brief public."DesignBrief"; v_item jsonb; n integer := 0;
BEGIN
  SELECT * INTO v_brief FROM public."DesignBrief" WHERE id = p_brief_id;
  IF NOT FOUND OR v_brief.status <> 'APPROVED' OR NOT v_brief."isCurrent" THEN
    RAISE EXCEPTION 'Chỉ tạo prompt từ brief hiện tại đã được duyệt.' USING ERRCODE = 'P0001';
  END IF;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_prompts) LOOP
    IF NOT EXISTS (SELECT 1 FROM public."ArtworkPlan" a WHERE a.id = v_item->>'artworkPlanId' AND a."briefId" = p_brief_id) THEN
      RAISE EXCEPTION 'Prompt không thuộc brief này.' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO public."GenerationPrompt" ("projectId", "briefId", "artworkPlanId", "target", "prompt", "settings")
    VALUES (v_brief."projectId", p_brief_id, v_item->>'artworkPlanId', (v_item->>'target')::public."PromptTarget",
            v_item->>'prompt', COALESCE(v_item->'settings', '{}'::jsonb))
    ON CONFLICT ("artworkPlanId", "target") DO NOTHING;
    n := n + 1;
  END LOOP;
  UPDATE public."DesignProject" SET status = 'PROMPTS_READY' WHERE id = v_brief."projectId";
  RETURN n;
END $$;

-- AI-proposed rules: always created as PROPOSED ExpertRule versions + RuleProposal metadata.
CREATE OR REPLACE FUNCTION public.save_rule_proposals(
  p_provider "AiProvider", p_model text, p_usage_log_id text, p_output jsonb, p_rules jsonb
) RETURNS SETOF "RuleProposal"
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_run public."CreativeRun"; v_item jsonb; v_rule public."ExpertRule"; v_lines text[]; v_sources text[];
BEGIN
  INSERT INTO public."CreativeRun" ("kind", "provider", "model", "status", "usageLogId", "output")
  VALUES ('RULE_EXTRACTION', p_provider, p_model, 'SUCCEEDED', p_usage_log_id, p_output)
  RETURNING * INTO v_run;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rules) LOOP
    SELECT COALESCE(array_agg(x), '{}') INTO v_lines FROM jsonb_array_elements_text(v_item->'productLineCodes') x;
    SELECT COALESCE(array_agg(x), '{}') INTO v_sources FROM jsonb_array_elements_text(v_item->'sourceEvaluationIds') x;
    v_rule := private.insert_rule_version(
      private.next_rule_code(), 1, v_item->>'description', v_item->>'reasoning', 'PROPOSED',
      'Đề xuất bởi AI (' || p_provider::text || ') — cần nhà sáng lập duyệt', v_lines, v_sources);
    RETURN QUERY INSERT INTO public."RuleProposal" ("ruleCode", "runId", "title", "confidence", "uncertainty", "reasoning",
                                                    "supportingComments", "sourceEvaluationIds")
    VALUES (v_rule."ruleCode", v_run.id, v_item->>'title', v_item->>'confidence', v_item->>'uncertainty', v_item->>'reasoning',
            COALESCE((SELECT array_agg(x) FROM jsonb_array_elements_text(v_item->'supportingComments') x), '{}'), v_sources)
    RETURNING *;
  END LOOP;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.reserve_ai_usage("AiProvider", text, text, text, text, integer)',
    'public.complete_ai_usage(text, "UsageStatus", integer, integer, integer, text, text)',
    'public.ai_usage_month()',
    'public.save_concept_run(text, "AiProvider", text, text, text, jsonb, jsonb)',
    'public.record_failed_run(text, "CreativeRunKind", "AiProvider", text, text, text, text)',
    'public.select_concept(text, text)',
    'public.reject_concepts(text, text)',
    'public.save_concept_edit(text, text, jsonb)',
    'public.save_brief_version(text, text, text, text, jsonb, jsonb, text)',
    'public.save_brief_run(text, text, "AiProvider", text, text, text, jsonb, jsonb, jsonb)',
    'public.approve_brief(text)',
    'public.save_generation_prompts(text, jsonb)',
    'public.save_rule_proposals("AiProvider", text, text, jsonb, jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

-- Health check now also reports the Phase 02 tables' RLS.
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
        'CreativeConcept', 'DesignBrief', 'ArtworkPlan', 'GenerationPrompt', 'RuleProposal')
    ),
    'phase02', EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE relname = 'DesignProject'),
    'buckets', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', b.id, 'public', b.public) ORDER BY b.id), '[]'::jsonb)
      FROM storage.buckets b WHERE b.id IN ('homies-references', 'homies-previews')
    )
  );
$$;
