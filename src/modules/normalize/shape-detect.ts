/**
 * Smart Shape Detection (V1.2) — LOCAL geometric detection, pure TypeScript, client-safe. No AI, no cost.
 *
 * Works on a small RGBA raster (≤ ~256 px; callers downscale): estimates the background from the image border,
 * segments the foreground, keeps the most plausible product component (a full-width banner or an object touching the
 * frame is not preferred), then classifies its SILHOUETTE — never the photo frame:
 *   - quad fill ≈ 1 (filled area / area of its 4 extreme corners) → RECTANGLE / SQUARE (perspective tolerated);
 *   - curved: fill vs bounding box ≈ π/4 → ROUND (aspect ≈ 1) / OVAL;
 *   - otherwise → IRREGULAR (polygon from the boundary).
 * An 800 × 800 photo of a 3:2 rug is detected as RECTANGLE; a portrait photo can contain a landscape rug.
 *
 * Results are SUGGESTIONS with a confidence. Textured floors, soft shadows, rugs touching the frame, occlusion and
 * low contrast lower accuracy: anything uncertain is UNKNOWN / low confidence and goes to manual review.
 */
import { axisRatio, ellipseMaskResidual, fitEllipseMoments, fitEllipsePoints, fromPx, type EllipsePx } from "./ellipse";
import { estimateQuadAspect, polygonArea, type Pt, type Raster, type Region } from "./geometry";

export const IMAGE_TYPES = ["FLAT_ARTWORK", "COMMERCIAL_PHOTO", "PRODUCT_MOCKUP", "UNKNOWN"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
export const PRODUCT_SHAPES = ["RECTANGLE", "SQUARE", "ROUND", "OVAL", "IRREGULAR", "UNKNOWN"] as const;
export type ProductShape = (typeof PRODUCT_SHAPES)[number];

export const IMAGE_TYPE_LABEL: Record<ImageType, string> = {
  FLAT_ARTWORK: "Artwork phẳng",
  COMMERCIAL_PHOTO: "Ảnh chụp thương mại",
  PRODUCT_MOCKUP: "Ảnh mockup sản phẩm",
  UNKNOWN: "Chưa xác định",
};
export const SHAPE_LABEL: Record<ProductShape, string> = {
  RECTANGLE: "Chữ nhật",
  SQUARE: "Vuông",
  ROUND: "Tròn",
  OVAL: "Oval",
  IRREGULAR: "Hình đặc biệt",
  UNKNOWN: "Chưa xác định",
};

export type ShapeDetection = {
  imageType: ImageType;
  shape: ProductShape;
  /** 0..1, heuristic (not a calibrated probability). */
  confidence: number;
  /** Suggested editable region (normalized 0..1 coordinates of the oriented image). */
  region: Region;
  /** Product bounding box, normalized. */
  bbox: { x: number; y: number; w: number; h: number } | null;
  /** True when the product touches the image frame (may be cut off). */
  touchesFrame: boolean;
  notes: string[];
  /** Diagnostics (for tests and the QC panel). */
  metrics: { borderUniformity: number; foregroundShare: number; productShare: number; quadFill: number; boxFill: number; aspectPx: number; ellipseFit?: number; axisRatio?: number };
  /** V2.0: fitted product ellipse (pixels of the analysed raster) for curved products. */
  ellipse?: EllipsePx | null;
};

const DIST_T = 52; // RGB distance from the background colour that counts as foreground

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

export function detectShape(r: Raster): ShapeDetection {
  const { width: W, height: H, data } = r;
  const idx = (x: number, y: number) => (y * W + x) * 4;
  const hasAlpha = (() => {
    for (let i = 3; i < data.length; i += 16) if (data[i]! < 250) return true;
    return false;
  })();

  // 1. Background colour from the border ring (2 px).
  const border: number[][] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (x > 1 && y > 1 && x < W - 2 && y < H - 2) continue;
      const i = idx(x, y);
      border.push([data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!]);
    }
  }
  const bg = [0, 1, 2].map((c) => median(border.map((p) => p[c]!)));
  const dist = (i: number) => Math.hypot(data[i]! - bg[0]!, data[i + 1]! - bg[1]!, data[i + 2]! - bg[2]!);
  const isFg = (i: number) => (hasAlpha ? data[i + 3]! >= 128 : dist(i) > DIST_T);
  const borderUniformity = border.filter((p) => (hasAlpha ? p[3]! < 128 : Math.hypot(p[0]! - bg[0]!, p[1]! - bg[1]!, p[2]! - bg[2]!) <= DIST_T)).length / border.length;

  // 2. Foreground mask + connected components (4-neighbour).
  const mask = new Uint8Array(W * H);
  let fgCount = 0;
  for (let p = 0; p < W * H; p++) {
    if (isFg(p * 4)) {
      mask[p] = 1;
      fgCount++;
    }
  }
  const label = new Int32Array(W * H).fill(-1);
  type Comp = { area: number; minX: number; minY: number; maxX: number; maxY: number; touch: boolean; id: number };
  const comps: Comp[] = [];
  const stack: number[] = [];
  for (let p = 0; p < W * H; p++) {
    if (!mask[p] || label[p]! >= 0) continue;
    const c: Comp = { area: 0, minX: W, minY: H, maxX: 0, maxY: 0, touch: false, id: comps.length };
    label[p] = c.id;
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
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) c.touch = true;
      for (const n of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, y > 0 ? q - W : -1, y < H - 1 ? q + W : -1]) {
        if (n >= 0 && mask[n] && label[n]! < 0) {
          label[n] = c.id;
          stack.push(n);
        }
      }
    }
    comps.push(c);
  }
  const foregroundShare = fgCount / (W * H);
  const spansFrame = (c: Comp) => c.maxX - c.minX + 1 >= W * 0.95 || c.maxY - c.minY + 1 >= H * 0.95;
  const ranked = [...comps].sort((a, b) => b.area - a.area);
  const product = ranked.find((c) => !spansFrame(c) && c.area >= W * H * 0.04) ?? null;

  const flatRegion: Region = { method: "FLAT_COPY" };
  const base = { borderUniformity: round(borderUniformity), foregroundShare: round(foregroundShare), productShare: 0, quadFill: 0, boxFill: 0, aspectPx: round(W / H) };

  // 3. No separable product on a uniform background → flat artwork (or unknown).
  if (!product || borderUniformity < 0.45) {
    const flat = borderUniformity < 0.45 || foregroundShare > 0.9 || foregroundShare < 0.02;
    return {
      imageType: flat ? "FLAT_ARTWORK" : "UNKNOWN",
      shape: "UNKNOWN",
      confidence: flat ? round(borderUniformity < 0.2 || foregroundShare > 0.95 ? 0.75 : 0.55, 2) : 0.2,
      region: flatRegion,
      bbox: null,
      touchesFrame: false,
      notes: flat
        ? ["Không tách được sản phẩm khỏi nền: có thể là artwork phẳng chiếm toàn khung. Hình dạng sản phẩm cần bạn xác nhận (không suy ra từ khung ảnh)."]
        : ["Không xác định được vùng sản phẩm. Hãy chọn vùng thủ công."],
      metrics: base,
    };
  }

  // 4. Filled silhouette (row spans of the chosen component) and its measurements.
  let filled = 0;
  let sx = 0;
  let sy = 0;
  const rowSpan: (null | [number, number])[] = Array.from({ length: H }, () => null);
  for (let y = product.minY; y <= product.maxY; y++) {
    let a = -1;
    let b = -1;
    for (let x = product.minX; x <= product.maxX; x++) {
      if (label[y * W + x] === product.id) {
        if (a < 0) a = x;
        b = x;
      }
    }
    if (a >= 0) {
      rowSpan[y] = [a, b];
      filled += b - a + 1;
      sx += ((a + b) / 2) * (b - a + 1);
      sy += y * (b - a + 1);
    }
  }
  const cx = sx / filled;
  const cy = sy / filled;
  const pts: Pt[] = [];
  for (let y = product.minY; y <= product.maxY; y++) {
    const s = rowSpan[y];
    if (s) pts.push({ x: s[0], y }, { x: s[1] + 1, y }, { x: s[0], y: y + 1 }, { x: s[1] + 1, y: y + 1 });
  }
  const pick = (f: (p: Pt) => number) => pts.reduce((best, p) => (f(p) > f(best) ? p : best), pts[0]!);
  // Extreme points along the diagonals = the 4 corners of a (perspective) quadrilateral.
  const tl = pick((p) => -(p.x + p.y));
  const tr = pick((p) => p.x - p.y);
  const br = pick((p) => p.x + p.y);
  const bl = pick((p) => -(p.x - p.y));
  const quad: [Pt, Pt, Pt, Pt] = [tl, tr, br, bl];
  const quadArea = Math.abs(polygonArea(quad));
  const bw = product.maxX - product.minX + 1;
  const bh = product.maxY - product.minY + 1;
  const quadFill = quadArea > 0 ? filled / quadArea : 0;
  const boxFill = filled / (bw * bh);
  const productShare = filled / (W * H);
  const n = (p: Pt): Pt => ({ x: Math.min(1, Math.max(0, p.x / W)), y: Math.min(1, Math.max(0, p.y / H)) });
  const bbox = { x: product.minX / W, y: product.minY / H, w: bw / W, h: bh / H };
  const metrics: ShapeDetection["metrics"] = { ...base, productShare: round(productShare), quadFill: round(quadFill), boxFill: round(boxFill) };
  const notes: string[] = [];
  if (product.touch) notes.push("Sản phẩm chạm mép ảnh: có thể bị cắt, hãy kiểm tra vùng chọn.");
  const clean = Math.min(1, borderUniformity) * (product.touch ? 0.75 : 1);

  // V2.0: rotated-ellipse fit of the silhouette (moments, refined on boundary points) — a tilted round rug is a
  // rotated ellipse, which an axis-aligned box test misses.
  const cells: Pt[] = [];
  const edge: Pt[] = [];
  for (let y = product.minY; y <= product.maxY; y++) {
    for (let x = product.minX; x <= product.maxX; x++) {
      if (label[y * W + x] !== product.id) continue;
      cells.push({ x: x + 0.5, y: y + 0.5 });
      const out = (xx: number, yy: number) => xx < 0 || yy < 0 || xx >= W || yy >= H || label[yy * W + xx] !== product.id;
      if (out(x - 1, y) || out(x + 1, y) || out(x, y - 1) || out(x, y + 1)) edge.push({ x: x + 0.5, y: y + 0.5 });
    }
  }
  const inProduct = (x: number, y: number) => label[y * W + x] === product.id;
  let ell = fitEllipseMoments(cells);
  const refined = edge.length >= 12 ? fitEllipsePoints(edge.filter((p) => p.x > 1 && p.y > 1 && p.x < W - 1 && p.y < H - 1)) : null;
  if (ell && refined && ellipseMaskResidual(refined.ellipse, W, H, inProduct) < ellipseMaskResidual(ell, W, H, inProduct)) ell = refined.ellipse;
  const ellResidual = ell ? ellipseMaskResidual(ell, W, H, inProduct) : 1;
  metrics.ellipseFit = round(1 - ellResidual);
  if (ell) metrics.axisRatio = round(axisRatio(ell));

  let shape: ProductShape;
  let region: Region;
  let fit: number;
  let ellipse: EllipsePx | null = null;
  if (quadFill >= 0.88 && quadFill <= 1.12 && !(ell && 1 - ellResidual >= 0.95 && quadFill > 1.06)) {
    const aspect = estimateQuadAspect(quad);
    shape = aspect >= 0.92 && aspect <= 1.08 ? "SQUARE" : "RECTANGLE";
    region = { method: "PERSPECTIVE_QUAD", corners: quad.map(n), outputAspect: Math.round(Math.min(10, Math.max(0.1, aspect)) * 100) / 100 };
    fit = 1 - Math.abs(1 - quadFill) * 4;
    notes.push("Tỉ lệ đầu ra là ước tính từ 4 cạnh trong ảnh; hãy xác nhận tỉ lệ thật của sản phẩm.");
    if (shape === "SQUARE") notes.push("Có thể là thảm vuông; góc chụp nghiêng có thể làm sai lệch, hãy xác nhận.");
  } else if (ell && 1 - ellResidual >= 0.9) {
    const ratio = axisRatio(ell);
    shape = ratio >= 0.93 ? "ROUND" : "OVAL";
    ellipse = ell;
    region = {
      method: "ELLIPSE_RECTIFY",
      shape: shape === "ROUND" ? "ROUND" : "OVAL",
      mode: shape === "ROUND" && ratio < 0.97 ? "AFFINE" : "CROP_ONLY",
      outer: fromPx(ell, W, H),
      inner: null,
      rotation: 0,
      inset: 0,
    };
    fit = 1 - ellResidual * 4;
    notes.push(
      shape === "OVAL"
        ? `Dạng ellipse (tỉ lệ trục ${ratio.toFixed(2)}): có thể là thảm oval, hoặc thảm tròn chụp nghiêng. Hãy chọn hình dạng thật.`
        : ratio < 0.97
          ? `Thảm tròn chụp hơi nghiêng (tỉ lệ trục ${ratio.toFixed(2)}): gợi ý hiệu chỉnh affine xấp xỉ.`
          : "Thảm tròn gần chính diện: chỉ cần tách nền, giữ nguyên pixel.",
    );
  } else {
    shape = "IRREGULAR";
    const poly: Pt[] = [];
    const R = Math.hypot(W, H);
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2;
      let last: Pt = { x: cx, y: cy };
      for (let t = 0; t < R; t += 0.5) {
        const x = Math.round(cx + Math.cos(ang) * t);
        const y = Math.round(cy + Math.sin(ang) * t);
        if (x < 0 || y < 0 || x >= W || y >= H) break;
        if (label[y * W + x] === product.id) last = { x: x + 0.5, y: y + 0.5 };
      }
      poly.push(n(last));
    }
    region = { method: "POLYGON_MASK", points: poly };
    fit = 0.5;
    notes.push("Hình đặc biệt: đa giác gợi ý theo đường viền, hãy chỉnh các điểm cho khớp.");
  }
  const confidence = round(Math.max(0.05, Math.min(0.95, clean * Math.max(0, fit) * (productShare > 0.08 ? 1 : 0.7))), 2);
  return { imageType: "COMMERCIAL_PHOTO", shape, confidence, region, bbox, touchesFrame: product.touch, notes, metrics, ellipse };
}

/** Below this, the workflow stops for the user's review (auto advance pauses). */
export const SHAPE_CONFIDENCE_OK = 0.6;
