/**
 * V1.4 PT-01.2 — Smart Auto Surface Detection through the server service (LOCAL stack, synthetic photos, no AI call).
 * Detection stores nothing and never touches the pack image; saving a low-confidence region needs a person's check.
 */
import { describe, expect, it } from "vitest";
import { createImagePack, uploadImagePackImage } from "@/modules/commercial/image-pack-service";
import { defaultTemplate } from "@/modules/commercial/pack-template";
import { detectTemplateSurface, saveTemplateVersion } from "@/modules/commercial/pack-template-service";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { cameraQuad, MAT_ASPECT, syntheticMat } from "../helpers/synthetic-mat";
import { rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const count = async (sql: string) => Number((await rawQuery<{ n: string }>(sql))[0]!.n);

describe("PT-01.2 — detectTemplateSurface", () => {
  it("detects, stores nothing, keeps the source; saved detected config is compared on the next run; NEEDS_REVIEW needs a check", async () => {
    const usage = await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`);
    const pack = await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "NEUTRAL", name: "Auto surface" });
    const { png } = await syntheticMat();
    const { image } = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F06" }, { data: png, filename: "S06.png" });
    const objects = await count(`SELECT count(*)::text AS n FROM storage.objects`);
    const base = { ...defaultTemplate(), productAspect: MAT_ASPECT };

    const r = await detectTemplateSurface(ctx.viewer, image.id, base, { useHint: false });
    expect(r.detection.status).toBe("DETECTED");
    expect(r.proposal!.productAspect).toBe(MAT_ASPECT);
    expect(r.proposal!.detection).toMatchObject({ status: "DETECTED", reviewed: false });
    expect(r.comparison).toBeNull();
    expect(r.rimSourcePx).toBeGreaterThan(2);
    expect(await count(`SELECT count(*)::text AS n FROM storage.objects`)).toBe(objects);
    expect(await count(`SELECT count(*)::text AS n FROM "CommercialPackTemplate"`)).toBe(0);

    // Saved by a person (saving = acceptance), then the next detection is compared with it.
    const saved = await saveTemplateVersion(ctx.editor, image.id, { ...r.proposal!, detection: { ...r.proposal!.detection!, reviewed: true } });
    expect(saved.versionNumber).toBe(1);
    const again = await detectTemplateSurface(ctx.editor, image.id, saved.config, { useHint: true });
    expect(again.comparison).toMatchObject({ versionNumber: 1 });
    expect(again.comparison!.iou).toBeGreaterThan(0.999);
    expect(again.comparison!.maxCornerPx).toBeLessThan(0.5);

    // A photo that cuts the mat. Without a confirmed ratio: not enough data. With it: several perspectives fit this
    // hand-placed geometry → reference + alternatives, a person confirms once; kept corners from the person → used.
    const cut = await syntheticMat({ shiftX: 300 });
    const { image: img2 } = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F01" }, { data: cut.png, filename: "S01.png" });
    const review = await detectTemplateSurface(ctx.editor, img2.id, base, { useHint: false });
    expect(review.detection.status).toBe("NEEDS_REVIEW");
    expect(review.detection.reconstruction).toMatchObject({ side: "right", mode: "ESTIMATE" });
    await expect(saveTemplateVersion(ctx.editor, img2.id, review.proposal)).rejects.toThrow(/cần xác nhận phối cảnh/);
    const ok = await saveTemplateVersion(ctx.editor, img2.id, { ...review.proposal!, detection: { ...review.proposal!.detection!, reviewed: true } });
    expect((ok.config as { detection: { status: string; reviewed: boolean } }).detection).toMatchObject({ status: "NEEDS_REVIEW", reviewed: true });
    const kept = await detectTemplateSurface(ctx.editor, img2.id, ok.config, { useHint: true });
    expect(kept.detection.status).toBe("PARTIAL");
    expect(kept.detection.reconstruction!.mode).toBe("KEPT");

    // A real-camera photo cut by the frame → reconstructed uniquely (PARTIAL), savable without an extra check.
    const cam = await syntheticMat({ quadPx: cameraQuad({ f: 1.6, tiltDeg: 45, yawDeg: 8, centre: [0.6, 0.3, 4] }) });
    const { image: img3 } = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F02" }, { data: cam.png, filename: "S02.png" });
    const partial = await detectTemplateSurface(ctx.editor, img3.id, base, { useHint: false });
    expect(partial.detection.status).toBe("PARTIAL");
    expect((await saveTemplateVersion(ctx.editor, img3.id, partial.proposal)).versionNumber).toBe(1);

    // Pack images unchanged; no AI request.
    const sha = await rawQuery<{ sha256: string; id: string }>(`SELECT id, sha256 FROM "CommercialImagePackImage" WHERE id IN ($1, $2)`, [image.id, img2.id]);
    expect(sha.find((x) => x.id === image.id)!.sha256).toBe(image.sha256);
    expect(sha.find((x) => x.id === img2.id)!.sha256).toBe(img2.sha256);
    expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(usage);
  });
});
