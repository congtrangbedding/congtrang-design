/**
 * V1.4 PT-01.2 — Smart Auto Surface Detection on synthetic photos with a known geometry (no AI, no network).
 * Real-photo acceptance (Silicon F06 / F01) is done by the founder; these tests only lock the behaviour.
 */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { transferArtwork } from "@/modules/commercial/artwork-transfer";
import { packTemplateSchema } from "@/modules/commercial/pack-template";
import { compareSurfaces, detectSurface, templateFromDetection } from "@/modules/commercial/surface-detect";
import { MAT_ASPECT, MAT_SIZE, syntheticMat, toTestRaster } from "../helpers/synthetic-mat";

const S = MAT_SIZE;
const cornerErr = (a: { x: number; y: number }[], b: { x: number; y: number }[]) => Math.max(...a.map((p, i) => Math.hypot((p.x - b[i]!.x) * S, (p.y - b[i]!.y) * S)));

describe("PT-01.2 Smart Auto Surface Detection", () => {
  it("finds the printed surface, 4 corners, corner radius and the protected rim of a full mat (DETECTED)", async () => {
    const { png, template: gt } = await syntheticMat();
    const det = detectSurface(await toTestRaster(png), { productAspect: MAT_ASPECT });
    expect(det.status).toBe("DETECTED");
    expect(det.confidence).toBeGreaterThanOrEqual(0.85);
    expect(det.cropped).toBe(false);
    expect(Object.values(det.sides).every((s) => s.source === "RIM")).toBe(true);
    expect(cornerErr(det.inner!, gt.quad)).toBeLessThan(2);
    expect(det.cornerRadius!).toBeGreaterThan(0.085);
    expect(det.cornerRadius!).toBeLessThan(0.135);
    expect(det.rimPx!).toBeGreaterThan(2);
    // The outer outline (rim) lies outside the printed surface.
    expect(det.outer![0]!.x).toBeLessThan(det.inner![0]!.x);
    expect(det.outer![2]!.y).toBeGreaterThan(det.inner![2]!.y);
    // The physical ratio is never taken from the photo.
    const proposal = templateFromDetection(det, { ...gt, productAspect: 1.5, locks: [[{ x: 0.5, y: 0.6 }, { x: 0.55, y: 0.6 }, { x: 0.55, y: 0.65 }]] })!;
    expect(proposal.productAspect).toBe(1.5);
    expect(proposal.locks).toHaveLength(1);
    expect(proposal.edgeInset).toBe(0);
    expect(proposal.detection).toMatchObject({ status: "DETECTED", reviewed: false });
    const cmp = compareSurfaces(gt, { ...proposal, productAspect: MAT_ASPECT, locks: [] }, 600, 600, S, S);
    expect(cmp.iou).toBeGreaterThan(0.985);
  });

  it("the detected template replaces only the print: rim, floor, text and shadow stay byte-identical", async () => {
    const { png } = await syntheticMat();
    const src = await toTestRaster(png);
    const det = detectSurface(src, { productAspect: MAT_ASPECT });
    const t = templateFromDetection(det, (await syntheticMat()).template)!;
    const art = await toTestRaster(await sharp({ create: { width: 1872, height: 1000, channels: 3, background: { r: 179, g: 18, b: 31 } } }).png().toBuffer());
    const out = transferArtwork(src, art, t, { fit: "COVER", offsetX: 0.5, offsetY: 0.5, background: "#FFFFFF" });
    expect(out.changedOutside).toBe(0);
    // Pixels just outside the outer outline (rim centre line) and in the text area are unchanged.
    const same = (x: number, y: number) => [0, 1, 2].every((c) => out.raster.data[(y * S + x) * 4 + c] === src.data[(y * S + x) * 4 + c]);
    expect(same(640, 250)).toBe(true); // text
    // Left side at row 800 (interpolated along the slanted side): a point in the middle of the rim band.
    const along = (q: { x: number; y: number }[], y: number) => {
      const a = q[0]!;
      const b = q[3]!;
      return (a.x + ((y / S - a.y) / (b.y - a.y)) * (b.x - a.x)) * S;
    };
    const ox = Math.floor((along(det.outer!, 800) + along(det.inner!, 800)) / 2);
    expect(along(det.inner!, 800) - along(det.outer!, 800)).toBeGreaterThan(2);
    expect(same(ox, 800)).toBe(true); // left rim
    // Inside: the old print is gone (red artwork with the lighting layer).
    const i = (800 * S + 640) * 4;
    expect(out.raster.data[i]!).toBeGreaterThan(out.raster.data[i + 1]! + 60);
  });

  it("a mat cut by the frame is never guessed: FAILED without kept corners, NEEDS_REVIEW with them", async () => {
    const { png, template } = await syntheticMat({ shiftX: 300 }); // right side outside the photo
    const r = await toTestRaster(png);
    const noHint = detectSurface(r, { productAspect: MAT_ASPECT });
    expect(noHint.status).toBe("FAILED");
    expect(noHint.cropped).toBe(true);
    expect(noHint.notes[0]).toMatch(/không suy đoán góc nằm ngoài khung/);
    const hint = template.quad.map((p) => ({ x: p.x + 0.004, y: p.y - 0.003 })) as typeof template.quad;
    const det = detectSurface(r, { productAspect: MAT_ASPECT, hintQuad: hint });
    expect(det.status).toBe("NEEDS_REVIEW");
    expect(det.sides.right.source).toBe("HINT");
    expect(det.sides.left.source).toBe("RIM");
    expect(det.notes.join(" ")).toMatch(/ngoài khung ảnh: giữ góc hiện tại/);
    // Visible corners measured; kept corners stay on the measured top / bottom lines.
    expect(Math.hypot((det.inner![0]!.x - template.quad[0].x) * S, (det.inner![0]!.y - template.quad[0].y) * S)).toBeLessThan(2.5);
    const proposal = templateFromDetection(det, { ...template, quad: hint })!;
    expect(proposal.detection).toMatchObject({ status: "NEEDS_REVIEW", reviewed: false });
    // A low-confidence region cannot be saved before a person checks it.
    expect(packTemplateSchema.safeParse(proposal).success).toBe(false);
    expect(packTemplateSchema.safeParse({ ...proposal, detection: { ...proposal.detection!, reviewed: true } }).success).toBe(true);
  });

  it("no thin dark rim (e.g. felt) or a filled black object → FAILED, manual setup", async () => {
    const { png } = await syntheticMat({ rim: false });
    expect(detectSurface(await toTestRaster(png)).status).toBe("FAILED");
    const box = await sharp({ create: { width: 800, height: 800, channels: 3, background: { r: 236, g: 224, b: 206 } } })
      .composite([{ input: await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 10, g: 10, b: 10 } } }).png().toBuffer(), left: 200, top: 250 }])
      .png()
      .toBuffer();
    const d = detectSurface(await toTestRaster(box));
    expect(d.status).toBe("FAILED");
    expect(d.inner).toBeNull();
  });

  it("corner refinement: the outline is traced at each rounded corner, separate from the 4 perspective points, and does not depend on the declared ratio", async () => {
    const { png, template: gt } = await syntheticMat();
    const r = await toTestRaster(png);
    for (const declared of [MAT_ASPECT, 1.609]) {
      const det = detectSurface(r, { productAspect: declared });
      expect(det.corners.map((c) => c.method)).toEqual(["TRACED", "TRACED", "TRACED", "TRACED"]);
      expect(det.outline!.length).toBeGreaterThan(100);
      const proposal = templateFromDetection(det, { ...gt, productAspect: declared })!;
      expect(proposal.surfaceMode).toBe("POLYGON");
      expect(proposal.quad).toHaveLength(4); // perspective points kept for the mapping
      // The traced printed surface matches the known geometry even with a wrong declared ratio (1.609 vs 1.872).
      const cmp = compareSurfaces(gt, { ...proposal, locks: [] }, 600, 600, S, S);
      expect(cmp.iou).toBeGreaterThan(0.99);
      expect(cmp.missedShare).toBeLessThan(0.006);
      expect(cmp.extraShare).toBeLessThan(0.006);
    }
  });

  it("old templates without detection metadata stay valid", () => {
    const old = { schemaVersion: "pack-template-1.0", mappingMode: "PERSPECTIVE", quad: [{ x: 0.1, y: 0.4 }, { x: 0.9, y: 0.4 }, { x: 0.9, y: 0.85 }, { x: 0.1, y: 0.85 }], productAspect: 1.5, surfaceMode: "FROM_QUAD", edgeInset: 0.01, cornerRadius: 0.05, shading: { mode: "FLAT_REGIONS", regions: 6, strength: 1 } };
    expect(packTemplateSchema.safeParse(old).success).toBe(true);
    expect(packTemplateSchema.safeParse({ ...old, detection: { version: "x", status: "FAILED", confidence: 0, reviewed: true } }).success).toBe(false);
  });
});
