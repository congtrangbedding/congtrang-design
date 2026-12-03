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
