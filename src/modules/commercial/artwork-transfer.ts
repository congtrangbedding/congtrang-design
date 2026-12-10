/**
 * V1.4 PT-01 — Artwork Transfer engine (pure, deterministic, no AI).
 * Maps an artwork onto the printed surface of a template image with a perspective homography and keeps everything
 * else byte-identical: pixels outside the surface mask are copied from the source unchanged.
 *
 * Lighting & texture: the old print is made of flat colour regions. Each surface pixel is assigned to one region
 * (k-means on the surface colours); observed luminance ÷ region luminance = a shading map that contains the light,
 * shadows and the material grain but not the old pattern itself (each region is normalised by its own colour).
 * Region borders are unreliable (anti-aliasing) and are filled from their neighbourhood, so no outline of the old
 * pattern ("ghost") is carried over.
 */
import type { Raster } from "@/modules/normalize/geometry";
import { applyHomography, type Pt } from "@/modules/normalize/geometry";
import { artworkWindow, invert3, planeToImage, pointInPolygon, roundedRectDistance, type PackTemplate, type Placement } from "./pack-template";

const SUB = [0.25, 0.75];

/** Coverage (0–1) of the editable surface per pixel; 2 × 2 supersampling for anti-aliased edges. */
export function surfaceCoverage(t: PackTemplate, width: number, height: number): { alpha: Float32Array; bbox: { x0: number; y0: number; x1: number; y1: number } } {
  const H = planeToImage(t, width, height);
  const Hi = invert3(H);
  const alpha = new Float32Array(width * height);
  const polyPx = t.polygon.map((p) => ({ x: p.x * width, y: p.y * height }));
  const locksPx = t.locks.map((l) => l.map((p) => ({ x: p.x * width, y: p.y * height })));
  // Bounding box of the surface (clipped to the image).
  const outline: Pt[] =
    t.surfaceMode === "POLYGON"
      ? polyPx
      : [
          { x: 0, y: 0 },
          { x: t.productAspect, y: 0 },
          { x: t.productAspect, y: 1 },
          { x: 0, y: 1 },
        ].map((p) => applyHomography(H, p));
  const x0 = Math.max(0, Math.floor(Math.min(...outline.map((p) => p.x))));
  const y0 = Math.max(0, Math.floor(Math.min(...outline.map((p) => p.y))));
  const x1 = Math.min(width, Math.ceil(Math.max(...outline.map((p) => p.x))));
  const y1 = Math.min(height, Math.ceil(Math.max(...outline.map((p) => p.y))));
  const inside = (x: number, y: number) => {
    if (t.surfaceMode === "POLYGON") {
      if (!pointInPolygon({ x, y }, polyPx)) return false;
    } else {
      const q = applyHomography(Hi, { x, y });
      if (roundedRectDistance(q.x, q.y, t) > 0) return false;
    }
    for (const l of locksPx) if (pointInPolygon({ x, y }, l)) return false;
    return true;
  };
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      let n = 0;
      for (const sy of SUB) for (const sx of SUB) if (inside(x + sx, y + sy)) n++;
      alpha[y * width + x] = n / 4;
    }
  return { alpha, bbox: { x0, y0, x1, y1 } };
}

// sRGB ↔ linear
const LIN = new Float32Array(256).map((_, i) => {
  const s = i / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
});
const toSrgb = (l: number) => {
  const v = l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(v * 255)));
};
const lum = (d: Uint8ClampedArray | Uint8Array, i: number) => 0.2126 * LIN[d[i]!]! + 0.7152 * LIN[d[i + 1]!]! + 0.0722 * LIN[d[i + 2]!]!;

/** Separable box blur of a float map (one pass). */
function boxPass(a: Float32Array, width: number, height: number, r: number, horizontal: boolean): Float32Array {
  const out = new Float32Array(a.length);
  const lenA = horizontal ? width : height;
  const lenB = horizontal ? height : width;
  for (let b = 0; b < lenB; b++) {
    const at = horizontal ? (i: number) => b * width + i : (i: number) => i * width + b;
    let acc = 0;
    for (let i = 0; i <= Math.min(r, lenA - 1); i++) acc += a[at(i)]!;
    for (let i = 0; i < lenA; i++) {
      out[at(i)] = acc;
      const add = i + r + 1;
      const sub = i - r;
      if (add < lenA) acc += a[at(add)]!;
      if (sub >= 0) acc -= a[at(sub)]!;
    }
  }
  return out;
}
/** Near-Gaussian blur (3 box passes per axis). */
function smooth(a: Float32Array, width: number, height: number, r: number): Float32Array {
  let v = a;
  for (let k = 0; k < 3; k++) v = boxPass(boxPass(v, width, height, r, true), width, height, r, false);
  return v;
}
/** Weighted near-Gaussian mean: Σ(v·w) / Σw (pixels with w = 0 are filled from their neighbours). */
function weightedSmooth(v: Float32Array, w: Float32Array, width: number, height: number, r: number): Float32Array {
  const vw = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) vw[i] = v[i]! * w[i]!;
  const num = smooth(vw, width, height, r);
  const den = smooth(w, width, height, r);
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = den[i]! > 1e-6 ? num[i]! / den[i]! : 1;
  return out;
}

/**
 * k-means (deterministic seeding) on the surface colours of a lightly blurred copy, so the material grain does not
 * fragment the regions. Returns the region of each surface pixel (-1 outside) and the median luminance per region.
 */
export function flatRegions(src: Raster, alpha: Float32Array, k: number): { label: Int16Array; regionLum: Float32Array; centers: number[][] } {
  const { width, height } = src;
  const n = width * height;
  const r = Math.max(1, Math.round(Math.min(width, height) / 500));
  const ch = [0, 1, 2].map((c) => {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = src.data[i * 4 + c]!;
    return smooth(a, width, height, r);
  });
  const col = (i: number) => [ch[0]![i]!, ch[1]![i]!, ch[2]![i]!];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (alpha[i]! >= 1) idx.push(i);
  const label = new Int16Array(n).fill(-1);
  if (!idx.length) return { label, regionLum: new Float32Array(k), centers: [] };
  const stride = Math.max(1, Math.floor(idx.length / 40000));
  const sample = idx.filter((_, j) => j % stride === 0).map(col);
  const d2 = (a: number[], b: number[]) => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2;
  const centers: number[][] = [sample.reduce((a, b) => (a[0]! + a[1]! + a[2]! <= b[0]! + b[1]! + b[2]! ? a : b))];
  while (centers.length < k) {
    let best = sample[0]!;
    let bd = -1;
    for (const s of sample) {
      const m = Math.min(...centers.map((c) => d2(s, c)));
      if (m > bd) {
        bd = m;
        best = s;
      }
    }
    centers.push([...best]);
  }
  const nearest = (c: number[]) => {
    let bi = 0;
    let bd = Infinity;
    for (let j = 0; j < centers.length; j++) {
      const v = d2(c, centers[j]!);
      if (v < bd) {
        bd = v;
        bi = j;
      }
    }
    return bi;
  };
  for (let it = 0; it < 12; it++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (const s of sample) {
      const t = sum[nearest(s)]!;
      t[0]! += s[0]!;
      t[1]! += s[1]!;
      t[2]! += s[2]!;
      t[3]!++;
    }
    sum.forEach((t, j) => {
      if (t[3]) centers[j] = [t[0]! / t[3], t[1]! / t[3], t[2]! / t[3]];
    });
  }
  const per: number[][] = centers.map(() => []);
  for (let j = 0; j < idx.length; j++) {
    const i = idx[j]!;
    const bi = nearest(col(i));
    label[i] = bi;
    if (j % 5 === 0) per[bi]!.push(lum(src.data, i * 4));
  }
  const regionLum = new Float32Array(centers.length);
  per.forEach((v, j) => {
    v.sort((a, b) => a - b);
    regionLum[j] = v.length ? Math.max(1e-4, v[Math.floor(v.length / 2)]!) : 1;
  });
  return { label, regionLum, centers };
}

/**
 * Shading map (1 = unchanged) for surface pixels = low-frequency light (sun, shadows) × bounded fine grain (material
 * texture). Old region borders are excluded from both layers (filled from neighbours), so the old pattern's outlines
 * are not carried into the new artwork.
 */
export function shadingMap(src: Raster, alpha: Float32Array, t: PackTemplate): Float32Array {
  const { width, height } = src;
  const n = width * height;
  const shade = new Float32Array(n).fill(1);
  if (t.shading.mode === "NONE") return shade;
  const { label, regionLum } = flatRegions(src, alpha, t.shading.regions);
  const border = Math.max(2, Math.round(Math.min(width, height) / 250)); // ≈ 5 px at 1254
  const reliable = new Float32Array(n);
  const ratio = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    const l = label[i]!;
    if (l < 0) continue;
    ratio[i] = lum(src.data, i * 4) / regionLum[l]!;
    reliable[i] = 1;
  }
  // Pixels near a region border (or the surface edge) are unreliable.
  const x0 = new Float32Array(n);
  for (let i = 0; i < n; i++) x0[i] = label[i]! < 0 ? 0 : 1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const l = label[i]!;
      if (l < 0) continue;
      const right = x + 1 < width ? label[i + 1]! : l;
      const down = y + 1 < height ? label[i + width]! : l;
      if ((right !== l && right >= 0) || (down !== l && down >= 0)) {
        for (let dy = -border; dy <= border; dy++)
          for (let dx = -border; dx <= border; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < width && yy < height) reliable[yy * width + xx] = 0;
          }
      }
    }
  const big = Math.max(4, Math.round(Math.min(width, height) / 90)); // ≈ 14 px: light, sun streaks
  const fine = Math.max(1, Math.round(Math.min(width, height) / 600)); // ≈ 2 px: grain scale
  const low = weightedSmooth(ratio, reliable, width, height, big);
  const local = weightedSmooth(ratio, reliable, width, height, fine);
  for (let i = 0; i < n; i++) {
    if (label[i]! < 0) continue;
    const grain = reliable[i] ? Math.max(0.85, Math.min(1.15, ratio[i]! / Math.max(1e-4, local[i]!))) : 1;
    const light = Math.max(0.5, Math.min(1.5, low[i]!));
    shade[i] = 1 + (light * grain - 1) * t.shading.strength;
  }
  return shade;
}

/** Bilinear sample (artwork pixel coordinates, centres at +0.5); returns linear RGB. */
function sampleLinear(art: Raster, x: number, y: number, out: number[]) {
  const fx = Math.max(0, Math.min(art.width - 1, x - 0.5));
  const fy = Math.max(0, Math.min(art.height - 1, y - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(art.width - 1, x0 + 1);
  const y1 = Math.min(art.height - 1, y0 + 1);
  const ax = fx - x0;
  const ay = fy - y0;
  const d = art.data;
  for (let c = 0; c < 3; c++) {
    const a = LIN[d[(y0 * art.width + x0) * 4 + c]!]!;
    const b = LIN[d[(y0 * art.width + x1) * 4 + c]!]!;
    const e = LIN[d[(y1 * art.width + x0) * 4 + c]!]!;
    const f = LIN[d[(y1 * art.width + x1) * 4 + c]!]!;
    out[c] = (a * (1 - ax) + b * ax) * (1 - ay) + (e * (1 - ax) + f * ax) * ay;
  }
}

export type TransferResult = { raster: Raster; changedOutside: number; surfacePixels: number; window: ReturnType<typeof artworkWindow> };

/**
 * Renders the artwork onto the template image. `art` should already be resized close to the surface size (the caller
 * does it with Sharp) to avoid aliasing. Outside the surface, output bytes = source bytes.
 */
export function transferArtwork(src: Raster, art: Raster, t: PackTemplate, placement: Pick<Placement, "fit" | "offsetX" | "offsetY" | "background">): TransferResult {
  const { width, height } = src;
  const { alpha, bbox } = surfaceCoverage(t, width, height);
  const shade = shadingMap(src, alpha, t);
  const H = planeToImage(t, width, height);
  const Hi = invert3(H);
  const win = artworkWindow(art.width, art.height, t.productAspect, placement);
  const bg = [1, 3, 5].map((i) => LIN[parseInt(placement.background.slice(i, i + 2), 16)]!);
  const out = new Uint8ClampedArray(src.data); // starts as an exact copy
  const rgb = [0, 0, 0];
  let surfacePixels = 0;
  for (let y = bbox.y0; y < bbox.y1; y++)
    for (let x = bbox.x0; x < bbox.x1; x++) {
      const i = y * width + x;
      const a = alpha[i]!;
      if (a <= 0) continue;
      surfacePixels++;
      const q = applyHomography(Hi, { x: x + 0.5, y: y + 0.5 }); // plane (u ∈ [0, A], v ∈ [0, 1])
      const ax = win.x + (q.x / t.productAspect) * win.w;
      const ay = win.y + q.y * win.h;
      // EXTEND: sampleLinear clamps to the artwork, i.e. the edge pixels are repeated outward.
      if (placement.fit !== "EXTEND" && (ax < 0 || ay < 0 || ax > art.width || ay > art.height)) {
        rgb[0] = bg[0]!;
        rgb[1] = bg[1]!;
        rgb[2] = bg[2]!;
      } else sampleLinear(art, ax, ay, rgb);
      const s = shade[i]!;
      const o = i * 4;
      for (let c = 0; c < 3; c++) {
        const v = toSrgb(Math.min(1, rgb[c]! * s));
        out[o + c] = Math.round(v * a + src.data[o + c]! * (1 - a));
      }
    }
  // Verification: nothing outside the coverage changed.
  let changedOutside = 0;
  for (let i = 0; i < width * height; i++) {
    if (alpha[i]! > 0) continue;
    const o = i * 4;
    if (out[o] !== src.data[o] || out[o + 1] !== src.data[o + 1] || out[o + 2] !== src.data[o + 2] || out[o + 3] !== src.data[o + 3]) changedOutside++;
  }
  return { raster: { data: out, width, height }, changedOutside, surfacePixels, window: win };
}
