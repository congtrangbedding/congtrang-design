import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { conicOf, ellipseOfConic, fromPx, mapConic, mulAll, rotate, scale, translate, type Ellipse, type M3 } from "@/modules/normalize/ellipse";
import { applyRegion, regionSchema, renderEllipse, resize, warpMatrix, type Raster, type Region } from "@/modules/normalize/geometry";
import { qualityControl } from "@/modules/normalize/qc";
import { detectShape } from "@/modules/normalize/shape-detect";

/**
 * Synthetic ground truth (Phase 05.3, §24): a round design (400 px) with a concentric ring (r = 120), an INTENTIONALLY
 * off-centre motif, a text-like bar and a character-like blob, photographed through KNOWN affine / projective maps onto a
 * brown floor with an orange banner. Recovery is measured against the ground truth itself, not against the outer mask.
 */
const D = 400;
const R_OUT = 190;
const R_RING = 120;
const MOTIF = { x: 262, y: 118, s: 36 }; // off-centre square (asymmetric on purpose)
let design: Raster;

async function raster(svg: string): Promise<Raster> {
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height };
}

beforeAll(async () => {
  design = await raster(`<svg xmlns="http://www.w3.org/2000/svg" width="${D}" height="${D}">
    <circle cx="200" cy="200" r="${R_OUT}" fill="#F4EFE6"/>
    <circle cx="200" cy="200" r="${R_RING}" fill="none" stroke="#1F4E3D" stroke-width="10"/>
    <rect x="${MOTIF.x - MOTIF.s / 2}" y="${MOTIF.y - MOTIF.s / 2}" width="${MOTIF.s}" height="${MOTIF.s}" fill="#C8102E"/>
    <rect x="120" y="262" width="160" height="22" fill="#203A8F"/>
    <ellipse cx="170" cy="190" rx="28" ry="40" fill="#D9A400"/></svg>`);
});

/** Photographs the design through G (design px → photo px) on a floor + banner background. */
function photograph(G: M3, W: number, H: number): Raster {
  const warped = warpMatrix(design, G, W, H);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const bg = y < 50 ? [255, 106, 0] : [140, 110, 80];
      const a = warped.data[i + 3]! / 255;
      for (let c = 0; c < 3; c++) out[i + c] = Math.round(warped.data[i + c]! * a + bg[c]! * (1 - a));
      out[i + 3] = 255;
    }
  }
  return { data: out, width: W, height: H };
}

/** Exact imaged ellipse of a design circle (radius r around the design centre) through G. */
const imaged = (G: M3, r: number, W: number, H: number): Ellipse => fromPx(ellipseOfConic(mapConic(conicOf({ cx: 200, cy: 200, a: r, b: r, angle: 0 }), G))!, W, H);

/** Ground truth placed exactly in the output frame: the product circle (R_OUT) fills the canvas minus its 1 px margin. */
const truthScale = (out: Raster) => (out.width - 2) / 2 / R_OUT;
const truthIn = (out: Raster) => warpMatrix(design, mulAll(translate(out.width / 2, out.height / 2), scale(truthScale(out)), translate(-200, -200)), out.width, out.height);

/** Mean absolute RGB difference (0–255) between the recovered output and the ground truth, inside 0.9 R. */
function diffToTruth(out: Raster): number {
  const gt = truthIn(out);
  const c = out.width / 2;
  const r = ((out.width - 2) / 2) * 0.9;
  let sum = 0;
  let n = 0;
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      if (Math.hypot(x + 0.5 - c, y + 0.5 - c) > r) continue;
      const i = (y * out.width + x) * 4;
      if (out.data[i + 3]! < 200) continue;
      sum += Math.abs(out.data[i]! - gt.data[i]!) + Math.abs(out.data[i + 1]! - gt.data[i + 1]!) + Math.abs(out.data[i + 2]! - gt.data[i + 2]!);
      n += 3;
    }
  }
  return sum / Math.max(1, n);
}

/** Centroid of the red motif, as a fraction of the output size (rotation-sensitive, so it also checks orientation). */
function motifCentroid(out: Raster): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const i = (y * out.width + x) * 4;
      if (out.data[i + 3]! > 200 && out.data[i]! > 160 && out.data[i + 1]! < 70 && out.data[i + 2]! < 90) {
        sx += x + 0.5;
        sy += y + 0.5;
        n++;
      }
    }
  }
  return { x: sx / n / out.width, y: sy / n / out.height };
}
/** Centroid of the blue text bar (fraction of the output size). */
function barCentroid(out: Raster): { x: number; y: number } {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const i = (y * out.width + x) * 4;
      if (out.data[i + 3]! > 200 && out.data[i + 2]! > 110 && out.data[i]! < 70 && out.data[i + 1]! < 90) {
        sx += x + 0.5;
        sy += y + 0.5;
        n++;
      }
    }
  }
  return { x: sx / n / out.width, y: sy / n / out.height };
}
/** Rotation-invariant layout: distances of motif and bar from the centre, and the angle between them. */
function layout(m: { x: number; y: number }, b: { x: number; y: number }) {
  const am = Math.atan2(m.y - 0.5, m.x - 0.5);
  const ab = Math.atan2(b.y - 0.5, b.x - 0.5);
  let d = ((am - ab) * 180) / Math.PI;
  d = ((d % 360) + 360) % 360;
  return { rm: Math.hypot(m.x - 0.5, m.y - 0.5), rb: Math.hypot(b.x - 0.5, b.y - 0.5), angle: d };
}

/** Expected motif position as a fraction of the output size. */
const motifTruth = (out: Raster) => ({ x: ((MOTIF.x - 200) * truthScale(out) + out.width / 2) / out.width, y: ((MOTIF.y - 200) * truthScale(out) + out.height / 2) / out.height });

const W = 760;
const H = 640;
const region = (outer: Ellipse, mode: "CROP_ONLY" | "AFFINE" | "PERSPECTIVE", inner: Ellipse | null = null): Extract<Region, { method: "ELLIPSE_RECTIFY" }> =>
  regionSchema.parse({ method: "ELLIPSE_RECTIFY", shape: "ROUND", mode, outer, inner, rotation: 0, inset: 0.01 }) as Extract<Region, { method: "ELLIPSE_RECTIFY" }>;

describe("Smart Artwork Extractor V2.0 — synthetic ground truth", () => {
  it("TEST C: a frontal round artwork is only cut out (no warp): pixels identical to the design, QC PASS", () => {
    const G = translate(180, 150);
    const photo = photograph(G, W, H);
    const r = region(imaged(G, R_OUT, W, H), "CROP_ONLY");
    const out = applyRegion(photo, r);
    expect(Math.abs(out.width / out.height - 1)).toBeLessThan(0.01);
    expect(diffToTruth(out)).toBeLessThan(4);
    const qc = qualityControl({ region: r, output: out, source: photo, productShape: "ROUND" });
    expect(qc.status).toBe("PASS");
  });

  it("TEST B (affine tilt + rotation): AFFINE recovers the design itself — characters, text bar, ring and the off-centre motif — while the legacy box stretch shears it", () => {
    const G = mulAll(translate(380, 330), rotate((28 * Math.PI) / 180), scale(1, 0.62), rotate((-28 * Math.PI) / 180), translate(-200, -200));
    const photo = photograph(G, W, H);
    const outer = imaged(G, R_OUT, W, H);
    const out = applyRegion(photo, region(outer, "AFFINE"));
    expect(out.width).toBe(out.height);
    const err = diffToTruth(out);
    expect(err).toBeLessThan(12);
    const m = motifCentroid(out);
    expect(Math.hypot(m.x - motifTruth(out).x, m.y - motifTruth(out).y)).toBeLessThan(0.015); // asymmetric motif preserved in place
    // Legacy pipeline (axis-aligned box of the rotated ellipse, resized to a square): round outside, wrong inside.
    const g = (x: number, y: number) => ({ x: (G[0]! * x + G[1]! * y + G[2]!) / W, y: (G[3]! * x + G[4]! * y + G[5]!) / H });
    const xs: number[] = [];
    const ys: number[] = [];
    for (let t = 0; t < 360; t++) {
      const p = g(200 + R_OUT * Math.cos((t * Math.PI) / 180), 200 + R_OUT * Math.sin((t * Math.PI) / 180));
      xs.push(p.x);
      ys.push(p.y);
    }
    const legacy = applyRegion(photo, { method: "ELLIPSE_MASK", rect: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }, fitCircle: true });
    expect(diffToTruth(legacy)).toBeGreaterThan(err * 2.5);
    // Without an internal constraint the result is labelled an approximation (not PASS).
    expect(qualityControl({ region: region(outer, "AFFINE"), output: out, source: photo, productShape: "ROUND" }).status).toBe("INSUFFICIENT_EVIDENCE");
    // With the concentric ring as evidence, internal geometry is verified.
    const withRing = region(outer, "AFFINE", imaged(G, R_RING, W, H));
    const qc = qualityControl({ region: withRing, output: applyRegion(photo, withRing), source: photo, productShape: "ROUND" });
    expect(qc.status).toBe("PASS");
    expect(qc.measurements!.innerCircularity as number).toBeGreaterThan(0.99);
  });

  it("TEST E (strong perspective): AFFINE leaves the rings off-centre; PERSPECTIVE with a concentric ring recovers the design", () => {
    // Camera looking at the rug plane tilted 55° about x, turned 20° about the view axis.
    const t = (55 * Math.PI) / 180;
    const f = 900;
    const Rx = [1, 0, 0, 0, Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t)];
    const Rz = rotate((20 * Math.PI) / 180);
    const Rm = mulAll(Rz, Rx);
    // Plane point (X, Y, 0) → camera R·(X,Y,0) + (0, 0, Z0); projection with focal f and principal point (W/2, H/2).
    const Z0 = 1100;
    const P: M3 = [Rm[0]!, Rm[1]!, 0, Rm[3]!, Rm[4]!, 0, Rm[6]!, Rm[7]!, Z0];
    const K: M3 = [f, 0, W / 2, 0, f, H / 2, 0, 0, 1];
    const G = mulAll(K, P, translate(-200, -200));
    const photo = photograph(G, W, H);
    const outer = imaged(G, R_OUT, W, H);
    const inner = imaged(G, R_RING, W, H);

    const affineRegion = region(outer, "AFFINE", inner);
    const affine = applyRegion(photo, affineRegion);
    const qcA = qualityControl({ region: affineRegion, output: affine, source: photo, productShape: "ROUND" });
    expect(qcA.measurements!.innerCenterOffset as number).toBeGreaterThan(0.03); // the ring is visibly off-centre
    expect(qcA.status).toBe("NEEDS_REVIEW");

    const perspRegion = region(outer, "PERSPECTIVE", inner);
    const persp = applyRegion(photo, perspRegion);
    const qcP = qualityControl({ region: perspRegion, output: persp, source: photo, productShape: "ROUND" });
    expect(qcP.measurements!.mode).toBe("PERSPECTIVE");
    expect(qcP.measurements!.innerCenterOffset as number).toBeLessThan(0.01);
    expect(qcP.measurements!.innerCircularity as number).toBeGreaterThan(0.99);
    expect(qcP.measurements!.concentricResidual as number).toBeLessThan(0.02);
    expect(qcP.status).toBe("PASS");
    // The design orientation about the plane normal cannot be known from two rings (camera roll): compare the
    // rotation-invariant layout (radial distances + relative angle of the off-centre motif and the text bar).
    const got = layout(motifCentroid(persp), barCentroid(persp));
    const gt = truthIn(persp);
    const want = layout(motifCentroid(gt), barCentroid(gt));
    const bad = layout(motifCentroid(affine), barCentroid(affine));
    expect(Math.abs(got.rm - want.rm)).toBeLessThan(0.01);
    expect(Math.abs(got.rb - want.rb)).toBeLessThan(0.01);
    expect(Math.abs(got.angle - want.angle)).toBeLessThan(2);
    expect(Math.abs(bad.rm - want.rm) + Math.abs(bad.rb - want.rb)).toBeGreaterThan(0.03); // affine distorts the layout
  });

  it("TEST E fallback: PERSPECTIVE without a reliable constraint falls back to AFFINE and says so", () => {
    const G = mulAll(translate(380, 330), scale(1, 0.55), translate(-200, -200));
    const photo = photograph(G, W, H);
    const r = region(imaged(G, R_OUT, W, H), "PERSPECTIVE", null);
    const { plan } = renderEllipse(photo, r);
    expect(plan.modeUsed).toBe("AFFINE");
    expect(plan.fallbackReason).toMatch(/một ellipse đơn lẻ không đủ/);
    const qc = qualityControl({ region: r, output: applyRegion(photo, r), source: photo, productShape: "ROUND" });
    expect(qc.status).toBe("NEEDS_REVIEW");
    expect(qc.limitations!.join(" ")).toMatch(/affine xấp xỉ/);
    // Two rings that are NOT concentric in reality are rejected (never an arbitrary homography).
    const wrongInner: Ellipse = { ...imaged(G, R_RING, W, H), cx: imaged(G, R_RING, W, H).cx + 0.06 };
    expect(renderEllipse(photo, region(imaged(G, R_OUT, W, H), "PERSPECTIVE", wrongInner)).plan.modeUsed).toBe("AFFINE");
  });

  it("TEST D: an oval stays oval (not forced into a circle) and is not stretched", async () => {
    const oval = await raster(`<svg xmlns="http://www.w3.org/2000/svg" width="700" height="500"><rect width="700" height="500" fill="#8C6E50"/>
      <ellipse cx="350" cy="260" rx="260" ry="160" fill="#2E5FA8"/><circle cx="300" cy="230" r="30" fill="#F2C94C"/></svg>`);
    const det = detectShape(oval);
    expect(det.shape).toBe("OVAL");
    expect(det.region.method).toBe("ELLIPSE_RECTIFY");
    const out = applyRegion(oval, det.region);
    expect(out.width / out.height).toBeGreaterThan(1.5);
    expect(out.width / out.height).toBeLessThan(1.75);
    expect(qualityControl({ region: det.region, output: out, source: oval, productShape: "OVAL" }).status).toBe("PASS");
  });

  it("local detection fits the ROTATED ellipse of a tilted round rug (not its bounding box), excluding the banner", () => {
    const G = mulAll(translate(380, 340), rotate((30 * Math.PI) / 180), scale(1, 0.7), rotate((-30 * Math.PI) / 180), translate(-200, -200));
    const photo = photograph(G, W, H);
    const small = resize(photo, 256, Math.round((256 * H) / W));
    const det = detectShape(small);
    expect(det.region.method).toBe("ELLIPSE_RECTIFY");
    const truth = imaged(G, R_OUT, W, H);
    if (det.region.method !== "ELLIPSE_RECTIFY") return;
    const o = det.region.outer;
    expect(Math.hypot(o.cx - truth.cx, o.cy - truth.cy)).toBeLessThan(0.015);
    expect(Math.abs(Math.max(o.rx, o.ry) - Math.max(truth.rx, truth.ry)) / Math.max(truth.rx, truth.ry)).toBeLessThan(0.04);
    expect(Math.abs(Math.min(o.rx, o.ry) / Math.max(o.rx, o.ry) - 0.7)).toBeLessThan(0.04);
    // 0.7 axis ratio is honestly ambiguous (tilted round rug or oval rug): suggested OVAL / crop only; the user decides.
    expect(det.shape).toBe("OVAL");
    expect(det.region.mode).toBe("CROP_ONLY");
    expect(det.notes.join(" ")).toMatch(/thảm tròn chụp nghiêng/);
  });

  it("preview (downscaled source) and saved output (full source) give the same geometry", () => {
    const G = mulAll(translate(380, 330), rotate(0.4), scale(1, 0.7), rotate(-0.4), translate(-200, -200));
    const photo = photograph(G, W, H);
    const r = region(imaged(G, R_OUT, W, H), "AFFINE");
    const full = applyRegion(photo, r);
    const small = applyRegion(resize(photo, 380, 320), r, 200);
    expect(Math.abs(full.width / full.height - small.width / small.height)).toBeLessThan(0.01);
    const m1 = motifCentroid(full);
    const m2 = motifCentroid(small);
    expect(Math.hypot(m1.x - m2.x, m1.y - m2.y)).toBeLessThan(0.02);
  });

  it("QC INVALID: a boundary largely outside the photo is never accepted; the outside is not invented", () => {
    const G = translate(180, 150);
    const photo = photograph(G, W, H);
    const r = region({ ...imaged(G, R_OUT, W, H), cx: 0.02 }, "CROP_ONLY");
    const out = applyRegion(photo, r);
    const qc = qualityControl({ region: r, output: out, source: photo, productShape: "ROUND" });
    expect(qc.status).toBe("INVALID");
    expect(qc.checks.find((c) => c.key === "clip")!.status).toBe("FAIL");
  });
});
