/**
 * NON-DESTRUCTIVE smoke test against the HOSTED Supabase project in .env.local (SUPPER-APP).
 *
 *   pnpm supabase:smoke-cloud --confirm-cloud [--skip-app]
 *
 * Never runs the local test suite against the cloud and never calls a paid AI API. What it does:
 *  1. Snapshots the current cloud data (counts + checksums of founder knowledge and settings).
 *  2. Creates two TEMPORARY auth users with random passwords that are never printed:
 *     a member ("smoke-member") and a non-member ("smoke-outsider").
 *  3. Checks anonymous / non-member denial, member reads, knowledge retrieval and private storage
 *     (one probe PNG under smoke-test/, deleted afterwards; it is never registered as a reference).
 *  4. Runs the Phase 02 workflow (project → manual concepts → selection → manual brief → combo plans →
 *     approval → prompts) through the real SQL functions as the member, INSIDE ONE TRANSACTION THAT IS
 *     ALWAYS ROLLED BACK (Phase 02 history rows are immutable, so committed smoke rows could not be
 *     cleaned up). Payloads are produced by the app's own code (retrieval, validation, Prompt Factory),
 *     and the export is rendered from the rows the database returned.
 *  5. Optionally (default) starts the production build (`next start`, port 3200; run `pnpm build` first)
 *     against the cloud twice, signs in
 *     through the real login page, and checks the environment badge and persisted knowledge.
 *  6. Deletes the temporary users (membership cascades) and the probe, then verifies the cloud
 *     snapshot is identical to step 1.
 *
 * Requires SUPABASE_SECRET_KEY (admin script; never used by the app) and a Supabase CLI login linked
 * to the same project (for the rolled-back SQL transaction).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { Database } from "../src/lib/supabase/database.types";
import { supabaseTarget } from "../src/lib/supabase/env";
import type { HomiesClient } from "../src/lib/supabase/types";
import { buildContext, suggestContext, type ProjectRow } from "../src/modules/creative/context";
import { conceptsPrompt } from "../src/modules/creative/ai-prompts";
import { exportJson, exportMarkdown } from "../src/modules/creative/export";
import { mockBrief, mockConcepts } from "../src/modules/creative/mock-data";
import { buildPrompts, type PlanForPrompt } from "../src/modules/creative/prompt-factory";
import { conceptsOutputSchema, toProviderJsonSchema } from "../src/modules/creative/schemas";
import { parseJsonOutput, toStoredBrief, toStoredConcept, validateBrief, validateConcepts } from "../src/modules/creative/validate";
import { loadScriptEnv, requireVar } from "./lib/env";

type Check = { name: string; ok: boolean | null; detail?: string };
const results: Check[] = [];
const record = (name: string, ok: boolean | null, detail?: string) => {
  results.push({ name, ok, detail });
  console.log(`${ok === null ? "SKIP" : ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const TABLES = [
  "ProductLine", "ReferenceArtwork", "ExpertEvaluation", "ExpertRule", "ApplicationSetting", "_ExpertRuleToProductLine",
  "_RuleSourceEvaluations", "AppMember", "EvaluationRubric", "DesignProject", "CreativeContextSnapshot", "AiUsageLog",
  "CreativeRun", "CreativeConcept", "DesignBrief", "ArtworkPlan", "GenerationPrompt", "RuleProposal",
  // Phase 03 (counted when the Phase 03 migration has been applied; skipped otherwise)
  "ArtworkContextConfirmation", "ArtworkGenerationJob", "ArtworkGenerationAttempt", "ArtworkCandidate",
  "ArtworkVersion", "ArtworkRefinementRequest", "ArtworkSelectionEvent", "ArtworkTechnicalCheck",
  // Phase 04 (counted when applied; skipped otherwise)
  "ArtworkQcReport", "ArtworkHumanCheck", "ArtworkAiEvaluation", "FounderArtworkEvaluation", "ArtworkPairwisePreference",
  "QualityLoopRun", "ArtworkApproval", "CollectionApproval", "GoldenPromotion",
  // Phase 05
  "MasterCollection", "MasterArtwork", "MasterArtworkEvent", "ArtworkExportEvent",
  // V1.0.1
  "ReferenceArtworkAnalysis",
  // Phase 05.1
  "ReferenceRegionDetection", "ReferenceNormalization", "CreativeOption", "CreativeAutoBrief", "CoreRuleVersion",
] as const;
const BUCKETS = ["homies-references", "homies-previews", "homies-candidates", "homies-commercial"] as const;
const PROBE_DIR = "smoke-test";
const APP_PORT = 3200;
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

function client(url: string, key: string): HomiesClient {
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Everything the smoke test must leave untouched. */
async function snapshot(admin: HomiesClient) {
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    const { count, error } = await admin.from(t).select("*", { count: "exact", head: true });
    if (error && t.startsWith("Artwork") && t !== "ArtworkPlan") {
      counts[t] = -1; // table not present yet (Phase 03/04 migration not applied)
      continue;
    }
    if (error) throw new Error(`count ${t}: ${error.message}`);
    counts[t] = count ?? 0;
  }
  const rows = async (t: "ProductLine" | "ReferenceArtwork" | "ExpertEvaluation" | "ApplicationSetting" | "EvaluationRubric" | "ExpertRule") => {
    const { data, error } = await admin.from(t).select("*");
    if (error) throw new Error(error.message);
    return sha(JSON.stringify([...(data ?? [])].map((r) => JSON.stringify(r)).sort()));
  };
  const checksums = {
    productLines: await rows("ProductLine"),
    references: await rows("ReferenceArtwork"),
    evaluations: await rows("ExpertEvaluation"),
    settings: await rows("ApplicationSetting"),
    rubrics: await rows("EvaluationRubric"),
    rules: await rows("ExpertRule"),
  };
  let authUsers = 0;
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    authUsers += data.users.length;
    if (data.users.length < 200) break;
  }
  const storage: Record<string, string[]> = {};
  for (const b of BUCKETS) {
    const { data, error } = await admin.storage.from(b).list("", { limit: 1000 });
    if (error && b === "homies-candidates") {
      storage[b] = ["(bucket not present)"];
      continue;
    }
    if (error) throw new Error(error.message);
    storage[b] = (data ?? []).map((o) => o.name).sort();
  }
  return { counts, checksums, authUsers, storage };
}

async function createTempUser(admin: HomiesClient, label: string, runId: string) {
  const email = `homies-${label}-${runId}@example.com`;
  const password = `${randomBytes(24).toString("base64url")}Aa1!`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { homiesSmokeTest: true } });
  if (error || !data.user) throw new Error(`createUser ${label}: ${error?.message}`);
  return { id: data.user.id, email, password };
}

async function signIn(url: string, key: string, user: { email: string; password: string }) {
  const c = client(url, key);
  const { error } = await c.auth.signInWithPassword(user);
  if (error) throw new Error(`sign-in: ${error.message}`);
  return c;
}

// ---------------------------------------------------------------------------
// Rolled-back Phase 02 workflow (real SQL functions, real RLS, nothing committed)
// ---------------------------------------------------------------------------
const lit = (v: unknown) => {
  const s = JSON.stringify(v);
  if (s.includes("$smk$")) throw new Error("payload contains the dollar-quote tag");
  return `$smk$${s}$smk$::jsonb`;
};
const txt = (s: string) => `'${s.replace(/'/g, "''")}'`;

function workflowSql(a: {
  uid: string; lineId: string; name: string; theme: string; collection: string; texts: string[]; snapshot: unknown;
  refIds: string[]; ruleIds: string[]; output: unknown; concepts: unknown; briefContent: unknown; artworks: unknown; prompts: unknown; key1: string; key2: string;
}) {
  const arr = (xs: string[]) => `ARRAY[${xs.map(txt).join(",")}]::text[]`;
  const fail = (label: string, stmt: string) => `
  BEGIN
    ${stmt};
    v_checks := v_checks || jsonb_build_object(${txt(label)}, false);
  EXCEPTION WHEN OTHERS THEN
    v_checks := v_checks || jsonb_build_object(${txt(label)}, true);
  END;`;
  return `BEGIN;
-- Commit guard: a deferred foreign key that can never be satisfied. Even if the final ROLLBACK were
-- skipped, COMMIT would fail and nothing in this transaction could ever be persisted.
CREATE TEMP TABLE homies_smoke_guard_parent (id integer PRIMARY KEY) ON COMMIT DROP;
CREATE TEMP TABLE homies_smoke_guard_child (pid integer REFERENCES homies_smoke_guard_parent (id) DEFERRABLE INITIALLY DEFERRED) ON COMMIT DROP;
INSERT INTO homies_smoke_guard_child VALUES (1);
DO $do$
DECLARE
  v_project public."DesignProject"; v_snap text; v_usage public."AiUsageLog"; v_run public."CreativeRun";
  v_concept text; v_brief public."DesignBrief"; v_prompts jsonb; v_n integer; v_checks jsonb := '{}'::jsonb; v_result jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ${txt(a.uid)}, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', ${txt(a.uid)}, true);
  SET LOCAL ROLE authenticated;
  v_checks := v_checks || jsonb_build_object('role', current_user, 'member', public.is_app_member(), 'uidMatches', auth.uid()::text = ${txt(a.uid)});

  INSERT INTO public."DesignProject" (name, "productLineId", "collectionName", theme, "productType", "artworkCount", "exactTexts")
  VALUES (${txt(a.name)}, ${txt(a.lineId)}, ${txt(a.collection)}, ${txt(a.theme)}, 'COMBO_3', 3, ${arr(a.texts)})
  RETURNING * INTO v_project;

  INSERT INTO public."CreativeContextSnapshot" ("projectId", "referenceIds", "ruleIds", "imagesProvided", payload)
  VALUES (v_project.id, ${arr(a.refIds)}, ${arr(a.ruleIds)}, '{}'::text[], ${lit(a.snapshot)})
  RETURNING id INTO v_snap;

  SELECT * INTO v_usage FROM public.reserve_ai_usage('MANUAL', NULL, 'CONCEPTS', v_project.id, ${txt(a.key1)}, 0);
  PERFORM public.complete_ai_usage(v_usage.id, 'SUCCEEDED');
  SELECT * INTO v_run FROM public.save_concept_run(v_project.id, 'MANUAL', '', v_snap, v_usage.id, ${lit(a.output)}, ${lit(a.concepts)});
  SELECT id INTO v_concept FROM public."CreativeConcept" WHERE "runId" = v_run.id AND position = 1;
  PERFORM public.select_concept(v_concept, '[SMOKE TEST] chọn ý tưởng 1');

  SELECT * INTO v_usage FROM public.reserve_ai_usage('MANUAL', NULL, 'BRIEF', v_project.id, ${txt(a.key2)}, 0);
  PERFORM public.complete_ai_usage(v_usage.id, 'SUCCEEDED');
  SELECT * INTO v_brief FROM public.save_brief_version(v_project.id, v_concept, 'MANUAL', NULL, ${lit(a.briefContent)}, ${lit(a.artworks)}, 'Nhập thủ công từ ChatGPT/Gemini');
  PERFORM public.approve_brief(v_brief.id);

  SELECT jsonb_agg(jsonb_set(p, '{artworkPlanId}', to_jsonb(pl.id))) INTO v_prompts
    FROM jsonb_array_elements(${lit(a.prompts)}) p
    JOIN public."ArtworkPlan" pl ON pl."briefId" = v_brief.id
     AND pl.position = (substring(p->>'artworkPlanId' FROM '__PLAN_([0-9]+)__'))::integer;
  v_n := public.save_generation_prompts(v_brief.id, v_prompts);
  v_checks := v_checks || jsonb_build_object('promptsSaved', v_n);
${fail("deleteProjectBlocked", `DELETE FROM public."DesignProject" WHERE id = v_project.id`)}
${fail("planImmutable", `UPDATE public."ArtworkPlan" SET "exactText" = 'x' WHERE "briefId" = v_brief.id`)}
${fail("approvedBriefImmutable", `UPDATE public."DesignBrief" SET content = '{}'::jsonb WHERE id = v_brief.id`)}
${fail("conceptLockedAfterApproval", `PERFORM public.select_concept(v_concept, 'x')`)}
${fail("duplicateRequestRejected", `PERFORM public.reserve_ai_usage('MANUAL', NULL, 'CONCEPTS', v_project.id, ${txt(a.key1)}, 0)`)}

  -- Compact summary: hashes prove byte-level equality with what the app code produced.
  v_result := jsonb_build_object(
    'checks', v_checks,
    'code', (SELECT code FROM public."DesignProject" WHERE id = v_project.id),
    'status', (SELECT status FROM public."DesignProject" WHERE id = v_project.id),
    'concepts', (SELECT jsonb_build_object('n', COUNT(*), 'sources', string_agg(DISTINCT source, ','), 'selected', COUNT(*) FILTER (WHERE status = 'SELECTED'))
                 FROM public."CreativeConcept" WHERE "projectId" = v_project.id),
    'snapshots', (SELECT COUNT(*) FROM public."CreativeContextSnapshot" WHERE "projectId" = v_project.id),
    'brief', (SELECT jsonb_build_object('v', version, 's', status, 'src', source, 'by', "approvedBy" IS NOT NULL)
              FROM public."DesignBrief" WHERE "projectId" = v_project.id AND "isCurrent"),
    'plans', (SELECT jsonb_agg(jsonb_build_array(position, "designCode", md5("exactText"), "widthCm", "heightCm", "aspectRatio") ORDER BY position)
              FROM public."ArtworkPlan" WHERE "projectId" = v_project.id),
    'prompts', (SELECT jsonb_build_object('n', COUNT(*), 'md5', md5(string_agg(g.prompt, E'\n---\n' ORDER BY pl.position, g.target::text)))
                FROM public."GenerationPrompt" g JOIN public."ArtworkPlan" pl ON pl.id = g."artworkPlanId" WHERE g."projectId" = v_project.id),
    'usage', (SELECT jsonb_build_object('n', COUNT(*), 'vnd', SUM("estimatedCostVnd"), 'providers', string_agg(DISTINCT provider::text, ','), 'ok', bool_and(status = 'SUCCEEDED'))
              FROM public."AiUsageLog" WHERE "projectId" = v_project.id)
  );
  PERFORM set_config('homies.smoke_result', v_result::text, true);
END $do$;
SELECT current_setting('homies.smoke_result', true)::jsonb AS result;
ROLLBACK;`;
}

function runRolledBackSql(sql: string): Record<string, unknown> {
  const dir = mkdtempSync(path.join(tmpdir(), "homies-smoke-"));
  const file = path.join(dir, "workflow.sql");
  writeFileSync(file, sql, "utf8");
  try {
    const r = spawnSync(`pnpm exec supabase db query --remote --yes -f "${file}" --output-format json`, {
      encoding: "utf8",
      shell: true,
      maxBuffer: 64 * 1024 * 1024,
    });
    // stdout is one JSON document: { rows: [{ result }] } on success, { _tag: "Error", error } on failure.
    const stdout = r.stdout ?? "";
    const start = stdout.indexOf("{");
    if (start < 0) throw new Error(`No CLI output: ${(r.stderr ?? "").replace(/\s+/g, " ").slice(0, 400)}`);
    const doc = JSON.parse(stdout.slice(start)) as { rows?: { result?: Record<string, unknown> }[]; error?: { message?: string } };
    if (doc.error) throw new Error(`SQL workflow failed (rolled back): ${(doc.error.message ?? "").slice(0, 600)}`);
    const result = doc.rows?.[0]?.result;
    if (!result) throw new Error("SQL workflow returned no result.");
    return result;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// App check (real login page against the cloud, started twice)
// ---------------------------------------------------------------------------
async function waitFor(url: string, ms: number) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(url);
      if (r.status < 500 || r.status === 503) return r;
    } catch {
      /* not up yet */
    }
    await new Promise((res) => setTimeout(res, 1500));
  }
  throw new Error(`timeout waiting for ${url}`);
}

/** Production server from the last `pnpm build` (which inlines the cloud NEXT_PUBLIC_* values from .env.local). */
function startApp(): ChildProcess {
  if (!existsSync(".next/BUILD_ID")) throw new Error("No production build. Run `pnpm build` first (it uses .env.local = cloud).");
  const env = { ...process.env };
  delete env.SUPABASE_SECRET_KEY; // the app never needs it
  return spawn(`pnpm exec next start -H 127.0.0.1 -p ${APP_PORT}`, { shell: true, env, stdio: "ignore" });
}

function stopApp(p: ChildProcess) {
  if (!p.pid) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
  else p.kill("SIGTERM");
}

async function appRound(round: number, member: { email: string; password: string }, outsider: { email: string; password: string }) {
  const base = `http://127.0.0.1:${APP_PORT}`;
  const app = startApp();
  try {
    const res = await waitFor(`${base}/api/health`, 240_000);
    const health = (await res.json()) as { status: string; environment?: string; checks: Record<string, { ok: boolean }> };
    record(`App #${round}: /api/health against cloud`, health.status === "ok" && health.environment === "CLOUD", `status=${health.status}, environment=${health.environment}`);
    const { chromium } = await import("playwright");
    const browser = await chromium.launch();
    try {
      const page = await (await browser.newContext({ locale: "vi-VN" })).newPage();
      page.setDefaultTimeout(120_000);
      await page.goto(`${base}/`);
      const badgeLogin = await page.getByTestId("environment-badge").textContent();
      await page.getByLabel("Email").fill(member.email);
      await page.getByLabel("Mật khẩu").fill(member.password);
      await page.getByRole("button", { name: "Đăng nhập" }).click();
      await page.getByRole("heading", { name: "Tổng quan", level: 1 }).waitFor();
      const badge = await page.getByTestId("environment-badge").textContent();
      record(`App #${round}: member signs in via login page; badge shows SUPABASE CLOUD`, badge?.includes("SUPABASE CLOUD") === true && badgeLogin?.includes("SUPABASE CLOUD") === true);
      await page.goto(`${base}/bo-nho`);
      await page.getByText("Dê mang lộc về").first().waitFor();
      record(`App #${round}: HM-EXP-0001 "Dê mang lộc về" visible in Bộ nhớ HOMIES`, true);

      const page2 = await (await browser.newContext({ locale: "vi-VN" })).newPage();
      page2.setDefaultTimeout(120_000);
      await page2.goto(`${base}/dang-nhap`);
      await page2.getByLabel("Email").fill(outsider.email);
      await page2.getByLabel("Mật khẩu").fill(outsider.password);
      await page2.getByRole("button", { name: "Đăng nhập" }).click();
      await page2.getByText("Tài khoản này chưa được cấp quyền truy cập HOMIES.").waitFor();
      record(`App #${round}: non-member refused by the app`, true);
    } finally {
      await browser.close();
    }
  } finally {
    stopApp(app);
    await new Promise((res) => setTimeout(res, 2000));
  }
}

// ---------------------------------------------------------------------------
async function main() {
  const { args } = loadScriptEnv();
  if (!args.includes("--confirm-cloud")) throw new Error("This touches the hosted project. Re-run with --confirm-cloud.");
  const url = requireVar("NEXT_PUBLIC_SUPABASE_URL");
  const publishable = requireVar("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const secret = requireVar("SUPABASE_SECRET_KEY");
  if (supabaseTarget(url) !== "CLOUD") throw new Error("Configured URL is local. This script is for the hosted project only.");
  const host = new URL(url).hostname;
  const linkedRef = existsSync("supabase/.temp/project-ref") ? readFileSync("supabase/.temp/project-ref", "utf8").trim() : "";
  if (!linkedRef || !host.startsWith(`${linkedRef}.`)) throw new Error("The Supabase CLI is not linked to the project in .env.local. Run `supabase link` first.");
  console.log(`Target: ${host} (CLI linked ref matches)\n`);

  const admin = client(url, secret);
  const anon = client(url, publishable);
  const runId = `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 8)}`;
  const before = await snapshot(admin);
  const created: { id: string }[] = [];
  let probeKey: string | null = null;

  try {
    // ---- anonymous ---------------------------------------------------------
    const anonRefs = await anon.from("ReferenceArtwork").select("id");
    const anonEval = await anon.from("ExpertEvaluation").select("id");
    const anonIns = await anon.from("DesignProject").insert({ name: "x", productLineId: "x", theme: "x", productType: "SINGLE_MAT", artworkCount: 1, exactTexts: ["x"] });
    const anonList = await anon.storage.from("homies-references").list("", { limit: 5 });
    record("Anonymous: no reads, no writes, no storage listing",
      (anonRefs.data?.length ?? 0) === 0 && (anonEval.data?.length ?? 0) === 0 && !!anonIns.error && (anonList.data?.length ?? 0) === 0);

    // ---- temporary users ---------------------------------------------------
    const member = await createTempUser(admin, "smoke-member", runId);
    created.push(member);
    const outsider = await createTempUser(admin, "smoke-outsider", runId);
    created.push(outsider);
    const m = await admin.from("AppMember").insert({ userId: member.id, role: "EDITOR" });
    if (m.error) throw new Error(`grant membership: ${m.error.message}`);
    record("Temporary member + non-member created (random passwords, not printed)", true);

    const out = await signIn(url, publishable, outsider);
    const outRead = await out.from("ProductLine").select("id");
    const outIns = await out.from("DesignProject").insert({ name: "x", productLineId: "x", theme: "x", productType: "SINGLE_MAT", artworkCount: 1, exactTexts: ["x"] });
    const outEval = await out.from("ExpertEvaluation").select("id");
    const outRpc = await out.rpc("reserve_ai_usage", {
      p_provider: "MANUAL", p_model: "", p_operation: "SMOKE", p_project_id: null as unknown as string,
      p_request_key: `smoke-${runId}-outsider`, p_estimated_cost_vnd: 0,
    });
    record("Non-member (signed in): reads 0 rows; direct insert and write function refused",
      (outRead.data?.length ?? 0) === 0 && (outEval.data?.length ?? 0) === 0 && !!outIns.error && !!outRpc.error,
      `insert: ${outIns.error?.code ?? "allowed!"}, rpc: ${outRpc.error?.code ?? "allowed!"}`);

    const c = await signIn(url, publishable, member);
    record("Member authentication (email + password session)", true);

    // ---- authorised reads ---------------------------------------------------
    const lines = await c.from("ProductLine").select("*").order("code");
    const codes = (lines.data ?? []).map((l) => l.code).join(",");
    record("Six HOMIES product lines", codes === "FAMILY,GIFT,KIDS,LIVING_SET,SEASONAL,SIGNATURE", codes);
    const evals = await c.from("ExpertEvaluation").select("code, evaluatorType, aestheticScore, commercialScore, confidence, comment");
    const f = evals.data?.find((e) => e.code === "HM-EXP-0001");
    const ai = evals.data?.find((e) => e.evaluatorType === "AI_HISTORICAL");
    const comment = "màu sắc bắt mắt dễ tạo ấn tượng cho khách hàng ngay cái nhìn đầu tiên, mẫu mã độc quyền không dễ bị sao chép, đúng xu hướng mùa vụ sắp tới.";
    record("HM-EXP-0001 founder 100/100 VERY_HIGH, verbatim comment",
      f?.code === "HM-EXP-0001" && f.aestheticScore === 100 && f.commercialScore === 100 && f.confidence === "VERY_HIGH" && f.comment?.normalize("NFC") === comment.normalize("NFC"));
    record("Historical AI evaluation stored separately (94 / 90)", ai?.aestheticScore === 94 && ai.commercialScore === 90, `${evals.data?.length ?? 0} evaluation(s) in total`);
    const golden = await c.from("ReferenceArtwork").select("goldenCode, imageStatus, title").eq("goldenCode", "HM-GOLDEN-SEASONAL-001").maybeSingle();
    // Either still awaiting the founder's original, or uploaded by the founder (never a generated substitute).
    const goldenImg = await c.from("ReferenceArtwork").select("imageStatus, storageKey, sha256, sourceArtworkVersionId, classification").eq("goldenCode", "HM-GOLDEN-SEASONAL-001").maybeSingle();
    const gi = goldenImg.data;
    record("Golden Reference HM-GOLDEN-SEASONAL-001 (awaiting upload, or the founder's uploaded original)",
      !!gi && (gi.imageStatus === "AWAITING_UPLOAD" ? !gi.storageKey : Boolean(gi.storageKey && gi.sha256)), golden.data?.imageStatus);
    const settings = await c.from("ApplicationSetting").select("key, value");
    const s = Object.fromEntries((settings.data ?? []).map((r) => [r.key, r.value]));
    record("Settings: budget 2,000,000 VND · quality 95 · 12 image operations",
      Number(s.monthlyAiBudgetVnd) === 2_000_000 && Number(s.qualityTargetScore) === 95 && Number(s.maxImageOperationsPerProject) === 12);
    const rubric = await c.from("EvaluationRubric").select("version, status, productLine:ProductLine(code)");
    const v01 = rubric.data?.find((r) => r.version === "v0.1");
    record("Seasonal rubric v0.1 preserved (SEASONAL; later versions are the founder's)",
      !!v01 && (v01.productLine as { code: string } | null)?.code === "SEASONAL", (rubric.data ?? []).map((r) => `${r.version}:${r.status}`).join(", "));
    const usageMonth = await c.rpc("ai_usage_month");
    record("Budget function readable by member", !usageMonth.error);

    // ---- private storage ----------------------------------------------------
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 200, g: 30, b: 30 } } }).png().toBuffer();
    probeKey = `${PROBE_DIR}/${runId}.png`;
    const up = await c.storage.from("homies-references").upload(probeKey, png, { contentType: "image/png", upsert: false });
    record("Member upload to private bucket", !up.error, up.error?.message);
    const again = await c.storage.from("homies-references").upload(probeKey, png, { contentType: "image/png", upsert: false });
    record("Existing object cannot be overwritten", !!again.error);
    const bad = await c.storage.from("homies-references").upload(`${PROBE_DIR}/${runId}.txt`, Buffer.from("x"), { contentType: "text/plain" });
    record("Bucket rejects non-image uploads", !!bad.error);
    const signed = await c.storage.from("homies-references").createSignedUrl(probeKey, 60);
    const fetched = signed.data ? Buffer.from(await (await fetch(signed.data.signedUrl)).arrayBuffer()) : Buffer.alloc(0);
    record("Signed URL returns the original byte-for-byte", sha(fetched) === sha(png));
    const publicUrl = `${url}/storage/v1/object/public/homies-references/${probeKey}`;
    const pub = await fetch(publicUrl);
    const anonDl = await anon.storage.from("homies-references").download(probeKey);
    const outDl = await out.storage.from("homies-references").download(probeKey);
    record("Unauthorised access denied (public URL, anonymous, non-member)", !pub.ok && !!anonDl.error && !!outDl.error, `public HTTP ${pub.status}`);

    // ---- knowledge retrieval (read-only, real app code) ----------------------
    const seasonal = lines.data!.find((l) => l.code === "SEASONAL")!;
    const nextCode = await nextProjectCode(c);
    const texts = ["Xuân An Khang", "Tết Sum Vầy", "Lộc Đầy Nhà"];
    const project = {
      id: "smoke-preview", code: nextCode, name: "[SMOKE TEST] Phase 02.1 — rolled back, không lưu", productLineId: seasonal.id,
      collectionName: "Tết Đinh Mùi 2027", theme: "Tết Đinh Mùi 2027 — combo 3 thảm", targetCustomer: null, productType: "COMBO_3",
      artworkCount: 3, exactTexts: texts, shape: "RECTANGLE", widthCm: 60, heightCm: 40, aspectRatio: "3:2", preferredStyle: null,
      colorPreferences: null, personalization: null, commercialObjectives: null, additionalRequirements: null, qualityTarget: 95,
      contextReferenceIds: null, contextRuleIds: null, status: "DRAFT", selectedConceptId: null, selectionReason: null, createdBy: member.id,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), productLine: seasonal,
    } as unknown as ProjectRow;
    const suggestion = await suggestContext(c, project);
    const { payload } = await buildContext(c, project, { withImages: false });
    const goldenRef = payload.references.find((r) => r.goldenCode === "HM-GOLDEN-SEASONAL-001");
    // The founder may reclassify this reference (e.g. GOLDEN → POSITIVE); retrieval must follow the CURRENT classification.
    const stillGolden = gi?.classification === "GOLDEN_REFERENCE";
    const inGoldenGroup = suggestion.golden.some((r) => r.goldenCode === "HM-GOLDEN-SEASONAL-001");
    record("Knowledge retrieval includes HM-GOLDEN-SEASONAL-001 for a SEASONAL project, grouped by its current classification (image availability matches its status)",
      !!goldenRef && goldenRef.imageAvailable === (gi?.imageStatus === "UPLOADED") && inGoldenGroup === stillGolden,
      `classification=${gi?.classification} inContext=${!!goldenRef} imageAvailable=${goldenRef?.imageAvailable} status=${gi?.imageStatus} goldenGroup=${suggestion.golden.length}`);
    const pkg = conceptsPrompt(payload);
    const schema = toProviderJsonSchema(conceptsOutputSchema);
    record("Manual provider package (prompt + JSON schema) built from cloud knowledge",
      pkg.user.includes(texts[0]!) && JSON.stringify(schema).length > 100);

    // ---- manual import → brief → combo plans → prompts (rolled back) ----------
    const conceptsJson = JSON.stringify(mockConcepts(payload)); // stands in for text pasted back from ChatGPT/Gemini
    const vc = validateConcepts(parseJsonOutput(conceptsJson), payload);
    const storedConcepts = vc.output.concepts.map((_, i) => toStoredConcept(vc.output, i, payload, vc.warnings));
    const brief = validateBrief(parseJsonOutput(JSON.stringify(mockBrief(payload, vc.output.concepts[0]!))), payload);
    const storedBrief = toStoredBrief(brief, payload, storedConcepts[0]!.title);
    const predicted: PlanForPrompt[] = brief.artworks.map((a, i) => ({
      id: `__PLAN_${i + 1}__`, position: i + 1, designCode: `${nextCode}-A${String(i + 1).padStart(2, "0")}`, exactText: texts[i]!,
      widthCm: 60, heightCm: 40, aspectRatio: "3:2", shape: "RECTANGLE", plan: a as PlanForPrompt["plan"],
    }));
    const prompts = buildPrompts(storedBrief, predicted);
    const r = runRolledBackSql(workflowSql({
      uid: member.id, lineId: seasonal.id, name: project.name, theme: project.theme, collection: project.collectionName!, texts,
      snapshot: payload, refIds: payload.references.map((x) => x.id), ruleIds: payload.rules.map((x) => x.id),
      output: { commercialAnalysis: vc.output.commercialAnalysis, recommendation: vc.output.recommendation, warnings: vc.warnings },
      concepts: storedConcepts, briefContent: storedBrief, artworks: brief.artworks, prompts,
      key1: `smoke-${runId}-concepts`, key2: `smoke-${runId}-brief`,
    }));
    type Summary = {
      checks: Record<string, unknown>; code: string; status: string; snapshots: number;
      concepts: { n: number; sources: string; selected: number }; brief: { v: number; s: string; src: string; by: boolean } | null;
      plans: [number, string, string, number, number, string][]; prompts: { n: number; md5: string }; usage: { n: number; vnd: number; providers: string; ok: boolean };
    };
    const md5 = (s: string) => createHash("md5").update(s, "utf8").digest("hex");
    const sum = r as unknown as Summary;
    const checks = sum.checks;
    record("SQL session runs as the member under RLS", checks.role === "authenticated" && checks.member === true && checks.uidMatches === true);
    record("Phase 02 project created (code assigned by DB)", sum.code === nextCode && sum.status === "PROMPTS_READY", `${sum.code}, ${sum.status}`);
    record("Manual concepts saved (3, source MANUAL, 1 selected) + context snapshot",
      sum.concepts.n === 3 && sum.concepts.sources === "MANUAL" && sum.concepts.selected === 1 && sum.snapshots === 1);
    record("Master Design Brief v1 saved (MANUAL) and approved by the member", sum.brief?.v === 1 && sum.brief.s === "APPROVED" && sum.brief.src === "MANUAL" && sum.brief.by);
    record("Combo planning: 3 plans, exact texts byte-identical, codes -A01..-A03, 60×40 3:2",
      sum.plans.length === 3 && sum.plans.every(([pos, code, textMd5, w, h, ratio], i) =>
        pos === i + 1 && code === predicted[i]!.designCode && textMd5 === md5(texts[i]!) && Number(w) === 60 && Number(h) === 40 && ratio === "3:2"));
    const expectedPrompts = [...prompts]
      .sort((a, b) => Number(/\d+/.exec(a.artworkPlanId)![0]) - Number(/\d+/.exec(b.artworkPlanId)![0]) || (a.target < b.target ? -1 : a.target > b.target ? 1 : 0))
      .map((p) => p.prompt).join("\n---\n");
    record("Prompt Factory: 12 prompts (4 targets × 3) stored byte-identical to the factory output",
      checks.promptsSaved === 12 && sum.prompts.n === 12 && sum.prompts.md5 === md5(expectedPrompts));
    record("Manual usage logged at 0 VND (no paid call)", sum.usage.n === 2 && Number(sum.usage.vnd) === 0 && sum.usage.providers === "MANUAL" && sum.usage.ok);
    record("Immutability: delete project / edit plan / edit approved brief / reselect concept refused",
      checks.deleteProjectBlocked === true && checks.planImmutable === true && checks.approvedBriefImmutable === true && checks.conceptLockedAfterApproval === true);
    record("Duplicate request key refused", checks.duplicateRequestRejected === true);
    // Export renders the stored package (identical to the rows above, proven by the hashes).
    const now = new Date().toISOString();
    const proj = { ...project, code: sum.code, status: "PROMPTS_READY" } as ProjectRow;
    const ws = {
      concepts: storedConcepts.map((c, i) => ({ id: `c${i + 1}`, position: i + 1, source: "MANUAL", title: c.title, content: c, status: i === 0 ? "SELECTED" : "CANDIDATE" })),
      runs: [],
      briefs: [{ id: "b1", version: 1, isCurrent: true, status: "APPROVED", source: "MANUAL", approvedAt: now, content: storedBrief }],
      plans: predicted.map((p) => ({ ...p, briefId: "b1" })),
      prompts: prompts.map((p, i) => ({ id: `g${i}`, ...p })),
      usage: [],
    } as unknown as Parameters<typeof exportJson>[1];
    const mdOut = exportMarkdown(proj, ws);
    const jsonOut = exportJson(proj, ws);
    record("Prompt export (Markdown + JSON) contains exact texts and all prompts",
      texts.every((t) => mdOut.includes(t)) && jsonOut.artworks.length === 3 && jsonOut.artworks.every((a) => Object.keys(a.prompts).length === 4));
    const { count: projCount } = await admin.from("DesignProject").select("*", { count: "exact", head: true });
    record("Workflow transaction rolled back (no smoke project persisted)", projCount === before.counts.DesignProject);

    // ---- the running app, started twice ---------------------------------------
    if (args.includes("--skip-app")) {
      record("App against cloud (login, badge, persistence after restart)", null, "--skip-app");
    } else {
      await appRound(1, member, outsider);
      await appRound(2, member, outsider);
      record("Data persists across an application restart", results.filter((x) => x.name.startsWith("App #2")).every((x) => x.ok));
    }
  } catch (e) {
    record("Smoke test aborted", false, e instanceof Error ? e.message : String(e));
  } finally {
    // ---- cleanup: only what this run created -----------------------------------
    if (probeKey) await admin.storage.from("homies-references").remove([probeKey]);
    for (const u of created) await admin.auth.admin.deleteUser(u.id);
    const after = await snapshot(admin);
    const same = JSON.stringify(after) === JSON.stringify(before);
    record("Cleanup: cloud data identical to before (counts, knowledge checksums, users, storage)", same,
      same ? undefined : JSON.stringify({ before: before.counts, after: after.counts, usersBefore: before.authUsers, usersAfter: after.authUsers }));
  }

  const failed = results.filter((x) => x.ok === false).length;
  console.log(`\n${results.filter((x) => x.ok).length} passed, ${failed} failed, ${results.filter((x) => x.ok === null).length} skipped.`);
  if (failed) process.exit(1);
}

async function nextProjectCode(c: HomiesClient) {
  const { data } = await c.from("DesignProject").select("code");
  const max = Math.max(0, ...(data ?? []).map((d) => Number(/^HM-PRJ-(\d+)$/.exec(d.code)?.[1] ?? 0)));
  return `HM-PRJ-${String(max + 1).padStart(4, "0")}`;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
