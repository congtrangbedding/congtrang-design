/**
 * V1.4 PT-01.2 — Smart Auto Surface Detection (pure TypeScript, local, deterministic; no AI call, no cost).
 *
 * Finds the printed surface of a rectangular mat in a commercial photo. Primary cue: the thin dark rim (Silicon mats
 * have a black rubber edge around the print). Steps:
 *   1. "blackness" = max(R, G, B) (chromatic dark text / brown shadows are not black); the large THIN dark component
 *      = the rim → a seed inside the mat;
 *   2. row / column scans from inside → rough boundary points → RANSAC line per side (second pass from the fitted
 *      centre lines, robust to strong perspective);
 *   3. refinement per rim side: in a small window around the rough line the darkest pixel is the rim centre; the inner
 *      boundary (print → rim) and the outer boundary (rim → floor) are found by half-level crossings (sub-pixel), so the
 *      Silicon grain inside dark print areas does not create outliers; trimmed total-least-squares fit;
 *   4. a side WITHOUT a dark rim (e.g. a lit far edge) is searched as the most continuous straight colour step anchored
 *      on the end of an adjacent rim side; such a side is always "Cần kiểm tra lại";
 *   5. a side outside the photo is never guessed: its corners are the caller's current corners (hint), projected on
 *      the visible sides, and the result is "Cần kiểm tra lại";
 *   6. corner radius fitted in the product plane from rim points near visible corners; confidence from inliers,
 *      residuals, coverage and rim consistency.
 *
 * Two shapes are reported and never mixed up:
 *   - `inner`: the printed surface = the rectangle used for the perspective mapping (artwork replaces only this);
 *   - `outer`: the visible mat outline including the rim (protected band, never painted).
 * The physical width / height ratio is NEVER inferred from the outline: the template keeps its confirmed
 * `productAspect`; `apparentAspect` is an image measurement for information only.
 * Assumes the mat is roughly axis-aligned in the photo (rotation well below 45°).
 */
import { applyHomography, homography, type Pt, type Raster } from "@/modules/normalize/geometry";
import { surfaceCoverage } from "./artwork-transfer";
import { invert3, roundedRectDistance, type PackTemplate } from "./pack-template";

export const SURFACE_DETECT_VERSION = "surface-detect-1.1" as const;
/**
 * DETECTED = whole surface in the photo; PARTIAL = surface cut by the photo, the missing side reconstructed uniquely
 * (or a kept configuration consistent with the measured geometry); NEEDS_REVIEW = a person confirms the perspective
 * once; FAILED = not enough data.
 */
export const DETECT_STATUSES = ["DETECTED", "PARTIAL", "NEEDS_REVIEW", "FAILED"] as const;
export type DetectStatus = (typeof DETECT_STATUSES)[number];
export const DETECT_STATUS_LABEL: Record<DetectStatus, string> = {
  DETECTED: "Đã nhận diện toàn bộ bề mặt",
  PARTIAL: "Đã nhận diện bề mặt bị cắt",
  NEEDS_REVIEW: "Cần xác nhận phối cảnh",
  FAILED: "Không đủ dữ liệu",
};
/** Below this the result is never DETECTED. */
export const DETECT_CONFIDENCE_OK = 0.85;

export type Quad = [Pt, Pt, Pt, Pt];
export type SideKey = "top" | "right" | "bottom" | "left";
export const SIDES: SideKey[] = ["top", "right", "bottom", "left"];
export const SIDE_LABEL: Record<SideKey, string> = { top: "trên", right: "phải", bottom: "dưới", left: "trái" };
/**
 * RIM = dark rim measured; EDGE = colour step (no rim, lower trust); PERSPECTIVE = outside the photo, reconstructed from
 * the three measured sides + the confirmed ratio; HINT = outside the photo, current corners kept.
 */
export type SideSource = "RIM" | "EDGE" | "PERSPECTIVE" | "HINT" | "NONE";
export type SideReport = { source: SideSource; samples: number; inliers: number; rmsPx: number | null };

export type SurfaceDetection = {
  version: typeof SURFACE_DETECT_VERSION;
  status: DetectStatus;
  /** 0..1, heuristic (not a calibrated probability). */
  confidence: number;
  shape: "RECTANGLE" | "UNKNOWN";
  /** Printed surface (normalised; may lie outside 0..1 when the photo crops the mat). TL, TR, BR, BL. */
  inner: Quad | null;
  /** Visible mat outline including the rim (normalised). */
  outer: Quad | null;
  sides: Record<SideKey, SideReport>;
  /** Median rim width in pixels (protected band). */
  rimPx: number | null;
  /** Corner radius, fraction of the shorter side of the product plane. */
  cornerRadius: number | null;
  /**
   * PT-01.2 refinement: printed-surface outline traced at each rounded corner (normalised, clipped to the photo). Kept
   * separate from `inner` (the 4 perspective points used for the mapping). Null when it could not be traced.
   */
  outline: Pt[] | null;
  /** Per corner (TL, TR, BR, BL): how the outline was obtained and how far the uniform-radius model was from it. */
  corners: CornerReport[];
  /** Width / height measured on the image (perspective, NOT the physical ratio). */
  apparentAspect: number | null;
  cropped: boolean;
  /** Side outside the photo reconstructed in perspective (null when none / not possible). */
  reconstruction: {
    side: SideKey;
    focalRange: [number, number];
    ambiguityPx: number;
    mode: "UNIQUE" | "KEPT" | "ESTIMATE";
    /** Arc residual of the traced corners (px) when they were used to choose the perspective. */
    arcRmsPx: number | null;
    /**
     * ESTIMATE only: full geometries (normalised TL TR BR BL) spanning the consistent range, for a one-time choice by
     * an admin (reference first). Never applied automatically.
     */
    alternatives: Quad[];
  } | null;
  notes: string[];
  width: number;
  height: number;
};

const DARK = 46; // max(R, G, B) below this = black rim
const RIM_MAX = 62;
/**
 * A reconstructed side is "unique" when, between all geometries still consistent with the measurements, visible artwork
 * points move at most this share of the shorter image side (≈ the 1.5–2 % ratio tolerance used elsewhere).
 */
const AMBIGUITY_OK = 0.02; // darkest pixel of a (possibly 1-px, anti-aliased) rim cross-section must be below this
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const median = (a: number[]) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)]!;
};

type Line = { nx: number; ny: number; c: number }; // nx*x + ny*y = c, |n| = 1
function fitTls(pts: Pt[]): Line | null {
  if (pts.length < 2) return null;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= pts.length;
  my /= pts.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const nx = -Math.sin(theta);
  const ny = Math.cos(theta);
  return { nx, ny, c: nx * mx + ny * my };
}
const dist = (l: Line, p: Pt) => Math.abs(l.nx * p.x + l.ny * p.y - l.c);
function intersect(a: Line, b: Line): Pt | null {
  const det = a.nx * b.ny - a.ny * b.nx;
  if (Math.abs(det) < 1e-9) return null;
  return { x: (a.c * b.ny - a.ny * b.c) / det, y: (a.nx * b.c - a.c * b.nx) / det };
}
const lineThrough = (p: Pt, angle: number): Line => {
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  return { nx, ny, c: nx * p.x + ny * p.y };
};
/** y on a (non-vertical) line at x / x on a (non-horizontal) line at y. */
const yOn = (l: Line, x: number) => (l.c - l.nx * x) / l.ny;
const xOn = (l: Line, y: number) => (l.c - l.ny * y) / l.nx;

/** Deterministic RANSAC (fixed pseudo-random sequence) + trimmed refits. */
function robustLine(pts: Pt[], tol: number): { line: Line; inliers: Pt[] } | null {
  if (pts.length < 8) return null;
  let seed = 1234567;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let best: Pt[] = [];
  for (let k = 0; k < 300; k++) {
    const a = pts[Math.floor(rnd() * pts.length)]!;
    const b = pts[Math.floor(rnd() * pts.length)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 10) continue;
    const l: Line = { nx: -(b.y - a.y) / len, ny: (b.x - a.x) / len, c: 0 };
    l.c = l.nx * a.x + l.ny * a.y;
    const inl = pts.filter((p) => dist(l, p) <= tol);
    if (inl.length > best.length) best = inl;
  }
  let line = fitTls(best);
  if (!line) return null;
  for (let it = 0; it < 3; it++) {
    const inl = pts.filter((p) => dist(line!, p) <= tol);
    const next = fitTls(inl);
    if (!next) break;
    line = next;
    best = inl;
  }
  return { line, inliers: best };
}

/** Andrew's monotone chain. */
function convexHull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cr = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cr(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cr(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

export type CornerReport = {
  corner: "TL" | "TR" | "BR" | "BL";
  method: "TRACED" | "MODEL" | "OUTSIDE";
  rays: number;
  /** Distance between the uniform-radius model and the traced boundary along the same rays (px of the analysed image). */
  modelMeanPx: number | null;
  modelMaxPx: number | null;
};
const CORNER_NAMES = ["TL", "TR", "BR", "BL"] as const;

/** Sutherland–Hodgman clip of a polygon to the rectangle [0, W] × [0, H]. */
function clipToFrame(poly: Pt[], W: number, H: number): Pt[] {
  const edges: [(p: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
    [(p) => p.x >= 0, (a, b) => ({ x: 0, y: a.y + ((b.y - a.y) * (0 - a.x)) / (b.x - a.x) })],
    [(p) => p.x <= W, (a, b) => ({ x: W, y: a.y + ((b.y - a.y) * (W - a.x)) / (b.x - a.x) })],
    [(p) => p.y >= 0, (a, b) => ({ x: a.x + ((b.x - a.x) * (0 - a.y)) / (b.y - a.y), y: 0 })],
    [(p) => p.y <= H, (a, b) => ({ x: a.x + ((b.x - a.x) * (H - a.y)) / (b.y - a.y), y: H })],
  ];
  let out = poly;
  for (const [inside, cut] of edges) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i]!;
      const b = src[(i + 1) % src.length]!;
      if (inside(b)) {
        if (!inside(a)) out.push(cut(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cut(a, b));
    }
    if (!out.length) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Partial surface: perspective reconstruction of ONE side outside the photo (PT-01.2 Smart Partial Surface Detection).
//
// Pinhole camera, square pixels, principal point at the image centre, focal length f UNKNOWN. The two measured sides
// adjacent to the missing one meet at the vanishing point v1; the opposite (measured) side passes through v2, which must
// be orthogonal to v1 for the camera (v1ᵀ ω v2 = 0, ω = K⁻ᵀK⁻¹). With the confirmed physical ratio the missing side is
// then fixed in the product plane and projected back. Every f in a wide plausible range (≈ 22–400 mm equivalent) is
// tried; a corner outside the photo is only proposed when all consistent f values give the same picture of the VISIBLE
// part (otherwise the geometry is not unique and a person confirms it once). Nothing here is learned or guessed from
// pixels outside the photo.
// ---------------------------------------------------------------------------------------------------------------------
type V3 = [number, number, number];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit3 = (a: V3): V3 => {
  const n = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / n, a[1] / n, a[2] / n];
};
const homLine = (l: Line): V3 => [l.nx, l.ny, -l.c];

/** Missing-side corners for one focal length, in the order of `CORNER_SIDES`; null when inconsistent. */
function reconstructForFocal(lines: Record<SideKey, Line | undefined>, missing: SideKey, aspect: number, f: number, W: number, H: number, inside: Pt, rhoFrac = 0.05): Quad | null {
  const opp = OPPOSITE[missing];
  const [a1, a2] = ADJ[missing];
  const La1 = lines[a1];
  const La2 = lines[a2];
  const Lo = lines[opp];
  if (!La1 || !La2 || !Lo) return null;
  const cx = W / 2;
  const cy = H / 2;
  const v1 = cross3(homLine(La1), homLine(La2));
  const wv1: V3 = [v1[0] - cx * v1[2], v1[1] - cy * v1[2], -cx * v1[0] - cy * v1[1] + (cx * cx + cy * cy + f * f) * v1[2]];
  const v2 = cross3(homLine(Lo), wv1);
  const kinv = (v: V3): V3 => [(v[0] - cx * v[2]) / f, (v[1] - cy * v[2]) / f, v[2]];
  const d1 = unit3(kinv(v1));
  const d2 = unit3(kinv(v2));
  if (![...d1, ...d2].every(Number.isFinite)) return null;
  const n = cross3(d1, d2);
  const onPlane = (p: Pt): V3 | null => {
    const ray: V3 = [(p.x - cx) / f, (p.y - cy) / f, 1];
    const k = dot3(n, ray);
    return Math.abs(k) < 1e-12 ? null : [ray[0] / k, ray[1] / k, ray[2] / k];
  };
  const P0 = intersect(Lo, La1);
  const P1 = intersect(Lo, La2);
  if (!P0 || !P1) return null;
  const X0 = onPlane(P0);
  const X1 = onPlane(P1);
  const Xi = onPlane(inside);
  if (!X0 || !X1 || !Xi || Math.sign(X0[2]) !== Math.sign(X1[2]) || Math.sign(X0[2]) !== Math.sign(Xi[2])) return null;
  const h = Math.hypot(X1[0] - X0[0], X1[1] - X0[1], X1[2] - X0[2]);
  const ext = HORIZONTAL[missing] ? h / aspect : h * aspect; // opposite side = height for left / right, width for top / bottom
  const sg = Math.sign(dot3([Xi[0] - X0[0], Xi[1] - X0[1], Xi[2] - X0[2]], d1));
  if (!sg || !(h > 0)) return null;
  const proj = (X: V3): Pt | null => (Math.sign(X[2]) !== Math.sign(X0[2]) || Math.abs(X[2]) < 1e-12 ? null : { x: (f * X[0]) / X[2] + cx, y: (f * X[1]) / X[2] + cy });
  // Floor product, upright photo: the plane's horizon (v1–v2) must lie ABOVE the mat; a horizon below it would mean a
  // camera under the plane (a ceiling), which is not a product lying on a floor.
  const horizon = cross3(v1, v2);
  if (Math.abs(horizon[1]) > 1e-9 * Math.hypot(horizon[0], horizon[1], horizon[2])) {
    const yh = -(horizon[0] * inside.x + horizon[2]) / horizon[1];
    if (Math.abs(horizon[1]) > 0.2 * Math.hypot(horizon[0], horizon[1]) && Number.isFinite(yh) && yh > Math.min(P0.y, P1.y)) return null;
  }
  const Q0 = proj([X0[0] + sg * ext * d1[0], X0[1] + sg * ext * d1[1], X0[2] + sg * ext * d1[2]]);
  const Q1 = proj([X1[0] + sg * ext * d1[0], X1[1] + sg * ext * d1[1], X1[2] + sg * ext * d1[2]]);
  if (!Q0 || !Q1) return null;
  // The reconstructed side must really be outside the photo (a side inside the frame would have been measured), and so
  // must the start of its rounded corners: the photo shows the adjacent sides straight up to the frame.
  const rho = rhoFrac * Math.min(h, ext); // corner radius = fraction of the shorter physical side
  const T0 = proj([X0[0] + sg * Math.max(0, ext - rho) * d1[0], X0[1] + sg * Math.max(0, ext - rho) * d1[1], X0[2] + sg * Math.max(0, ext - rho) * d1[2]]);
  const T1 = proj([X1[0] + sg * Math.max(0, ext - rho) * d1[0], X1[1] + sg * Math.max(0, ext - rho) * d1[1], X1[2] + sg * Math.max(0, ext - rho) * d1[2]]);
  if (!T0 || !T1) return null;
  for (const [A0, A1] of [[Q0, Q1], [T0, Q0], [T1, Q1]] as const)
    for (let k = 0; k <= 20; k++) {
      const p = { x: A0.x + ((A1.x - A0.x) * k) / 20, y: A0.y + ((A1.y - A0.y) * k) / 20 };
      if (p.x > 2 && p.y > 2 && p.x < W - 2 && p.y < H - 2) return null;
    }
  const quad = CORNER_SIDES.map(([s, t]) => {
    if (s !== missing && t !== missing) return intersect(lines[s]!, lines[t]!);
    const other = s === missing ? t : s;
    return other === a1 ? Q0 : Q1;
  });
  if (quad.some((p) => !p)) return null;
  const q = quad as Quad;
  const cr = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const signs = [0, 1, 2, 3].map((i) => Math.sign(cr(q[i]!, q[(i + 1) % 4]!, q[(i + 2) % 4]!)));
  return signs.every((x) => x === signs[0]) && signs[0] !== 0 ? q : null;
}

/** Largest image displacement (px) of artwork points that are visible in the photo, between two full geometries. */
function visibleDrift(a: Quad, b: Quad, W: number, H: number): number {
  const unitSq = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  const Ha = homography(unitSq, a);
  const Hb = homography(unitSq, b);
  let m = 0;
  for (let i = 0; i <= 40; i++)
    for (let j = 0; j <= 40; j++) {
      const pa = applyHomography(Ha, { x: i / 40, y: j / 40 });
      if (!(pa.x >= 0 && pa.y >= 0 && pa.x <= W && pa.y <= H)) continue;
      const pb = applyHomography(Hb, { x: i / 40, y: j / 40 });
      m = Math.max(m, Math.hypot(pa.x - pb.x, pa.y - pb.y));
    }
  return m;
}

export type PerspectiveReconstruction = {
  side: SideKey;
  /** Reference full geometry (median consistent focal length), px of the analysed image. */
  quad: Quad;
  /** Consistent focal lengths, as a factor of the longer image side. */
  focalRange: [number, number];
  /** Largest displacement of a visible artwork point between consistent focal lengths (px of the analysed image). */
  ambiguityPx: number;
  /** All consistent geometries (for comparing a kept configuration) and their focal factors. */
  family: Quad[];
  focals: number[];
  /** Arc residual (px) of the traced corners for the retained focal lengths, when corners were used. */
  arcRmsPx?: number;
  lines: Record<SideKey, Line | undefined>;
  inside: Pt;
};

const FOCAL_FACTORS = Array.from({ length: 48 }, (_, k) => Math.exp(Math.log(0.55) + ((Math.log(10) - Math.log(0.55)) * k) / 47));

function reconstructMissingSide(lines: Record<SideKey, Line | undefined>, missing: SideKey, aspect: number, W: number, H: number, inside: Pt): PerspectiveReconstruction | null {
  const L = Math.max(W, H);
  const ok: { f: number; q: Quad }[] = [];
  for (const k of FOCAL_FACTORS) {
    const q = reconstructForFocal(lines, missing, aspect, k * L, W, H, inside);
    if (q) ok.push({ f: k, q });
  }
  if (!ok.length) return null;
  const ref = ok[Math.floor(ok.length / 2)]!;
  const ambiguityPx = Math.max(0, ...ok.map((o) => visibleDrift(ref.q, o.q, W, H)));
  return { side: missing, quad: ref.q, focalRange: [round(ok[0]!.f, 2), round(ok[ok.length - 1]!.f, 2)], ambiguityPx: round(ambiguityPx, 1), family: ok.map((o) => o.q), focals: ok.map((o) => o.f), lines, inside };
}

/**
 * Image distance (px) from traced corner points to the rounded corner of radius rr (fraction of the shorter side) of the
 * product plane mapped by `q`; best rr per geometry. Uses only corners inside the photo with a traced boundary.
 */
function arcResidual(q: Quad, aspect: number, traced: Pt[][]): { rms: number; n: number } | null {
  const Hq = homography([{ x: 0, y: 0 }, { x: aspect, y: 0 }, { x: aspect, y: 1 }, { x: 0, y: 1 }], q);
  const Hi = invert3(Hq);
  const sm = Math.min(aspect, 1);
  const sets = traced.map((pts, ci) => ({ ci, img: pts, pl: pts.map((p) => applyHomography(Hi, p)) })).filter((c) => c.img.length >= 12);
  if (!sets.length) return null;
  const n = sets.reduce((acc, c) => acc + c.img.length, 0);
  const sse = (rr: number) => {
    const rho = rr * sm;
    let e = 0;
    for (const { ci, img, pl } of sets) {
      const cu = ci === 1 || ci === 2 ? aspect : 0;
      const cv = ci >= 2 ? 1 : 0;
      const su = cu === 0 ? 1 : -1;
      const sv = cv === 0 ? 1 : -1;
      const C = { x: cu + su * rho, y: cv + sv * rho };
      for (let k = 0; k < pl.length; k++) {
        const u = pl[k]!;
        let b: Pt;
        if ((u.x - C.x) * su < 0 && (u.y - C.y) * sv < 0) {
          const l = Math.hypot(u.x - C.x, u.y - C.y) || 1e-9;
          b = { x: C.x + ((u.x - C.x) / l) * rho, y: C.y + ((u.y - C.y) / l) * rho };
        } else b = Math.abs(u.x - cu) < Math.abs(u.y - cv) ? { x: cu, y: u.y } : { x: u.x, y: cv };
        const bi = applyHomography(Hq, b);
        e += Math.min((bi.x - img[k]!.x) ** 2 + (bi.y - img[k]!.y) ** 2, 9);
      }
    }
    return e;
  };
  let bestR = 0.01;
  let bestE = Infinity;
  for (let rr = 0.01; rr <= 0.25 + 1e-9; rr += 0.005) {
    const e = sse(rr);
    if (e < bestE) {
      bestE = e;
      bestR = rr;
    }
  }
  // Golden-section refinement of the radius (continuous, no grid noise in the comparison between geometries).
  let lo = Math.max(0.005, bestR - 0.005);
  let hi = bestR + 0.005;
  const g = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - g * (hi - lo);
  let x2 = lo + g * (hi - lo);
  let f1 = sse(x1);
  let f2 = sse(x2);
  for (let it = 0; it < 30; it++) {
    if (f1 < f2) {
      hi = x2;
      x2 = x1;
      f2 = f1;
      x1 = hi - g * (hi - lo);
      f1 = sse(x1);
    } else {
      lo = x1;
      x1 = x2;
      f1 = f2;
      x2 = lo + g * (hi - lo);
      f2 = sse(x2);
    }
  }
  return { rms: Math.sqrt(Math.min(bestE, f1, f2) / n), n };
}

/** Keeps the focal lengths whose geometry makes the traced corners circular (within noise of the best one). */
function narrowByCorners(rec: PerspectiveReconstruction, aspect: number, traced: Pt[][], W: number, H: number, rhoFrac: number): PerspectiveReconstruction | null {
  const L = Math.max(W, H);
  const score = (fk: number) => {
    const q = reconstructForFocal(rec.lines, rec.side, aspect, fk * L, W, H, rec.inside, rhoFrac);
    const r = q ? arcResidual(q, aspect, traced) : null;
    return q && r ? { f: fk, q, rms: r.rms, n: r.n } : null;
  };
  const coarse = rec.focals.map(score).filter(Boolean);
  if (!coarse.length) return null;
  const band = (list: { rms: number; n: number }[]) => {
    const best = Math.min(...list.map((c) => c.rms));
    const n = list[0]!.n;
    // Real photos fit circular corners to ≈ 0.3–0.45 px only (measured on F06): the band also allows that model error.
    return { best, limit: Math.max(Math.sqrt(best * best * (1 + 3.84 / n) + 0.05 * 0.05), best * 1.15 + 0.03) };
  };
  const c0 = coarse as { f: number; q: Quad; rms: number; n: number }[];
  const b0 = band(c0);
  const kept0 = c0.filter((c) => c.rms <= b0.limit);
  if (kept0.length === c0.length) return null; // the corners do not discriminate
  // Fine pass (≈ 0.8 % focal steps) over the retained range, one coarse step wider on both sides.
  const fLo = kept0[0]!.f / 1.07;
  const fHi = kept0[kept0.length - 1]!.f * 1.07;
  const fine: { f: number; q: Quad; rms: number; n: number }[] = [];
  for (let fk = fLo; fk <= fHi; fk *= 1.008) {
    const c = score(fk);
    if (c) fine.push(c);
  }
  if (!fine.length) return null;
  const b1 = band(fine);
  const kept = fine.filter((c) => c.rms <= b1.limit);
  const ref = kept.reduce((m, c) => (c.rms < m.rms ? c : m), kept[0]!);
  const ambiguityPx = Math.max(0, ...kept.map((c) => visibleDrift(ref.q, c.q, W, H)));
  return {
    side: rec.side,
    quad: ref.q,
    focalRange: [round(kept[0]!.f, 2), round(kept[kept.length - 1]!.f, 2)],
    ambiguityPx: round(ambiguityPx, 1),
    family: kept.map((c) => c.q),
    focals: kept.map((c) => c.f),
    arcRmsPx: round(ref.rms, 2),
    lines: rec.lines,
    inside: rec.inside,
  };
}

export type DetectOptions = {
  /** Confirmed physical width / height (template productAspect), used for the corner-radius fit only. */
  productAspect?: number;
  /** Current template corners (normalised), used ONLY for sides that are outside the photo. */
  hintQuad?: Quad | null;
};

const HORIZONTAL: Record<SideKey, boolean> = { top: true, bottom: true, left: false, right: false };
/** Outward sign along the scan axis (y for top / bottom, x for left / right). */
const OUT: Record<SideKey, 1 | -1> = { top: -1, bottom: 1, left: -1, right: 1 };
const ADJ: Record<SideKey, [SideKey, SideKey]> = { top: ["left", "right"], bottom: ["left", "right"], left: ["top", "bottom"], right: ["top", "bottom"] };
const OPPOSITE: Record<SideKey, SideKey> = { top: "bottom", bottom: "top", left: "right", right: "left" };
const CORNER_SIDES: [SideKey, SideKey][] = [["top", "left"], ["top", "right"], ["bottom", "right"], ["bottom", "left"]];

export function detectSurface(r: Raster, opts: DetectOptions = {}): SurfaceDetection {
  const { width: W, height: H, data } = r;
  const notes: string[] = [];
  const sides = Object.fromEntries(SIDES.map((s) => [s, { source: "NONE", samples: 0, inliers: 0, rmsPx: null }])) as Record<SideKey, SideReport>;
  const result = (status: DetectStatus, extra: Partial<SurfaceDetection>): SurfaceDetection => ({
    version: SURFACE_DETECT_VERSION, status, confidence: 0, shape: "UNKNOWN", inner: null, outer: null, sides, rimPx: null,
    cornerRadius: null, outline: null, corners: [], apparentAspect: null, cropped: false, reconstruction: null, notes, width: W, height: H, ...extra,
  });
  const fail = (note: string, cropped = false) => {
    notes.unshift(note);
    return result("FAILED", { cropped });
  };

  // 1. Blackness and chroma per pixel.
  const v = new Uint8Array(W * H);
  const chroma = new Uint8Array(W * H);
  for (let p = 0, i = 0; p < W * H; p++, i += 4) {
    const mx = Math.max(data[i]!, data[i + 1]!, data[i + 2]!);
    v[p] = mx;
    chroma[p] = mx - Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
  }
  const dark = (x: number, y: number) => v[y * W + x]! < DARK;

  // 2. Thin dark component with the largest bounding box = the rim.
  const label = new Int32Array(W * H).fill(-1);
  type Comp = { id: number; area: number; minX: number; minY: number; maxX: number; maxY: number };
  let best: Comp | null = null;
  const stack: number[] = [];
  let id = 0;
  for (let p = 0; p < W * H; p++) {
    if (v[p]! >= DARK || label[p]! >= 0) continue;
    const c: Comp = { id, area: 0, minX: W, minY: H, maxX: 0, maxY: 0 };
    label[p] = id;
    stack.push(p);
    while (stack.length) {
      const q = stack.pop()!;
      const x = q % W;
      const y = (q - x) / W;
      c.area++;
      if (x < c.minX) c.minX = x;
      if (x > c.maxX) c.maxX = x;
      if (y < c.minY) c.minY = y;
      if (y > c.maxY) c.maxY = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const n = yy * W + xx;
          if (v[n]! < DARK && label[n]! < 0) {
            label[n] = id;
            stack.push(n);
          }
        }
    }
    id++;
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    if (bw < W * 0.25 || bh < H * 0.12) continue;
    if (c.area / (bw * bh) > 0.3) continue; // filled = black object / print, not a thin rim
    if (!best || bw * bh > (best.maxX - best.minX + 1) * (best.maxY - best.minY + 1)) best = c;
  }
  if (!best) return fail("Không tìm thấy viền tối mảnh bao quanh mặt thảm (cần viền đen như thảm Silicon). Hãy thiết lập trong Thiết lập nâng cao.");
  const rim = best;
  // Convex hull of the rim pixels: every side of the mat must keep the whole rim on its inner side (± rim width).
  const hullPts: Pt[] = [];
  for (let y = rim.minY; y <= rim.maxY; y++) {
    let a = -1;
    let b = -1;
    for (let x = rim.minX; x <= rim.maxX; x++)
      if (label[y * W + x] === rim.id) {
        if (a < 0) a = x;
        b = x;
      }
    if (a >= 0) hullPts.push({ x: a + 0.5, y: y + 0.5 }, { x: b + 0.5, y: y + 0.5 });
  }
  const hull = convexHull(hullPts);
  const centreGuess = { x: (rim.minX + rim.maxX) / 2, y: (rim.minY + rim.maxY) / 2 };
  /** Largest distance of a rim hull vertex beyond the line, on the side away from `inside`. */
  const beyond = (l: Line, inside: Pt) => {
    const sg = l.nx * inside.x + l.ny * inside.y - l.c > 0 ? -1 : 1;
    return Math.max(...hull.map((q) => sg * (l.nx * q.x + l.ny * q.y - l.c)));
  };

  // 3. Seed inside the mat.
  let sx = Math.round((rim.minX + rim.maxX) / 2);
  let sy = Math.round((rim.minY + rim.maxY) / 2);
  if (dark(sx, sy)) {
    let found = false;
    for (let rr = 1; rr < 40 && !found; rr++)
      for (const [dx, dy] of [[rr, 0], [-rr, 0], [0, rr], [0, -rr]] as const)
        if (!found && sx + dx >= 0 && sx + dx < W && sy + dy >= 0 && sy + dy < H && !dark(sx + dx, sy + dy)) {
          sx += dx;
          sy += dy;
          found = true;
        }
    if (!found) return fail("Không xác định được điểm bên trong mặt thảm.");
  }

  // 4. Rough scans: first pixel of a THIN dark run (absolute black, or a neutral pixel much darker than what precedes
  //    it — a 1-px rim is blended by anti-aliasing).
  const maxRun = Math.max(4, Math.round(Math.min(W, H) * 0.035));
  const scan = (x0: number, y0: number, dx: number, dy: number): Pt | null => {
    let x = x0;
    let y = y0;
    const seen: number[] = [];
    let ref = 0;
    const hit = (p: number) => v[p]! < DARK || (ref > 0 && v[p]! < ref * 0.5 && v[p]! < 120 && chroma[p]! < 40);
    outer: while (x >= 0 && y >= 0 && x < W && y < H) {
      if (seen.length >= 4) ref = median(seen.slice(-6));
      if (hit(y * W + x)) {
        let k = 0;
        let ex = x;
        let ey = y;
        while (ex >= 0 && ey >= 0 && ex < W && ey < H && hit(ey * W + ex)) {
          ex += dx;
          ey += dy;
          if (++k > maxRun) {
            // Thick dark area (dark print / object), not the rim: cross it with its own colour as the new reference.
            for (let j = 0; j <= maxRun; j++) seen.push(v[(y + dy * j) * W + (x + dx * j)]!);
            x += dx * (maxRun + 1);
            y += dy * (maxRun + 1);
            continue outer;
          }
        }
        return { x: x + 0.5, y: y + 0.5 };
      }
      seen.push(v[y * W + x]!);
      x += dx;
      y += dy;
    }
    return null; // reached the frame: this side is not visible here
  };
  const step = Math.max(1, Math.round(Math.min(W, H) / 400));
  const collect = (start: (axis: "row" | "col", t: number) => number | null) => {
    const pts: Record<SideKey, Pt[]> = { top: [], right: [], bottom: [], left: [] };
    for (let x = 0; x < W; x += step) {
      const y0 = start("col", x);
      if (y0 === null || !(y0 >= 0 && y0 < H) || dark(x, y0)) continue;
      const up = scan(x, y0, 0, -1);
      const down = scan(x, y0, 0, 1);
      if (up) pts.top.push(up);
      if (down) pts.bottom.push(down);
    }
    for (let y = 0; y < H; y += step) {
      const x0 = start("row", y);
      if (x0 === null || !(x0 >= 0 && x0 < W) || dark(x0, y)) continue;
      const a = scan(x0, y, -1, 0);
      const b = scan(x0, y, 1, 0);
      if (a) pts.left.push(a);
      if (b) pts.right.push(b);
    }
    return pts;
  };
  const tol = Math.max(1.5, Math.min(W, H) / 600);
  const roughFit = (pts: Record<SideKey, Pt[]>) => {
    const res: Partial<Record<SideKey, { line: Line; inliers: Pt[] }>> = {};
    for (const s of SIDES) {
      const f = robustLine(pts[s], tol * 2);
      if (!f) continue;
      const coords = f.inliers.map((p) => (HORIZONTAL[s] ? p.x : p.y));
      if (f.inliers.length >= 20 && Math.max(...coords) - Math.min(...coords) >= (HORIZONTAL[s] ? W : H) * 0.12 && beyond(f.line, centreGuess) <= maxRun) res[s] = f;
    }
    return res;
  };
  const inBox = (a: number, lo: number, hi: number) => a > lo && a < hi;
  let rough = roughFit(collect((axis, t) => (axis === "col" ? (inBox(t, rim.minX, rim.maxX) ? sy : null) : inBox(t, rim.minY, rim.maxY) ? sx : null)));
  if (rough.top && rough.bottom && rough.left && rough.right) {
    const T = rough.top.line;
    const B = rough.bottom.line;
    const L = rough.left.line;
    const R = rough.right.line;
    rough = roughFit(
      collect((axis, t) => {
        if (axis === "col") {
          const xl = xOn(L, sy);
          const xr = xOn(R, sy);
          return t > Math.min(xl, xr) + 2 && t < Math.max(xl, xr) - 2 ? Math.round((yOn(T, t + 0.5) + yOn(B, t + 0.5)) / 2) : null;
        }
        const yt = yOn(T, sx);
        const yb = yOn(B, sx);
        return t > Math.min(yt, yb) + 2 && t < Math.max(yt, yb) - 2 ? Math.round((xOn(L, t + 0.5) + xOn(R, t + 0.5)) / 2) : null;
      }),
    );
  }

  // 5. Refinement of each rim side in a window around the rough line.
  const lines: Partial<Record<SideKey, Line>> = {};
  const outerLines: Partial<Record<SideKey, Line>> = {};
  const innerPts: Partial<Record<SideKey, Pt[]>> = {};
  const rims: number[] = [];
  const win = Math.max(8, Math.round(Math.min(W, H) / 60)); // ≥ rim + visible front thickness
  const guard = Math.min(W, H) * 0.09;
  const refine = (s: SideKey, L: Line, w: number, lo: number, hi: number) => {
    const horiz = HORIZONTAL[s];
    const o = OUT[s];
    const val = (t: number, pos: number) => (horiz ? v[pos * W + t]! : v[t * W + pos]!);
    const inFrame = (pos: number) => pos >= 0 && pos < (horiz ? H : W);
    const inner: Pt[] = [];
    const outer: Pt[] = [];
    const widths: number[] = [];
    let tried = 0;
    for (let t = Math.ceil(lo); t <= hi; t += step) {
      const p0 = horiz ? yOn(L, t + 0.5) : xOn(L, t + 0.5);
      if (!Number.isFinite(p0)) continue;
      const base = Math.round(p0 - 0.5);
      const idx = (k: number) => base + o * k;
      if (!inFrame(idx(-w - 6)) || !inFrame(idx(w))) continue;
      tried++;
      let m = -w;
      for (let k = -w; k <= w; k++) if (val(t, idx(k)) < val(t, idx(m))) m = k;
      const vmin = val(t, idx(m));
      const refIn = median(Array.from({ length: 6 }, (_, j) => val(t, idx(-w - 1 - j))));
      // Integrated darkness over 3 px: a 1-px rim split over two pixels by anti-aliasing is still a full rim; the
      // rim must be black in absolute terms (dark grey print with Silicon grain stays above this).
      const dk = (k2: number) => (k2 >= -w && k2 <= w ? Math.max(0, refIn - val(t, idx(k2))) : 0);
      if (!(vmin < 110 && dk(m - 1) + dk(m) + dk(m + 1) >= refIn - RIM_MAX && vmin < refIn * 0.55)) continue;
      const thrIn = (refIn + vmin) / 2;
      let k = m;
      while (k > -w - 1 && val(t, idx(k)) < thrIn) k--;
      if (k <= -w - 1) continue; // dark area wider than the window: not a thin rim
      // Beyond a thin rim the image recovers at least half of the rim depth (floor, shadow); a dark print area does not.
      const after = Array.from({ length: 6 }, (_, j) => idx(w + 1 + j)).filter(inFrame).map((pos) => val(t, pos));
      if (after.length >= 3 && median(after) - vmin < Math.max(30, 0.3 * (refIn - vmin))) continue;
      const vb = val(t, idx(k));
      const vd = val(t, idx(k + 1));
      const crossIn = idx(k) + 0.5 + o * clamp(vb > vd ? (vb - thrIn) / (vb - vd) : 0.5, 0, 1);
      inner.push(horiz ? { x: t + 0.5, y: crossIn } : { x: crossIn, y: t + 0.5 });
      if (after.length >= 3) {
        const thrOut = (median(after) + vmin) / 2;
        let e = m;
        while (e < w + 6 && inFrame(idx(e + 1)) && val(t, idx(e + 1)) < thrOut) e++;
        if (e < w + 6 && inFrame(idx(e + 1))) {
          const ve = val(t, idx(e));
          const vn = val(t, idx(e + 1));
          const crossOut = idx(e) + 0.5 + o * clamp(vn > ve ? (thrOut - ve) / (vn - ve) : 0.5, 0, 1);
          outer.push(horiz ? { x: t + 0.5, y: crossOut } : { x: crossOut, y: t + 0.5 });
          widths.push(Math.abs(crossOut - crossIn));
        }
      }
    }
    return { inner, outer, widths, tried };
  };
  // Pass A: whole frame (no corner guard: rounded corners are RANSAC outliers), iterative; short fragments rejected.
  const prov: Partial<Record<SideKey, Line>> = {};
  for (const s of SIDES) {
    if (!rough[s]) continue;
    const horiz = HORIZONTAL[s];
    const lim = horiz ? W : H;
    let res = refine(s, rough[s]!.line, win * 2, 0, lim - 1);
    let f = robustLine(res.inner, tol);
    for (let it = 0; it < 3 && f; it++) {
      res = refine(s, f.line, win, 0, lim - 1);
      f = robustLine(res.inner, tol);
    }
    if (!f || f.inliers.length < 20 || beyond(f.line, centreGuess) > maxRun) continue;
    const coords = f.inliers.map((p) => (horiz ? p.x : p.y));
    const span = Math.max(...coords) - Math.min(...coords);
    if (span < 0.3 * (horiz ? rim.maxX - rim.minX : rim.maxY - rim.minY)) continue; // short dark fragment
    prov[s] = f.line;
  }
  // Pass B: exclude the rounded corner zones around the provisional corners, final fit.
  for (const s of SIDES) {
    if (!prov[s]) continue;
    const horiz = HORIZONTAL[s];
    const lim = horiz ? W : H;
    const ends = ADJ[s].map((a) => {
      const c = prov[a] ? intersect(prov[s]!, prov[a]!) : null;
      return c ? (horiz ? c.x : c.y) : null;
    });
    // ADJ[0] is the left / top neighbour (smaller coordinate); a missing neighbour = scan up to the frame.
    const lo0 = ends[0] !== null ? ends[0]! + guard : 0;
    const hi0 = ends[1] !== null ? ends[1]! - guard : lim - 1;
    const range = { lo: clamp(Math.min(lo0, hi0), 0, lim - 1), hi: clamp(Math.max(lo0, hi0), 0, lim - 1) };
    const res = refine(s, prov[s]!, win, range.lo, range.hi);
    const f = robustLine(res.inner, tol);
    if (!f || f.inliers.length < 20) continue;
    lines[s] = f.line;
    innerPts[s] = f.inliers;
    rims.push(...res.widths);
    const rms = Math.sqrt(f.inliers.reduce((acc, p) => acc + dist(f.line, p) ** 2, 0) / f.inliers.length);
    sides[s] = { source: "RIM", samples: res.tried, inliers: f.inliers.length, rmsPx: round(rms, 3) };
    const fo = robustLine(res.outer, tol * 1.5);
    if (fo) outerLines[s] = fo.line;
  }
  const rimSides = SIDES.filter((s) => sides[s].source === "RIM");
  if (!rimSides.some((s) => HORIZONTAL[s]) || !rimSides.some((s) => !HORIZONTAL[s]))
    return fail("Không đủ cạnh có viền tối để dựng vùng phối cảnh (cần ít nhất 1 cạnh ngang và 1 cạnh dọc). Hãy thiết lập trong Thiết lập nâng cao.");

  // 6. Sides without a rim: the most continuous straight colour step anchored on the end of an adjacent rim side.
  const rgb = (x: number, y: number) => {
    const xi = clamp(Math.floor(x), 0, W - 1);
    const yi = clamp(Math.floor(y), 0, H - 1);
    const i = (yi * W + xi) * 4;
    return [data[i]!, data[i + 1]!, data[i + 2]!] as const;
  };
  const edgeContinuity: Partial<Record<SideKey, number>> = {};
  for (const s of SIDES) {
    if (lines[s]) continue;
    const adj = ADJ[s].find((a) => lines[a] && innerPts[a]); // anchored on a measured rim side only
    if (!adj) continue;
    const A = lines[adj]!;
    const pts = innerPts[adj]!;
    // End of the adjacent side toward this side.
    const end = pts.reduce((e, p) => ((HORIZONTAL[s] ? OUT[s] * p.y : OUT[s] * p.x) > (HORIZONTAL[s] ? OUT[s] * e.y : OUT[s] * e.x) ? p : e), pts[0]!);
    const dir = { x: A.ny, y: -A.nx }; // along the adjacent line
    const sgn = (HORIZONTAL[s] ? dir.y : dir.x) * OUT[s] > 0 ? 1 : -1; // toward this side
    const opp = lines[OPPOSITE[s]];
    const refAngle = opp ? Math.atan2(-opp.nx, opp.ny) : Math.atan2(-dir.x, dir.y) + Math.PI / 2;
    const otherAdj = lines[ADJ[s].find((a) => a !== adj)!];
    const centre = { x: sx, y: sy };
    const rimRuns = ADJ[s].filter((a) => sides[a].source === "RIM" && innerPts[a]).map((a) => innerPts[a]!);
    const centreSide = Math.sign(A.nx * centre.x + A.ny * centre.y - A.c);
    let bestScore = 0;
    let bestLine: Line | null = null;
    let bestCont = 0;
    for (let off = -30; off <= 100; off += 1) {
      const pivot = { x: end.x + dir.x * sgn * off, y: end.y + dir.y * sgn * off };
      for (let da = -10; da <= 10; da += 0.25) {
        const ang = refAngle + (da * Math.PI) / 180;
        const l = lineThrough(pivot, ang);
        if (beyond(l, centre) > maxRun) continue; // part of the rim would be outside the mat
        // The measured rim of a neighbouring side continuing past this line means it is a print edge, not the mat side.
        if (rimRuns.some((pts2) => pts2.filter((q) => (l.nx * q.x + l.ny * q.y - l.c) * (l.nx * centre.x + l.ny * centre.y - l.c) < 0 && dist(l, q) > 4).length >= 3)) continue;
        const u = { x: Math.cos(ang), y: Math.sin(ang) };
        // Walk from the pivot away from the adjacent side.
        // Walk away from the adjacent side, toward the mat interior; normal pointing out of the mat.
        const away = (A.nx * u.x + A.ny * u.y) * centreSide > 0 ? 1 : -1;
        const flip = l.nx * (centre.x - pivot.x) + l.ny * (centre.y - pivot.y) > 0 ? -1 : 1;
        const nOut = { x: l.nx * flip, y: l.ny * flip };
        let n = 0;
        let sum = 0;
        let strong = 0;
        for (let d = 12; d < Math.max(W, H) * 1.5; d += 3) {
          const p = { x: pivot.x + u.x * away * d, y: pivot.y + u.y * away * d };
          if (p.x < 5 || p.y < 5 || p.x > W - 5 || p.y > H - 5) break;
          if (otherAdj && dist(otherAdj, p) < guard) break;
          const o1 = rgb(p.x + nOut.x * 2.5, p.y + nOut.y * 2.5);
          const o2 = rgb(p.x + nOut.x * 4, p.y + nOut.y * 4);
          const i1 = rgb(p.x - nOut.x * 2.5, p.y - nOut.y * 2.5);
          const i2 = rgb(p.x - nOut.x * 4, p.y - nOut.y * 4);
          const dd = Math.hypot((o1[0] + o2[0] - i1[0] - i2[0]) / 2, (o1[1] + o2[1] - i1[1] - i2[1]) / 2, (o1[2] + o2[2] - i1[2] - i2[2]) / 2);
          n++;
          sum += Math.min(dd, 60);
          if (dd >= 18) strong++;
        }
        if (n < 40) continue;
        const cont = strong / n;
        const score = (sum / n) * cont;
        if (score > bestScore) {
          bestScore = score;
          bestLine = l;
          bestCont = cont;
        }
      }
    }
    if (bestLine && bestCont >= 0.6) {
      lines[s] = bestLine;
      outerLines[s] = bestLine;
      sides[s] = { source: "EDGE", samples: 0, inliers: 0, rmsPx: null };
      edgeContinuity[s] = bestCont;
      notes.push(`Cạnh ${SIDE_LABEL[s]} không có viền tối: dựng theo đường đổi màu liên tục (${Math.round(bestCont * 100)}% chiều dài) — cần kiểm tra lại.`);
    }
  }

  // 7. Corners; sides outside the photo come only from the hint (current corners), projected on the visible sides.
  const toPx = (p: Pt): Pt => ({ x: p.x * W, y: p.y * H });
  const hint = opts.hintQuad?.map(toPx) as Quad | undefined;
  const hintPx: (Pt | null)[] = CORNER_SIDES.map(([a, b], i) => {
    if (lines[a] && lines[b]) return intersect(lines[a]!, lines[b]!);
    if (!hint) return null;
    const h = hint[i]!;
    const known = lines[a] ?? lines[b] ?? null;
    if (!known) return h;
    const d = known.nx * h.x + known.ny * h.y - known.c;
    return { x: h.x - d * known.nx, y: h.y - d * known.ny };
  });
  // 7a. Exactly one side outside the photo: perspective reconstruction from the three measured sides + the confirmed
  //     physical ratio (never without it). Unique → used; not unique → a kept configuration consistent with it, or the
  //     reference estimate for a person to confirm once.
  const unmeasured = SIDES.filter((s) => !lines[s]);
  const reconstruction =
    unmeasured.length === 1 && opts.productAspect && opts.productAspect > 0 ? reconstructMissingSide(lines as Record<SideKey, Line | undefined>, unmeasured[0]!, opts.productAspect, W, H, { x: sx, y: sy }) : null;
  const reconUnique = !!reconstruction && reconstruction.ambiguityPx <= Math.max(3, Math.min(W, H) * AMBIGUITY_OK);
  let hintConsistent = false;
  if (reconstruction && hint && hintPx.every(Boolean)) {
    const hq = hintPx as Quad;
    hintConsistent = Math.min(...reconstruction.family.map((q) => visibleDrift(q, hq, W, H))) <= Math.max(3, Math.min(W, H) * AMBIGUITY_OK);
  }
  let perspective: "UNIQUE" | "KEPT" | "ESTIMATE" | null = null;
  let innerPx: (Pt | null)[];
  if (reconstruction && (reconUnique || !hint)) {
    innerPx = reconstruction.quad;
    perspective = reconUnique ? "UNIQUE" : "ESTIMATE";
    sides[reconstruction.side] = { source: "PERSPECTIVE", samples: 0, inliers: 0, rmsPx: null };
  } else {
    innerPx = hintPx;
    if (reconstruction && hintConsistent) perspective = "KEPT";
    for (const s of SIDES) if (sides[s].source === "NONE" && hint) sides[s] = { ...sides[s], source: "HINT" };
  }
  const missing = SIDES.filter((s) => sides[s].source === "NONE" || sides[s].source === "HINT" || sides[s].source === "PERSPECTIVE");
  if (innerPx.some((p) => !p))
    return fail(
      unmeasured.length === 1 && !opts.productAspect
        ? `Không đủ dữ liệu: cạnh ${SIDE_LABEL[unmeasured[0]!]} nằm ngoài khung ảnh và Template chưa có tỷ lệ vật lý đã xác nhận để dựng phối cảnh.`
        : `Không đủ dữ liệu: không thấy cạnh ${missing.map((s) => SIDE_LABEL[s]).join(", ")} của thảm và hình học đo được không dựng được phối cảnh — không suy đoán góc nằm ngoài khung. Quản trị viên đặt góc một lần trong Thiết lập nâng cao.`,
      true,
    );
  const notesBase = [...notes];
  type Persp = "UNIQUE" | "KEPT" | "ESTIMATE" | null;
  const finish = (innerQ: Quad, perspective: Persp, reconstruction: PerspectiveReconstruction | null): { res: SurfaceDetection; traced: Pt[][] } => {
  const traced: Pt[][] = [[], [], [], []];
  const cropped = missing.length > 0 || innerQ.some((p) => p.x < -0.5 || p.y < -0.5 || p.x > W + 0.5 || p.y > H + 0.5);

  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const signs = [0, 1, 2, 3].map((i) => Math.sign(cross(innerQ[i]!, innerQ[(i + 1) % 4]!, innerQ[(i + 2) % 4]!)));
  if (!signs.every((x) => x === signs[0]) || signs[0] === 0) return { res: fail("Bốn cạnh nhận diện không tạo thành tứ giác lồi. Hãy thiết lập trong Thiết lập nâng cao.", cropped), traced };

  rims.sort((a, b) => a - b);
  const rimPx = rims.length ? round(rims[Math.floor(rims.length / 2)]!, 2) : null;
  const outerQ = CORNER_SIDES.map(([a, b], i) => {
    const la = outerLines[a] ?? lines[a];
    const lb = outerLines[b] ?? lines[b];
    return (la && lb && intersect(la, lb)) || innerQ[i]!;
  }) as Quad;

  // 8. Corner radius in the product plane from rim points near corners formed by two rim sides.
  const d2 = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  const apparentAspect = round((d2(innerQ[0], innerQ[1]) + d2(innerQ[3], innerQ[2])) / (d2(innerQ[0], innerQ[3]) + d2(innerQ[1], innerQ[2])), 3);
  const A = opts.productAspect ?? apparentAspect;
  const Hi = invert3(homography([{ x: 0, y: 0 }, { x: A, y: 0 }, { x: A, y: 1 }, { x: 0, y: 1 }], innerQ));
  const rimCorner = CORNER_SIDES.map(([a, b], i) => sides[a].source === "RIM" && sides[b].source === "RIM" && innerQ[i]!.x > 2 && innerQ[i]!.y > 2 && innerQ[i]!.x < W - 2 && innerQ[i]!.y < H - 2);
  // Corner zone points come from fresh scans (the fit above excluded them), toward the corner along both sides.
  const sm = Math.min(A, 1);
  const nearImg: Pt[][] = [[], [], [], []];
  for (const [ci, ok] of rimCorner.entries()) {
    if (!ok) continue;
    const c = innerQ[ci]!;
    const [sa, sb] = CORNER_SIDES[ci]!;
    for (const s of [sa, sb]) {
      const horiz = HORIZONTAL[s];
      const other = s === sa ? sb : sa;
      const towards = OUT[other] * -1; // away from the other side = inward along this side
      for (let d = 0; d <= guard * 1.6; d += 1) {
        const t = Math.round((horiz ? c.x : c.y) + towards * d);
        if (t < 0 || t >= (horiz ? W : H)) continue;
        const seedPos = (horiz ? c.y : c.x) - OUT[s] * win * 3;
        const x0 = horiz ? t : Math.round(seedPos);
        const y0 = horiz ? Math.round(seedPos) : t;
        if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H || dark(x0, y0)) continue;
        const p = scan(x0, y0, horiz ? 0 : OUT[s], horiz ? OUT[s] : 0);
        if (p) nearImg[ci]!.push(p);
      }
    }
  }
  const fitR = (pts: Pt[], f: (q: Pt, r: number) => number) => {
    let bestR = 0;
    let bestE = Infinity;
    for (let rr = 0; rr <= 0.25 + 1e-9; rr += 0.0025) {
      let e = 0;
      for (const q of pts) e += Math.min(f(q, rr) ** 2, 0.0004);
      if (e < bestE) {
        bestE = e;
        bestR = rr;
      }
    }
    return bestR;
  };
  let cornerRadius: number | null = null;
  if (!missing.length || perspective === "UNIQUE") {
    // Product plane from the four corners (measured, or uniquely reconstructed in perspective).
    const near = nearImg.flat().map((p) => applyHomography(Hi, p)).filter((q) => Math.min(q.x, A - q.x) < sm * 0.25 && Math.min(q.y, 1 - q.y) < sm * 0.25);
    if (near.length >= 12) cornerRadius = round(fitR(near, (q, rr) => roundedRectDistance(q.x, q.y, { productAspect: A, edgeInset: 0, cornerRadius: rr })), 4);
  } else {
    // A side is outside the photo: the plane is not reliable. Local affine frame at each corner formed by two rim
    // sides, unit = image length of its SHORT side when both ends of that side are measured (approximation).
    const shortVertical = A >= 1;
    const radii: number[] = [];
    for (const [ci, pts] of nearImg.entries()) {
      if (pts.length < 12) continue;
      const [sa, sb] = CORNER_SIDES[ci]!; // sa horizontal (top / bottom), sb vertical (left / right)
      const shortSide = shortVertical ? sb : sa;
      // The other corner on the short side.
      const otherIdx = CORNER_SIDES.findIndex(([x, y], j) => j !== ci && (x === shortSide || y === shortSide));
      const [oa, ob] = CORNER_SIDES[otherIdx]!;
      if ([oa, ob].some((k) => missing.includes(k))) continue;
      const c = innerQ[ci]!;
      const unit = d2(c, innerQ[otherIdx]!);
      const nbA = CORNER_SIDES.findIndex(([x, y], j) => j !== ci && (x === sa || y === sa));
      const nbB = CORNER_SIDES.findIndex(([x, y], j) => j !== ci && (x === sb || y === sb));
      const da = { x: (innerQ[nbA]!.x - c.x) / d2(c, innerQ[nbA]!), y: (innerQ[nbA]!.y - c.y) / d2(c, innerQ[nbA]!) };
      const db = { x: (innerQ[nbB]!.x - c.x) / d2(c, innerQ[nbB]!), y: (innerQ[nbB]!.y - c.y) / d2(c, innerQ[nbB]!) };
      const det = da.x * db.y - da.y * db.x;
      if (Math.abs(det) < 1e-6 || unit <= 0) continue;
      const local = pts
        .map((p) => {
          const rx = p.x - c.x;
          const ry = p.y - c.y;
          return { x: (rx * db.y - ry * db.x) / det / unit, y: (da.x * ry - da.y * rx) / det / unit };
        })
        .filter((q) => q.x < 0.25 && q.y < 0.25 && q.x > -0.05 && q.y > -0.05);
      if (local.length < 12) continue;
      radii.push(fitR(local, (q, rr) => (q.x < rr && q.y < rr ? rr - Math.hypot(rr - q.x, rr - q.y) : Math.min(q.x, q.y))));
    }
    if (radii.length) {
      cornerRadius = round(median(radii), 4);
      notes.push("Có cạnh nằm ngoài khung: bán kính bo góc đo gần đúng tại góc nhìn thấy — cần kiểm tra lại.");
    }
  }
  if (cornerRadius === null) notes.push("Không đủ điểm ở các góc nhìn thấy để đo bán kính bo góc: giữ giá trị hiện tại.");

  // 8b. Corner refinement: trace the real printed-surface boundary at each rounded corner with rays from the model arc
  //     centre (sub-pixel crossing into the rim). The 4 perspective points stay as they are (mapping only).
  const Hm = homography([{ x: 0, y: 0 }, { x: A, y: 0 }, { x: A, y: 1 }, { x: 0, y: 1 }], innerQ);
  const rModel = (cornerRadius ?? 0.08) * sm;
  const vb = (x: number, y: number) => {
    const x0 = Math.floor(x - 0.5);
    const y0 = Math.floor(y - 0.5);
    const fx = x - 0.5 - x0;
    const fy = y - 0.5 - y0;
    const g = (xx: number, yy: number) => v[clamp(yy, 0, H - 1) * W + clamp(xx, 0, W - 1)]!;
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  };
  const inFrameP = (p: Pt) => p.x >= 1 && p.y >= 1 && p.x <= W - 1 && p.y <= H - 1;
  /** Distance along an image ray to the model outline (bisection on the rounded-rectangle distance in the plane). */
  const modelT = (o: Pt, d: Pt, tMax: number) => {
    const f = (t: number) => {
      const q = applyHomography(Hi, { x: o.x + d.x * t, y: o.y + d.y * t });
      return roundedRectDistance(q.x, q.y, { productAspect: A, edgeInset: 0, cornerRadius: cornerRadius ?? 0.08 });
    };
    let lo = 0;
    let hi = tMax;
    if (f(lo) > 0 || f(hi) < 0) return null;
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      if (f(mid) <= 0) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  /** Sub-pixel crossing print → rim along a ray, near the expected distance; null when no thin rim is found. */
  const rayRim = (o: Pt, d: Pt, tExp: number, lightRim = false): number | null => {
    const span = win * 1.5;
    const t0 = Math.max(2, tExp - span);
    const ts: number[] = [];
    const vs: number[] = [];
    for (let t = t0; t <= tExp + span; t += 0.5) {
      const p = { x: o.x + d.x * t, y: o.y + d.y * t };
      if (!inFrameP(p)) break;
      ts.push(t);
      vs.push(vb(p.x, p.y));
    }
    if (vs.length < 8) return null;
    let m = 0;
    for (let i = 1; i < vs.length; i++) if (vs[i]! < vs[m]!) m = i;
    const vmin = vs[m]!;
    const inside = Array.from({ length: 6 }, (_, j) => t0 - 1 - j).filter((t) => t > 0).map((t) => vb(o.x + d.x * t, o.y + d.y * t));
    const refIn = median(inside);
    // Black rim; at a corner next to a side without a black rim, also a thin lit rim (a clear relative dip).
    const black = vmin < RIM_MAX + 20 && vmin < refIn * 0.55;
    const lit = lightRim && refIn - vmin >= 60 && vmin <= refIn * 0.7;
    if (!black && !lit) return null;
    const after: number[] = [];
    for (let t = ts[m]! + 4; t <= ts[m]! + 10; t += 1) {
      const p = { x: o.x + d.x * t, y: o.y + d.y * t };
      if (inFrameP(p)) after.push(vb(p.x, p.y));
    }
    if (after.length >= 3 && median(after) - vmin < Math.max(30, 0.3 * (refIn - vmin))) return null;
    const thr = (refIn + vmin) / 2;
    let i = m;
    while (i >= 0 && vs[i]! < thr) i--;
    if (i < 0) return null;
    const a = vs[i]!;
    const b = vs[i + 1]!;
    return ts[i]! + (a > b ? clamp((a - thr) / (a - b), 0, 1) : 0.5) * 0.5;
  };
  const cornersRep: CornerReport[] = [];
  const outlinePx: Pt[] = [];
  const qCentre = { x: (innerQ[0].x + innerQ[1].x + innerQ[2].x + innerQ[3].x) / 4, y: (innerQ[0].y + innerQ[1].y + innerQ[2].y + innerQ[3].y) / 4 };
  for (let ci = 0; ci < 4; ci++) {
    const [sa, sb] = CORNER_SIDES[ci]!;
    const cu = ci === 1 || ci === 2 ? A : 0;
    const cv = ci >= 2 ? 1 : 0;
    const su = cu === 0 ? 1 : -1;
    const sv = cv === 0 ? 1 : -1;
    const arcC = { x: cu + su * rModel, y: cv + sv * rModel };
    const oImg = applyHomography(Hm, arcC);
    const measuredSide = (k: SideKey) => sides[k].source === "RIM" || sides[k].source === "EDGE";
    const traceable = measuredSide(sa) && measuredSide(sb) && (sides[sa].source === "RIM" || sides[sb].source === "RIM") && inFrameP(innerQ[ci]!);
    const measured: { p: Pt; tModel: number | null; t: number }[] = [];
    const modelPts: Pt[] = [];
    const N = 41;
    // Outward quadrant from the arc centre: from (−su, 0) to (0, −sv), extended by 25° on both sides.
    const a0 = Math.atan2(0, -su);
    let delta = Math.atan2(-sv, 0) - a0;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    const ext = ((25 * Math.PI) / 180) * Math.sign(delta);
    for (let k = 0; k < N; k++) {
      const th = a0 - ext + ((delta + 2 * ext) * k) / (N - 1);
      const qi = applyHomography(Hm, { x: arcC.x + rModel * Math.cos(th), y: arcC.y + rModel * Math.sin(th) });
      const len = Math.hypot(qi.x - oImg.x, qi.y - oImg.y);
      if (!(len > 1)) continue;
      const d = { x: (qi.x - oImg.x) / len, y: (qi.y - oImg.y) / len };
      const tm = modelT(oImg, d, len * 4 + win * 4);
      if (k % 4 === 0 || !traceable) {
        const tt = tm ?? len;
        modelPts.push({ x: oImg.x + d.x * tt, y: oImg.y + d.y * tt });
      }
      if (!traceable) continue;
      const t = rayRim(oImg, d, tm ?? len, sides[sa].source === "EDGE" || sides[sb].source === "EDGE");
      if (t === null) continue;
      measured.push({ p: { x: oImg.x + d.x * t, y: oImg.y + d.y * t }, tModel: tm, t });
    }
    // A partly traced corner (≥ 40 % of the rays, e.g. a rim fading along a colour-step side) is not used for the mask,
    // but its measured points still help choosing the perspective of a cut surface.
    if (traceable && measured.length >= N * 0.4 && measured.length < N * 0.6) traced[ci] = measured.map((m) => m.p);
    if (traceable && measured.length >= N * 0.6) {
      // Median filter of the radial distance (3 neighbours) against isolated grain hits.
      const sm3 = measured.map((m, i) => {
        const tMed = median([measured[i - 1]?.t, m.t, measured[i + 1]?.t].filter((x): x is number => x !== undefined));
        const dir = { x: (m.p.x - oImg.x) / m.t, y: (m.p.y - oImg.y) / m.t };
        return { ...m, t: tMed, p: { x: oImg.x + dir.x * tMed, y: oImg.y + dir.y * tMed } };
      });
      const devs = sm3.filter((m) => m.tModel !== null).map((m) => Math.abs(m.t - m.tModel!));
      outlinePx.push(...sm3.map((m) => m.p));
      traced[ci] = sm3.map((m) => m.p);
      cornersRep.push({ corner: CORNER_NAMES[ci]!, method: "TRACED", rays: sm3.length, modelMeanPx: devs.length ? round(devs.reduce((a, b) => a + b, 0) / devs.length, 2) : null, modelMaxPx: devs.length ? round(Math.max(...devs), 2) : null });
    } else {
      outlinePx.push(...modelPts);
      cornersRep.push({ corner: CORNER_NAMES[ci]!, method: inFrameP(innerQ[ci]!) ? "MODEL" : "OUTSIDE", rays: measured.length, modelMeanPx: null, modelMaxPx: null });
    }
  }
  let outline: Pt[] | null = null;
  if (outlinePx.length >= 12) {
    const ang = (p: Pt) => Math.atan2(p.y - qCentre.y, p.x - qCentre.x);
    let clipped = clipToFrame([...outlinePx].sort((p, q) => ang(p) - ang(q)), W, H);
    while (clipped.length > 200) clipped = clipped.filter((_, i) => i % 2 === 0);
    if (clipped.length >= 3) outline = clipped.map((p) => ({ x: clamp(round(p.x / W, 5), 0, 1), y: clamp(round(p.y / H, 5), 0, 1) }));
  }
  const modelCorners = cornersRep.filter((c) => c.method === "MODEL").map((c) => c.corner);
  if (modelCorners.length) notes.push(`Góc ${modelCorners.join(", ")} chưa dò được đường cong thật: dùng cung bo góc mô hình — cần kiểm tra.`);

  // 9. Confidence.
  const sideScore = (k: SideKey) => {
    const r0 = sides[k];
    if (r0.source === "EDGE") return 0.9 * (edgeContinuity[k] ?? 0.5);
    if (r0.source !== "RIM" || !r0.samples) return 0;
    const ratio = clamp(r0.inliers / r0.samples, 0, 1);
    const resid = clamp(1 - (r0.rmsPx ?? 9) / (tol * 1.5), 0, 1);
    return ratio * (0.7 + 0.3 * resid);
  };
  let probe = 0;
  let darkHits = 0;
  const cx0 = (innerQ[0].x + innerQ[1].x + innerQ[2].x + innerQ[3].x) / 4;
  const cy0 = (innerQ[0].y + innerQ[1].y + innerQ[2].y + innerQ[3].y) / 4;
  for (const [si, side] of SIDES.entries()) {
    if (sides[side].source !== "RIM") continue;
    const P = innerQ[si]!;
    const Q = innerQ[(si + 1) % 4]!;
    const len = d2(P, Q);
    let nx = -(Q.y - P.y) / len;
    let ny = (Q.x - P.x) / len;
    if (nx * (cx0 - P.x) + ny * (cy0 - P.y) > 0) {
      nx = -nx;
      ny = -ny;
    }
    for (let t = 0.12; t <= 0.88; t += 0.01) {
      const x = P.x + (Q.x - P.x) * t;
      const y = P.y + (Q.y - P.y) * t;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      probe++;
      let hitDark = false;
      for (let o = 0.5; o <= Math.max(2.5, (rimPx ?? 2) * 0.8); o += 0.5) {
        const xx = Math.floor(x + nx * o);
        const yy = Math.floor(y + ny * o);
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && v[yy * W + xx]! < 110) hitDark = true;
      }
      if (hitDark) darkHits++;
    }
  }
  const rimConsistency = probe ? darkHits / probe : 0;
  // Cut surface: confidence over the measured sides only (the reconstructed side is judged by its uniqueness).
  const scored = perspective === "UNIQUE" || perspective === "KEPT" ? SIDES.filter((k) => !missing.includes(k)) : SIDES;
  const confidence = round(clamp((scored.reduce((acc, k) => acc + sideScore(k), 0) / scored.length) * (0.6 + 0.4 * rimConsistency), 0, 1), 3);

  if (reconstruction && perspective === "UNIQUE")
    notes.unshift(`Cạnh ${SIDE_LABEL[reconstruction.side]} nằm ngoài khung ảnh: dựng theo phối cảnh từ 3 cạnh đo được và tỷ lệ đã xác nhận ${round(opts.productAspect ?? 0, 3)} — mọi tiêu cự hợp lệ cho cùng kết quả trên phần nhìn thấy (lệch ≤ ${reconstruction.ambiguityPx} px).`);
  else if (reconstruction && perspective === "KEPT")
    notes.unshift(`Cạnh ${SIDE_LABEL[reconstruction.side]} nằm ngoài khung ảnh: phối cảnh có nhiều nghiệm (lệch tới ${reconstruction.ambiguityPx} px); giữ góc đã thiết lập vì khớp với hình học đo được.`);
  else if (reconstruction && perspective === "ESTIMATE")
    notes.unshift(`Cạnh ${SIDE_LABEL[reconstruction.side]} nằm ngoài khung ảnh: hình học không xác định duy nhất (phần nhìn thấy lệch tới ${reconstruction.ambiguityPx} px giữa các tiêu cự hợp lệ) — đề xuất phối cảnh tham chiếu, quản trị viên xác nhận một lần.`);
  else if (missing.length) notes.push(`Cạnh ${missing.map((s) => SIDE_LABEL[s]).join(", ")} nằm ngoài khung ảnh: giữ góc hiện tại của Template (không suy đoán) — cần kiểm tra lại.`);
  else if (cropped) notes.push("Một số góc nằm ngoài khung ảnh — cần kiểm tra lại.");
  if (rimConsistency < 0.9) notes.push(`Viền tối chỉ khớp ${Math.round(rimConsistency * 100)}% chiều dài cạnh: có thể có vật che hoặc bóng đổ.`);
  notes.push("Tỷ lệ thật của sản phẩm không suy ra từ ảnh phối cảnh: giữ tỷ lệ đã xác nhận của Template.");
  const status: DetectStatus =
    !cropped && rimSides.length === 4 && confidence >= DETECT_CONFIDENCE_OK && cornerRadius !== null
      ? "DETECTED"
      : cropped && (perspective === "UNIQUE" || perspective === "KEPT") && confidence >= DETECT_CONFIDENCE_OK && cornerRadius !== null
        ? "PARTIAL"
        : "NEEDS_REVIEW";
  const norm = (q: Quad): Quad => q.map((p) => ({ x: round(p.x / W, 5), y: round(p.y / H, 5) })) as Quad;
  const alternatives = (() => {
    if (!reconstruction || perspective !== "ESTIMATE" || reconstruction.family.length < 2) return [];
    const fam = reconstruction.family;
    const picks = [fam[0]!, fam[fam.length - 1]!].filter((q) => visibleDrift(q, innerQ, W, H) > Math.max(3, Math.min(W, H) * 0.005));
    return [innerQ, ...picks].map(norm);
  })();
  const reconOut = reconstruction && perspective ? { side: reconstruction.side, focalRange: reconstruction.focalRange, ambiguityPx: reconstruction.ambiguityPx, mode: perspective, arcRmsPx: reconstruction.arcRmsPx ?? null, alternatives } : null;
  return { res: result(status, { confidence, shape: "RECTANGLE", inner: norm(innerQ), outer: norm(outerQ), rimPx, cornerRadius, apparentAspect, cropped, reconstruction: reconOut, outline, corners: cornersRep }), traced };
  };

  let out = finish(innerPx as Quad, perspective, reconstruction);
  // 7b. Several perspectives fit the three sides: the traced rounded corners (circles of one radius in the product
  //     plane) select the focal lengths whose plane makes them circular; unique on the visible part → used.
  //     A kept configuration is only used while the measurements leave several solutions.
  if (reconstruction && (perspective === "ESTIMATE" || perspective === "KEPT") && out.res.status !== "FAILED") {
    const narrowed = narrowByCorners(reconstruction, opts.productAspect!, out.traced, W, H, Math.max(0.05, (out.res.cornerRadius ?? 0.05) * 0.9));
    const unique = !!narrowed && narrowed.ambiguityPx <= Math.max(3, Math.min(W, H) * AMBIGUITY_OK);
    if (narrowed && (unique || perspective === "ESTIMATE")) {
      notes.splice(0, notes.length, ...notesBase);
      sides[narrowed.side] = { source: "PERSPECTIVE", samples: 0, inliers: 0, rmsPx: null };
      out = finish(narrowed.quad, unique ? "UNIQUE" : "ESTIMATE", narrowed);
    }
  }
  return out.res;
}

/**
 * Template proposed from a detection: the quad is the PRINTED surface (edge inset 0 — the rim lies outside the quad and
 * is never painted), the corner radius is the measured one; product ratio, locks and lighting are kept unchanged.
 */
export function templateFromDetection(det: SurfaceDetection, base: PackTemplate): PackTemplate | null {
  if (!det.inner || det.status === "FAILED") return null;
  return {
    ...base,
    quad: det.inner.map((p) => ({ x: clamp(p.x, -2, 3), y: clamp(p.y, -2, 3) })) as PackTemplate["quad"],
    // The 4 perspective points map the artwork; the traced outline (when available) is the printed surface itself.
    surfaceMode: det.outline && det.outline.length >= 3 ? "POLYGON" : "FROM_QUAD",
    edgeInset: 0,
    cornerRadius: det.cornerRadius ?? base.cornerRadius,
    polygon: det.outline && det.outline.length >= 3 ? det.outline : [],
    detection: { version: det.version, status: det.status, confidence: det.confidence, reviewed: false },
  };
}

/** Geometry fields whose manual change means the region is no longer the detected one. */
export const DETECTION_GEOMETRY_KEYS = ["quad", "surfaceMode", "edgeInset", "cornerRadius", "polygon", "productAspect"] as const;

export type SurfaceComparison = {
  /** Intersection over union of the two surface masks (locks included). */
  iou: number;
  /** Share of the reference surface not covered by the proposal (old print that would stay). */
  missedShare: number;
  /** Share of the proposal outside the reference surface (would paint over rim / floor). */
  extraShare: number;
  /** Largest corner distance in source pixels. */
  maxCornerPx: number;
};

/** Compares a proposed surface with a reference (e.g. the last saved, person-accepted template) on a w × h grid. */
export function compareSurfaces(reference: PackTemplate, proposal: PackTemplate, w: number, h: number, sourceW: number, sourceH: number): SurfaceComparison {
  const a = surfaceCoverage(reference, w, h).alpha;
  const b = surfaceCoverage(proposal, w, h).alpha;
  let inter = 0;
  let uni = 0;
  let ref = 0;
  let prop = 0;
  for (let i = 0; i < a.length; i++) {
    const x = Math.min(a[i]!, b[i]!);
    inter += x;
    uni += Math.max(a[i]!, b[i]!);
    ref += a[i]!;
    prop += b[i]!;
  }
  const maxCornerPx = Math.max(...reference.quad.map((p, i) => Math.hypot((p.x - proposal.quad[i]!.x) * sourceW, (p.y - proposal.quad[i]!.y) * sourceH)));
  return {
    iou: uni ? round(inter / uni, 4) : 0,
    missedShare: ref ? round((ref - inter) / ref, 4) : 0,
    extraShare: prop ? round((prop - inter) / prop, 4) : 0,
    maxCornerPx: round(maxCornerPx, 1),
  };
}
