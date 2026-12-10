/**
 * V1.4 PT-01.2 — Smart Auto Fit (pure, client-safe, deterministic; no AI).
 *
 * Decides how an artwork goes onto a template WITHOUT changing the template ratio and WITHOUT stretching:
 *   - EXACT  : ratio within the tolerance → cover automatically (STRICT, the safe default);
 *   - EXTEND : the artwork is narrower / shorter than the product and the edges that must grow are a SIMPLE background
 *              (uniform across a band, smooth along the edge, no frame line, no text / character near it): the edge
 *              pixels are repeated outward (content untouched); always needs a person's acceptance before use;
 *   - NONE   : no safe automatic option; the reasons say why (what a crop would cut, why the edge cannot grow).
 * Cropping is never chosen automatically. The physical ratio comes only from the template (confirmed) and is checked
 * against the material's VERIFIED sizes — never measured from a perspective photo.
 */
import type { Raster } from "@/modules/normalize/geometry";
import { RATIO_TOLERANCE } from "./artwork-input";
import type { MaterialSize } from "./constants";

export const MAX_EXTEND_PER_SIDE = 0.1;
export type Edge = "LEFT" | "RIGHT" | "TOP" | "BOTTOM";
export const EDGE_LABEL: Record<Edge, string> = { LEFT: "trái", RIGHT: "phải", TOP: "trên", BOTTOM: "dưới" };

export type EdgeReport = {
  edge: Edge;
  /** Simple background that can be extended by repeating the edge pixels. */
  simple: boolean;
  /** 95th percentile of the difference to the edge pixel across the band (0–255). */
  acrossDev: number;
  /** Mean difference between neighbouring edge pixels (0–255). */
  alongRough: number;
  /** Distance (% of the dimension) of a line parallel to the edge spanning ≥ 60 % of it (frame / border), if any. */
  frameAtPct: number | null;
  /** Distance (% of the dimension) of the first design content (text, character, logo, frame) from the edge, if any. */
  contentAtPct: number | null;
};

const DIFF = 40;
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/** A frame / border line closer than this to an edge blocks extending that edge (the border would move off the mat edge). */
export const FRAME_GUARD_PCT = 6;
/**
 * Edge analysis on a (downscaled) artwork raster. Extending repeats the edge pixels, so the content is never changed;
 * the edge must be a simple background (uniform over a thin band = seamless, smooth along the edge) and must not be a
 * border frame. Text / characters further in are kept as they are (reported, not blocking).
 */
export function edgeReport(r: Raster, edge: Edge, bandFrac = 0.015): EdgeReport {
  const { width: W, height: H, data } = r;
  const vertical = edge === "LEFT" || edge === "RIGHT";
  const L = vertical ? H : W; // along the edge
  const D = vertical ? W : H; // depth
  const px = (i: number, j: number) => {
    const x = vertical ? (edge === "LEFT" ? j : W - 1 - j) : i;
    const y = vertical ? i : edge === "TOP" ? j : H - 1 - j;
    const o = (y * W + x) * 4;
    return [data[o]!, data[o + 1]!, data[o + 2]!] as const;
  };
  const dmax = (a: readonly number[], b: readonly number[]) => Math.max(Math.abs(a[0]! - b[0]!), Math.abs(a[1]! - b[1]!), Math.abs(a[2]! - b[2]!));
  const E = Array.from({ length: L }, (_, i) => px(i, 0));
  const band = Math.max(3, Math.min(D - 1, Math.ceil(bandFrac * D)));
  const across: number[] = [];
  for (let i = 0; i < L; i++) {
    let m = 0;
    for (let j = 1; j < band; j++) m = Math.max(m, dmax(px(i, j), E[i]!));
    across.push(m);
  }
  across.sort((a, b) => a - b);
  const acrossDev = across[Math.floor(across.length * 0.95)] ?? 0;
  let rough = 0;
  let jumps = 0;
  for (let i = 1; i < L; i++) {
    const d = dmax(E[i]!, E[i - 1]!);
    rough += d;
    if (d > DIFF) jumps++;
  }
  const alongRough = L > 1 ? rough / (L - 1) : 0;
  let frameAt: number | null = null;
  let contentAt: number | null = null;
  const scan = Math.floor(D * 0.25);
  for (let j = 1; j <= scan && (frameAt === null || contentAt === null); j++) {
    let n = 0;
    for (let i = 0; i < L; i++) if (dmax(px(i, j), E[i]!) > DIFF) n++;
    const f = n / L;
    if (contentAt === null && f >= 0.02) contentAt = j;
    if (frameAt === null && f >= 0.6) frameAt = j;
  }
  // A frame drawn ON the edge itself: the edge row differs strongly from the pixels just inside along most of it.
  const pct = (j: number | null) => (j === null ? null : round((j / D) * 100, 1));
  const simple = acrossDev <= 18 && alongRough <= 6 && jumps / Math.max(1, L - 1) <= 0.02 && (frameAt === null || (frameAt / D) * 100 > FRAME_GUARD_PCT);
  return { edge, simple, acrossDev, alongRough: round(alongRough), frameAtPct: pct(frameAt), contentAtPct: pct(contentAt) };
}

export type AutoFitPlan = {
  artworkAspect: number;
  templateAspect: number;
  deviationPct: number;
  decision: "EXACT" | "EXTEND" | "NONE";
  /** Automatic placement (null = nothing automatic; an admin may still choose manually). */
  fit: "COVER" | "EXTEND" | null;
  extendEdges: Edge[];
  /** Background added on each extended side, % of the artwork dimension. */
  extendPerSidePct: number;
  /** What a cover would cut on each cut side, % of the artwork dimension. */
  coverCutEdges: Edge[];
  coverCutPerSidePct: number;
  coverCutHasContent: boolean;
  edges: EdgeReport[];
  summary: string;
  reasons: string[];
  needsAcceptance: boolean;
};

const why = (e: EdgeReport) =>
  e.frameAtPct !== null && e.frameAtPct <= FRAME_GUARD_PCT
    ? `có khung / đường viền cách mép ${e.frameAtPct}% (mở rộng sẽ làm khung lệch khỏi mép thảm)`
    : e.acrossDev > 18 && e.contentAtPct !== null && e.contentAtPct <= 1.5
      ? `chữ / hình chạm mép (${e.contentAtPct}%)`
      : "nền mép có hoa văn hoặc chuyển màu";

export function autoFitPlan(r: Raster, size: { width: number; height: number }, templateAspect: number): AutoFitPlan {
  const rA = size.width / size.height;
  const rT = templateAspect;
  const dev = Math.abs(rA / rT - 1);
  const narrower = rA < rT;
  const extendEdges: Edge[] = narrower ? ["LEFT", "RIGHT"] : ["TOP", "BOTTOM"];
  const coverCutEdges: Edge[] = narrower ? ["TOP", "BOTTOM"] : ["LEFT", "RIGHT"];
  const e = narrower ? (rT / rA - 1) / 2 : (rA / rT - 1) / 2;
  const c = narrower ? (1 - rA / rT) / 2 : (1 - rT / rA) / 2;
  const edges = (["LEFT", "RIGHT", "TOP", "BOTTOM"] as Edge[]).map((ed) => edgeReport(r, ed));
  const rep = (ed: Edge) => edges.find((x) => x.edge === ed)!;
  const coverCutHasContent = coverCutEdges.some((ed) => {
    const x = rep(ed);
    return x.contentAtPct !== null && x.contentAtPct <= c * 100 + 0.5;
  });
  const base = {
    artworkAspect: round(rA, 4),
    templateAspect: round(rT, 4),
    deviationPct: round(dev * 100, 1),
    extendEdges,
    extendPerSidePct: round(e * 100, 1),
    coverCutEdges,
    coverCutPerSidePct: round(c * 100, 1),
    coverCutHasContent,
    edges,
  };
  const cutText = `Phủ kín phải cắt ${base.coverCutPerSidePct}% ở mép ${coverCutEdges.map((x) => EDGE_LABEL[x]).join(" / ")}${
    coverCutHasContent ? " — vùng cắt có chữ / hình / khung" : " — vùng cắt chỉ có nền (quản trị có thể chọn tay)"
  }; STRICT không tự cắt.`;
  if (dev <= RATIO_TOLERANCE) {
    return {
      ...base,
      decision: "EXACT",
      fit: "COVER",
      summary: `Đúng tỷ lệ (lệch ${base.deviationPct}%) — tự phủ kín.`,
      reasons: coverCutHasContent ? [`Lưu ý: phủ kín cắt ${base.coverCutPerSidePct}% sát mép, có nội dung chạm mép.`] : [],
      needsAcceptance: false,
    };
  }
  const reasons: string[] = [`Artwork ${base.artworkAspect} : 1, Template ${base.templateAspect} : 1 (lệch ${base.deviationPct}%).`];
  const tooMuch = e > MAX_EXTEND_PER_SIDE;
  const blocked = extendEdges.filter((ed) => !rep(ed).simple);
  if (!tooMuch && !blocked.length) {
    const near = extendEdges.filter((ed) => {
      const c0 = rep(ed).contentAtPct;
      return c0 !== null && c0 <= 8;
    });
    if (near.length) reasons.push(`Có chữ / hình gần mép ${near.map((x) => EDGE_LABEL[x]).join(" / ")}: giữ nguyên, chỉ thêm nền phía ngoài — kiểm tra bố cục khi nghiệm thu.`);
    return {
      ...base,
      decision: "EXTEND",
      fit: "EXTEND",
      summary: `Mở rộng nền mép ${extendEdges.map((x) => EDGE_LABEL[x]).join(" / ")} ${base.extendPerSidePct}% mỗi bên (nền mép đơn giản, nội dung giữ nguyên) — cần nghiệm thu trước khi dùng.`,
      reasons: [...reasons, cutText],
      needsAcceptance: true,
    };
  }
  if (tooMuch) reasons.push(`Cần mở rộng ${base.extendPerSidePct}% mỗi bên — vượt giới hạn ${MAX_EXTEND_PER_SIDE * 100}%.`);
  for (const ed of blocked) reasons.push(`Mép ${EDGE_LABEL[ed]} không mở rộng được: ${why(rep(ed))}.`);
  reasons.push(cutText);
  return { ...base, decision: "NONE", fit: null, summary: "Không có phương án tự động an toàn: cần Artwork đúng tỷ lệ hoặc Template khác.", reasons, needsAcceptance: false };
}

export type PhysicalRatioCheck = { status: "MATCH" | "NO_MATCH" | "NO_DATA"; size: string | null; deviationPct: number | null; note: string };

const sizeRatio = (s: MaterialSize, landscape: boolean) =>
  s.widthCm && s.heightCm ? (landscape ? Math.max(s.widthCm, s.heightCm) / Math.min(s.widthCm, s.heightCm) : Math.min(s.widthCm, s.heightCm) / Math.max(s.widthCm, s.heightCm)) : null;

/** The template ratio (confirmed by a person) against the material's VERIFIED sizes (approved profile only). */
export function physicalRatioCheck(productAspect: number, sizes: MaterialSize[], profileApproved: boolean): PhysicalRatioCheck {
  const usable = profileApproved ? sizes.filter((s) => (s.shape === null || s.shape === "RECTANGLE" || s.shape === "SQUARE") && sizeRatio(s, true)) : [];
  if (!usable.length)
    return { status: "NO_DATA", size: null, deviationPct: null, note: "Chưa có kích thước đã xác minh để đối chiếu (hồ sơ chất liệu chưa phê duyệt hoặc chưa có kích thước): tỷ lệ Template là do quản trị xác nhận." };
  const landscape = productAspect >= 1;
  const best = usable.map((s) => ({ s, d: Math.abs(productAspect / sizeRatio(s, landscape)! - 1) })).sort((a, b) => a.d - b.d)[0]!;
  if (best.d <= RATIO_TOLERANCE)
    return { status: "MATCH", size: best.s.label, deviationPct: round(best.d * 100, 1), note: `Khớp kích thước đã xác minh ${best.s.label} (lệch ${round(best.d * 100, 1)}%).` };
  return {
    status: "NO_MATCH",
    size: best.s.label,
    deviationPct: round(best.d * 100, 1),
    note: `Không khớp kích thước đã xác minh nào (gần nhất ${best.s.label}, lệch ${round(best.d * 100, 1)}%): tỷ lệ Template cần quản trị kiểm tra — hệ thống không tự sửa.`,
  };
}

/** Verified sizes whose ratio matches the artwork (information only — a template photo of that size may not exist). */
export function sizesMatchingArtwork(artworkAspect: number, sizes: MaterialSize[], profileApproved: boolean): string[] {
  if (!profileApproved) return [];
  const landscape = artworkAspect >= 1;
  return sizes.filter((s) => {
    const r = sizeRatio(s, landscape);
    return r !== null && Math.abs(artworkAspect / r - 1) <= RATIO_TOLERANCE;
  }).map((s) => s.label);
}
