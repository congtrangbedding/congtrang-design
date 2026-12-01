/**
 * Restore drill into the ISOLATED LOCAL stack (never production):
 *   pnpm restore:verify-local --from backups/<folder> --confirm-wipe-local
 * 1. Verifies backup-manifest.json checksums (backup integrity).
 * 2. Resets the LOCAL database (all migrations), loads data.sql with triggers disabled for the session.
 * 3. Compares restored row counts with the counts in data.sql, and checks every backed-up original image against the
 *    SHA-256 stored in ReferenceArtwork / ArtworkVersion.
 * Afterwards the local stack contains the backup's data: run `pnpm supabase:reset` (and re-create local accounts).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { config } from "dotenv";
import { checksumManifest, listFiles } from "./backup-cloud";

config({ path: ".env.supabase-local", override: true, quiet: true });

async function main() {
  const args = process.argv.slice(2);
  const from = args[args.indexOf("--from") + 1];
  if (!from || !existsSync(path.join(from, "data.sql"))) throw new Error("Usage: pnpm restore:verify-local --from backups/<folder> --confirm-wipe-local");
  const dbUrl = process.env.SUPABASE_LOCAL_DB_URL ?? "";
  const host = dbUrl ? new URL(dbUrl).hostname : "";
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error("Refusing: restore drills run only against the LOCAL stack.");
  if (!args.includes("--confirm-wipe-local")) throw new Error("This wipes the LOCAL database. Re-run with --confirm-wipe-local.");

  const manifestPath = path.join(from, "backup-manifest.json");
  let expected: Record<string, number> = {};
  if (existsSync(manifestPath)) {
    const recorded = JSON.parse(readFileSync(manifestPath, "utf8")) as { files: { path: string; sha256: string }[]; rowCounts?: Record<string, number> };
    expected = recorded.rowCounts ?? {};
    const now = new Map(checksumManifest(from).map((f) => [f.path, f.sha256]));
    const bad = recorded.files.filter((f) => now.get(f.path) !== f.sha256);
    console.log(`Backup integrity: ${recorded.files.length - bad.length}/${recorded.files.length} files match backup-manifest.json`);
    if (bad.length) throw new Error(`Corrupted or missing backup files: ${bad.slice(0, 5).map((b) => b.path).join(", ")}`);
  } else console.log("Backup integrity: no backup-manifest.json (older backup) — skipped");

  const reset = spawnSync("pnpm exec supabase db reset", { shell: true, encoding: "utf8" });
  if (reset.status !== 0) throw new Error(`Local reset failed: ${reset.stderr.slice(-400)}`);
  const sql = readFileSync(path.join(from, "data.sql"), "utf8");
  const c = new pg.Client({ connectionString: dbUrl });
  await c.connect();
  try {
    // The fresh local database already contains the seed rows; restore replaces HOMIES data with the backup's.
    const tables = (await c.query<{ t: string }>(`SELECT tablename t FROM pg_tables WHERE schemaname = 'public'`)).rows.map((r) => `"public"."${r.t}"`);
    await c.query("BEGIN");
    await c.query("SET LOCAL session_replication_role = replica");
    await c.query(`TRUNCATE ${tables.join(", ")} CASCADE`);
    await c.query("TRUNCATE auth.users, auth.identities, auth.sessions, auth.refresh_tokens, auth.mfa_amr_claims CASCADE");
    await c.query("DELETE FROM storage.objects");
    await c.query("DELETE FROM storage.buckets");
    await c.query(sql.replace(/^SET session_replication_role.*$/gm, ""));
    await c.query("COMMIT");
    let ok = 0;
    const mismatches: string[] = [];
    for (const [t, n] of Object.entries(expected)) {
      const got = Number((await c.query(`SELECT COUNT(*) n FROM "public"."${t}"`)).rows[0].n);
      if (got === n) ok++;
      else mismatches.push(`${t}: expected ${n}, restored ${got}`);
    }
    console.log(`Row counts: ${ok}/${Object.keys(expected).length} tables match the counts recorded at backup time${mismatches.length ? ` — ${mismatches.join("; ")}` : ""}`);
    const shas = new Map<string, string>();
    for (const r of (await c.query<{ k: string; s: string }>(`SELECT "storageKey" k, sha256 s FROM "ReferenceArtwork" WHERE "storageKey" IS NOT NULL UNION ALL SELECT "storageKey", sha256 FROM "ArtworkVersion"`)).rows) shas.set(r.k, r.s);
    let checked = 0;
    const badImages: string[] = [];
    for (const f of listFiles(path.join(from, "storage"))) {
      const rel = path.relative(path.join(from, "storage"), f).split(path.sep).slice(1).join("/").replace(/^homies-[a-z]+\//, "");
      const want = shas.get(rel);
      if (!want) continue;
      checked++;
      if (createHash("sha256").update(readFileSync(f)).digest("hex") !== want) badImages.push(rel);
    }
    console.log(`Original images: ${checked - badImages.length}/${checked} match the stored SHA-256 (of ${shas.size} originals referenced by the database)`);
    if (mismatches.length || badImages.length) process.exitCode = 1;
  } finally {
    await c.end();
  }
  console.log("Done. The LOCAL stack now holds the backup's data: run `pnpm supabase:reset` before tests and re-create local accounts.");
}

if (process.argv[1]?.endsWith("verify-restore.ts")) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
