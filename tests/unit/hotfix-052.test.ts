import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { extractPalette } from "@/modules/dna/image-dna";
import { appliedPaletteOrigin } from "@/modules/dna/palette";
import { defaultRegion } from "@/modules/normalize/geometry";
import { renderRegion } from "@/modules/normalize/normalize";

const photo = () =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1122" height="1402"><rect width="1122" height="1402" fill="#8C6E50"/>
      <rect width="1122" height="160" fill="#FF6A00"/><ellipse cx="561" cy="760" rx="420" ry="300" fill="#B3121B"/></svg>`),
  )
    .png()
    .toBuffer();
const dist = (hex: string, [r, g, b]: [number, number, number]) => {
  const n = parseInt(hex.slice(1), 16);
  return Math.abs((n >> 16) - r) + Math.abs(((n >> 8) & 255) - g) + Math.abs((n & 255) - b);
};

describe("Phase 05.2 hotfix: product colours and palette provenance", () => {
  it("4. the product palette is measured inside the confirmed mask only (floor and banner pixels are excluded)", async () => {
    const original = await photo();
    const whole = await extractPalette(original);
    expect(whole.some((c) => dist(c.hex, [0x8c, 0x6e, 0x50]) < 40)).toBe(true); // whole photo: floor colour present
    const region = { method: "ELLIPSE_MASK" as const, rect: { x: 141 / 1122, y: 460 / 1402, w: 840 / 1122, h: 600 / 1402 }, fitCircle: false };
    const { png } = await renderRegion(original, region);
    const product = await extractPalette(png);
    expect(product.some((c) => dist(c.hex, [0xb3, 0x12, 0x1b]) < 40)).toBe(true);
    expect(product.some((c) => dist(c.hex, [0x8c, 0x6e, 0x50]) < 60)).toBe(false);
    expect(product.some((c) => dist(c.hex, [0xff, 0x6a, 0x00]) < 60)).toBe(false);
  });

  it("5. a round rug keeps its round shape: the ellipse output is transparent outside the product", async () => {
    const { raster } = await renderRegion(await photo(), { method: "ELLIPSE_MASK", rect: { x: 141 / 1122, y: 460 / 1402, w: 840 / 1122, h: 600 / 1402 }, fitCircle: false });
    const alphaAt = (x: number, y: number) => raster.data[(y * raster.width + x) * 4 + 3]!;
    expect(alphaAt(1, 1)).toBe(0); // corner outside the ellipse
    expect(alphaAt(Math.round(raster.width / 2), Math.round(raster.height / 2))).toBe(255);
  });

  it("6. the default four-corner ratio is only a placeholder: the editor requires the user to confirm the product ratio", () => {
    // defaultRegion still carries the photo ratio as a number (the schema needs one); the editor blocks it until confirmed.
    expect(defaultRegion("PERSPECTIVE_QUAD", 1122 / 1402)).toMatchObject({ outputAspect: 0.8 });
    const editor = readFileSync(path.resolve(import.meta.dirname, "../../src/components/normalize/region-editor.tsx"), "utf8");
    expect(editor).toMatch(/needsAspect = region\.method === "PERSPECTIVE_QUAD" && !aspectChosen/);
    expect(editor).toMatch(/const blocked = Boolean\(problem\) \|\| !loaded/);
  });

  it("1. regression: vector-effect is set on every overlay shape, never only on the parent group", () => {
    const editor = readFileSync(path.resolve(import.meta.dirname, "../../src/components/normalize/region-editor.tsx"), "utf8");
    expect(editor).not.toMatch(/<g[^>]*vectorEffect/);
    const shapes = editor.match(/<(polygon|rect|ellipse) \{\.\.\.NS\}/g) ?? [];
    expect(shapes.length).toBeGreaterThanOrEqual(6); // every method's overlay shape (incl. the V2.0 ellipse)
  });

  it("palette provenance: whole-image palettes are never labelled as product colours (except confirmed flat artwork)", () => {
    const p = [{ hex: "#112233" }, { hex: "#445566" }];
    const whole = { palette: p, imageSource: "ORIGINAL", technical: { paletteSource: "ORIGINAL" } };
    const product = { palette: p, imageSource: "NORMALIZED_PRODUCT", technical: { paletteSource: "NORMALIZED_PRODUCT" } };
    const deepOnProduct = { palette: p, imageSource: "ORIGINAL", technical: { paletteSource: "NORMALIZED_PRODUCT" } };
    expect(appliedPaletteOrigin(null, [whole], null)).toBeNull();
    expect(appliedPaletteOrigin(p, [whole], "PRODUCT_PHOTO")).toBe("WHOLE_IMAGE");
    expect(appliedPaletteOrigin(p, [whole], "FLAT_ARTWORK")).toBe("PRODUCT_REGION");
    expect(appliedPaletteOrigin(p, [product], "PRODUCT_PHOTO")).toBe("PRODUCT_REGION");
    expect(appliedPaletteOrigin(p, [deepOnProduct], null)).toBe("PRODUCT_REGION");
    expect(appliedPaletteOrigin([{ hex: "#000000" }], [whole], null)).toBe("UNKNOWN");
    expect(appliedPaletteOrigin([{ hex: "#112233" }, { hex: "#445566" }].map((c) => ({ hex: c.hex.toLowerCase() })), [product], null)).toBe("PRODUCT_REGION");
  });
});
