import path from "node:path";
import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// Tests ALWAYS use the local Supabase stack (never hosted credentials from .env.local).
const local = config({ path: ".env.supabase-local", quiet: true, processEnv: {} }).parsed ?? {};

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    env: { ...local },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
