/**
 * Phase 05.1 acceptance tests on SYNTHETIC images with known ground truth (real photographs are not available in the
 * repository). The printed numbers are measurements on these fixtures only, not a claim about real photos.
 */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { extractPalette, largestRemainder, palettePercents } from "@/modules/dna/image-dna";
import { applyHomography, applyRegion, estimateQuadAspect, homography, orderCorners, regionSchema, warpQuad, type Pt, type Raster } from "@/modules/normalize/geometry";
import { renderRegion, toRaster } from "@/modules/normalize/normalize";

const svgPng = async (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();
const px = (r: Raster, x: number, y: number) => {
  const i = (Math.floor(y) * r.width + Math.floor(x)) * 4;
  return [r.data[i]!, r.data[i + 1]!, r.data[i + 2]!, r.data[i + 3]!];
};
const near = (a: number[], b: number[], tol = 40) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]!) <= tol);
const report: string[] = [];

/** Flat ground-truth rug: 4 coloured quadrants + a white centre square (600 × 400, 3:2). */
async function flatRug(): Promise<Raster> {
  return toRaster(
    await svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400">
      <rect width="300" height="200" fill="#C81E1E"/><rect x="300" width="300" height="200" fill="#1E64C8"/>
      <rect y="200" width="300" height="200" fill="#1E9646"/><rect x="300" y="200" width="300" height="200" fill="#F0C828"/>
      <rect x="250" y="150" width="100" height="100" fill="#FFFFFF"/></svg>`),
  );
}

/** Places a flat raster into a photo through a known perspective (forward-mapped by inverse sampling). */
function photograph(flat: Raster, quad: [Pt, Pt, Pt, Pt], W: number, H: number, floor = [120, 100, 80]): Raster {
  const Hm = homography(quad, [{ x: 0, y: 0 }, { x: flat.width, y: 0 }, { x: flat.width, y: flat.height }, { x: 0, y: flat.height }]);
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = applyHomography(Hm, { x: x + 0.5, y: y + 0.5 });
      const o = (y * W + x) * 4;
      if (p.x >= 0 && p.y >= 0 && p.x < flat.width && p.y < flat.height) {
        const s = (Math.floor(p.y) * flat.width + Math.floor(p.x)) * 4;
        data.set(flat.data.subarray(s, s + 4), o);
      } else data.set([floor[0]!, floor[1]!, floor[2]!, 255], o);
    }
  return { data, width: W, height: H };
}

function meanAbsError(a: Raster, b: Raster): number {
  // Compares on b's grid (a is resampled by nearest pixel), RGB only.
  let sum = 0;
  let n = 0;
  for (let y = 0; y < b.height; y++)
    for (let x = 0; x < b.width; x++) {
      const pa = px(a, (x * a.width) / b.width, (y * a.height) / b.height);
      const pb = px(b, x, y);
      for (let c = 0; c < 3; c++) sum += Math.abs(pa[c]! - pb[c]!);
      n += 3;
    }
  return sum / n;
}

describe("geometry primitives", () => {
  it("homography maps the 4 corners exactly; corners are ordered TL TR BR BL; aspect estimate", () => {
    const from: Pt[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }];
    const to: Pt[] = [{ x: 3, y: 2 }, { x: 40, y: 6 }, { x: 36, y: 30 }, { x: 1, y: 25 }];
    const H = homography(from, to);
    for (let i = 0; i < 4; i++) {
      const p = applyHomography(H, from[i]!);
      expect(p.x).toBeCloseTo(to[i]!.x, 6);
      expect(p.y).toBeCloseTo(to[i]!.y, 6);
    }
    expect(orderCorners([to[2]!, to[0]!, to[3]!, to[1]!])).toEqual(to);
    expect(estimateQuadAspect([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 200 }, { x: 0, y: 200 }])).toBeCloseTo(1.5, 5);
    expect(() => homography(from, [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }])).toThrow(/không hợp lệ/);
  });
  it("region schema: normalized coordinates only, rectangles inside the image, 3–64 polygon points", () => {
    expect(regionSchema.safeParse({ method: "RECT_CROP", rect: { x: 0.5, y: 0.5, w: 0.6, h: 0.2 } }).success).toBe(false);
    expect(regionSchema.safeParse({ method: "POLYGON_MASK", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }).success).toBe(false);
    expect(regionSchema.safeParse({ method: "PERSPECTIVE_QUAD", corners: [{ x: 0, y: 0 }, { x: 1.2, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], outputAspect: 1.5 }).success).toBe(false);
    expect(regionSchema.safeParse({ method: "FLAT_COPY" }).success).toBe(true);
  });
  it("colour shares always sum to exactly 100 %", () => {
    expect(largestRemainder([1, 1, 1], 100)).toEqual([34, 33, 33]);
    expect(palettePercents([{ proportion: 0.333 }, { proportion: 0.333 }, { proportion: 0.334 }]).reduce((s, v) => s + v, 0)).toBe(100);
  });
});

describe("acceptance on synthetic photographs (measured, ground truth known)", () => {
  it("1. rectangular rug photographed in perspective → flattened, content recovered", async () => {
    const flat = await flatRug();
    const quad: [Pt, Pt, Pt, Pt] = [{ x: 260, y: 180 }, { x: 930, y: 230 }, { x: 1010, y: 690 }, { x: 170, y: 640 }];
    const photo = photograph(flat, quad, 1200, 900);
    const out = applyRegion(photo, { method: "PERSPECTIVE_QUAD", corners: quad.map((p) => ({ x: p.x / 1200, y: p.y / 900 })), outputAspect: 1.5 });
    expect(out.width / out.height).toBeCloseTo(1.5, 1);
    const mae = meanAbsError(out, flat);
    report.push(`Thảm chữ nhật phối cảnh: MAE màu ${mae.toFixed(1)}/255 so với bản phẳng gốc (${out.width}×${out.height}).`);
    expect(mae).toBeLessThan(12);
    expect(near(px(out, out.width * 0.25, out.height * 0.25), [200, 30, 30])).toBe(true);
    expect(near(px(out, out.width * 0.75, out.height * 0.75), [240, 200, 40])).toBe(true);
    expect(near(px(out, out.width * 0.5, out.height * 0.5), [255, 255, 255])).toBe(true);
    // A wrong user aspect is applied as given (never inferred): output follows the confirmed ratio.
    const square = applyRegion(photo, { method: "PERSPECTIVE_QUAD", corners: quad.map((p) => ({ x: p.x / 1200, y: p.y / 900 })), outputAspect: 1 });
    expect(square.width).toBe(square.height);
  });

  it("2. round rug in perspective (ellipse) → product mask, transparent outside, floor and banner excluded from colours", async () => {
    const png = await svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
      <rect width="1200" height="900" fill="#8C6E50"/><rect width="1200" height="120" fill="#FF6A00"/>
      <ellipse cx="600" cy="540" rx="400" ry="250" fill="#B3121B"/><ellipse cx="600" cy="540" rx="200" ry="125" fill="#0F5132"/></svg>`);
    const { raster } = await renderRegion(png, { method: "ELLIPSE_MASK", rect: { x: 200 / 1200, y: 290 / 900, w: 800 / 1200, h: 500 / 900 }, fitCircle: false });
    expect(px(raster, 2, 2)[3]).toBe(0);
    expect(px(raster, raster.width / 2, raster.height / 2)[3]).toBe(255);
    const pal = await extractPalette((await renderRegion(png, { method: "ELLIPSE_MASK", rect: { x: 200 / 1200, y: 290 / 900, w: 800 / 1200, h: 500 / 900 }, fitCircle: false })).png);
    const hexes = pal.map((c) => c.hex);
    report.push(`Thảm tròn: bảng màu trong mask = ${hexes.join(", ")} (tổng ${pal.reduce((s, c) => s + c.proportion, 0).toFixed(3)}).`);
    expect(hexes.some((h) => h === "#FF6A00")).toBe(false);
    expect(hexes.some((h) => h === "#8C6E50")).toBe(false);
    expect(pal.reduce((s, c) => s + c.proportion, 0)).toBeCloseTo(1, 6);
    // Opt-in circle correction (affine approximation) only when the user says it is a round rug.
    const circle = applyRegion(await toRaster(png), { method: "ELLIPSE_MASK", rect: { x: 200 / 1200, y: 290 / 900, w: 800 / 1200, h: 500 / 900 }, fitCircle: true });
    expect(circle.width).toBe(circle.height);
  });

  it("3. special shape (star) → polygon silhouette kept; IoU with the true shape measured", async () => {
    const star: Pt[] = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 === 0 ? 300 : 130;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      return { x: 500 + r * Math.cos(a), y: 400 + r * Math.sin(a) };
    });
    const png = await svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="800"><rect width="1000" height="800" fill="#DDDDDD"/>
      <polygon points="${star.map((p) => `${p.x},${p.y}`).join(" ")}" fill="#6A1B9A"/></svg>`);
    const { raster } = await renderRegion(png, { method: "POLYGON_MASK", points: star.map((p) => ({ x: p.x / 1000, y: p.y / 800 })) });
    let inter = 0;
    let union = 0;
    for (let y = 0; y < raster.height; y++)
      for (let x = 0; x < raster.width; x++) {
        const [r, g, b, a] = px(raster, x, y);
        const truth = near([r!, g!, b!], [106, 27, 154], 30) && a! > 0;
        const masked = a! >= 128;
        if (truth && masked) inter++;
        if ((truth && a! > 0) || masked) union++;
      }
    const iou = inter / union;
    report.push(`Hình ngôi sao: IoU mask so với hình thật ${(iou * 100).toFixed(1)}%.`);
    expect(iou).toBeGreaterThan(0.97);
  });

  it("4. flat Master Artwork → FLAT_COPY keeps every pixel unchanged", async () => {
    const flat = await flatRug();
    const out = applyRegion(flat, { method: "FLAT_COPY" });
    expect(Buffer.from(out.data).equals(Buffer.from(flat.data))).toBe(true);
  });

  it("5. photo with an advertising banner → the banner is outside the confirmed region and never in the palette", async () => {
    const flat = await flatRug();
    const photo = photograph(flat, [{ x: 200, y: 260 }, { x: 1000, y: 260 }, { x: 1000, y: 800 }, { x: 200, y: 800 }], 1200, 900, [230, 230, 230]);
    for (let y = 0; y < 140; y++) for (let x = 0; x < 1200; x++) photo.data.set([255, 90, 0, 255], (y * 1200 + x) * 4);
    const out = applyRegion(photo, { method: "RECT_CROP", rect: { x: 200 / 1200, y: 260 / 900, w: 800 / 1200, h: 540 / 900 } });
    const png = await sharp(Buffer.from(out.data), { raw: { width: out.width, height: out.height, channels: 4 } }).png().toBuffer();
    const pal = await extractPalette(png);
    expect(pal.some((c) => near([parseInt(c.hex.slice(1, 3), 16), parseInt(c.hex.slice(3, 5), 16), parseInt(c.hex.slice(5, 7), 16)], [255, 90, 0], 20))).toBe(false);
  });

  it("6. occluded product → occluding object stays as photographed (no reconstruction)", async () => {
    const flat = await flatRug();
    const quad: [Pt, Pt, Pt, Pt] = [{ x: 200, y: 150 }, { x: 1000, y: 150 }, { x: 1000, y: 750 }, { x: 200, y: 750 }];
    const photo = photograph(flat, quad, 1200, 900);
    for (let y = 300; y < 500; y++) for (let x = 450; x < 650; x++) photo.data.set([10, 10, 10, 255], (y * 1200 + x) * 4);
    const out = applyRegion(photo, { method: "PERSPECTIVE_QUAD", corners: quad.map((p) => ({ x: p.x / 1200, y: p.y / 900 })), outputAspect: 800 / 600 });
    let dark = 0;
    for (let i = 0; i < out.data.length; i += 4) if (out.data[i]! < 30 && out.data[i + 1]! < 30 && out.data[i + 2]! < 30) dark++;
    const share = dark / (out.width * out.height);
    report.push(`Ảnh bị che: ${(share * 100).toFixed(1)}% điểm ảnh vẫn là vật che (dự kiến ≈ ${((200 * 200) / (800 * 600) * 100).toFixed(1)}%), không phục dựng.`);
    expect(share).toBeGreaterThan(0.07);
  });

  it("7. several products in one photo → only the confirmed product is kept", async () => {
    const png = await svgPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#EEEEEE"/>
      <rect x="80" y="200" width="420" height="300" fill="#1E64C8"/><ellipse cx="850" cy="400" rx="250" ry="180" fill="#C81E1E"/></svg>`);
    const { png: out } = await renderRegion(png, { method: "ELLIPSE_MASK", rect: { x: 600 / 1200, y: 220 / 800, w: 500 / 1200, h: 360 / 800 }, fitCircle: false });
    const pal = await extractPalette(out);
    expect(pal.map((c) => c.hex)).toEqual(["#C81E1E"]);
    console.log(`\nĐO TRÊN ẢNH TỔNG HỢP (Phase 05.1):\n- ${report.join("\n- ")}\n`);
  });

  it("warpQuad never invents pixels outside the photo: outside the source → transparent", () => {
    const img: Raster = { data: new Uint8ClampedArray(10 * 10 * 4).fill(255), width: 10, height: 10 };
    const out = warpQuad(img, [{ x: -10, y: -10 }, { x: 10, y: -10 }, { x: 10, y: 10 }, { x: -10, y: 10 }], 20, 20);
    expect(px(out, 1, 1)[3]).toBe(0);
    expect(px(out, 15, 15)[3]).toBe(255);
  });
});
