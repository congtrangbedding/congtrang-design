/**
 * V1.4 PT-01.1 — Artwork input (pure, client-safe): ratio detection from the real pixel size and STRICT template
 * compatibility. STRICT AUTO MODE never crops, stretches or pads automatically: an artwork is compatible with a
 * template only when its ratio matches the product ratio within the tolerance; otherwise a warning is shown and any
 * crop / padding must be chosen explicitly by a person in the Template Editor.
 */

/** Same tolerance as the DNA analyzer (`dna/image-dna.ts` RATIO_TOLERANCE). */
export const RATIO_TOLERANCE = 0.015;
const STANDARD: [number, number][] = [
  [1, 1], [3, 2], [2, 3], [3, 1], [1, 3], [2, 1], [1, 2], [4, 3], [3, 4], [16, 9], [9, 16], [4, 5], [5, 4],
];
export const ARTWORK_ACCEPT = "image/png,image/jpeg,image/webp";
export const ARTWORK_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export type RatioInfo = {
  width: number;
  height: number;
  decimal: number;
  exact: string;
  nearestStandard: string | null;
  orientation: "SQUARE" | "LANDSCAPE" | "PORTRAIT";
  group: string;
};
export const ORIENTATION_LABEL: Record<RatioInfo["orientation"], string> = { SQUARE: "Vuông", LANDSCAPE: "Ngang", PORTRAIT: "Dọc" };

export function ratioInfo(width: number, height: number): RatioInfo {
  if (!(width > 0 && height > 0)) throw new Error("Kích thước ảnh không hợp lệ.");
  const g = gcd(width, height);
  const r = width / height;
  const near = STANDARD.find(([w, h]) => Math.abs(r / (w / h) - 1) <= RATIO_TOLERANCE);
  const orientation = Math.abs(r - 1) <= 0.01 ? "SQUARE" : r > 1 ? "LANDSCAPE" : "PORTRAIT";
  const exactMatch = near ? width / g === near[0] && height / g === near[1] : false;
  const group = near
    ? near[0] === near[1]
      ? `Vuông${exactMatch ? "" : " ≈"} 1:1`
      : `${ORIENTATION_LABEL[orientation]} ${exactMatch ? "" : "≈ "}${near[0]}:${near[1]}`
    : `${ORIENTATION_LABEL[orientation]} · tỷ lệ riêng`;
  return { width, height, decimal: Math.round(r * 10000) / 10000, exact: `${width / g}:${height / g}`, nearestStandard: near ? `${near[0]}:${near[1]}` : null, orientation, group };
}

export type TemplateRef = { id: string; label: string; productAspect: number };
export type Compatibility = { template: TemplateRef; compatible: boolean; deviation: number; note: string };

/** STRICT: compatible when |artwork ratio ÷ product ratio − 1| ≤ tolerance. No automatic crop / stretch / padding. */
export function checkCompatibility(art: { width: number; height: number }, templates: TemplateRef[]): Compatibility[] {
  const r = art.width / art.height;
  return templates.map((t) => {
    const deviation = Math.abs(r / t.productAspect - 1);
    const compatible = deviation <= RATIO_TOLERANCE;
    return {
      template: t,
      compatible,
      deviation: Math.round(deviation * 1000) / 10,
      note: compatible
        ? `Đúng tỷ lệ sản phẩm (${t.productAspect.toFixed(3)} : 1, lệch ${(Math.round(deviation * 1000) / 10).toFixed(1)} %)`
        : `Không tương thích: artwork ${r.toFixed(3)} : 1, sản phẩm ${t.productAspect.toFixed(3)} : 1 (lệch ${(Math.round(deviation * 1000) / 10).toFixed(1)} %). Không tự cắt hay kéo giãn; mở rộng nền chỉ khi phần Tự khớp cho phép và đã nghiệm thu.`,
    };
  });
}

export function compatibilitySummary(c: Compatibility[]): { compatible: number; total: number; label: string; tone: "success" | "warning" | "outline" } {
  const n = c.filter((x) => x.compatible).length;
  if (!c.length) return { compatible: 0, total: 0, label: "Chưa có Template đã lưu để kiểm tra", tone: "outline" };
  return { compatible: n, total: c.length, label: n === c.length ? `Tương thích ${n}/${c.length} Template` : n ? `Tương thích ${n}/${c.length} Template` : `Không tương thích Template nào (0/${c.length})`, tone: n === c.length ? "success" : "warning" };
}
