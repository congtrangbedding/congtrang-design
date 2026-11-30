import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Basic health check: database connectivity, seeded product lines, storage writability. */
export async function GET() {
  const checks: Record<string, { ok: boolean; detail?: string }> = {};

  try {
    const db = getDb();
    await db.$queryRaw`SELECT 1`;
    const productLines = await db.productLine.count();
    checks.database = { ok: true };
    checks.productLines = { ok: productLines === 6, detail: `${productLines}/6` };
  } catch (e) {
    checks.database = { ok: false, detail: e instanceof Error ? e.message.split("\n")[0] : "unknown" };
  }

  checks.storage = { ok: await getStorage().healthCheck() };

  const ok = Object.values(checks).every((c) => c.ok);
  return NextResponse.json({ status: ok ? "ok" : "degraded", checks, time: new Date().toISOString() }, { status: ok ? 200 : 503 });
}
