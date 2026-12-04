/**
 * Smart Artwork Extractor V2.0 (Phase 05.3) — round / oval product geometry. Pure TypeScript, client-safe (the browser
 * preview and the server output use the same code). No AI, no dependency.
 *
 * Root cause fixed here: the previous round pipeline used an AXIS-ALIGNED bounding box and, for "circle correction",
 * resized that box to a square. A rug photographed at an angle is a ROTATED ellipse whose centre is not the design centre
 * under perspective, so the box stretch sheared characters / text and left concentric rings off-centre while the circular
 * alpha mask made the outside look right.
 *
 * Now:
 *  - the product boundary is a fitted, rotated ellipse (moments of the product mask, or a robust least-squares conic fit
 *    of boundary points), editable by the user (centre, both axes, angle, boundary points);
 *  - CROP_ONLY keeps the pixels (no warp); AFFINE maps the ellipse to a circle along ITS axes (translate, align, scale,
 *    no net rotation) — an approximation; PERSPECTIVE removes the projective part first, but ONLY from a reliable
 *    constraint: a second ring that is concentric in the real design. One ellipse alone cannot determine a homography,
 *    so without that constraint PERSPECTIVE falls back to AFFINE and says so;
 *  - the same transform is applied to every pixel and to the product mask (the mask is the exact image of the fitted
 *    boundary, never a circle drawn over an uncorrected image).
 */

/** Normalized ellipse: centre in 0–1 of width / height; radii in units of the image WIDTH; angle in radians (rx axis). */
export type Ellipse = { cx: number; cy: number; rx: number; ry: number; angle: number };
/** Pixel ellipse: a = semi-axis along `angle`, b = the perpendicular semi-axis. */
export type EllipsePx = { cx: number; cy: number; a: number; b: number; angle: number };
export type P2 = { x: number; y: number };
/** 3×3 matrix, row-major. */
export type M3 = number[];

export const ROUND_MODES = ["CROP_ONLY", "AFFINE", "PERSPECTIVE"] as const;
export type RoundMode = (typeof ROUND_MODES)[number];
export const ROUND_MODE_LABEL: Record<RoundMode, string> = {
  CROP_ONLY: "Chỉ tách nền (giữ nguyên pixel)",
  AFFINE: "Hiệu chỉnh affine xấp xỉ (ảnh hơi nghiêng)",
  PERSPECTIVE: "Hiệu chỉnh phối cảnh (cần vòng đồng tâm)",
};
export const ROUND_MODE_CODE: Record<RoundMode, string> = { CROP_ONLY: "ROUND_CROP_ONLY", AFFINE: "ROUND_AFFINE_APPROXIMATION", PERSPECTIVE: "ROUND_PERSPECTIVE_RECTIFICATION" };

export const toPx = (e: Ellipse, W: number, H: number): EllipsePx => ({ cx: e.cx * W, cy: e.cy * H, a: e.rx * W, b: e.ry * W, angle: e.angle });
export const fromPx = (e: EllipsePx, W: number, H: number): Ellipse => ({ cx: e.cx / W, cy: e.cy / H, rx: e.a / W, ry: e.b / W, angle: normAngle(e.angle) });
export const normAngle = (t: number) => {
  let a = t % Math.PI;
  if (a > Math.PI / 2) a -= Math.PI;
  if (a <= -Math.PI / 2) a += Math.PI;
  return a;
};
/** Minor / major axis ratio (1 = circle). */
export const axisRatio = (e: { a: number; b: number }) => Math.min(e.a, e.b) / Math.max(e.a, e.b);

// ---------------------------------------------------------------------------------------------------------------------
// 3×3 matrices
export const I3: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function mul(A: M3, B: M3): M3 {
  const r = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j]! += A[i * 3 + k]! * B[k * 3 + j]!;
  return r;
}
export const mulAll = (...ms: M3[]) => ms.reduce((acc, m) => mul(acc, m), I3);
export function det(A: M3) {
  return A[0]! * (A[4]! * A[8]! - A[5]! * A[7]!) - A[1]! * (A[3]! * A[8]! - A[5]! * A[6]!) + A[2]! * (A[3]! * A[7]! - A[4]! * A[6]!);
}
export function inv(A: M3): M3 {
  const d = det(A);
  if (!Number.isFinite(d) || Math.abs(d) < 1e-300) throw new Error("Ma trận suy biến.");
  const [a, b, c, e, f, g, h, i, j] = A as [number, number, number, number, number, number, number, number, number];
  return [(f * j - g * i) / d, (c * i - b * j) / d, (b * g - c * f) / d, (g * h - e * j) / d, (a * j - c * h) / d, (c * e - a * g) / d, (e * i - f * h) / d, (b * h - a * i) / d, (a * f - b * e) / d];
}
export const transpose = (A: M3): M3 => [A[0]!, A[3]!, A[6]!, A[1]!, A[4]!, A[7]!, A[2]!, A[5]!, A[8]!];
export function apply(M: M3, p: P2): P2 {
  const w = M[6]! * p.x + M[7]! * p.y + M[8]!;
  return { x: (M[0]! * p.x + M[1]! * p.y + M[2]!) / w, y: (M[3]! * p.x + M[4]! * p.y + M[5]!) / w };
}
export const translate = (x: number, y: number): M3 => [1, 0, x, 0, 1, y, 0, 0, 1];
export const rotate = (t: number): M3 => [Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t), 0, 0, 0, 1];
export const scale = (sx: number, sy = sx): M3 => [sx, 0, 0, 0, sy, 0, 0, 0, 1];

// ---------------------------------------------------------------------------------------------------------------------
// Conics
/** Symmetric conic matrix C (points inside: pᵀCp < 0). */
export function conicOf(e: EllipsePx): M3 {
  const c = Math.cos(e.angle);
  const s = Math.sin(e.angle);
  const A = (c * c) / (e.a * e.a) + (s * s) / (e.b * e.b);
  const B = 2 * c * s * (1 / (e.a * e.a) - 1 / (e.b * e.b));
  const C = (s * s) / (e.a * e.a) + (c * c) / (e.b * e.b);
  const D = -2 * A * e.cx - B * e.cy;
  const E = -B * e.cx - 2 * C * e.cy;
  const F = A * e.cx * e.cx + B * e.cx * e.cy + C * e.cy * e.cy - 1;
  return [A, B / 2, D / 2, B / 2, C, E / 2, D / 2, E / 2, F];
}

/** Ellipse parameters of a conic matrix (null when the conic is not a real ellipse). */
export function ellipseOfConic(M: M3): EllipsePx | null {
  const A = M[0]!;
  const B = 2 * M[1]!;
  const C = M[4]!;
  const D = 2 * M[2]!;
  const E = 2 * M[5]!;
  const F = M[8]!;
  const disc = B * B - 4 * A * C;
  if (!(disc < 0)) return null;
  const cx = (2 * C * D - B * E) / disc;
  const cy = (2 * A * E - B * D) / disc;
  const F0 = (D * cx + E * cy) / 2 + F;
  const m = (A + C) / 2;
  const r = Math.hypot((A - C) / 2, B / 2);
  const l1 = m - r; // smaller eigenvalue → major axis
  const l2 = m + r;
  const sgn = Math.sign(l1);
  if (sgn === 0 || Math.sign(l2) !== sgn || Math.sign(F0) !== -sgn) return null;
  const a = Math.sqrt(-F0 / l1);
  const b = Math.sqrt(-F0 / l2);
  // Eigenvector of λ = l1 for [[A, B/2], [B/2, C]].
  let angle: number;
  if (Math.abs(B) < 1e-15 * (Math.abs(A) + Math.abs(C))) angle = A <= C ? 0 : Math.PI / 2;
  else angle = Math.atan2(l1 - A, B / 2);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return { cx, cy, a, b, angle: normAngle(angle) };
}

/** Conic transformed by a point homography T (x' = T x): C' = T⁻ᵀ C T⁻¹. */
export const mapConic = (C: M3, T: M3): M3 => {
  const Ti = inv(T);
  return mul(mul(transpose(Ti), C), Ti);
};

// ---------------------------------------------------------------------------------------------------------------------
// Fitting
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (Math.abs(M[p]![c]!) < 1e-14) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

/** Algebraic least-squares conic fit (x² + Bxy + Cy² + Dx + Ey + F = 0) in a normalized frame. */
function conicLsq(points: P2[]): M3 | null {
  if (points.length < 5) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const my = points.reduce((s, p) => s + p.y, 0) / points.length;
  const sc = Math.sqrt(points.reduce((s, p) => s + (p.x - mx) ** 2 + (p.y - my) ** 2, 0) / points.length) || 1;
  const N = Array.from({ length: 5 }, () => new Array<number>(5).fill(0));
  const r = new Array<number>(5).fill(0);
  for (const p of points) {
    const x = (p.x - mx) / sc;
    const y = (p.y - my) / sc;
    const row = [x * y, y * y, x, y, 1];
    for (let i = 0; i < 5; i++) {
      r[i]! += row[i]! * -(x * x);
      for (let j = 0; j < 5; j++) N[i]![j]! += row[i]! * row[j]!;
    }
  }
  const s = solve(N, r);
  if (!s) return null;
  const [B, C, D, E, F] = s as [number, number, number, number, number];
  const Cn: M3 = [1, B / 2, D / 2, B / 2, C, E / 2, D / 2, E / 2, F];
  // Back to pixel coordinates: x_n = T x_px.
  const T: M3 = [1 / sc, 0, -mx / sc, 0, 1 / sc, -my / sc, 0, 0, 1];
  return mul(mul(transpose(T), Cn), T);
}

/** Approximate geometric distance of a point to an ellipse (radial, in pixels). */
export function ellipseDistance(e: EllipsePx, p: P2): number {
  const c = Math.cos(-e.angle);
  const s = Math.sin(-e.angle);
  const dx = p.x - e.cx;
  const dy = p.y - e.cy;
  const u = dx * c - dy * s;
  const v = dx * s + dy * c;
  const k = Math.hypot(u / e.a, v / e.b);
  return k === 0 ? Math.min(e.a, e.b) : Math.abs(1 - 1 / k) * Math.hypot(u, v);
}

/**
 * Robust ellipse fit of boundary points: least-squares conic, then refit without the worst 15 % (noisy edges, shadows,
 * a hand or a banner touching the rug). Returns the fit and its RMS residual in pixels.
 */
export function fitEllipsePoints(points: P2[]): { ellipse: EllipsePx; rms: number } | null {
  let pts = points;
  let best: EllipsePx | null = null;
  for (let pass = 0; pass < 2; pass++) {
    const C = conicLsq(pts);
    const e = C ? ellipseOfConic(C) : null;
    if (!e) return best ? { ellipse: best, rms: rmsOf(best, points) } : null;
    best = e;
    if (pass === 0 && pts.length >= 12) {
      const d = pts.map((p) => ellipseDistance(e, p));
      const cut = [...d].sort((a, b) => a - b)[Math.floor(d.length * 0.85)]!;
      pts = pts.filter((_, i) => d[i]! <= cut);
    }
  }
  return best ? { ellipse: best, rms: rmsOf(best, points) } : null;
}
const rmsOf = (e: EllipsePx, pts: P2[]) => Math.sqrt(pts.reduce((s, p) => s + ellipseDistance(e, p) ** 2, 0) / Math.max(1, pts.length));

/** Ellipse with the same second moments as a filled region (rotated; exact for a filled ellipse). */
export function fitEllipseMoments(cells: { x: number; y: number }[]): EllipsePx | null {
  const n = cells.length;
  if (n < 10) return null;
  let mx = 0;
  let my = 0;
  for (const c of cells) {
    mx += c.x;
    my += c.y;
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const c of cells) {
    sxx += (c.x - mx) ** 2;
    syy += (c.y - my) ** 2;
    sxy += (c.x - mx) * (c.y - my);
  }
  sxx = sxx / n + 1 / 12; // pixel area correction
  syy = syy / n + 1 / 12;
  sxy /= n;
  const m = (sxx + syy) / 2;
  const r = Math.hypot((sxx - syy) / 2, sxy);
  const l1 = m + r;
  const l2 = Math.max(1e-9, m - r);
  const angle = Math.abs(sxy) < 1e-12 ? (sxx >= syy ? 0 : Math.PI / 2) : Math.atan2(l1 - sxx, sxy);
  return { cx: mx, cy: my, a: 2 * Math.sqrt(l1), b: 2 * Math.sqrt(l2), angle: normAngle(angle) };
}

/** 1 − IoU between a binary mask (callback over the w × h grid) and an ellipse. */
export function ellipseMaskResidual(e: EllipsePx, w: number, h: number, inMask: (x: number, y: number) => boolean): number {
  let inter = 0;
  let union = 0;
  const C = conicOf(e);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const v = C[0]! * px * px + 2 * C[1]! * px * py + C[4]! * py * py + 2 * C[2]! * px + 2 * C[5]! * py + C[8]!;
      const inE = v <= 0;
      const inM = inMask(x, y);
      if (inE && inM) inter++;
      if (inE || inM) union++;
    }
  }
  return union ? 1 - inter / union : 1;
}

// ---------------------------------------------------------------------------------------------------------------------
// Perspective constraint: two rings that are concentric in the real design.
function cubicRoots(a: number, b: number, c: number, d: number): number[] {
  // a x³ + b x² + c x + d = 0 (real roots only).
  if (Math.abs(a) < 1e-300) return [];
  const B = b / a;
  const C = c / a;
  const D = d / a;
  const p = C - (B * B) / 3;
  const q = (2 * B * B * B) / 27 - (B * C) / 3 + D;
  const off = -B / 3;
  const disc = (q * q) / 4 + (p * p * p) / 27;
  const tiny = 1e-12 * Math.max(1, Math.abs(q * q) / 4, Math.abs((p * p * p) / 27));
  if (disc > tiny) {
    const s = Math.sqrt(disc);
    return [Math.cbrt(-q / 2 + s) + Math.cbrt(-q / 2 - s) + off];
  }
  if (p >= 0) {
    // disc ≈ 0 and p ≈ 0: triple root.
    const r = Math.cbrt(-q / 2);
    return [2 * r + off, -r + off, -r + off];
  }
  const m = 2 * Math.sqrt(-p / 3);
  const th = Math.acos(Math.max(-1, Math.min(1, ((3 * q) / (p * m)) ))) / 3;
  return [0, 1, 2].map((k) => m * Math.cos(th - (2 * Math.PI * k) / 3) + off);
}

/** Null-space vector of a (rank-2) 3×3 matrix: the largest cross product of two of its rows. */
function nullVector(M: M3): number[] {
  const r = [M.slice(0, 3), M.slice(3, 6), M.slice(6, 9)];
  const cross = (u: number[], v: number[]) => [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  const cands = [cross(r[0]!, r[1]!), cross(r[0]!, r[2]!), cross(r[1]!, r[2]!)];
  return cands.reduce((best, v) => (Math.hypot(...v) > Math.hypot(...best) ? v : best), cands[0]!);
}

/** Max relative gap of the double eigenvalue for two rings to count as concentric (above → no homography). */
export const CONCENTRIC_RESIDUAL_MAX = 0.08;

export type Rectification = { H: M3; center: P2; residual: number } | { H: null; reason: string; residual: number | null };

/**
 * Projective rectification from two imaged concentric circles. For world circles C1, C2 with a common centre,
 * M = C1⁻¹C2 has a double eigenvalue and a single one; the single eigenvector is the imaged centre x₀ and the polar
 * l∞ = C1·x₀ is the imaged line at infinity. Mapping l∞ back to infinity leaves only an affine distortion.
 * `residual` = relative gap of the double eigenvalue: real concentric rings give ≈ 0 (independent consistency check).
 */
export function concentricRectification(outer: EllipsePx, inner: EllipsePx, frameScale: number): Rectification {
  const N = scale(1 / frameScale);
  const n = (e: EllipsePx): EllipsePx => ({ cx: e.cx / frameScale, cy: e.cy / frameScale, a: e.a / frameScale, b: e.b / frameScale, angle: e.angle });
  const C1 = conicOf(n(outer));
  const C2 = conicOf(n(inner));
  let M: M3;
  try {
    M = mul(inv(C1), C2);
  } catch {
    return { H: null, reason: "Không tính được ràng buộc từ hai vòng.", residual: null };
  }
  // det(M − λI) = −λ³ + tr λ² − m λ + det
  const tr = M[0]! + M[4]! + M[8]!;
  const minors = M[0]! * M[4]! - M[1]! * M[3]! + (M[0]! * M[8]! - M[2]! * M[6]!) + (M[4]! * M[8]! - M[5]! * M[7]!);
  const dM = det(M);
  const roots = cubicRoots(-1, tr, -minors, dM);
  let lam: number;
  let residual: number;
  if (roots.length === 1) {
    // Noise can split the double eigenvalue into a close complex pair: the isolated eigenvalue stays real.
    lam = roots[0]!;
    const re = (tr - lam) / 2;
    const im = Math.sqrt(Math.max(0, dM / lam - re * re));
    residual = (2 * im) / Math.max(1e-12, Math.abs(re));
  } else {
    // The single eigenvalue is the most isolated root; the other two should coincide.
    let k = 0;
    let iso = -1;
    for (let i = 0; i < 3; i++) {
      const d = Math.min(...[0, 1, 2].filter((j) => j !== i).map((j) => Math.abs(roots[i]! - roots[j]!)));
      if (d > iso) {
        iso = d;
        k = i;
      }
    }
    const pair = [0, 1, 2].filter((j) => j !== k).map((j) => roots[j]!);
    residual = Math.abs(pair[0]! - pair[1]!) / Math.max(1e-12, Math.abs(pair[0]! + pair[1]!) / 2);
    lam = roots[k]!;
  }
  if (!Number.isFinite(lam) || residual > CONCENTRIC_RESIDUAL_MAX) return { H: null, reason: "Hai vòng không tương thích với hai đường tròn đồng tâm.", residual: Number.isFinite(residual) ? residual : null };
  const x0 = nullVector([M[0]! - lam, M[1]!, M[2]!, M[3]!, M[4]! - lam, M[5]!, M[6]!, M[7]!, M[8]! - lam]);
  if (Math.abs(x0[2]!) < 1e-12) return { H: null, reason: "Tâm ảnh của hai vòng nằm ở vô cực.", residual };
  const c0 = { x: x0[0]! / x0[2]!, y: x0[1]! / x0[2]! };
  // l∞ = C1 · x0
  const l = [C1[0]! * c0.x + C1[1]! * c0.y + C1[2]!, C1[3]! * c0.x + C1[4]! * c0.y + C1[5]!, C1[6]! * c0.x + C1[7]! * c0.y + C1[8]!];
  if (Math.abs(l[2]!) < 1e-15) return { H: null, reason: "Đường chân trời suy biến.", residual };
  const ln = l.map((v) => v / l[2]!);
  // The vanishing line must not cross the rug (all product points on the same side: 1 + l·p > 0).
  const bound = n(outer);
  const ws = Array.from({ length: 48 }, (_, t) => {
    const q = ellipsePoint(bound, (t / 48) * Math.PI * 2);
    return ln[0]! * q.x + ln[1]! * q.y + 1;
  });
  const wMin = Math.min(...ws.map(Math.abs));
  const wMax = Math.max(...ws.map(Math.abs));
  if (!(Math.min(...ws) * Math.max(...ws) > 0) || wMin / wMax < 0.05) return { H: null, reason: "Đường chân trời cắt qua hoặc quá gần sản phẩm: hai vòng không nhất quán.", residual };
  const insideOuter = (() => {
    const C = conicOf(outer);
    const p = { x: c0.x * frameScale, y: c0.y * frameScale };
    return C[0]! * p.x * p.x + 2 * C[1]! * p.x * p.y + C[4]! * p.y * p.y + 2 * C[2]! * p.x + 2 * C[5]! * p.y + C[8]! < 0;
  })();
  if (!insideOuter) return { H: null, reason: "Tâm suy ra nằm ngoài biên sản phẩm.", residual };
  const Hn: M3 = [1, 0, 0, 0, 1, 0, ln[0]!, ln[1]!, 1];
  // Back to pixels: H_px = N⁻¹ · Hn · N
  const H = mulAll(inv(N), Hn, N);
  return { H, center: { x: c0.x * frameScale, y: c0.y * frameScale }, residual };
}

// ---------------------------------------------------------------------------------------------------------------------
// Plans
export type EllipseRegionParams = {
  shape: "ROUND" | "OVAL";
  mode: RoundMode;
  outer: Ellipse;
  inner: Ellipse | null;
  /** Extra output rotation chosen by the user (degrees). */
  rotation: number;
  /** Mask inset as a fraction of the radius (trims a soft / shadowed edge). */
  inset: number;
};

export type EllipsePlan = {
  /** Source pixel → output pixel (projective in PERSPECTIVE mode, affine otherwise). */
  forward: M3;
  outW: number;
  outH: number;
  /** Output-space product boundary (the exact image of the fitted boundary, inset applied). */
  maskEllipse: EllipsePx;
  modeUsed: RoundMode;
  fallbackReason: string | null;
  /** Source-space boundary and its minor / major ratio (1 = photographed frontally). */
  source: EllipsePx;
  /** Inner ring mapped into the output (null without one). */
  innerOut: EllipsePx | null;
  /** Concentric consistency (PERSPECTIVE only). */
  concentricResidual: number | null;
  /** Determinant sign of the local Jacobian at the centre (> 0: no mirroring). */
  orientationDet: number;
};

/** Local Jacobian of a projective map at p (finite differences). */
function jacobian(T: M3, p: P2): [number, number, number, number] {
  const h = 0.5;
  const px = apply(T, { x: p.x + h, y: p.y });
  const mx = apply(T, { x: p.x - h, y: p.y });
  const py = apply(T, { x: p.x, y: p.y + h });
  const my = apply(T, { x: p.x, y: p.y - h });
  return [(px.x - mx.x) / (2 * h), (py.x - my.x) / (2 * h), (px.y - mx.y) / (2 * h), (py.y - my.y) / (2 * h)];
}

/**
 * Transform plan for an ELLIPSE_RECTIFY region on a W × H source. Output size never exceeds `maxSide`, and the
 * corrected radius is the geometric mean of the photographed semi-axes (no artificial upscaling).
 */
export function planEllipse(p: EllipseRegionParams, W: number, H: number, maxSide: number): EllipsePlan {
  const E = toPx(p.outer, W, H);
  const rot = (p.rotation * Math.PI) / 180;
  const inset = Math.max(0, Math.min(0.2, p.inset));
  const innerPx = p.inner ? toPx(p.inner, W, H) : null;
  const mapInner = (F: M3) => (innerPx ? ellipseOfConic(mapConic(conicOf(innerPx), F)) : null);

  if (p.shape === "OVAL" || p.mode === "CROP_ONLY") {
    // No geometric change: crop around the (rotated) boundary; optional user rotation; round products get a square canvas.
    const ang = E.angle + rot;
    const hx = Math.hypot(E.a * Math.cos(ang), E.b * Math.sin(ang));
    const hy = Math.hypot(E.a * Math.sin(ang), E.b * Math.cos(ang));
    let w = 2 * hx + 2;
    let h = 2 * hy + 2;
    if (p.shape === "ROUND") w = h = Math.max(w, h);
    const s = Math.min(1, maxSide / Math.max(w, h));
    const outW = Math.max(1, Math.round(w * s));
    const outH = Math.max(1, Math.round(h * s));
    const forward = mulAll(translate(outW / 2, outH / 2), scale(s), rotate(rot), translate(-E.cx, -E.cy));
    return {
      forward,
      outW,
      outH,
      maskEllipse: { cx: outW / 2, cy: outH / 2, a: E.a * s * (1 - inset), b: E.b * s * (1 - inset), angle: ang },
      modeUsed: "CROP_ONLY",
      fallbackReason: null,
      source: E,
      innerOut: mapInner(forward),
      concentricResidual: null,
      orientationDet: s * s,
    };
  }

  // Projective part (PERSPECTIVE with a usable concentric constraint), identity otherwise.
  let Hp: M3 = I3;
  let modeUsed: RoundMode = "AFFINE";
  let fallbackReason: string | null = null;
  let concentricResidual: number | null = null;
  let centre: P2 = { x: E.cx, y: E.cy };
  if (p.mode === "PERSPECTIVE") {
    if (!innerPx) fallbackReason = "Chưa có vòng họa tiết đồng tâm: một ellipse đơn lẻ không đủ để hiệu chỉnh phối cảnh. Đã dùng affine xấp xỉ.";
    else {
      const r = concentricRectification(E, innerPx, Math.max(W, H));
      concentricResidual = r.residual;
      if (r.H) {
        Hp = r.H;
        centre = r.center;
        modeUsed = "PERSPECTIVE";
      } else fallbackReason = `${r.reason} Đã dùng affine xấp xỉ.`;
    }
  }
  const Ep = modeUsed === "PERSPECTIVE" ? ellipseOfConic(mapConic(conicOf(E), Hp)) : E;
  if (!Ep) {
    // Numerically unusable projective part: fall back.
    return planEllipse({ ...p, mode: "AFFINE" }, W, H, maxSide);
  }
  const R0 = Math.sqrt(E.a * E.b);
  const s = Math.min(1, (maxSide / 2 - 1) / R0);
  const R = R0 * s;
  const side = Math.max(1, Math.round(2 * R + 2));
  // Ellipse (after Hp) → circle of radius R along the ellipse axes, centred on the canvas.
  const A = mulAll(translate(side / 2, side / 2), rotate(Ep.angle), scale(R / Ep.a, R / Ep.b), rotate(-Ep.angle), translate(-Ep.cx, -Ep.cy));
  let forward = mul(A, Hp);
  // Preserve orientation: remove the local rotation at the design centre (polar decomposition of the Jacobian).
  const J = jacobian(forward, centre);
  const phi = Math.atan2(J[2] - J[1], J[0] + J[3]);
  forward = mulAll(translate(side / 2, side / 2), rotate(rot - phi), translate(-side / 2, -side / 2), forward);
  const Jf = jacobian(forward, centre);
  return {
    forward,
    outW: side,
    outH: side,
    maskEllipse: { cx: side / 2, cy: side / 2, a: R * (1 - inset), b: R * (1 - inset), angle: 0 },
    modeUsed,
    fallbackReason,
    source: E,
    innerOut: mapInner(forward),
    concentricResidual,
    orientationDet: Jf[0] * Jf[3] - Jf[1] * Jf[2],
  };
}

/** Default ellipse region from a normalized bounding rectangle (also used to migrate a legacy ELLIPSE_MASK region). */
export function ellipseFromRect(r: { x: number; y: number; w: number; h: number }, imageAspect: number): Ellipse {
  // rx / ry are in units of the image width: a height fraction h corresponds to h / aspect widths.
  return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, rx: r.w / 2, ry: r.h / 2 / imageAspect, angle: 0 };
}

/** Point on the ellipse boundary at parameter t (pixels). */
export function ellipsePoint(e: EllipsePx, t: number): P2 {
  const u = e.a * Math.cos(t);
  const v = e.b * Math.sin(t);
  return { x: e.cx + u * Math.cos(e.angle) - v * Math.sin(e.angle), y: e.cy + u * Math.sin(e.angle) + v * Math.cos(e.angle) };
}
