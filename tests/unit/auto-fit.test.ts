/**
 * V1.4 PT-01.2 — Smart Auto Fit (pure; synthetic artworks, no AI). STRICT stays the default: cover only for a matching
 * ratio, background extension only for a simple edge background, never an automatic crop or stretch.
 */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { transferArtwork } from "@/modules/commercial/artwork-transfer";
import { autoFitPlan, physicalRatioCheck, sizesMatchingArtwork } from "@/modules/commercial/auto-fit";
import { packTemplateSchema } from "@/modules/commercial/pack-template";
import { toTestRaster } from "../helpers/synthetic-mat";

const W = 1500;
const H = 1000;
const txt = (x: number, y: number, s: string, size = 120, anchor = "middle") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial" font-weight="700" font-size="${size}" fill="#B3121F">${s}</text>`;
const art = async (body: string, w = W, h = H) => {
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#F6EBD9"/>${body}</svg>`)).png().toBuffer();
  const small = await toTestRaster(await sharp(png).resize({ width: 512, height: 512, fit: "inside" }).png().toBuffer());
  return { png, small };
};

describe("PT-01.2 Smart Auto Fit", () => {
  it("3:2 artwork on a 1.609 template: simple background → EXTEND (left / right), needs acceptance; nothing cropped automatically", async () => {
    const { small } = await art(`${txt(750, 470, "LỘC ĐẾN NHÀ")}${txt(750, 620, "Xuân 2027", 80)}`);
    const p = autoFitPlan(small, { width: W, height: H }, 1.609);
    expect(p).toMatchObject({ decision: "EXTEND", fit: "EXTEND", extendEdges: ["LEFT", "RIGHT"], needsAcceptance: true, deviationPct: 6.8 });
    expect(p.extendPerSidePct).toBeCloseTo(3.6, 1);
    expect(p.coverCutEdges).toEqual(["TOP", "BOTTOM"]);
    expect(p.reasons.join(" ")).toMatch(/STRICT không tự cắt/);
  });

  it("a border frame near the edge, or text touching it, blocks the extension with a clear reason", async () => {
    const frame = await art(`<rect x="30" y="30" width="${W - 60}" height="${H - 60}" fill="none" stroke="#B3121F" stroke-width="16"/>${txt(750, 520, "LỘC ĐẾN NHÀ")}`);
    const pf = autoFitPlan(frame.small, { width: W, height: H }, 1.609);
    expect(pf.decision).toBe("NONE");
    expect(pf.fit).toBeNull();
    expect(pf.reasons.join(" ")).toMatch(/khung \/ đường viền cách mép/);
    expect(pf.coverCutHasContent).toBe(true);
    const touching = await art(`${txt(8, 520, "LỘC", 160, "start")}${txt(W - 8, 520, "NHÀ", 160, "end")}`);
    const pt = autoFitPlan(touching.small, { width: W, height: H }, 1.609);
    expect(pt.decision).toBe("NONE");
    expect(pt.reasons.join(" ")).toMatch(/chạm mép/);
    // Text a few % from the edge is kept as it is: extension allowed, with a layout note.
    const near = await art(`${txt(70, 520, "LỘC", 140, "start")}${txt(W - 70, 520, "NHÀ", 140, "end")}`);
    const pn = autoFitPlan(near.small, { width: W, height: H }, 1.609);
    expect(pn.decision).toBe("EXTEND");
    expect(pn.reasons.join(" ")).toMatch(/gần mép trái \/ phải/);
  });

  it("exact ratio → EXACT cover; too much extension → NONE; wider artwork extends top / bottom", async () => {
    const exact = await art(txt(805, 520, "LỘC"), 1609, 1000);
    expect(autoFitPlan(exact.small, { width: 1609, height: 1000 }, 1.609)).toMatchObject({ decision: "EXACT", fit: "COVER" });
    const square = await art(txt(500, 520, "LỘC"), 1000, 1000);
    const ps = autoFitPlan(square.small, { width: 1000, height: 1000 }, 1.609);
    expect(ps.decision).toBe("NONE");
    expect(ps.reasons.join(" ")).toMatch(/vượt giới hạn 10%/);
    const wide = await art(txt(900, 520, "LỘC"), 1800, 1000);
    expect(autoFitPlan(wide.small, { width: 1800, height: 1000 }, 1.609)).toMatchObject({ decision: "EXTEND", extendEdges: ["TOP", "BOTTOM"] });
  });

  it("EXTEND render repeats the edge background: content kept, nothing outside the surface changed", async () => {
    const { png } = await art(txt(750, 520, "LỘC ĐẾN NHÀ"));
    const src = await toTestRaster(await sharp({ create: { width: 600, height: 600, channels: 3, background: { r: 236, g: 224, b: 206 } } }).png().toBuffer());
    const t = packTemplateSchema.parse({ schemaVersion: "pack-template-1.0", mappingMode: "PERSPECTIVE", quad: [{ x: 0.1, y: 0.3 }, { x: 0.9, y: 0.3 }, { x: 0.9, y: 0.797 }, { x: 0.1, y: 0.797 }], productAspect: 1.609, surfaceMode: "FROM_QUAD", edgeInset: 0, cornerRadius: 0, shading: { mode: "NONE", regions: 6, strength: 1 } });
    const out = transferArtwork(src, await toTestRaster(png), t, { fit: "EXTEND", offsetX: 0.5, offsetY: 0.5, background: "#000000" });
    expect(out.changedOutside).toBe(0);
    expect(out.window.scaleNote).toBe("mở rộng nền mép hai bên");
    // Extended strip (near the left edge of the surface) = the artwork background, never the black CONTAIN colour.
    const i = (330 * 600 + 64) * 4;
    expect(out.raster.data[i]!).toBeGreaterThan(230);
  });

  it("template ratio vs VERIFIED sizes (approved profile only); sizes matching the artwork are information only", () => {
    const sizes = [
      { label: "40 × 60 cm", widthCm: 40, heightCm: 60, shape: "RECTANGLE" as const },
      { label: "50 × 80 cm", widthCm: 50, heightCm: 80, shape: "RECTANGLE" as const },
    ];
    expect(physicalRatioCheck(1.609, sizes, true)).toMatchObject({ status: "MATCH", size: "50 × 80 cm" });
    expect(physicalRatioCheck(1.75, sizes, true).status).toBe("NO_MATCH");
    expect(physicalRatioCheck(1.609, sizes, false).status).toBe("NO_DATA");
    expect(physicalRatioCheck(1.609, [], true).status).toBe("NO_DATA");
    expect(sizesMatchingArtwork(1.5, sizes, true)).toEqual(["40 × 60 cm"]);
    expect(sizesMatchingArtwork(1.5, sizes, false)).toEqual([]);
  });
});
