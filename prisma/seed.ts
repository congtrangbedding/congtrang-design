import "dotenv/config";
import { getDb } from "../src/lib/db";
import { seedDatabase } from "../src/modules/seed/seed";

async function main() {
  const db = getDb();
  try {
    const report = await seedDatabase(db);
    console.log("[seed] HOMIES seed complete:", JSON.stringify(report));
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error("[seed] failed:", e);
  process.exit(1);
});
