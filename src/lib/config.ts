import path from "node:path";

/** Runtime configuration read from the environment (no secrets used in Phase 01). */
export function getStorageRoot(): string {
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.STORAGE_DIR || "./storage");
}

/** Upload cap in bytes; MAX_UPLOAD_MB is clamped to 1–30 MB (server action body limit is 32 MB). */
export function getMaxUploadBytes(): number {
  const mb = Number(process.env.MAX_UPLOAD_MB ?? 30);
  const safe = Number.isFinite(mb) && mb >= 1 && mb <= 30 ? mb : 30;
  return Math.floor(safe * 1024 * 1024);
}

export const IMAGE_LIMITS = {
  minSidePx: 300,
  maxSidePx: 16000,
  maxPixels: 16000 * 16000,
} as const;
