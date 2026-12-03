// Client-safe palette helpers (no server dependencies).

/**
 * Integer shares of `total` proportional to `weights` that always sum exactly to `total` (largest remainder method).
 * Used so displayed colour percentages add up to 100 %.
 */
export function largestRemainder(weights: number[], total: number): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (w / sum) * total);
  const out = raw.map(Math.floor);
  let rest = total - out.reduce((s, v) => s + v, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    out[i]! += 1;
    rest -= 1;
  }
  return out;
}

/** Whole-number percentages for display, summing to exactly 100. */
export function palettePercents(palette: { proportion: number }[]): number[] {
  return largestRemainder(palette.map((c) => c.proportion), 100);
}

/** Where a palette was measured (Phase 05.2 hotfix). Only PRODUCT_REGION colours describe the artwork itself. */
export type PaletteOrigin = "PRODUCT_REGION" | "WHOLE_IMAGE" | "UNKNOWN";
export const PALETTE_ORIGIN_LABEL: Record<PaletteOrigin, string> = {
  PRODUCT_REGION: "Màu vùng sản phẩm",
  WHOLE_IMAGE: "Màu toàn ảnh nguồn (có thể lẫn màu nền, sofa, sàn, tường, banner)",
  UNKNOWN: "Màu đã lưu (chưa rõ nguồn đo: chưa xác minh là màu sản phẩm)",
};

const sameHexes = (a: { hex: string }[], b: { hex: string }[]) => a.length === b.length && a.every((c, i) => c.hex.toUpperCase() === b[i]!.hex.toUpperCase());

/**
 * Origin of the palette stored on a reference (applied from a DNA analysis): the analysis whose measured palette equals
 * it tells whether only product pixels were measured (normalized product / confirmed upload region) or the whole photo.
 * A whole-image palette counts as product colour only for a confirmed FLAT_ARTWORK (the image IS the artwork).
 */
export function appliedPaletteOrigin(
  palette: { hex: string }[] | null,
  analyses: { palette: { hex: string }[]; imageSource: string | null; technical: { paletteSource?: string } | null }[],
  imageType: string | null,
): PaletteOrigin | null {
  if (!palette?.length) return null;
  const a = analyses.find((x) => sameHexes(x.palette, palette));
  if (!a) return "UNKNOWN";
  const product = a.technical?.paletteSource === "NORMALIZED_PRODUCT" || a.imageSource === "NORMALIZED_PRODUCT" || a.imageSource === "UPLOAD_REGION";
  if (product) return "PRODUCT_REGION";
  return imageType === "FLAT_ARTWORK" ? "PRODUCT_REGION" : "WHOLE_IMAGE";
}
