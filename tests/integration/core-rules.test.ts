import { describe, expect, it } from "vitest";
import { SMART_CRITERIA, SMART_RUBRIC_HISTORY, SMART_RUBRIC_VERSION } from "@/modules/dna/smart-score";
import { CORE_RULES } from "@/modules/rules/core-rules";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();

describe("CoreRuleVersion (V3.0 active, V1.0 history) in sync with the code", () => {
  it("V3.0 ACTIVE = code rubric and rules; V1.0 RETIRED = historical rubric; no invented V2.0", async () => {
    const rows = (await ctx.founder.from("CoreRuleVersion").select("*").order("version")).data!;
    expect(rows.map((r) => [r.version, r.rubricVersion, r.status])).toEqual([
      ["V1.0", "smart-1.0", "RETIRED"],
      ["V3.0", SMART_RUBRIC_VERSION, "ACTIVE"],
    ]);
    const v3 = rows[1]!;
    expect(v3.criteria).toEqual(SMART_CRITERIA.map((c) => ({ key: c.key, label: c.label, max: c.max })));
    expect((v3.rules as { code: string; kind: string; criterion: string | null }[]).map((r) => [r.code, r.kind, r.criterion])).toEqual(CORE_RULES.map((r) => [r.code, r.kind, r.criterion]));
    expect(rows[0]!.criteria).toEqual(SMART_RUBRIC_HISTORY["smart-1.0"]);
  });

  it("read-only for every app role; anon sees nothing; RLS on; a V3.0 score cannot carry a learning-value score", async () => {
    expect((await ctx.founder.from("CoreRuleVersion").update({ notes: "x" }).eq("version", "V3.0").select()).data ?? []).toHaveLength(0);
    expect((await ctx.founder.from("CoreRuleVersion").insert({ version: "V9.0", rubricVersion: "x", status: "RETIRED", rules: [], criteria: [] })).error).not.toBeNull();
    expect((await anonClient().from("CoreRuleVersion").select("version")).data ?? []).toHaveLength(0);
    const rls = await rawQuery<{ rls: boolean; del: boolean }>(`SELECT relrowsecurity AS rls, has_table_privilege('authenticated', oid, 'DELETE') AS del FROM pg_class WHERE relname = 'CoreRuleVersion'`);
    expect(rls).toEqual([{ rls: true, del: false }]);
    const bad = await ctx.founder.from("ReferenceArtworkAnalysis").insert({ sourceSha256: "d".repeat(64), mode: "AI_STANDARD", provider: "MOCK", promptVersion: "lean-3.0", configKey: "v3-bad", status: "COMPLETED", analysisMode: "LEAN", rubricVersion: "smart-3.0", smartTotal: 80, smartAvailable: 80, smartCoverage: 1, smartRank: "B", learningValue: 7 });
    expect(bad.error).not.toBeNull();
    expect(((await anonClient().rpc("app_health")).data as { v130?: boolean }).v130).toBe(true);
  });
});
