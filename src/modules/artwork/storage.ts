import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError } from "@/modules/knowledge/errors";

/** Immutable object keys: {project}/{artwork-plan}/{version}/original.ext and …/preview.webp */
export function versionKeys(projectId: string, planId: string, versionId: string, ext: "png" | "jpg" | "webp") {
  const base = `${projectId}/${planId}/${versionId}`.toLowerCase();
  return { storageKey: `${base}/original.${ext}`, previewKey: `${base}/preview.webp` };
}

export const extFor = (mime: string): "png" | "jpg" | "webp" => (mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png");

// ---------------------------------------------------------------------------
// Quota (Supabase Free: 1 GB total storage by default; configurable)
// ---------------------------------------------------------------------------
export type StorageUsage = {
  usedBytes: number;
  quotaBytes: number;
  percent: number;
  level: "OK" | "WARN" | "HIGH" | "CRITICAL" | "FULL";
  buckets: Record<string, { bytes: number; objects: number }>;
  candidateOriginalBytes: number;
  candidatePreviewBytes: number;
  warningPercents: number[];
};

export async function getStorageUsage(client: HomiesClient, warningPercents: number[] = [70, 85, 95]): Promise<StorageUsage> {
  const { data, error } = await client.rpc("homies_storage_usage");
  if (error) throw new DomainError("Không đọc được dung lượng lưu trữ.");
  const d = data as unknown as {
    buckets: Record<string, { bytes: number; objects: number }>;
    candidateOriginalBytes: number;
    candidatePreviewBytes: number;
    quotaBytes: number;
  };
  const usedBytes = Object.values(d.buckets ?? {}).reduce((s, b) => s + Number(b.bytes), 0);
  const quotaBytes = Number(d.quotaBytes);
  const percent = quotaBytes > 0 ? (usedBytes / quotaBytes) * 100 : 0;
  const [w1 = 70, w2 = 85, w3 = 95] = warningPercents;
  const level = percent >= 100 ? "FULL" : percent >= w3 ? "CRITICAL" : percent >= w2 ? "HIGH" : percent >= w1 ? "WARN" : "OK";
  return {
    usedBytes,
    quotaBytes,
    percent,
    level,
    buckets: d.buckets ?? {},
    candidateOriginalBytes: Number(d.candidateOriginalBytes),
    candidatePreviewBytes: Number(d.candidatePreviewBytes),
    warningPercents,
  };
}

/** Typical bytes per stored candidate version (original + WebP preview) used for pre-generation checks. */
export const ESTIMATED_BYTES_PER_IMAGE = 4 * 1024 * 1024;

export function storageCheck(usage: StorageUsage, additionalBytes: number): { ok: boolean; message: string | null } {
  const after = usage.usedBytes + additionalBytes;
  if (after > usage.quotaBytes) {
    return {
      ok: false,
      message: `Không đủ dung lượng lưu trữ: đã dùng ${mb(usage.usedBytes)} / ${mb(usage.quotaBytes)}, cần thêm khoảng ${mb(additionalBytes)}. Hãy xuất và lưu trữ phương án đã loại, hoặc tăng hạn mức.`,
    };
  }
  const pct = (after / usage.quotaBytes) * 100;
  const hit = [...usage.warningPercents].reverse().find((w) => pct >= w);
  return { ok: true, message: hit ? `Cảnh báo dung lượng: sau thao tác này sẽ dùng khoảng ${pct.toFixed(0)}% (ngưỡng ${hit}%).` : null };
}

export const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

// ---------------------------------------------------------------------------
// Recovery: a paid image is written to local disk BEFORE anything else, so a failed upload never loses it.
// (Works on a Node server with a persistent disk; on serverless hosts the disk is ephemeral — see docs.)
// ---------------------------------------------------------------------------
export function recoveryDir(): string {
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.HOMIES_RECOVERY_DIR || ".homies-recovery");
}

const safeId = (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Mã khôi phục không hợp lệ.");
  return id;
};

export async function saveRecoveryCopy(attemptId: string, data: Buffer, meta: Record<string, unknown>): Promise<string> {
  const dir = recoveryDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${safeId(attemptId)}.img`), data, { flag: "w" });
  await writeFile(path.join(dir, `${safeId(attemptId)}.json`), JSON.stringify({ ...meta, savedAt: new Date().toISOString() }), "utf8");
  return `local:${attemptId}`;
}

export async function readRecoveryCopy(attemptId: string): Promise<Buffer | null> {
  try {
    return await readFile(path.join(recoveryDir(), `${safeId(attemptId)}.img`));
  } catch {
    return null;
  }
}

export async function removeRecoveryCopy(attemptId: string): Promise<void> {
  await rm(path.join(recoveryDir(), `${safeId(attemptId)}.img`), { force: true });
  await rm(path.join(recoveryDir(), `${safeId(attemptId)}.json`), { force: true });
}

/** True when the Phase 03 schema exists in the connected Supabase project (it may lag behind the code on the cloud). */
export async function phase03Available(client: HomiesClient): Promise<boolean> {
  const { data } = await client.rpc("app_health");
  return (data as unknown as { phase03?: boolean } | null)?.phase03 === true;
}
