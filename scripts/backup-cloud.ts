/**
 * Read-only backup of the SUPPER-APP cloud project to the owner's computer (outside Supabase):
 *   pnpm backup:cloud [--out backups/<name>] [--skip-storage]
 * - Database: schema, data, migration history (`supabase db dump --remote`, read-only).
 * - Storage: every object of the four private HOMIES buckets (`supabase storage cp --remote`).
 * - backup-manifest.json: SHA-256 + size of every file, created timestamp, project host (no keys, no tokens).
 * Requires the Supabase CLI to be logged in and linked to the project in .env.local (checked). Never writes to the cloud.
 * The output contains founder data: keep it private (git-ignored `backups/`).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadScriptEnv, requireVar } from "./lib/env";

const BUCKETS = ["homies-references", "homies-previews", "homies-candidates", "homies-commercial"];

function run(cmd: string) {
  const r = spawnSync(cmd, { shell: true, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (r.status !== 0) throw new Error(`Command failed: ${cmd.split(" ").slice(0, 6).join(" ")}…\n${(r.stderr || r.stdout).slice(-600)}`);
  return r.stdout;
}

export function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

export function checksumManifest(root: string) {
  return listFiles(root)
    .filter((f) => !f.endsWith("backup-manifest.json"))
    .map((f) => ({ path: path.relative(root, f).split(path.sep).join("/"), bytes: statSync(f).size, sha256: createHash("sha256").update(readFileSync(f)).digest("hex") }));
}

async function main() {
  const { args } = loadScriptEnv();
  const host = new URL(requireVar("NEXT_PUBLIC_SUPABASE_URL")).host;
  const linkedRef = existsSync("supabase/.temp/project-ref") ? readFileSync("supabase/.temp/project-ref", "utf8").trim() : "";
  if (!linkedRef || !host.startsWith(`${linkedRef}.`)) throw new Error("The Supabase CLI is not linked to the project in .env.local. Run `supabase link` first.");
  const i = args.indexOf("--out");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const out = i >= 0 ? args[i + 1]! : path.join("backups", `cloud-${stamp}`);
  mkdirSync(out, { recursive: true });
  console.log(`Backing up ${host} → ${out} (read-only)`);
  run(`pnpm exec supabase db dump --remote -f "${path.join(out, "schema.sql")}"`);
  run(`pnpm exec supabase db dump --remote --data-only -f "${path.join(out, "data.sql")}"`);
  run(`pnpm exec supabase db dump --remote --data-only --schema supabase_migrations -f "${path.join(out, "migration_history.sql")}"`);
  // Exact row counts per public table at backup time (read-only), used by the restore drill.
  const countSql = `select table_name t, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', table_name), false, true, '')))[1]::text::int n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`;
  const parsed = JSON.parse(run(`pnpm exec supabase db query --remote --read-only "${countSql.replace(/"/g, '\\"')}" --output-format json`).replace(/^[^{]*/, "")) as { rows: { t: string; n: number }[] };
  const rowCounts = Object.fromEntries(parsed.rows.map((r) => [r.t, Number(r.n)]));
  console.log(`  database: schema, data, migration history (${Object.keys(rowCounts).length} tables counted)`);
  if (!args.includes("--skip-storage")) {
    for (const b of BUCKETS) {
      run(`pnpm exec supabase storage cp -r ss:///${b} "${path.join(out, "storage", b)}" --remote --experimental`);
      console.log(`  storage: ${b} (${listFiles(path.join(out, "storage", b)).length} files)`);
    }
  }
  const files = checksumManifest(out);
  writeFileSync(path.join(out, "backup-manifest.json"), `${JSON.stringify({ schema_version: "1.0", createdAt: new Date().toISOString(), projectHost: host, storageIncluded: !args.includes("--skip-storage"), rowCounts, files }, null, 2)}\n`);
  console.log(`Done: ${files.length} files, ${(files.reduce((s, f) => s + f.bytes, 0) / 1048576).toFixed(2)} MB. Verify with: pnpm restore:verify-local --from ${out}`);
}

if (process.argv[1]?.endsWith("backup-cloud.ts")) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}
