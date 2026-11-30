/**
 * Copies data from the legacy LOCAL database (Docker "homies-db", Prisma schema) and the
 * legacy ./storage folder into Supabase. Safe by design:
 *   - DRY RUN by default: prints the plan and changes nothing. Add --apply to execute.
 *   - Never deletes or overwrites anything in Supabase or locally (the legacy DB is read-only here).
 *   - Matches records by natural keys (golden code, SHA-256, evaluation code, rule code), so the
 *     seeded HM-EXP-0001 / HM-GOLDEN-SEASONAL-001 are reused, not duplicated. Re-runs are idempotent.
 *   - Verifies every original image's SHA-256 before upload; originals are uploaded byte-for-byte.
 *
 *   pnpm legacy:migrate [--apply] [--env <file>] [--legacy-db <url>] [--legacy-storage <dir>]
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (admin task). Never prints keys.
 */
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { generatePreviews, previewKeysFor } from "../src/lib/image-previews";
import { LocalPrivateStorage } from "../src/lib/storage/local";
import type { Database, Json } from "../src/lib/supabase/database.types";
import { loadScriptEnv, requireVar } from "./lib/env";

type Row = Record<string, unknown>;
type Admin = ReturnType<typeof createClient<Database>>;

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null));

async function main() {
  const { args } = loadScriptEnv();
  const apply = args.includes("--apply");
  const legacyDb = arg(args, "--legacy-db") ?? process.env.LEGACY_DATABASE_URL ?? "postgresql://homies:homies_local_dev@127.0.0.1:5433/homies";
  const legacyStorage = new LocalPrivateStorage(arg(args, "--legacy-storage") ?? process.env.LEGACY_STORAGE_DIR ?? "./storage");
  const url = requireVar("NEXT_PUBLIC_SUPABASE_URL");
  const admin: Admin = createClient<Database>(url, requireVar("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log(`Mode: ${apply ? "APPLY" : "DRY RUN (no changes)"}`);
  console.log(`Legacy database: ${new URL(legacyDb).host}${new URL(legacyDb).pathname}`);
  console.log(`Target Supabase: ${new URL(url).host}\n`);

  // ---- Read legacy (read-only) ----
  const pgc = new pg.Client({ connectionString: legacyDb });
  await pgc.connect();
  const q = async (sql: string) => (await pgc.query(sql)).rows as Row[];
  const L = {
    lines: await q('SELECT * FROM "ProductLine"'),
    refs: await q('SELECT * FROM "ReferenceArtwork" ORDER BY "createdAt"'),
    evals: await q('SELECT * FROM "ExpertEvaluation" ORDER BY "createdAt"'),
    rules: await q('SELECT * FROM "ExpertRule" ORDER BY "ruleCode", "version"'),
    ruleLines: await q('SELECT * FROM "_ExpertRuleToProductLine"'),
    ruleSources: await q('SELECT * FROM "_RuleSourceEvaluations"'),
    settings: await q('SELECT * FROM "ApplicationSetting"'),
  };
  await pgc.end();
  console.log(
    `Legacy contents: ${L.lines.length} product lines, ${L.refs.length} references, ${L.evals.length} evaluations, ` +
      `${L.rules.length} rule versions, ${L.settings.length} settings.`,
  );

  // ---- Read target ----
  const must = <T>(r: { data: T | null; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  };
  const T = {
    lines: must(await admin.from("ProductLine").select("id, code")),
    refs: must(await admin.from("ReferenceArtwork").select("id, goldenCode, sha256, imageStatus")),
    evals: must(await admin.from("ExpertEvaluation").select("id, code, referenceArtworkId, evaluatorType")),
    rules: must(await admin.from("ExpertRule").select("id, ruleCode")),
    settings: must(await admin.from("ApplicationSetting").select("key, value")),
  };

  const plan: string[] = [];
  const warnings: string[] = [];
  const tasks: (() => Promise<void>)[] = [];

  const lineMap = new Map<string, string>();
  for (const l of L.lines) {
    const t = T.lines.find((x) => x.code === l.code);
    if (!t) throw new Error(`Target is missing product line ${String(l.code)}. Apply the Supabase migrations first.`);
    lineMap.set(String(l.id), t.id);
  }

  const uploadImage = async (r: Row) => {
    const key = String(r.storageKey);
    const bytes = await legacyStorage.get(key);
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (sha !== r.sha256) throw new Error(`Checksum mismatch for "${String(r.title)}" (${key}). Not uploaded.`);
    const { thumbKey, previewKey } = previewKeysFor(key);
    const previews = await generatePreviews(bytes);
    const put = async (bucket: string, k: string, data: Buffer, type: string) => {
      const { error } = await admin.storage.from(bucket).upload(k, data, { contentType: type, upsert: false });
      if (error && !/exists|Duplicate/i.test(error.message)) throw new Error(`${bucket}/${k}: ${error.message}`);
    };
    await put("homies-references", key, bytes, String(r.mimeType));
    await put("homies-previews", thumbKey, previews.thumb, "image/webp");
    await put("homies-previews", previewKey, previews.preview, "image/webp");
    return { thumbKey, previewKey, previewSizeBytes: previews.thumb.length + previews.preview.length };
  };
  const imageCols = (r: Row) => ({
    storageKey: r.storageKey as string,
    originalFilename: r.originalFilename as string | null,
    mimeType: r.mimeType as string,
    width: r.width as number,
    height: r.height as number,
    fileSizeBytes: r.fileSizeBytes as number,
    sha256: r.sha256 as string,
    uploadedAt: iso(r.uploadedAt),
  });

  // ---- References ----
  const refMap = new Map<string, string>();
  for (const r of L.refs) {
    const id = String(r.id);
    const match =
      T.refs.find((t) => t.id === id) ??
      (r.goldenCode ? T.refs.find((t) => t.goldenCode === r.goldenCode) : undefined) ??
      (r.sha256 ? T.refs.find((t) => t.sha256 === r.sha256) : undefined);
    const hasImage = r.imageStatus === "UPLOADED";
    if (match) {
      refMap.set(id, match.id);
      if (hasImage && match.imageStatus === "AWAITING_UPLOAD") {
        plan.push(`Attach original image to existing reference "${String(r.title)}"`);
        tasks.push(async () => {
          const p = await uploadImage(r);
          const { error } = await admin.from("ReferenceArtwork").update({ imageStatus: "UPLOADED", ...imageCols(r), ...p }).eq("id", match.id);
          if (error) throw new Error(error.message);
        });
      } else if (hasImage && match.sha256 && match.sha256 !== r.sha256) {
        warnings.push(`"${String(r.title)}" already has a DIFFERENT original in Supabase; left unchanged.`);
      }
      continue;
    }
    refMap.set(id, id);
    plan.push(`Create reference "${String(r.title)}"${hasImage ? " with original image" : " (awaiting upload)"}`);
    tasks.push(async () => {
      const p = hasImage ? await uploadImage(r) : {};
      const { error } = await admin.from("ReferenceArtwork").insert({
        id,
        title: String(r.title),
        productLineId: lineMap.get(String(r.productLineId))!,
        classification: r.classification as Database["public"]["Enums"]["ReferenceClassification"],
        goldenCode: r.goldenCode as string | null,
        style: r.style as string | null,
        tags: r.tags as string[],
        collection: r.collection as string | null,
        notes: r.notes as string | null,
        salesValidation: r.salesValidation as Database["public"]["Enums"]["ValidationStatus"],
        legalExclusivity: r.legalExclusivity as Database["public"]["Enums"]["ValidationStatus"],
        technicalPrintStatus: r.technicalPrintStatus as Database["public"]["Enums"]["ValidationStatus"],
        createdAt: iso(r.createdAt)!,
        imageStatus: hasImage ? "UPLOADED" : "AWAITING_UPLOAD",
        ...(hasImage ? { ...imageCols(r), ...p } : {}),
      });
      if (error) throw new Error(`Reference "${String(r.title)}": ${error.message}`);
    });
  }

  // ---- Evaluations (append-only; never modified) ----
  const evalMap = new Map<string, string>();
  for (const e of L.evals) {
    const id = String(e.id);
    const refId = refMap.get(String(e.referenceArtworkId))!;
    const match =
      T.evals.find((t) => t.id === id) ??
      (e.code ? T.evals.find((t) => t.code === e.code) : undefined) ??
      (e.evaluatorType === "AI_HISTORICAL"
        ? T.evals.find((t) => t.evaluatorType === "AI_HISTORICAL" && t.referenceArtworkId === refId)
        : undefined);
    if (match) {
      if (match.referenceArtworkId !== refId) {
        warnings.push(`Evaluation code ${String(e.code)} already exists in Supabase for a different artwork; skipped (resolve manually).`);
      } else {
        evalMap.set(id, match.id);
      }
      continue;
    }
    evalMap.set(id, id);
    plan.push(`Create ${String(e.evaluatorType)} evaluation ${String(e.code ?? "(no code)")}`);
    tasks.push(async () => {
      const { error } = await admin.from("ExpertEvaluation").insert({
        id,
        code: e.code as string | null,
        referenceArtworkId: refId,
        evaluatorType: e.evaluatorType as Database["public"]["Enums"]["EvaluatorType"],
        aestheticScore: e.aestheticScore as number | null,
        commercialScore: e.commercialScore as number | null,
        overallScore: e.overallScore as number | null,
        confidence: e.confidence as Database["public"]["Enums"]["Confidence"] | null,
        positiveSignals: e.positiveSignals as string[],
        negativeSignals: e.negativeSignals as string[],
        comment: e.comment as string | null,
        createdAt: iso(e.createdAt)!,
      });
      if (error) throw new Error(`Evaluation ${String(e.code)}: ${error.message}`);
    });
  }

  // ---- Rules (all versions, in order) ----
  const ruleCodes = Array.from(new Set(L.rules.map((r) => String(r.ruleCode))));
  for (const code of ruleCodes) {
    const versionsInLegacy = L.rules.filter((r) => r.ruleCode === code);
    if (versionsInLegacy.every((v) => T.rules.some((t) => t.id === v.id))) continue; // already migrated
    if (T.rules.some((t) => t.ruleCode === code)) {
      warnings.push(`Rule ${code} already exists in Supabase; skipped (no merge of version histories).`);
      continue;
    }
    const versions = L.rules.filter((r) => r.ruleCode === code);
    plan.push(`Create rule ${code} with ${versions.length} version(s)`);
    tasks.push(async () => {
      for (const v of versions) {
        const { error } = await admin.from("ExpertRule").insert({
          id: String(v.id),
          ruleCode: code,
          version: v.version as number,
          isCurrent: v.isCurrent as boolean,
          statement: String(v.statement),
          rationale: v.rationale as string | null,
          status: v.status as Database["public"]["Enums"]["RuleStatus"],
          changeNote: v.changeNote as string | null,
          createdAt: iso(v.createdAt)!,
        });
        if (error) throw new Error(`Rule ${code} v${String(v.version)}: ${error.message}`);
        const lines = L.ruleLines.filter((j) => j.A === v.id).map((j) => ({ A: String(v.id), B: lineMap.get(String(j.B))! }));
        const sources = L.ruleSources
          .filter((j) => j.B === v.id && evalMap.has(String(j.A)))
          .map((j) => ({ A: evalMap.get(String(j.A))!, B: String(v.id) }));
        if (lines.length) {
          const r = await admin.from("_ExpertRuleToProductLine").insert(lines);
          if (r.error) throw new Error(r.error.message);
        }
        if (sources.length) {
          const r = await admin.from("_RuleSourceEvaluations").insert(sources);
          if (r.error) throw new Error(r.error.message);
        }
      }
    });
  }

  // ---- Settings (founder's local values win) ----
  for (const s of L.settings) {
    const t = T.settings.find((x) => x.key === s.key);
    if (t && JSON.stringify(t.value) === JSON.stringify(s.value)) continue;
    plan.push(`Set ${String(s.key)} = ${JSON.stringify(s.value)}`);
    tasks.push(async () => {
      const { error } = await admin.from("ApplicationSetting").upsert({ key: String(s.key), value: s.value as NonNullable<Json> }, { onConflict: "key" });
      if (error) throw new Error(error.message);
    });
  }

  console.log(plan.length ? `\nPlanned changes (${plan.length}):` : "\nNothing to migrate: Supabase already contains all legacy data.");
  for (const p of plan) console.log(`  + ${p}`);
  for (const w of warnings) console.log(`  ! ${w}`);

  if (!apply) {
    console.log(plan.length ? "\nDry run only. Re-run with --apply to execute." : "");
    return;
  }
  for (const t of tasks) await t();
  console.log(`\nApplied ${tasks.length} change(s).`);
}

main().catch((e) => {
  console.error(`Migration stopped: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
