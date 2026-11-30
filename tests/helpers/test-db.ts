import { execSync } from "node:child_process";
import pg from "pg";
import type { PrismaClient } from "@/generated/prisma/client";
import { seedDatabase } from "@/modules/seed/seed";

/** Returns the TEST database URL. Refuses to run against anything not ending in _test. */
export function getTestDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is not set (see .env.example).");
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith("_test")) throw new Error(`Refusing to use non-test database "${name}".`);
  return url;
}

/** Creates the test database if needed and applies migrations. */
export async function prepareTestDatabase(): Promise<void> {
  const url = getTestDatabaseUrl();
  const dbName = new URL(url).pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (exists.rowCount === 0) await client.query(`CREATE DATABASE "${dbName.replace(/"/g, "")}"`);
  } finally {
    await client.end();
  }
  execSync("pnpm exec prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
}

/** Wipes all data and re-seeds. Only ever called on the _test database. */
export async function resetAndSeed(db: PrismaClient): Promise<void> {
  getTestDatabaseUrl();
  await db.$executeRawUnsafe(
    'TRUNCATE "_RuleSourceEvaluations", "_ExpertRuleToProductLine", "ExpertRule", "ExpertEvaluation", "ReferenceArtwork", "ProductLine", "ApplicationSetting" CASCADE',
  );
  await seedDatabase(db);
}
