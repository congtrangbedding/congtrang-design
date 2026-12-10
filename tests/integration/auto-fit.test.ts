/**
 * V1.4 PT-01.2 — Smart Auto Fit server guards (LOCAL stack, synthetic images, no AI call): background extension is
 * rendered only when the analysis allows it and is stored only after a person accepted it; the source never changes.
 */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createImagePack, uploadImagePackImage } from "@/modules/commercial/image-pack-service";
import { planAutoFit, previewTemplate, saveTemplateVersion, storeTestRender } from "@/modules/commercial/pack-template-service";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { rawQuery } from "../helpers/supabase-test";
import { matTemplate, syntheticMat } from "../helpers/synthetic-mat";

const ctx = setupIntegrationEnv();
const count = async (sql: string) => Number((await rawQuery<{ n: string }>(sql))[0]!.n);
const art = (body: string) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1000"><rect width="1500" height="1000" fill="#F6EBD9"/>${body}<text x="750" y="520" text-anchor="middle" font-family="Arial" font-weight="700" font-size="120" fill="#B3121F">LỘC ĐẾN NHÀ</text></svg>`)).png().toBuffer();

describe("PT-01.2 — Smart Auto Fit guards", () => {
  it("EXTEND only for a simple edge background; stored render only after acceptance; source unchanged; no AI", async () => {
    const usage = await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`);
    const pack = await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "NEUTRAL", name: "Auto fit" });
    const { png } = await syntheticMat();
    const { image } = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F06" }, { data: png, filename: "S06.png" });
    const tpl = await saveTemplateVersion(ctx.editor, image.id, { ...matTemplate(), productAspect: 1.609 });
    const simple = await art("");
    const framed = await art(`<rect x="30" y="30" width="1440" height="940" fill="none" stroke="#B3121F" stroke-width="16"/>`);

    const [ps, pf] = [(await planAutoFit(simple, [1.609]))[0]!, (await planAutoFit(framed, [1.609]))[0]!];
    expect(ps.decision).toBe("EXTEND");
    expect(pf.decision).toBe("NONE");
    const objects = await count(`SELECT count(*)::text AS n FROM storage.objects`);

    const pv = await previewTemplate(ctx.viewer, image.id, tpl.config, { fit: "EXTEND" }, simple);
    expect(pv.stats.changedOutside).toBe(0);
    expect(pv.stats.fitNote).toBe("mở rộng nền mép hai bên");
    await expect(previewTemplate(ctx.viewer, image.id, tpl.config, { fit: "EXTEND" }, framed)).rejects.toThrow(/Không thể mở rộng nền/);
    expect(await count(`SELECT count(*)::text AS n FROM storage.objects`)).toBe(objects); // previews store nothing

    await expect(storeTestRender(ctx.editor, tpl.id, { fit: "EXTEND" }, simple)).rejects.toThrow(/chưa được nghiệm thu/);
    const stored = await storeTestRender(ctx.editor, tpl.id, { fit: "EXTEND", extendAccepted: true }, simple);
    expect(stored.key).toMatch(/^templates\//);

    expect((await rawQuery<{ sha256: string }>(`SELECT sha256 FROM "CommercialImagePackImage" WHERE id = $1`, [image.id]))[0]!.sha256).toBe(image.sha256);
    expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(usage);
  });
});
