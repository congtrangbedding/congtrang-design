import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { Database } from "@/lib/supabase/database.types";
import { readSupabasePublicEnv, supabaseTarget } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Health = {
  database: boolean;
  productLines: number;
  rlsEnabled: boolean;
  phase02?: boolean;
  phase03?: boolean;
  phase04?: boolean;
  phase05?: boolean;
  dnaAnalyzer?: boolean;
  phase051?: boolean;
  v110?: boolean;
  v120?: boolean;
  v130?: boolean;
  v135?: boolean;
  smartTemplateA?: boolean;
  smartTemplateA1?: boolean;
  smartTemplateA2?: boolean;
  smartTemplateA3?: boolean;
  smartTemplateB?: boolean;
  v14Pt01?: boolean;
  buckets: { id: string; public: boolean }[];
};

/**
 * Public health check (no login): database reachable, six product lines, RLS on,
 * both storage buckets present and private. Returns booleans/counts only, never content or keys.
 */
export async function GET() {
  const env = readSupabasePublicEnv();
  if (!env) {
    return NextResponse.json(
      { status: "not_configured", checks: { config: { ok: false, detail: "Thiếu biến môi trường Supabase" } } },
      { status: 503 },
    );
  }

  const checks: Record<string, { ok: boolean; detail?: string }> = { config: { ok: true } };
  try {
    const supabase = createClient<Database>(env.url, env.publishableKey, { auth: { persistSession: false } });
    const { data, error } = await supabase.rpc("app_health");
    if (error) throw new Error(error.message);
    const h = data as unknown as Health;
    checks.database = { ok: h.database === true };
    checks.productLines = { ok: h.productLines === 6, detail: `${h.productLines}/6` };
    checks.rls = { ok: h.rlsEnabled === true };
    checks.phase02 = { ok: h.phase02 === true };
    checks.phase03 = { ok: h.phase03 === true };
    checks.phase04 = { ok: h.phase04 === true };
    checks.phase05 = { ok: h.phase05 === true };
    checks.dnaAnalyzer = { ok: h.dnaAnalyzer === true };
    checks.phase051 = { ok: h.phase051 === true };
    checks.v110 = { ok: h.v110 === true };
    checks.v120 = { ok: h.v120 === true };
    checks.v130 = { ok: h.v130 === true };
    checks.v135 = { ok: h.v135 === true };
    checks.smartTemplateA = { ok: h.smartTemplateA === true };
    checks.smartTemplateA1 = { ok: h.smartTemplateA1 === true };
    checks.smartTemplateA2 = { ok: h.smartTemplateA2 === true };
    checks.smartTemplateA3 = { ok: h.smartTemplateA3 === true };
    checks.smartTemplateB = { ok: h.smartTemplateB === true };
    checks.v14Pt01 = { ok: h.v14Pt01 === true };
    const ids = ["homies-candidates", "homies-commercial", "homies-previews", "homies-references"];
    const buckets = h.buckets ?? [];
    checks.storage = {
      ok: ids.every((id) => buckets.some((b) => b.id === id && b.public === false)),
      detail: buckets.map((b) => `${b.id}:${b.public ? "PUBLIC" : "private"}`).join(", ") || "không có bucket",
    };
  } catch (e) {
    checks.database = { ok: false, detail: e instanceof Error ? e.message.split("\n")[0] : "unknown" };
  }

  const ok = Object.values(checks).every((c) => c.ok);
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", environment: supabaseTarget(env.url), checks, time: new Date().toISOString() },
    { status: ok ? 200 : 503 },
  );
}
