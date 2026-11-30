import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
export const FOUNDER_STATE = "playwright/.auth/founder.json";

/**
 * E2E runs a PRODUCTION build against the LOCAL Supabase stack (.env.supabase-local).
 * NEXT_PUBLIC_* values are inlined at build time, so the web server builds with the local env.
 * No paid APIs exist in Phase 01.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: `http://127.0.0.1:${PORT}`, locale: "vi-VN", trace: "retain-on-failure" },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      dependencies: ["setup"],
      testMatch: /.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, storageState: FOUNDER_STATE },
    },
  ],
  webServer: {
    command: `node scripts/with-env.mjs .env.supabase-local "next build && next start -H 127.0.0.1 -p ${PORT}"`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
