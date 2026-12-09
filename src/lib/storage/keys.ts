import { randomUUID } from "node:crypto";

const KEY_PATTERN = /^[a-z0-9-]+(\/[a-z0-9-]+)*\/[a-z0-9-]+\.(png|jpg|webp)$/;

export type ImageExt = "png" | "jpg" | "webp";

export function extForFormat(format: "png" | "jpeg" | "webp"): ImageExt {
  return format === "jpeg" ? "jpg" : format;
}

/** Server-generated key. User-supplied filenames are never used in paths. */
export function newImageKey(kind: "references" | "commercial" | "materials" | "packs" | "templates", ext: ImageExt, now = new Date()): string {
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${kind}/${yyyy}/${mm}/${randomUUID()}.${ext}`;
}

export function isValidKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}
