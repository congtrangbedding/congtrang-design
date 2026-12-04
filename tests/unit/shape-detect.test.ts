/** Smart Shape Detection on clearly identified SYNTHETIC fixtures (not production photographs). */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { applyRegion, regionSchema } from "@/modules/normalize/geometry";
import { toRaster } from "@/modules/normalize/normalize";
import { SHAPE_CONFIDENCE_OK, detectShape } from "@/modules/normalize/shape-detect";

const FLOOR = "#8C6E50";
const BANNER = `<rect width="100%" height="9%" fill="#FF6A00"/>`;
async function raster(svg: string, w: number, h: number) {
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${FLOOR}"/>${svg}</svg>`)).png().toBuffer();
  return toRaster(png, 256);
}

describe("Smart Shape Detection (local, no AI) — synthetic fixtures", () => {
  it("2. rectangular rug in perspective on a floor with a banner → RECTANGLE, 4 corners, banner excluded", async () => {
    const r = await raster(`${BANNER}<polygon points="260,260 960,230 1040,780 190,820" fill="#1F5FA8"/><circle cx="600" cy="520" r="120" fill="#F2C14E"/>`, 1200, 900);
    const d = detectShape(r);
    expect(d.imageType).toBe("COMMERCIAL_PHOTO");
    expect(d.shape).toBe("RECTANGLE");
    expect(d.region.method).toBe("PERSPECTIVE_QUAD");
    expect(d.bbox!.y).toBeGreaterThan(0.2); // the banner (top 9 %) is not part of the product
    expect(regionSchema.safeParse(d.region).success).toBe(true);
    expect(d.confidence).toBeGreaterThanOrEqual(SHAPE_CONFIDENCE_OK);
  });

  it("3. square rug → SQUARE", async () => {
    const d = detectShape(await raster(`<rect x="300" y="150" width="600" height="600" fill="#2E7D32"/>`, 1200, 900));
    expect(d.shape).toBe("SQUARE");
  });

  it("4. round rug with a banner → ROUND, ellipse region, not forced to a rectangle", async () => {
    const d = detectShape(await raster(`${BANNER}<circle cx="600" cy="500" r="300" fill="#B3121B"/>`, 1200, 900));
    expect(d.shape).toBe("ROUND");
    // V2.0: a fitted (rotatable) ellipse, frontal → crop only.
    expect(d.region).toMatchObject({ method: "ELLIPSE_RECTIFY", shape: "ROUND", mode: "CROP_ONLY" });
  });

  it("5. oval rug → OVAL", async () => {
    const d = detectShape(await raster(`<ellipse cx="600" cy="460" rx="420" ry="230" fill="#6A1B9A"/>`, 1200, 900));
    expect(d.shape).toBe("OVAL");
  });

  it("6. irregular (star) product → IRREGULAR polygon that passes geometry validation", async () => {
    const star = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 ? 140 : 340;
      return `${600 + Math.cos(a) * rr},${470 + Math.sin(a) * rr}`;
    }).join(" ");
    const d = detectShape(await raster(`<polygon points="${star}" fill="#F9A825"/>`, 1200, 900));
    expect(d.shape).toBe("IRREGULAR");
    expect(d.region.method).toBe("POLYGON_MASK");
    expect(regionSchema.safeParse(d.region).success).toBe(true);
  });

  it("1. flat artwork filling the frame → FLAT_ARTWORK, FLAT_COPY (no crop, no forced shape)", async () => {
    const svg = Array.from({ length: 12 }, (_, i) => `<rect x="${i * 100}" y="0" width="100" height="800" fill="${["#E53935", "#FDD835", "#43A047", "#1E88E5"][i % 4]}"/>`).join("");
    const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">${svg}<circle cx="600" cy="400" r="200" fill="#fff"/></svg>`)).png().toBuffer();
    const d = detectShape(await toRaster(png, 256));
    expect(d.imageType).toBe("FLAT_ARTWORK");
    expect(d.region.method).toBe("FLAT_COPY");
    expect(d.shape).toBe("UNKNOWN");
  });

  it("the photo frame never decides the shape: 800×800 photo of a 3:2 rug → RECTANGLE; portrait photo of a landscape rug → RECTANGLE with width > height", async () => {
    const sq = detectShape(await raster(`<rect x="100" y="250" width="600" height="400" fill="#1F5FA8"/>`, 800, 800));
    expect(sq.shape).toBe("RECTANGLE");
    const portrait = detectShape(await raster(`<rect x="60" y="500" width="580" height="360" fill="#1F5FA8"/>`, 700, 1200));
    expect(portrait.shape).toBe("RECTANGLE");
    expect(portrait.region.method === "PERSPECTIVE_QUAD" && portrait.region.outputAspect).toBeGreaterThan(1.4);
  });

  it("20. uncertain input (no separable product on a busy background) → low confidence / manual review", async () => {
    const noise = Array.from({ length: 80 }, (_, i) => `<rect x="${(i * 97) % 1150}" y="${(i * 53) % 850}" width="60" height="50" fill="${["#fff", "#000", "#f00", "#0f0"][i % 4]}"/>`).join("");
    const d = detectShape(await raster(noise, 1200, 900));
    expect(d.confidence).toBeLessThan(SHAPE_CONFIDENCE_OK);
  });

  it("a transparent normalized PNG (round product on transparent canvas) is ROUND, not SQUARE: canvas shape ≠ product shape", async () => {
    const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><circle cx="300" cy="300" r="280" fill="#B3121B"/></svg>`)).png().toBuffer();
    const r = await toRaster(png, 256);
    const d = detectShape(r);
    expect(d.shape).toBe("ROUND");
    // Rendering the suggestion keeps transparency outside the circle.
    const out = applyRegion(r, d.region, 256);
    expect(out.data[3]).toBe(0);
  });
});
