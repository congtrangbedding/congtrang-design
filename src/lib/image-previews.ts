import sharp from "sharp";
import { IMAGE_LIMITS } from "@/lib/config";

/**
 * Compressed WebP previews for the private "homies-previews" bucket.
 * Sized for Supabase Free (1 GB): typically 20–60 KB (thumb) and 100–300 KB (preview) per artwork.
 * Originals are never modified.
 */
export const PREVIEW_SPECS = {
  thumb: { width: 640, quality: 76 },
  preview: { width: 1600, quality: 82 },
} as const;

export type GeneratedPreviews = { thumb: Buffer; preview: Buffer };

export async function generatePreviews(original: Buffer): Promise<GeneratedPreviews> {
  const make = (spec: { width: number; quality: number }) =>
    sharp(original, { limitInputPixels: IMAGE_LIMITS.maxPixels })
      .rotate()
      .resize({ width: spec.width, withoutEnlargement: true })
      .webp({ quality: spec.quality, effort: 5 })
      .toBuffer();
  const [thumb, preview] = await Promise.all([make(PREVIEW_SPECS.thumb), make(PREVIEW_SPECS.preview)]);
  return { thumb, preview };
}

/** Derived preview keys: references/2026/11/<uuid>.png → …/<uuid>-thumb.webp, …/<uuid>-preview.webp */
export function previewKeysFor(originalKey: string): { thumbKey: string; previewKey: string } {
  const base = originalKey.replace(/\.(png|jpg|webp)$/, "");
  return { thumbKey: `${base}-thumb.webp`, previewKey: `${base}-preview.webp` };
}
