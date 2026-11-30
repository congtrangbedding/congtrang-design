import { describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { seedDatabase } from "@/modules/seed/seed";
import { DEFAULT_SETTINGS, getSettings, updateSettings } from "@/modules/settings/settings";
import { getTestDatabaseUrl } from "../helpers/test-db";
import { setupIntegrationEnv } from "../helpers/setup-integration";

const ctx = setupIntegrationEnv();

describe("settings", () => {
  it("seeds the documented defaults", async () => {
    expect(await getSettings(ctx.db)).toEqual({ monthlyAiBudgetVnd: 2_000_000, qualityTargetScore: 95, maxImageOperationsPerProject: 12 });
    expect(DEFAULT_SETTINGS.monthlyAiBudgetVnd).toBe(2_000_000);
  });

  it("persists changes across connections (restart)", async () => {
    await updateSettings(ctx.db, { monthlyAiBudgetVnd: 1_500_000, qualityTargetScore: 97, maxImageOperationsPerProject: 8 });
    const fresh = new PrismaClient({ adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }) });
    try {
      expect(await getSettings(fresh)).toEqual({ monthlyAiBudgetVnd: 1_500_000, qualityTargetScore: 97, maxImageOperationsPerProject: 8 });
    } finally {
      await fresh.$disconnect();
    }
  });

  it("re-running the seed never overwrites founder settings", async () => {
    await updateSettings(ctx.db, { monthlyAiBudgetVnd: 1_000_000, qualityTargetScore: 96, maxImageOperationsPerProject: 10 });
    await seedDatabase(ctx.db);
    expect((await getSettings(ctx.db)).monthlyAiBudgetVnd).toBe(1_000_000);
  });

  it("rejects invalid values and keeps the previous ones", async () => {
    await expect(updateSettings(ctx.db, { monthlyAiBudgetVnd: -1, qualityTargetScore: 95, maxImageOperationsPerProject: 12 })).rejects.toThrow();
    await expect(updateSettings(ctx.db, { monthlyAiBudgetVnd: 1, qualityTargetScore: undefined, maxImageOperationsPerProject: 12 })).rejects.toThrow();
    expect(await getSettings(ctx.db)).toEqual(DEFAULT_SETTINGS);
  });
});
