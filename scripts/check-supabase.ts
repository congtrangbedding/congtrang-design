/**
 * Supabase connection & security check.
 *   pnpm supabase:check                          # uses .env.local / .env
 *   pnpm supabase:check --env .env.supabase-local
 * Prints only variable names, the project host, and pass/fail results. Never prints keys.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";
import { describeVar, loadScriptEnv, looksLikeSecretKey, requireVar } from "./lib/env";

type Health = { database: boolean; productLines: number; rlsEnabled: boolean; phase02?: boolean; phase03?: boolean; phase04?: boolean; phase05?: boolean; dnaAnalyzer?: boolean; phase051?: boolean; v110?: boolean; v120?: boolean; v130?: boolean; v135?: boolean; smartTemplateA?: boolean; smartTemplateA1?: boolean; smartTemplateA2?: boolean; smartTemplateA3?: boolean; smartTemplateB?: boolean; v14Pt01?: boolean; buckets: { id: string; public: boolean }[] };

const results: { name: string; ok: boolean; detail?: string }[] = [];
const record = (name: string, ok: boolean, detail?: string) => results.push({ name, ok, detail });

async function main() {
  const { file } = loadScriptEnv();
  console.log(`Environment source: ${file}`);
  for (const n of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"]) {
    console.log(`  ${n}: ${describeVar(n)}${n === "SUPABASE_SECRET_KEY" ? " (optional; admin scripts only)" : ""}`);
  }

  const url = requireVar("NEXT_PUBLIC_SUPABASE_URL");
  const publishable = requireVar("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  console.log(`  Project host: ${new URL(url).host}`);

  record("Publishable key is not a secret key", !looksLikeSecretKey(publishable),
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be the publishable (sb_publishable_…) key");

  const anon = createClient<Database>(url, publishable, { auth: { persistSession: false } });

  const health = await anon.rpc("app_health");
  if (health.error) {
    record("Database reachable + migrations applied", false, health.error.message);
  } else {
    const h = health.data as unknown as Health;
    record("Database reachable + migrations applied", h.database === true);
    record("Six product lines", h.productLines === 6, `${h.productLines}/6`);
    record("RLS enabled on all application tables", h.rlsEnabled === true);
    record("Phase 02 (AI Creative Director) migrations applied", h.phase02 === true);
    record("Phase 03 (Premium Artwork Engine) migrations applied", h.phase03 === true);
    record("Phase 04 (Quality Control & Approval) migrations applied", h.phase04 === true);
    record("Phase 05 (Master Artwork Library & Release) migrations applied", h.phase05 === true);
    record("V1.0.1 (Artwork DNA Analyzer) migration applied", h.dnaAnalyzer === true);
    record("Phase 05.1 (Reference normalization) migration applied", h.phase051 === true);
    record("V1.1 (Lean Smart Score) migration applied", h.v110 === true);
    record("V1.2 (Smart Design Experience) migration applied", h.v120 === true);
    record("V1.3 (Core Rules V3.0) migration applied", h.v130 === true);
    record("V1.3.5 (Smart Artwork Extractor V2.0) migration applied", h.v135 === true);
    record("Phase 06 ST-A (Smart Template foundation) migration applied", h.smartTemplateA === true);
    record("Phase 06 ST-A.1 (project sizes, claim sections) migrations applied", h.smartTemplateA1 === true);
    record("Phase 06 ST-A.2 (Material Library V2.0: 24 content groups) migration applied", h.smartTemplateA2 === true);
    record("Phase 06 ST-A.3 (Commercial Image Packs) migration applied", h.smartTemplateA3 === true);
    record("Phase 06 ST-B (Smart Theme Sync) migration applied", h.smartTemplateB === true);
    record("V1.4 PT-01 (Template Editor) migration applied", h.v14Pt01 === true);
    for (const id of ["homies-references", "homies-previews", "homies-candidates", "homies-commercial"]) {
      const b = h.buckets.find((x) => x.id === id);
      record(`Bucket ${id} exists and is private`, Boolean(b) && b!.public === false, b ? (b.public ? "PUBLIC!" : "private") : "missing");
    }
  }

  // Signed-out callers must see nothing.
  const refs = await anon.from("ReferenceArtwork").select("id").limit(1);
  record("Anonymous users cannot read references", Boolean(refs.error) || (refs.data ?? []).length === 0,
    refs.error ? "blocked" : `${refs.data?.length ?? 0} rows visible`);
  const evals = await anon.from("ExpertEvaluation").select("id").limit(1);
  record("Anonymous users cannot read founder evaluations", Boolean(evals.error) || (evals.data ?? []).length === 0);
  const files = await anon.storage.from("homies-references").list("", { limit: 1 });
  record("Anonymous users cannot list original images", Boolean(files.error) || (files.data ?? []).length === 0);

  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (secret) {
    const admin = createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const members = await admin.from("AppMember").select("userId", { count: "exact", head: true });
    record("At least one HOMIES member exists", !members.error && (members.count ?? 0) > 0,
      members.error ? members.error.message : `${members.count ?? 0} member(s)`);
    const founder = await admin.from("ExpertEvaluation").select("aestheticScore, commercialScore, confidence").eq("code", "HM-EXP-0001").maybeSingle();
    record("HM-EXP-0001 present (100/100, VERY_HIGH)",
      founder.data?.aestheticScore === 100 && founder.data?.commercialScore === 100 && founder.data?.confidence === "VERY_HIGH");
    const golden = await admin.from("ReferenceArtwork").select("imageStatus").eq("goldenCode", "HM-GOLDEN-SEASONAL-001").maybeSingle();
    record("HM-GOLDEN-SEASONAL-001 present", Boolean(golden.data), golden.data?.imageStatus);
  } else {
    console.log("  (SUPABASE_SECRET_KEY not set: membership and seed-content checks skipped)");
  }

  console.log("");
  for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail && (!r.ok || !r.detail.includes("must")) ? `  (${r.detail})` : ""}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `\n${failed} check(s) failed.` : "\nAll checks passed.");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(`Check failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
