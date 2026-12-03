/**
 * Deterministic image analysis on the ACTUAL file bytes (Sharp). Nothing here is guessed by AI:
 * dimensions, size, format, ratio, orientation, checksum, decoding and the dominant colour palette are measured.
 * The original buffer is only read, never modified.
 */
import sharp from "sharp";
import { getMaxUploadBytes, IMAGE_LIMITS } from "@/lib/config";
import { ImageValidationError, validateImage } from "@/lib/image-validation";
import { largestRemainder } from "./palette";

export { largestRemainder, palettePercents } from "./palette";

export type PaletteColor = { hex: string; proportion: number };
export type TechnicalDna = {
  width: number;
  height: number;
  fileSizeBytes: number;
  format: "png" | "jpeg" | "webp";
  mimeType: string;
  sha256: string;
  decoded: true;
  hasAlpha: boolean;
  aspectRatio: { exact: string; decimal: number; nearestStandard: string | null };
  orientation: "LANDSCAPE" | "PORTRAIT" | "SQUARE";
  /** Phase 05.1: where the palette was measured (product pixels of the confirmed normalization, or the whole original). */
  paletteSource?: "NORMALIZED_PRODUCT" | "ORIGINAL";
};

const STANDARD_RATIOS: [number, number][] = [
  [1, 1], [3, 2], [2, 3], [3, 1], [1, 3], [2, 1], [1, 2], [4, 3], [3, 4], [16, 9], [9, 16], [4, 5], [5, 4],
];
/** Relative tolerance for calling a pixel ratio "3:2" etc. (pixels only; never a physical size). */
export const RATIO_TOLERANCE = 0.015;

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

export function describeRatio(width: number, height: number): TechnicalDna["aspectRatio"] & { orientation: TechnicalDna["orientation"] } {
  const g = gcd(width, height);
  const decimal = Math.round((width / height) * 10000) / 10000;
  const near = STANDARD_RATIOS.find(([w, h]) => Math.abs(width / height / (w / h) - 1) <= RATIO_TOLERANCE);
  const orientation = Math.abs(width / height - 1) <= 0.01 ? "SQUARE" : width > height ? "LANDSCAPE" : "PORTRAIT";
  return { exact: `${width / g}:${height / g}`, decimal, nearestStandard: near ? `${near[0]}:${near[1]}` : null, orientation };
}

const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
const dist2 = (a: number[], b: number[]) => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2;

/**
 * Dominant colours from real pixels: downscale (≤ 96 px), ignore transparent pixels, deterministic k-means
 * (farthest-point initialisation from the most frequent colour), merge near-identical clusters, drop clusters
 * under 3 %, return up to 6 colours sorted by proportion. A flat image honestly returns fewer than 3 colours.
 */
export async function extractPalette(data: Buffer, maxColors = 6): Promise<PaletteColor[]> {
  const { data: raw, info } = await sharp(data, { limitInputPixels: IMAGE_LIMITS.maxPixels })
    .rotate()
    .resize(96, 96, { fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const px: number[][] = [];
  for (let i = 0; i < raw.length; i += info.channels) if (raw[i + 3]! >= 128) px.push([raw[i]!, raw[i + 1]!, raw[i + 2]!]);
  if (px.length === 0) return [];

  // Frequency of 5-bit buckets → deterministic seeds.
  const buckets = new Map<number, { n: number; sum: number[] }>();
  for (const p of px) {
    const key = ((p[0]! >> 3) << 10) | ((p[1]! >> 3) << 5) | (p[2]! >> 3);
    const b = buckets.get(key) ?? { n: 0, sum: [0, 0, 0] };
    b.n += 1;
    b.sum = [b.sum[0]! + p[0]!, b.sum[1]! + p[1]!, b.sum[2]! + p[2]!];
    buckets.set(key, b);
  }
  const ranked = [...buckets.entries()].sort((a, b) => b[1].n - a[1].n || a[0] - b[0]).map(([, b]) => b.sum.map((s) => s / b.n));
  const k = Math.min(8, ranked.length);
  const centers: number[][] = [ranked[0]!];
  while (centers.length < k) {
    let best = ranked[0]!;
    let bestD = -1;
    for (const c of ranked.slice(0, 256)) {
      const d = Math.min(...centers.map((x) => dist2(x, c)));
      if (d > bestD) {
        bestD = d;
        best = c;
      }
    }
    if (bestD <= 0) break;
    centers.push(best);
  }

  let counts: number[] = [];
  for (let iter = 0; iter < 12; iter++) {
    const sums = centers.map(() => [0, 0, 0]);
    counts = centers.map(() => 0);
    for (const p of px) {
      let j = 0;
      let d = Infinity;
      centers.forEach((c, i) => {
        const e = dist2(c, p);
        if (e < d) {
          d = e;
          j = i;
        }
      });
      counts[j]! += 1;
      sums[j] = [sums[j]![0]! + p[0]!, sums[j]![1]! + p[1]!, sums[j]![2]! + p[2]!];
    }
    centers.forEach((c, i) => {
      if (counts[i]) centers[i] = sums[i]!.map((s) => s / counts[i]!);
    });
  }

  // Merge near-identical clusters (ΔRGB < 28), then drop tiny ones (< 3 %) into their nearest neighbour.
  let clusters = centers.map((c, i) => ({ c, n: counts[i] ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const merged: typeof clusters = [];
  for (const cl of clusters) {
    const near = merged.find((m) => dist2(m.c, cl.c) < 28 ** 2);
    if (near) {
      near.c = near.c.map((v, i) => (v * near.n + cl.c[i]! * cl.n) / (near.n + cl.n));
      near.n += cl.n;
    } else merged.push({ ...cl });
  }
  clusters = merged.sort((a, b) => b.n - a.n);
  const total = px.length;
  const kept = clusters.filter((x) => x.n / total >= 0.03).slice(0, maxColors);
  const shares = largestRemainder(kept.map((x) => x.n), 1000);
  return kept.map((x, i) => ({ hex: hex(x.c), proportion: shares[i]! / 1000 }));
}

export class DnaImageError extends Error {}

/** Validates (full decode) and measures the file. Throws DnaImageError with a Vietnamese message. */
export async function measureImage(data: Buffer): Promise<TechnicalDna> {
  let v;
  try {
    v = await validateImage(data, Math.max(getMaxUploadBytes(), data.length));
  } catch (e) {
    if (e instanceof ImageValidationError) throw new DnaImageError(e.message);
    throw e;
  }
  const meta = await sharp(data, { limitInputPixels: IMAGE_LIMITS.maxPixels }).metadata();
  // EXIF orientations 5–8 swap the visible width and height.
  const swap = (meta.orientation ?? 1) >= 5;
  const width = swap ? v.height : v.width;
  const height = swap ? v.width : v.height;
  const r = describeRatio(width, height);
  return {
    width,
    height,
    fileSizeBytes: v.sizeBytes,
    format: v.format,
    mimeType: v.mimeType,
    sha256: v.sha256,
    decoded: true,
    hasAlpha: Boolean(meta.hasAlpha),
    aspectRatio: { exact: r.exact, decimal: r.decimal, nearestStandard: r.nearestStandard },
    orientation: r.orientation,
  };
}

/** Compressed in-memory analysis preview sent to the vision provider (never stored over the original). */
export async function analysisPreview(data: Buffer, maxSide = 1024): Promise<Buffer> {
  return sharp(data, { limitInputPixels: IMAGE_LIMITS.maxPixels })
    .rotate()
    .resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}
