/**
 * V1.4 PT-01 — Template Editor on the LOCAL stack (synthetic images; never production).
 * Template versions are insert-only metadata; the pack image file is never modified; render checks need a stored test
 * render; viewers cannot write; no AI usage.
 */
import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { commercialStorage } from "@/lib/storage/supabase";
import { createImagePack, getImagePackWorkspace, uploadImagePackImage } from "@/modules/commercial/image-pack-service";
import { defaultTemplate } from "@/modules/commercial/pack-template";
import { getTemplateWorkspace, listTemplateOverview, previewTemplate, saveTemplateVersion, setRenderCheck, storeTestRender } from "@/modules/commercial/pack-template-service";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const count = async (t: string) => Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "${t}"`))[0]!.n);
/** Test photo: floor + caption + a two-colour mat (frontal). */
async function photo(size: number) {
  const s = size;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}"><rect width="${s}" height="${s}" fill="#ECE0CE"/>
    <rect x="${s * 0.2}" y="${s * 0.03}" width="${s * 0.6}" height="${s * 0.05}" fill="#461E14"/>
    <rect x="${s * 0.1}" y="${s * 0.45}" width="${s * 0.8}" height="${s * 0.44}" rx="${s * 0.03}" fill="#141414"/>
    <rect x="${s * 0.11}" y="${s * 0.46}" width="${s * 0.39}" height="${s * 0.42}" fill="#50505A"/>
    <rect x="${s * 0.5}" y="${s * 0.46}" width="${s * 0.39}" height="${s * 0.42}" fill="#D7CDBE"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
const artwork = () => sharp({ create: { width: 900, height: 500, channels: 3, background: { r: 179, g: 18, b: 31 } } }).png().toBuffer();
const tpl = () => ({
  ...defaultTemplate(),
  quad: [
    { x: 0.1, y: 0.45 },
    { x: 0.9, y: 0.45 },
    { x: 0.9, y: 0.89 },
    { x: 0.1, y: 0.89 },
  ],
  productAspect: 0.8 / 0.44,
  edgeInset: 0.02,
});

describe("PT-01 — templates on pack images", () => {
  it("versions are insert-only, numbered by the database, tied to the image bytes; the image file never changes", async () => {
    const usage = await count("AiUsageLog");
    const pack = await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "NEUTRAL", name: "Template test" });
    const bytes = await photo(1254);
    const { image } = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F06" }, { data: bytes, filename: "S06.png" });

    const v1 = await saveTemplateVersion(ctx.editor, image.id, tpl());
    const v2 = await saveTemplateVersion(ctx.editor, image.id, { ...tpl(), edgeInset: 0.03 }, { basedOnId: v1.id, note: "viền rộng hơn" });
    expect([v1.versionNumber, v2.versionNumber]).toEqual([1, 2]);
    expect(v1).toMatchObject({ sourceSha256: image.sha256, sourceWidth: 1254, sourceHeight: 1254, renderCheck: "NOT_CHECKED", testRenderKey: null });

    // Immutable config; no delete; anon / viewer cannot write.
    const { error: upd } = await ctx.editor.from("CommercialPackTemplate").update({ config: { ...tpl(), edgeInset: 0.04 } }).eq("id", v1.id);
    expect(upd?.message).toMatch(/không sửa được/);
    await ctx.founder.from("CommercialPackTemplate").delete().eq("id", v1.id);
    expect(await count("CommercialPackTemplate")).toBe(2);
    await expect(saveTemplateVersion(ctx.viewer, image.id, tpl())).rejects.toThrow();
    expect((await anonClient().from("CommercialPackTemplate").select("id")).data ?? []).toHaveLength(0);
    // Invalid configuration is refused before the database.
    await expect(saveTemplateVersion(ctx.editor, image.id, { ...tpl(), productAspect: 0 })).rejects.toThrow(/chưa hợp lệ/);

    // A render check needs a stored test render first.
    const { error: early } = await ctx.editor.from("CommercialPackTemplate").update({ renderCheck: "PASS" }).eq("id", v2.id);
    expect(early?.message).toMatch(/render thử/);

    // Preview (800 px) and stored test render (original size); nothing outside the surface changes.
    const pv = await previewTemplate(ctx.editor, image.id, tpl(), { fit: "COVER" }, await artwork());
    expect(pv.stats).toMatchObject({ width: 800, height: 800, changedOutside: 0 });
    const tr = await storeTestRender(ctx.editor, v2.id, { fit: "COVER" }, await artwork());
    expect(tr.stats).toMatchObject({ width: 1254, height: 1254, changedOutside: 0 });
    await expect(storeTestRender(ctx.editor, v2.id, { fit: "COVER" }, await artwork())).rejects.toThrow(/đã có ảnh render thử/);
    const checked = await setRenderCheck(ctx.editor, v2.id, "PASS", "Thử với artwork đỏ");
    expect(checked.renderCheck).toBe("PASS");
    expect(checked.renderCheckedAt).not.toBeNull();
    const stored = await commercialStorage(ctx.editor).get(tr.key);
    const out = await sharp(stored).raw().toBuffer({ resolveWithObject: true });
    expect(out.info).toMatchObject({ width: 1254, height: 1254 });
    // The caption (typography) is identical to the source.
    const src = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    const at = (b: Buffer, ch: number, x: number, y: number) => [...b.subarray((y * 1254 + x) * ch, (y * 1254 + x) * ch + 3)];
    expect(at(out.data, out.info.channels, 627, 70)).toEqual(at(src.data, src.info.channels, 627, 70));
    // The surface shows the new red artwork.
    const red = at(out.data, out.info.channels, 400, 840);
    expect(red[0]!).toBeGreaterThan(red[1]! + 60);

    // The original pack image bytes are unchanged.
    const orig = await commercialStorage(ctx.editor).get(image.storageKey);
    expect(createHash("sha256").update(orig).digest("hex")).toBe(image.sha256);

    // Workspace + overview reflect the statuses.
    const ws = await getTemplateWorkspace(ctx.viewer, image.id);
    expect(ws.versions.map((v) => [v.versionNumber, v.renderCheck, Boolean(v.testRenderUrl)])).toEqual([
      [2, "PASS", true],
      [1, "NOT_CHECKED", false],
    ]);
    expect(ws.slotCode).toBe("F06");
    const ov = await listTemplateOverview(ctx.viewer);
    expect(ov.find((p) => p.pack.id === pack.id)!.slots.find((s) => s.slotCode === "F06")!.template!.versionNumber).toBe(2);
    expect(await count("AiUsageLog")).toBe(usage);
  });

  it("replacing the slot image: the old template stays with the old image and is offered for copying (re-check required)", async () => {
    const pack = await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "NEUTRAL", name: "Thay ảnh" });
    const a = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F01" }, { data: await photo(800), filename: "S01.png" });
    await saveTemplateVersion(ctx.editor, a.image.id, tpl());
    const b = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F01" }, { data: await photo(1000), filename: "S01-v2.png" });
    const ws = await getTemplateWorkspace(ctx.editor, b.image.id);
    expect(ws.versions).toHaveLength(0);
    expect(ws.previous.map((p) => p.imageFilename)).toEqual(["S01.png"]);
    const pws = await getImagePackWorkspace(ctx.editor, pack.id);
    expect(pws.slots.find((s) => s.slotCode === "F01")!.imageId).toBe(b.image.id);
  });

  it("health reports PT-01", async () => {
    expect(((await anonClient().rpc("app_health")).data as { v14Pt01?: boolean }).v14Pt01).toBe(true);
  });
});
