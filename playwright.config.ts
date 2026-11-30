import { config } from "dotenv";
import { defineConfig, devices } from "@playwright/test";

config();

const PORT = 3100;
const testDbUrl = process.env.DATABASE_URL_TEST ?? "";

/**
 * E2E runs the PRODUCTION build (`pnpm build` first) against the separate _test
 * database and an isolated storage folder. No paid APIs exist in Phase 01.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "vi-VN",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `pnpm exec next start -H 127.0.0.1 -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_URL: testDbUrl, DATABASE_URL_TEST: testDbUrl, STORAGE_DIR: "./.e2e-storage" },
  },
});
