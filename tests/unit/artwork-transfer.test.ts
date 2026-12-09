import { describe, expect, it } from "vitest";
import { surfaceCoverage, transferArtwork } from "@/modules/commercial/artwork-transfer";
import { artworkWindow, defaultTemplate, frontalAspect, packTemplateSchema, roundedRectDistance, surfaceOutline, templateReadiness, templateWarnings, type PackTemplate } from "@/modules/commercial/pack-template";
import { applyHomography, homography, type Raster } from "@/modules/normalize/geometry";

/**
 * Synthetic "product photo" (test-only): beige floor, a dark caption bar at the top, and a mat in perspective whose
 * print has two flat colour regions (left dark, right light) with a fine deterministic grain and a soft light gradient.
 */
const QUAD: PackTemplate["quad"] = [
  { x: 0.15, y: 0.45 },
  { x: 0.88, y: 0.4 },
  { x: 0.95, y: 0.9 },
  { x: 0.08, y: 0.92 },
];
const ASPECT = 1.8;
function scene(size: number): Raster {
  const data = new Uint8ClampedArray(size * size * 4);
  const H = homography(
    QUAD.map((p) => ({ x: p.x * size, y: p.y * size })),
    [
      { x: 0, y: 0 },
      { x: ASPECT, y: 0 },
      { x: ASPECT, y: 1 },
      { x: 0, y: 1 },
    ],
  );
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      let c = [236, 224, 206];
      if (y < size * 0.08 && x > size * 0.2 && x < size * 0.8) c = [70, 30, 20]; // caption (typography)
      const q = applyHomography(H, { x: x + 0.5, y: y + 0.5 });
      if (q.x >= 0 && q.x <= ASPECT && q.y >= 0 && q.y <= 1) {
        const edge = q.x < 0.02 || q.x > ASPECT - 0.02 || q.y < 0.02 || q.y > 0.98;
        const grain = ((x * 7919 + y * 104729) % 13) - 6; // fine texture ±6
        const light = 0.85 + 0.25 * (x / size); // light gradient
        const base = edge ? [20, 20, 20] : q.x < ASPECT / 2 ? [80, 80, 85] : [215, 205, 190];
        c = base.map((v) => (edge ? v : Math.max(0, Math.min(255, v * light + grain))));
      }
      data[o] = c[0]!;
      data[o + 1] = c[1]!;
      data[o + 2] = c[2]!;
      data[o + 3] = 255;
    }
  return { data, width: size, height: size };
}
const flat = (w: number, h: number, rgb: [number, number, number]): Raster => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { data, width: w, height: h };
};
const template = (o: Partial<PackTemplate> = {}): PackTemplate =>
  packTemplateSchema.parse({ ...defaultTemplate(), quad: QUAD, productAspect: ASPECT, edgeInset: 0.03, cornerRadius: 0.02, shading: { mode: "FLAT_REGIONS", regions: 2, strength: 1 }, ...o });

describe("PT-01 — template geometry", () => {
  it("schema: corners may lie outside the image; surface polygon / locks stay inside; unknown keys rejected", () => {
    expect(packTemplateSchema.safeParse({ ...defaultTemplate(), quad: [{ x: -0.1, y: 0.4 }, { x: 1.2, y: 0.3 }, { x: 1.1, y: 0.9 }, { x: 0.1, y: 0.95 }] }).success).toBe(true);
    expect(packTemplateSchema.safeParse({ ...defaultTemplate(), locks: [[{ x: 1.2, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 }]] }).success).toBe(false);
    expect(packTemplateSchema.safeParse({ ...defaultTemplate(), surfaceMode: "POLYGON", polygon: [] }).success).toBe(false);
    expect(packTemplateSchema.safeParse({ ...defaultTemplate(), extra: 1 }).success).toBe(false);
  });

  it("rounded inset rectangle distance; outline follows the quad; frontal aspect suggestion", () => {
    const t = { productAspect: 2, edgeInset: 0.05, cornerRadius: 0.1 };
    expect(roundedRectDistance(1, 0.5, t)).toBeLessThan(0);
    expect(roundedRectDistance(0.02, 0.5, t)).toBeGreaterThan(0); // inside the edge band
    expect(roundedRectDistance(0.06, 0.06, t)).toBeGreaterThan(0); // cut by the rounded corner
    const o = surfaceOutline(template(), 1000, 1000);
    expect(o.length).toBeGreaterThan(20);
    expect(o.every((p) => p.x > 0.05 && p.x < 0.97 && p.y > 0.38 && p.y < 0.93)).toBe(true);
    expect(frontalAspect([{ x: 0.1, y: 0.4 }, { x: 0.9, y: 0.4 }, { x: 0.9, y: 0.8 }, { x: 0.1, y: 0.8 }], 1000, 1000)).toBe(2);
  });

  it("artwork placement never stretches: COVER crops, CONTAIN pads, both keep the artwork ratio", () => {
    const c = artworkWindow(2000, 1000, 1.6, { fit: "COVER", offsetX: 0.5, offsetY: 0.5, background: "#FFFFFF" });
    expect(c.w / c.h).toBeCloseTo(1.6, 5);
    expect(c.h).toBe(1000);
    expect(c.x).toBeCloseTo(200, 5);
    const left = artworkWindow(2000, 1000, 1.6, { fit: "COVER", offsetX: 0, offsetY: 0.5, background: "#FFFFFF" });
    expect(left.x).toBe(0);
    const p = artworkWindow(1000, 1000, 1.6, { fit: "CONTAIN", offsetX: 0.5, offsetY: 0.5, background: "#FFFFFF" });
    expect(p.w / p.h).toBeCloseTo(1.6, 5);
    expect(p.x).toBeLessThan(0); // padded on both sides, nothing cropped
  });

  it("warnings: logo zone and corners outside the frame; readiness statuses stay separate", () => {
    const w = templateWarnings(template({ quad: [{ x: 0.1, y: 0.05 }, { x: 1.2, y: 0.05 }, { x: 1.2, y: 0.6 }, { x: 0.1, y: 0.6 }] }), 1000, 1000).join(" ");
    expect(w).toMatch(/logo/);
    expect(w).toMatch(/ngoài khung/);
    const base = { hasImage: true, manualQcComplete: false, imageSha256: "a", slotPublishable: false };
    expect(templateReadiness({ ...base, template: null })).toMatchObject({ mapped: false, readyAsTemplate: false });
    expect(templateReadiness({ ...base, template: { renderCheck: "PASS", sourceSha256: "a" } })).toMatchObject({ mapped: true, renderCheck: "PASS", readyAsTemplate: true, designQc: "INCOMPLETE", publishable: false });
    expect(templateReadiness({ ...base, template: { renderCheck: "PASS", sourceSha256: "b" } })).toMatchObject({ sourceChanged: true, mapped: false, renderCheck: "NOT_CHECKED", readyAsTemplate: false });
  });
});

describe("PT-01 — artwork transfer engine (deterministic, no AI)", () => {
  const src = scene(400);
  it("pixels outside the surface mask are byte-identical (caption, floor, edge band)", () => {
    const r = transferArtwork(src, flat(360, 200, [200, 20, 30]), template(), { fit: "COVER", offsetX: 0.5, offsetY: 0.5, background: "#FFFFFF" });
    expect(r.changedOutside).toBe(0);
    const { alpha } = surfaceCoverage(template(), 400, 400);
    let outside = 0;
    for (let i = 0; i < 400 * 400; i++)
      if (alpha[i] === 0) {
        outside++;
        for (let c = 0; c < 4; c++) expect(r.raster.data[i * 4 + c]).toBe(src.data[i * 4 + c]);
      }
    expect(outside).toBeGreaterThan(80000);
    // Caption pixels untouched.
    const o = (10 * 400 + 200) * 4;
    expect([...r.raster.data.slice(o, o + 3)]).toEqual([70, 30, 20]);
  });

  it("the new artwork replaces the old print and no ghost of the old regions remains", () => {
    const r = transferArtwork(src, flat(360, 200, [128, 128, 128]), template(), { fit: "COVER", offsetX: 0.5, offsetY: 0.5, background: "#FFFFFF" });
    // Sample the same image column band left / right of the old region border, inside the surface.
    const H = homography(
      [
        { x: 0, y: 0 },
        { x: ASPECT, y: 0 },
        { x: ASPECT, y: 1 },
        { x: 0, y: 1 },
      ],
      QUAD.map((p) => ({ x: p.x * 400, y: p.y * 400 })),
    );
    const meanAt = (u: number, img: Raster) => {
      let s = 0;
      let n = 0;
      for (let v = 0.3; v <= 0.7; v += 0.02) {
        const p = applyHomography(H, { x: u, y: v });
        const o = (Math.floor(p.y) * 400 + Math.floor(p.x)) * 4;
        s += (img.data[o]! + img.data[o + 1]! + img.data[o + 2]!) / 3;
        n++;
      }
      return s / n;
    };
    const oldContrast = Math.abs(meanAt(0.8, src) - meanAt(1.0, src));
    const newContrast = Math.abs(meanAt(0.8, r.raster) - meanAt(1.0, r.raster));
    expect(oldContrast).toBeGreaterThan(80); // the old print had a strong border here
    expect(newContrast).toBeLessThan(oldContrast * 0.1); // ghost < 10 % of the old contrast
    // Material grain is kept: the flat artwork is not perfectly flat on the surface.
    const vals: number[] = [];
    for (let k = 0; k < 200; k++) {
      const p = applyHomography(H, { x: 1.2 + (k % 20) * 0.01, y: 0.4 + Math.floor(k / 20) * 0.01 });
      vals.push(r.raster.data[(Math.floor(p.y) * 400 + Math.floor(p.x)) * 4]!);
    }
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
    expect(sd).toBeGreaterThan(0.8);
    expect(Math.abs(mean - 128)).toBeLessThan(40);
  });

  it("the same normalised template gives the same mask on the original and on the 800 × 800 copy", () => {
    const t = template();
    const a = surfaceCoverage(t, 1254, 1254).alpha;
    const b = surfaceCoverage(t, 800, 800).alpha;
    let agree = 0;
    let total = 0;
    for (let y = 0; y < 800; y += 4)
      for (let x = 0; x < 800; x += 4) {
        const ia = a[Math.floor(((y + 0.5) * 1254) / 800) * 1254 + Math.floor(((x + 0.5) * 1254) / 800)]! >= 0.5;
        const ib = b[y * 800 + x]! >= 0.5;
        total++;
        if (ia === ib) agree++;
      }
    expect(agree / total).toBeGreaterThan(0.995);
  });

  it("locked areas (occlusion) are never painted; shading NONE prints flat", () => {
    const lock = [{ x: 0.4, y: 0.6 }, { x: 0.6, y: 0.6 }, { x: 0.6, y: 0.8 }, { x: 0.4, y: 0.8 }];
    const r = transferArtwork(src, flat(360, 200, [10, 200, 10]), template({ locks: [lock] }), { fit: "COVER", offsetX: 0.5, offsetY: 0.5, background: "#FFFFFF" });
    const o = (Math.floor(0.7 * 400) * 400 + Math.floor(0.5 * 400)) * 4;
    expect([...r.raster.data.slice(o, o + 4)]).toEqual([...src.data.slice(o, o + 4)]);
    const f = transferArtwork(src, flat(360, 200, [10, 200, 10]), template({ shading: { mode: "NONE", regions: 2, strength: 1 } }), { fit: "COVER", offsetX: 0.5, offsetY: 0.5, background: "#FFFFFF" });
    const o2 = (Math.floor(0.7 * 400) * 400 + Math.floor(0.3 * 400)) * 4;
    expect([...f.raster.data.slice(o2, o2 + 3)]).toEqual([10, 200, 10]);
  });
});
