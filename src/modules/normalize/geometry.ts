/**
 * Deterministic product-region geometry (pure TypeScript, no dependencies; runs in the browser for previews and on the
 * server for the full-resolution output, so both give the same result).
 *
 * Only resamples existing pixels: perspective rectification (4-point homography, bilinear sampling), rectangular crop,
 * ellipse / polygon masks with anti-aliased edges. Pixels outside the product become transparent. Nothing is drawn,
 * recoloured, inpainted or reconstructed; occluded parts stay as photographed.
 */
import { z } from "zod";
import { ROUND_MODES, apply as applyM, ellipseFromRect, inv as invM, planEllipse, type EllipsePlan } from "./ellipse";

export type Pt = { x: number; y: number };
export type Raster = { data: Uint8ClampedArray; width: number; height: number };

const unit = z.number().min(0).max(1);
const pt = z.object({ x: unit, y: unit });
/** Fitted ellipse (centre 0–1 of width / height; radii in image WIDTHS; angle in radians). */
const ellipseSchema = z.object({ cx: unit, cy: unit, rx: z.number().gt(0).max(2), ry: z.number().gt(0).max(2), angle: z.number().min(-7).max(7) });
const rect = z
  .object({ x: unit, y: unit, w: z.number().gt(0).max(1), h: z.number().gt(0).max(1) })
  .refine((r) => r.x + r.w <= 1.0001 && r.y + r.h <= 1.0001, "Vùng chọn vượt ra ngoài ảnh.");

/** Regions use normalized coordinates (0–1 of the image width / height), independent of the preview size. */
export const regionSchema = z
  .discriminatedUnion("method", [
    z.object({ method: z.literal("PERSPECTIVE_QUAD"), corners: z.array(pt).length(4), outputAspect: z.number().min(0.1).max(10) }),
    z.object({ method: z.literal("RECT_CROP"), rect }),
    z.object({ method: z.literal("ELLIPSE_MASK"), rect, fitCircle: z.boolean() }),
    z.object({ method: z.literal("POLYGON_MASK"), points: z.array(pt).min(3).max(64) }),
    z.object({ method: z.literal("FLAT_COPY") }),
    // V2.0 round / oval extractor (rotated ellipse; CROP_ONLY / AFFINE / PERSPECTIVE).
    z.object({
      method: z.literal("ELLIPSE_RECTIFY"),
      shape: z.enum(["ROUND", "OVAL"]),
      mode: z.enum(ROUND_MODES),
      outer: ellipseSchema,
      inner: ellipseSchema.nullable(),
      rotation: z.number().min(-360).max(360),
      inset: z.number().min(0).max(0.2),
    }),
  ])
  .superRefine((r, ctx) => {
    const problem = geometryProblem(r as Region);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });
export type Region = z.infer<typeof regionSchema>;
export type RegionMethod = Region["method"];

/** Minimum product area (normalized units, i.e. 0.25 % of the image) and minimum edge (1 % of the side). */
export const MIN_REGION_AREA = 0.0025;
const MIN_EDGE = 0.01;

/** Signed area (shoelace) of a polygon in normalized coordinates. */
export function polygonArea(p: Pt[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i]!;
    const r = p[(i + 1) % p.length]!;
    a += q.x * r.y - r.x * q.y;
  }
  return a / 2;
}

const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True when no two non-adjacent edges of the polygon intersect (in the given point order). */
export function isSimplePolygon(p: Pt[]): boolean {
  const n = p.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(p[i]!, p[(i + 1) % n]!, p[j]!, p[(j + 1) % n]!)) return false;
    }
  }
  return true;
}

/** Convex, non-degenerate quadrilateral (after ordering the corners clockwise). */
export function isConvexQuad(q: [Pt, Pt, Pt, Pt]): boolean {
  const signs = q.map((_, i) => Math.sign(cross(q[i]!, q[(i + 1) % 4]!, q[(i + 2) % 4]!)));
  return signs.every((s) => s !== 0 && s === signs[0]);
}

/**
 * Geometry validation (Vietnamese message, or null when valid): convex non-degenerate 4-corner quads, simple
 * (non self-intersecting) polygons, and regions large enough to contain a product. Rejected selections never render.
 */
export function geometryProblem(r: Region): string | null {
  switch (r.method) {
    case "PERSPECTIVE_QUAD": {
      if (r.corners.length !== 4) return null; // reported by the base schema
      const q = orderCorners(r.corners);
      const edges = q.map((p, i) => dist(p, q[(i + 1) % 4]!));
      if (Math.min(...edges) < MIN_EDGE) return "Hai góc quá gần nhau: 4 góc phải là 4 điểm khác nhau.";
      if (Math.abs(polygonArea(q)) < MIN_REGION_AREA) return "Tứ giác quá nhỏ hoặc suy biến (các góc gần thẳng hàng).";
      if (!isConvexQuad(q)) return "Tứ giác không lồi: một góc nằm bên trong. Hãy đặt 4 góc đúng vào 4 góc thảm.";
      return null;
    }
    case "RECT_CROP":
    case "ELLIPSE_MASK":
      return r.rect.w * r.rect.h < MIN_REGION_AREA ? "Vùng chọn quá nhỏ." : null;
    case "POLYGON_MASK":
      if (r.points.length < 3) return null;
      if (!isSimplePolygon(r.points)) return "Đa giác tự cắt nhau: hãy sắp lại các điểm theo đường viền sản phẩm.";
      return Math.abs(polygonArea(r.points)) < MIN_REGION_AREA ? "Đa giác quá nhỏ hoặc suy biến." : null;
    case "FLAT_COPY":
      return null;
    case "ELLIPSE_RECTIFY": {
      if (Math.min(r.outer.rx, r.outer.ry) < 0.02) return "Ellipse quá nhỏ: hãy kéo biên khớp với mép thảm.";
      if (r.inner) {
        const d = Math.hypot(r.inner.cx - r.outer.cx, r.inner.cy - r.outer.cy);
        if (Math.max(r.inner.rx, r.inner.ry) >= Math.max(r.outer.rx, r.outer.ry) * 0.98 || d > Math.min(r.outer.rx, r.outer.ry))
          return "Vòng họa tiết bên trong phải nằm trong biên thảm.";
      }
      return null;
    }
  }
}

export const METHOD_LABEL: Record<RegionMethod, string> = {
  PERSPECTIVE_QUAD: "Làm phẳng 4 góc (thảm chữ nhật chụp nghiêng)",
  RECT_CROP: "Cắt hình chữ nhật",
  ELLIPSE_MASK: "Tách vùng tròn / ellipse",
  POLYGON_MASK: "Tách theo đa giác (hình đặc biệt)",
  FLAT_COPY: "Ảnh đã phẳng, giữ nguyên",
  ELLIPSE_RECTIFY: "Tách thảm tròn / oval (ellipse xoay)",
};

/** Reference image variants (V1.2). AI_RECONSTRUCTED is never produced automatically (approximate, optional). */
export const VARIANT_LABEL: Record<string, string> = {
  ORIGINAL: "Ảnh gốc",
  ORIGINAL_FLAT: "Artwork gốc (phẳng)",
  CROP_ONLY: "Cắt vùng sản phẩm",
  PERSPECTIVE_CORRECTED: "Làm phẳng phối cảnh",
  MASK_EXTRACTED: "Tách nền theo hình sản phẩm",
  MANUAL_UPLOAD: "Ảnh phẳng tải thủ công",
  AI_RECONSTRUCTED: "Phục dựng AI (xấp xỉ)",
};

/** Label of a stored method (includes MANUAL_UPLOAD, which is not an editable region method). */
export const methodLabel = (method: string) => (METHOD_LABEL as Record<string, string>)[method] ?? VARIANT_LABEL[method] ?? method;

export const MAX_OUTPUT_SIDE = 4096;

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Orders 4 points as top-left, top-right, bottom-right, bottom-left (clockwise from the point nearest the origin). */
export function orderCorners(points: Pt[]): [Pt, Pt, Pt, Pt] {
  if (points.length !== 4) throw new Error("Cần đúng 4 góc.");
  const c = { x: points.reduce((s, p) => s + p.x, 0) / 4, y: points.reduce((s, p) => s + p.y, 0) / 4 };
  const sorted = [...points].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  const start = sorted.reduce((best, p, i) => (p.x + p.y < sorted[best]!.x + sorted[best]!.y ? i : best), 0);
  const o = [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]!);
  return [o[0]!, o[1]!, o[2]!, o[3]!];
}

/** Width / height estimate from the quad's edge lengths (in pixels). Perspective makes it approximate: user confirms. */
export function estimateQuadAspect(quadPx: [Pt, Pt, Pt, Pt]): number {
  const [tl, tr, br, bl] = quadPx;
  const w = (dist(tl, tr) + dist(bl, br)) / 2;
  const h = (dist(tl, bl) + dist(tr, br)) / 2;
  return h > 0 ? w / h : 1;
}

/** Solves the 3×3 homography H (h33 = 1) with H·from[i] ≅ to[i] for 4 point pairs (Gaussian elimination). */
export function homography(from: Pt[], to: Pt[]): number[] {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]!;
    const { x: u, y: v } = to[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let col = 0; col < 8; col++) {
    let piv = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
    if (Math.abs(A[piv]![col]!) < 1e-12) throw new Error("Bốn góc không hợp lệ (thẳng hàng hoặc trùng nhau).");
    [A[col], A[piv]] = [A[piv]!, A[col]!];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = A[r]![col]! / A[col]![col]!;
      for (let k = col; k < 9; k++) A[r]![k]! -= f * A[col]![k]!;
    }
  }
  return [...A.map((row, i) => row[8]! / row[i]!), 1];
}

export function applyHomography(H: number[], p: Pt): Pt {
  const w = H[6]! * p.x + H[7]! * p.y + H[8]!;
  return { x: (H[0]! * p.x + H[1]! * p.y + H[2]!) / w, y: (H[3]! * p.x + H[4]! * p.y + H[5]!) / w };
}

/** Bilinear sample at a continuous pixel position (pixel centres at +0.5); outside the image → transparent. */
function sample(img: Raster, x: number, y: number, out: Uint8ClampedArray, o: number) {
  const fx = x - 0.5;
  const fy = y - 0.5;
  if (fx < -0.5 || fy < -0.5 || fx > img.width - 0.5 || fy > img.height - 0.5) {
    out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
    return;
  }
  const x0 = Math.max(0, Math.min(img.width - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(img.height - 1, Math.floor(fy)));
  const x1 = Math.min(img.width - 1, x0 + 1);
  const y1 = Math.min(img.height - 1, y0 + 1);
  const ax = Math.max(0, Math.min(1, fx - x0));
  const ay = Math.max(0, Math.min(1, fy - y0));
  const d = img.data;
  const i00 = (y0 * img.width + x0) * 4;
  const i10 = (y0 * img.width + x1) * 4;
  const i01 = (y1 * img.width + x0) * 4;
  const i11 = (y1 * img.width + x1) * 4;
  for (let c = 0; c < 4; c++) {
    const top = d[i00 + c]! * (1 - ax) + d[i10 + c]! * ax;
    const bot = d[i01 + c]! * (1 - ax) + d[i11 + c]! * ax;
    out[o + c] = top * (1 - ay) + bot * ay;
  }
}

function outputSize(w: number, h: number, maxSide: number) {
  const s = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** Rectifies the quadrilateral (pixel coords, TL TR BR BL) into an upright rectangle of the given size. */
export function warpQuad(img: Raster, quadPx: [Pt, Pt, Pt, Pt], outW: number, outH: number): Raster {
  // Inverse mapping: output rectangle → source quad.
  const H = homography(
    [{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }],
    quadPx,
  );
  const data = new Uint8ClampedArray(outW * outH * 4);
  for (let v = 0; v < outH; v++) {
    for (let u = 0; u < outW; u++) {
      const p = applyHomography(H, { x: u + 0.5, y: v + 0.5 });
      sample(img, p.x, p.y, data, (v * outW + u) * 4);
    }
  }
  return { data, width: outW, height: outH };
}

/** Crops a pixel rectangle (alpha preserved). */
export function cropPx(img: Raster, x0: number, y0: number, w: number, h: number): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.max(0, y0 + y));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.max(0, x0 + x));
      const si = (sy * img.width + sx) * 4;
      const di = (y * w + x) * 4;
      data[di] = img.data[si]!;
      data[di + 1] = img.data[si + 1]!;
      data[di + 2] = img.data[si + 2]!;
      data[di + 3] = img.data[si + 3]!;
    }
  }
  return { data, width: w, height: h };
}

/** Bilinear resize (used only for the opt-in ellipse → circle correction). */
export function resize(img: Raster, outW: number, outH: number): Raster {
  const data = new Uint8ClampedArray(outW * outH * 4);
  const sx = img.width / outW;
  const sy = img.height / outH;
  for (let v = 0; v < outH; v++) for (let u = 0; u < outW; u++) sample(img, (u + 0.5) * sx, (v + 0.5) * sy, data, (v * outW + u) * 4);
  return { data, width: outW, height: outH };
}

function pointInPolygon(x: number, y: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const SUB = [0.25, 0.75];
/** Multiplies alpha by the shape coverage (2×2 supersampling: anti-aliased edge, no feathering inside). */
export function applyMask(img: Raster, inside: (x: number, y: number) => boolean): Raster {
  const data = new Uint8ClampedArray(img.data);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      let hits = 0;
      for (const dy of SUB) for (const dx of SUB) if (inside(x + dx, y + dy)) hits++;
      const i = (y * img.width + x) * 4 + 3;
      data[i] = Math.round((data[i]! * hits) / 4);
    }
  }
  return { data, width: img.width, height: img.height };
}

/** Single inverse-mapped warp (bilinear) through a 3×3 matrix (source px → output px): no repeated resizing. */
export function warpMatrix(img: Raster, forward: number[], outW: number, outH: number): Raster {
  const Inv = invM(forward);
  const data = new Uint8ClampedArray(outW * outH * 4);
  for (let v = 0; v < outH; v++) {
    for (let u = 0; u < outW; u++) {
      const p = applyM(Inv, { x: u + 0.5, y: v + 0.5 });
      sample(img, p.x, p.y, data, (v * outW + u) * 4);
    }
  }
  return { data, width: outW, height: outH };
}

/** Rendered ELLIPSE_RECTIFY output with its plan (used by QC and the overlay). */
export function renderEllipse(img: Raster, region: Extract<Region, { method: "ELLIPSE_RECTIFY" }>, maxSide = MAX_OUTPUT_SIDE): { raster: Raster; plan: EllipsePlan } {
  const plan = planEllipse(region, img.width, img.height, maxSide);
  const warped = warpMatrix(img, plan.forward, plan.outW, plan.outH);
  const m = plan.maskEllipse;
  const c = Math.cos(-m.angle);
  const s = Math.sin(-m.angle);
  // The mask is the exact image of the fitted boundary (same transform as the pixels).
  const raster = applyMask(warped, (x, y) => {
    const dx = x - m.cx;
    const dy = y - m.cy;
    const u = dx * c - dy * s;
    const w = dx * s + dy * c;
    return (u / m.a) ** 2 + (w / m.b) ** 2 <= 1;
  });
  return { raster, plan };
}

/** Plan of an ELLIPSE_RECTIFY region for a source size (QC and overlays recompute it: deterministic). */
export const planEllipseFor = (region: Extract<Region, { method: "ELLIPSE_RECTIFY" }>, W: number, H: number, maxSide = MAX_OUTPUT_SIDE) => planEllipse(region, W, H, maxSide);

/** Converts a legacy axis-aligned ellipse region into an editable V2.0 region (the stored row is never changed). */
export function upgradeEllipseRegion(r: Extract<Region, { method: "ELLIPSE_MASK" }>, imageAspect: number): Region {
  return { method: "ELLIPSE_RECTIFY", shape: "ROUND", mode: r.fitCircle ? "AFFINE" : "CROP_ONLY", outer: ellipseFromRect(r.rect, imageAspect), inner: null, rotation: 0, inset: 0 };
}

/** Renders a confirmed region from the ORIGINAL pixels. maxSide caps the output (never upscales the quad source). */
export function applyRegion(img: Raster, region: Region, maxSide = MAX_OUTPUT_SIDE): Raster {
  const W = img.width;
  const H = img.height;
  const px = (p: Pt): Pt => ({ x: p.x * W, y: p.y * H });
  switch (region.method) {
    case "FLAT_COPY":
      return { data: new Uint8ClampedArray(img.data), width: W, height: H };
    case "RECT_CROP": {
      const x0 = Math.round(region.rect.x * W);
      const y0 = Math.round(region.rect.y * H);
      return cropPx(img, x0, y0, Math.max(1, Math.min(W - x0, Math.round(region.rect.w * W))), Math.max(1, Math.min(H - y0, Math.round(region.rect.h * H))));
    }
    case "PERSPECTIVE_QUAD": {
      const quad = orderCorners(region.corners.map(px));
      const [tl, tr, br, bl] = quad;
      // Long side = the longest edge of the photographed quad (no upscaling beyond what the photo holds).
      const longEdge = Math.max(dist(tl, tr), dist(bl, br), dist(tl, bl), dist(tr, br));
      const a = region.outputAspect;
      const size = a >= 1 ? outputSize(longEdge, longEdge / a, maxSide) : outputSize(longEdge * a, longEdge, maxSide);
      return warpQuad(img, quad, size.width, size.height);
    }
    case "ELLIPSE_MASK": {
      const x0 = Math.round(region.rect.x * W);
      const y0 = Math.round(region.rect.y * H);
      const w = Math.max(1, Math.min(W - x0, Math.round(region.rect.w * W)));
      const h = Math.max(1, Math.min(H - y0, Math.round(region.rect.h * H)));
      let crop = cropPx(img, x0, y0, w, h);
      if (region.fitCircle) {
        const side = Math.min(maxSide, Math.max(w, h));
        crop = resize(crop, side, side);
      }
      const cx = crop.width / 2;
      const cy = crop.height / 2;
      return applyMask(crop, (x, y) => ((x - cx) / cx) ** 2 + ((y - cy) / cy) ** 2 <= 1);
    }
    case "ELLIPSE_RECTIFY":
      return renderEllipse(img, region, maxSide).raster;
    case "POLYGON_MASK": {
      const poly = region.points.map(px);
      const minX = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.x))));
      const minY = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.y))));
      const maxX = Math.min(W, Math.ceil(Math.max(...poly.map((p) => p.x))));
      const maxY = Math.min(H, Math.ceil(Math.max(...poly.map((p) => p.y))));
      const crop = cropPx(img, minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY));
      const local = poly.map((p) => ({ x: p.x - minX, y: p.y - minY }));
      return applyMask(crop, (x, y) => pointInPolygon(x, y, local));
    }
  }
}

/** Default region for a method (used by the editor and "Reset"). */
export function defaultRegion(method: RegionMethod, imageAspect = 1): Region {
  const r = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  switch (method) {
    case "PERSPECTIVE_QUAD":
      return { method, corners: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }], outputAspect: Math.round(imageAspect * 100) / 100 };
    case "RECT_CROP":
      return { method, rect: r };
    case "ELLIPSE_MASK":
      return { method, rect: r, fitCircle: false };
    case "POLYGON_MASK":
      return { method, points: [{ x: 0.5, y: 0.1 }, { x: 0.9, y: 0.5 }, { x: 0.5, y: 0.9 }, { x: 0.1, y: 0.5 }] };
    case "FLAT_COPY":
      return { method };
    case "ELLIPSE_RECTIFY":
      return { method, shape: "ROUND", mode: "CROP_ONLY", outer: ellipseFromRect(r, imageAspect), inner: null, rotation: 0, inset: 0 };
  }
}
