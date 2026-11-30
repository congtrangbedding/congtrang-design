import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, getSettings, updateSettings } from "@/modules/settings/settings";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { TEST_USERS, runSeedSqlAgain, signedInClient } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();

describe("settings", () => {
  it("seeds the documented defaults", async () => {
    expect(await getSettings(ctx.founder)).toEqual({ monthlyAiBudgetVnd: 2_000_000, qualityTargetScore: 95, maxImageOperationsPerProject: 12 });
  });

  it("persists changes across sessions (restart)", async () => {
    await updateSettings(ctx.founder, { monthlyAiBudgetVnd: 1_500_000, qualityTargetScore: 97, maxImageOperationsPerProject: 8 });
    const fresh = await signedInClient(TEST_USERS.founder);
    expect(await getSettings(fresh)).toEqual({ monthlyAiBudgetVnd: 1_500_000, qualityTargetScore: 97, maxImageOperationsPerProject: 8 });
  });

  it("re-running the seed never overwrites founder settings", async () => {
    await updateSettings(ctx.founder, { monthlyAiBudgetVnd: 1_000_000, qualityTargetScore: 96, maxImageOperationsPerProject: 10 });
    await runSeedSqlAgain();
    expect((await getSettings(ctx.founder)).monthlyAiBudgetVnd).toBe(1_000_000);
  });

  it("rejects invalid values and keeps the previous ones", async () => {
    await expect(updateSettings(ctx.founder, { monthlyAiBudgetVnd: -1, qualityTargetScore: 95, maxImageOperationsPerProject: 12 })).rejects.toThrow();
    await expect(updateSettings(ctx.founder, { monthlyAiBudgetVnd: 1, qualityTargetScore: undefined, maxImageOperationsPerProject: 12 })).rejects.toThrow();
    expect(await getSettings(ctx.founder)).toEqual(DEFAULT_SETTINGS);
  });
});
