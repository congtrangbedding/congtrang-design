import type { ImageCapabilities } from "./providers/capabilities";

/** What is sent to the provider for the requested ratio, and whether a crop/pad step will be needed. */
export type SizePlan = {
  requestedRatio: string;
  /** OpenAI: "WIDTHxHEIGHT"; Gemini: aspect ratio string. */
  providerValue: string;
  width: number | null;
  height: number | null;
  exact: boolean;
  note: string;
};

export function parseRatio(ratio: string): number {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(ratio.trim());
  if (!m) throw new Error(`Tỉ lệ không hợp lệ: ${ratio}`);
  const r = Number(m[1]) / Number(m[2]);
  if (!Number.isFinite(r) || r <= 0) throw new Error(`Tỉ lệ không hợp lệ: ${ratio}`);
  return r;
}

const close = (a: number, b: number, tol = 0.005) => Math.abs(a - b) / b <= tol;

/** Relative deviation between an image's ratio and the requested one (0 = identical). */
export function ratioDeviation(width: number, height: number, ratio: string): number {
  return Math.abs(width / height - parseRatio(ratio)) / parseRatio(ratio);
}

/**
 * Chooses provider parameters for a requested ratio. Never stretches: when the provider cannot produce the
 * exact ratio, the nearest supported one is chosen and the plan says a founder-controlled crop/pad is needed.
 */
export function planSize(cap: ImageCapabilities, requestedRatio: string, longEdge = 1536): SizePlan {
  const r = parseRatio(requestedRatio);
  const s = cap.sizing;
  if (s.kind === "custom") {
    if (r >= s.minRatio && r <= s.maxRatio) {
      const edge = Math.min(Math.max(longEdge, 1024), s.maxEdge);
      const round = (v: number) => Math.max(s.multipleOf, Math.round(v / s.multipleOf) * s.multipleOf);
      let w = r >= 1 ? round(edge) : round(edge * r);
      let h = r >= 1 ? round(edge / r) : round(edge);
      // Keep within the provider's pixel limits by scaling down/up in steps of the multiple.
      while (w * h > s.maxPixels && w > s.multipleOf && h > s.multipleOf) {
        w -= s.multipleOf;
        h = round(w / r);
      }
      while (w * h < s.minPixels && Math.max(w, h) < s.maxEdge) {
        w += s.multipleOf;
        h = round(w / r);
      }
      const exact = close(w / h, r);
      return {
        requestedRatio,
        providerValue: `${w}x${h}`,
        width: w,
        height: h,
        exact,
        note: exact ? `${w}×${h} px (đúng tỉ lệ ${requestedRatio}).` : `${w}×${h} px gần đúng tỉ lệ ${requestedRatio} (sai lệch ${(Math.abs(w / h - r) / r * 100).toFixed(2)}%).`,
      };
    }
  }
  if (s.kind === "fixed" || s.kind === "custom") {
    const sizes = s.kind === "fixed" ? s.sizes : ["1024x1024", "1536x1024", "1024x1536"];
    const scored = sizes.map((v) => {
      const [w, h] = v.split("x").map(Number) as [number, number];
      return { v, w, h, d: Math.abs(w / h - r) / r };
    });
    scored.sort((a, b) => a.d - b.d);
    const best = scored[0]!;
    const exact = best.d <= 0.005;
    return {
      requestedRatio,
      providerValue: best.v,
      width: best.w,
      height: best.h,
      exact,
      note: exact ? `${best.w}×${best.h} px (đúng tỉ lệ).` : `Model không tạo được đúng tỉ lệ ${requestedRatio}; dùng ${best.v}. Cần cắt hoặc thêm viền sau khi tạo (không kéo giãn).`,
    };
  }
  const exactRatio = s.ratios.find((x) => close(parseRatio(x), r));
  if (exactRatio) return { requestedRatio, providerValue: exactRatio, width: null, height: null, exact: true, note: `Tỉ lệ ${exactRatio} được hỗ trợ trực tiếp.` };
  const nearest = [...s.ratios].sort((a, b) => Math.abs(parseRatio(a) - r) - Math.abs(parseRatio(b) - r))[0]!;
  return {
    requestedRatio,
    providerValue: nearest,
    width: null,
    height: null,
    exact: false,
    note: `Model không hỗ trợ tỉ lệ ${requestedRatio}; dùng ${nearest}. Cần cắt hoặc thêm viền sau khi tạo (không kéo giãn).`,
  };
}
