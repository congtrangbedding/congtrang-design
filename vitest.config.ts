import path from "node:path";
import { config } from "dotenv";
import { defineConfig } from "vitest/config";

config();

const testDbUrl = process.env.DATABASE_URL_TEST ?? "";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    // Tests always use the separate _test database, never the development database.
    env: { DATABASE_URL: testDbUrl, DATABASE_URL_TEST: testDbUrl },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
