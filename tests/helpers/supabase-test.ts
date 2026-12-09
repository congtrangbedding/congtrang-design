import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import type { Database } from "@/lib/supabase/database.types";
import type { HomiesClient } from "@/lib/supabase/types";

/**
 * Test infrastructure for the LOCAL Supabase stack only (pnpm supabase:start).
 * Every helper refuses to run against a non-local URL, so hosted data can never be touched.
 */
export const TEST_USERS = {
  founder: { email: "founder@homies.test", password: "Homies-Test-Founder-2026" },
  outsider: { email: "outsider@homies.test", password: "Homies-Test-Outsider-2026" },
  /** Member with the EDITOR role (Phase 04 founder-only actions must refuse it). */
  editor: { email: "editor@homies.test", password: "Homies-Test-Editor-2026" },
  /** Read-only member (Phase 05 VIEWER role). */
  viewer: { email: "viewer@homies.test", password: "Homies-Test-Viewer-2026" },
} as const;

const SEED_SQL = [
  path.resolve(import.meta.dirname, "../../supabase/migrations/20261130120300_phase01_seed.sql"),
  path.resolve(import.meta.dirname, "../../supabase/migrations/20261201090100_phase02_seed.sql"),
  path.resolve(import.meta.dirname, "../../supabase/migrations/20261202090100_phase03_seed.sql"),
  path.resolve(import.meta.dirname, "../../supabase/migrations/20261203090100_phase04_seed.sql"),
];
/** V1.2: the initial creative catalog seed (the INSERT block of the V1.2 migration; idempotent ON CONFLICT DO NOTHING). */
const catalogSeed = () => {
  const sql = readFileSync(path.resolve(import.meta.dirname, "../../supabase/migrations/20261208090000_v120_smart_design.sql"), "utf8");
  const start = sql.indexOf('INSERT INTO "CreativeOption"');
  const end = sql.indexOf("DO NOTHING;", start);
  const v120 = start >= 0 && end > start ? sql.slice(start, end + "DO NOTHING;".length) : "";
  // V1.2.1 catalog refinement: idempotent INSERT … ON CONFLICT DO NOTHING + attribute additions.
  const v121 = readFileSync(path.resolve(import.meta.dirname, "../../supabase/migrations/20261210090000_v121_brief_catalog.sql"), "utf8");
  // Phase 06 ST-A: the three material identity rows (names only; idempotent ON CONFLICT DO NOTHING).
  const st = readFileSync(path.resolve(import.meta.dirname, "../../supabase/migrations/20261212090000_v140_smart_template_foundation.sql"), "utf8");
  const ms = st.indexOf('INSERT INTO "MaterialProfile"');
  const me = st.indexOf("DO NOTHING;", ms);
  const materials = ms >= 0 && me > ms ? st.slice(ms, me + "DO NOTHING;".length) : "";
  // Phase 06 ST-A.2: the 24 content groups (names only; idempotent ON CONFLICT DO NOTHING).
  const v143 = readFileSync(path.resolve(import.meta.dirname, "../../supabase/migrations/20261215090000_v143_material_content_sections.sql"), "utf8");
  const gs = v143.indexOf('INSERT INTO "MaterialContentSection"');
  const ge = v143.indexOf("DO NOTHING;", gs);
  const groups = gs >= 0 && ge > gs ? v143.slice(gs, ge + "DO NOTHING;".length) : "";
  return `${v120}
${v121}
${materials}
${groups}`;
};
const seedSql = () => [...SEED_SQL.map((f) => readFileSync(f, "utf8")), catalogSeed()].join("\n");
const BUCKET_IDS = ["homies-references", "homies-previews", "homies-candidates", "homies-commercial"];

export function localEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const secret = process.env.SUPABASE_SECRET_KEY ?? "";
  const dbUrl = process.env.SUPABASE_LOCAL_DB_URL ?? "";
  if (!url || !publishable || !secret || !dbUrl) {
    throw new Error("Local Supabase env missing. Run `pnpm supabase:start` (writes .env.supabase-local).");
  }
  for (const u of [url, dbUrl]) {
    const host = new URL(u).hostname;
    if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to run tests against non-local host ${host}.`);
  }
  return { url, publishable, secret, dbUrl };
}

export function adminClient(): HomiesClient {
  const { url, secret } = localEnv();
  return createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function anonClient(): HomiesClient {
  const { url, publishable } = localEnv();
  return createClient<Database>(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function signedInClient(user: { email: string; password: string }): Promise<HomiesClient> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword(user);
  if (error) throw new Error(`Test sign-in failed for ${user.email}: ${error.message}`);
  return client;
}

async function withPg<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: localEnv().dbUrl });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** Creates the founder (member) and outsider (authenticated, not a member) test accounts. */
export async function ensureTestUsers(): Promise<void> {
  const admin = adminClient();
  const { data } = await admin.auth.admin.listUsers({ perPage: 200 });
  for (const u of Object.values(TEST_USERS)) {
    if (!data.users.some((x) => x.email === u.email)) {
      const { error } = await admin.auth.admin.createUser({ email: u.email, password: u.password, email_confirm: true });
      if (error) throw new Error(error.message);
    }
  }
  await withPg((c) =>
    c.query(
      `INSERT INTO "AppMember" ("userId", "role") SELECT id, 'VIEWER' FROM auth.users WHERE email = $1 ON CONFLICT DO NOTHING`,
      [TEST_USERS.viewer.email],
    ),
  );
  await withPg((c) =>
    c.query(
      `INSERT INTO "AppMember" ("userId", "role") SELECT id, 'EDITOR' FROM auth.users WHERE email = $1 ON CONFLICT DO NOTHING`,
      [TEST_USERS.editor.email],
    ),
  );
  await withPg((c) =>
    c.query(
      `INSERT INTO "AppMember" ("userId", "role") SELECT id, 'FOUNDER' FROM auth.users WHERE email = $1 ON CONFLICT DO NOTHING`,
      [TEST_USERS.founder.email],
    ),
  );
}

/** Wipes HOMIES data + stored images in the LOCAL stack, then re-applies the seed migration. */
export async function resetLocalData(): Promise<void> {
  const admin = adminClient();
  const names = await withPg(async (c) => {
    const r = await c.query<{ bucket_id: string; name: string }>(
      "SELECT bucket_id, name FROM storage.objects WHERE bucket_id = ANY($1)",
      [BUCKET_IDS],
    );
    return r.rows;
  });
  for (const bucket of BUCKET_IDS) {
    const paths = names.filter((n) => n.bucket_id === bucket).map((n) => n.name);
    for (let i = 0; i < paths.length; i += 100) await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
  }
  await withPg(async (c) => {
    await c.query(
      'TRUNCATE "CommercialPackTemplate", "ThemeDnaVersion", "CommercialProjectImagePack", "CommercialImagePackSlot", "CommercialImagePackVersion", "CommercialImagePackImage", "CommercialImagePack", "MaterialContentEvent", "MaterialSpecification", "MaterialContentSection", "MaterialClaim", "MaterialImage", "MaterialProfileEvent", "MaterialProfile", "SourceAsset", "ProductDesign", "CommercialProject", "CreativeAutoBrief", "CreativeOption", "ReferenceNormalization", "ReferenceRegionDetection", "ReferenceArtworkAnalysis", "ArtworkExportEvent", "MasterArtworkEvent", "MasterArtwork", "MasterCollection", private."IdentifierCounter", "GoldenPromotion", "CollectionApproval", "ArtworkApproval", "QualityLoopRun", "ArtworkPairwisePreference", "FounderArtworkEvaluation", "ArtworkAiEvaluation", "ArtworkHumanCheck", "ArtworkQcReport", "ArtworkSelectionEvent", "ArtworkTechnicalCheck", "ArtworkRefinementRequest", "ArtworkVersion", "ArtworkCandidate", "ArtworkGenerationAttempt", "ArtworkGenerationJob", "ArtworkContextConfirmation", "GenerationPrompt", "ArtworkPlan", "DesignBrief", "CreativeConcept", "CreativeRun", "CreativeContextSnapshot", "AiUsageLog", "RuleProposal", "DesignProject", "EvaluationRubric", "_RuleSourceEvaluations", "_ExpertRuleToProductLine", "ExpertRule", "ExpertEvaluation", "ReferenceArtwork", "ProductLine", "ApplicationSetting" CASCADE',
    );
    await c.query(seedSql());
  });
}

export async function runSeedSqlAgain(): Promise<void> {
  await withPg((c) => c.query(seedSql()));
}

export async function rawQuery<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  return withPg(async (c) => (await c.query<T>(sql, params)).rows);
}
