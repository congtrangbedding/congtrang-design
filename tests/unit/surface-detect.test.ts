/**
 * V1.4 PT-01.2 — Smart Auto Surface Detection on synthetic photos with a known geometry (no AI, no network).
 * Real-photo acceptance (Silicon F06 / F01) is done by the founder; these tests only lock the behaviour.
 */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { transferArtwork } from "@/modules/commercial/artwork-transfer";
import { packTemplateSchema } from "@/modules/commercial/pack-template";
import { compareSurfaces, detectSurface, templateFromDetection } from "@/modules/commercial/surface-detect";
import { applyHomography, homography } from "@/modules/normalize/geometry";
import { cameraQuad, MAT_ASPECT, MAT_SIZE, matTemplate, syntheticMat, toTestRaster } from "../helpers/synthetic-mat";

const S = MAT_SIZE;
/** Largest image distance (px) between two full geometries over artwork points visible in the photo. */
const visibleDriftPx = (a: { x: number; y: number }[], b: { x: number; y: number }[]) => {
  const u = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  const px = (q: { x: number; y: number }[]) => q.map((p) => ({ x: p.x * S, y: p.y * S })) as [typeof u[0], typeof u[0], typeof u[0], typeof u[0]];
  const Ha = homography(u, px(a));
  const Hb = homography(u, px(b));
  let m = 0;
  for (let i = 0; i <= 40; i++)
    for (let j = 0; j <= 40; j++) {
      const pa = applyHomography(Ha, { x: i / 40, y: j / 40 });
      if (pa.x < 0 || pa.y < 0 || pa.x > S || pa.y > S) continue;
      const pb = applyHomography(Hb, { x: i / 40, y: j / 40 });
      m = Math.max(m, Math.hypot(pa.x - pb.x, pa.y - pb.y));
    }
  return m;
};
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

  it("a cut mat seen by a real camera: the side outside the photo is reconstructed in perspective (PARTIAL), visible mask measured, full geometry outside the frame", async () => {
    const views = [
      { f: 0.85, tiltDeg: 52, yawDeg: 10, centre: [0.75, 0.35, 2.3] as [number, number, number] },
      { f: 1.6, tiltDeg: 45, yawDeg: 8, centre: [0.6, 0.3, 4] as [number, number, number] },
      { f: 4, tiltDeg: 30, yawDeg: 2, centre: [0.8, 0.2, 11] as [number, number, number] },
    ];
    for (const view of views) {
      const truth = cameraQuad(view);
      expect(truth[1].x).toBeGreaterThan(S); // right corners outside the photo
      const { png, template: gt } = await syntheticMat({ quadPx: truth });
      const det = detectSurface(await toTestRaster(png), { productAspect: MAT_ASPECT });
      expect(det.status).toBe("PARTIAL");
      expect(det.cropped).toBe(true);
      expect(det.sides.right.source).toBe("PERSPECTIVE");
      expect(det.reconstruction).toMatchObject({ side: "right", mode: "UNIQUE", alternatives: [] });
      expect(det.inner![1].x).toBeGreaterThan(1); // perspective points may lie outside the frame
      // Full geometry: visible artwork points within ≈ 1 % of the image of the true mapping.
      expect(visibleDriftPx(det.inner!, gt.quad)).toBeLessThan(13);
      // Visible surface mask = measured, clipped to the photo.
      const proposal = templateFromDetection(det, gt)!;
      expect(proposal.surfaceMode).toBe("POLYGON");
      expect(proposal.polygon.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true);
      const cmp = compareSurfaces(gt, { ...proposal, locks: [] }, 600, 600, S, S);
      expect(cmp.iou).toBeGreaterThan(0.99);
      // PARTIAL is a confident result: it can be saved by the admin's save without an extra check.
      expect(packTemplateSchema.safeParse(proposal).success).toBe(true);
    }
  });

  it("several perspectives fit (hand-placed geometry): no automatic corner — reference + alternatives for a one-time admin choice; the chosen one is kept next time", async () => {
    const { png } = await syntheticMat({ shiftX: 300 }); // right side outside the photo, quad not from a real camera
    const r = await toTestRaster(png);
    const noRatio = detectSurface(r);
    expect(noRatio.status).toBe("FAILED");
    expect(noRatio.notes[0]).toMatch(/Không đủ dữ liệu: cạnh phải nằm ngoài khung ảnh/);
    const det = detectSurface(r, { productAspect: MAT_ASPECT });
    expect(det.status).toBe("NEEDS_REVIEW");
    expect(det.reconstruction).toMatchObject({ side: "right", mode: "ESTIMATE" });
    expect(det.reconstruction!.alternatives.length).toBeGreaterThanOrEqual(2);
    expect(det.notes[0]).toMatch(/không xác định duy nhất/);
    const proposal = templateFromDetection(det, matTemplate(300))!;
    expect(proposal.detection).toMatchObject({ status: "NEEDS_REVIEW", reviewed: false });
    expect(packTemplateSchema.safeParse(proposal).success).toBe(false); // a person confirms first
    expect(packTemplateSchema.safeParse({ ...proposal, detection: { ...proposal.detection!, reviewed: true } }).success).toBe(true);
    // The admin's choice (any alternative) is consistent with the measurements → next detection keeps it (PARTIAL).
    const chosen = det.reconstruction!.alternatives[1]!;
    const again = detectSurface(r, { productAspect: MAT_ASPECT, hintQuad: chosen });
    expect(again.status).toBe("PARTIAL");
    expect(again.reconstruction!.mode).toBe("KEPT");
    expect(again.inner![1].x).toBeCloseTo(chosen[1].x, 2);
    // A kept configuration that contradicts the measured sides is never "confirmed" automatically.
    const wrong = detectSurface(r, { productAspect: MAT_ASPECT, hintQuad: matTemplate(300).quad.map((p) => ({ x: p.x + 0.004, y: p.y - 0.003 })) as typeof chosen });
    expect(wrong.status).toBe("NEEDS_REVIEW");
    expect(wrong.sides.right.source).toBe("HINT");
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
