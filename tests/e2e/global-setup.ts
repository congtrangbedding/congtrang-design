import "dotenv/config";
import { rm } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { getTestDatabaseUrl, prepareTestDatabase, resetAndSeed } from "../helpers/test-db";

export default async function globalSetup() {
  await prepareTestDatabase();
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }) });
  try {
    await resetAndSeed(db);
  } finally {
    await db.$disconnect();
  }
  await rm(".e2e-storage", { recursive: true, force: true });
}
