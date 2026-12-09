/**
 * Phase 06 — ST-B Smart Theme Sync on the LOCAL stack (independent test data; never production).
 * Immutable Theme DNA versions, confirmed pointer, local palette, Manual AI JSON validation, draft packs for preview
 * only, and no AI usage anywhere.
 */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MANUAL_QC_ITEMS } from "@/modules/commercial/image-packs";
import {
  approveImagePackVersion,
  confirmProjectImagePack,
  createImagePack,
  getImagePackWorkspace,
  listProjectImagePacks,
  reviewImagePackImage,
  saveImageManualQc,
  uploadImagePackImage,
} from "@/modules/commercial/image-pack-service";
import { addSourceImage, createCommercialProject } from "@/modules/commercial/projects";
import { dnaFromPreset } from "@/modules/commercial/theme-dna";
import { confirmThemeVersion, listThemeVersions, measureThemePalette, saveThemeVersion, validateThemeJson } from "@/modules/commercial/theme-sync";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const count = async (t: string) => Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "${t}"`))[0]!.n);
const solid = (r: number, g: number, b: number, w = 400, h = 400) => sharp({ create: { width: w, height: h, channels: 3, background: { r, g, b } } }).png().toBuffer();
/** Two-colour test image: top 75 % one colour, bottom 25 % another. */
async function twoTone(a: [number, number, number], b: [number, number, number]) {
  const top = await solid(...a, 400, 300);
  return sharp({ create: { width: 400, height: 400, channels: 3, background: { r: b[0], g: b[1], b: b[2] } } })
    .composite([{ input: top, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

describe("ST-B — Theme DNA versions", () => {
  it("versions are numbered by the database, immutable, confirmable only within the project; sources must belong to it", async () => {
    const usage = await count("AiUsageLog");
    const p = await createCommercialProject(ctx.editor, { collectionName: "Noel Silicon", theme: "Giáng Sinh", materialCodes: ["SILICON"], productShape: "ROUND" });
    const other = await createCommercialProject(ctx.editor, { collectionName: "Khác" });
    const img = await addSourceImage(ctx.editor, { projectId: p.id, sourceType: "LIFESTYLE_IMAGE" }, { data: await twoTone([178, 34, 52], [30, 86, 49]), filename: "life.png" });
    const mat = await addSourceImage(ctx.editor, { projectId: p.id, sourceType: "MATERIAL_REFERENCE" }, { data: await solid(10, 10, 10), filename: "mat.png" });
    const foreign = await addSourceImage(ctx.editor, { projectId: other.id, sourceType: "COMMERCIAL_IMAGE" }, { data: await solid(200, 10, 10), filename: "x.png" });

    const v1 = await saveThemeVersion(ctx.editor, p.id, { origin: "PRESET", dna: dnaFromPreset("CHRISTMAS"), sourceAssetIds: [img.id] });
    const v2 = await saveThemeVersion(ctx.editor, p.id, { origin: "EDITED", dna: { ...dnaFromPreset("CHRISTMAS"), designStyle: ["Cổ điển"] }, basedOnVersionId: v1.id, confirm: true });
    expect([v1.versionNumber, v2.versionNumber]).toEqual([1, 2]);
    const proj = (await rawQuery<{ themeDnaVersionId: string; themeConfirmedAt: string | null }>(`SELECT "themeDnaVersionId", "themeConfirmedAt" FROM "CommercialProject" WHERE id = $1`, [p.id]))[0]!;
    expect(proj.themeDnaVersionId).toBe(v2.id);
    expect(proj.themeConfirmedAt).not.toBeNull();

    // Immutable: no UPDATE / DELETE for members.
    await ctx.editor.from("ThemeDnaVersion").update({ note: "x" }).eq("id", v1.id);
    await ctx.founder.from("ThemeDnaVersion").delete().eq("id", v1.id);
    expect((await rawQuery<{ note: string | null }>(`SELECT note FROM "ThemeDnaVersion" WHERE id = $1`, [v1.id]))[0]!.note).toBeNull();
    expect(await listThemeVersions(ctx.viewer, p.id)).toHaveLength(2);

    // Sources: material reference or another project's image refused; a version of another project cannot be confirmed.
    await expect(saveThemeVersion(ctx.editor, p.id, { origin: "PRESET", dna: dnaFromPreset("CHRISTMAS"), sourceAssetIds: [mat.id] })).rejects.toThrow(/ảnh thương mại/);
    await expect(saveThemeVersion(ctx.editor, p.id, { origin: "PRESET", dna: dnaFromPreset("CHRISTMAS"), sourceAssetIds: [foreign.id] })).rejects.toThrow(/ảnh thương mại/);
    const ov = await saveThemeVersion(ctx.editor, other.id, { origin: "PRESET", dna: dnaFromPreset("NEUTRAL_LIVING") });
    await expect(confirmThemeVersion(ctx.editor, p.id, ov.id)).rejects.toThrow(/không thuộc dự án/);
    // Viewer cannot write; anon sees nothing.
    await expect(saveThemeVersion(ctx.viewer, p.id, { origin: "PRESET", dna: dnaFromPreset("CHRISTMAS") })).rejects.toThrow();
    expect((await anonClient().from("ThemeDnaVersion").select("id")).data ?? []).toHaveLength(0);
    // Invalid DNA never saved.
    const before = await count("ThemeDnaVersion");
    await expect(saveThemeVersion(ctx.editor, p.id, { origin: "EDITED", dna: { ...dnaFromPreset("CHRISTMAS"), thicknessMm: 8 } })).rejects.toThrow(/không đúng cấu trúc/);
    expect(await count("ThemeDnaVersion")).toBe(before);
    expect(await count("AiUsageLog")).toBe(usage);
  });

  it("local palette is measured from the stored image (no AI); the original file stays byte-identical", async () => {
    const p = await createCommercialProject(ctx.editor, { collectionName: "Đo màu" });
    const bytes = await twoTone([244, 239, 230], [63, 58, 54]);
    const img = await addSourceImage(ctx.editor, { projectId: p.id, sourceType: "COMMERCIAL_IMAGE" }, { data: bytes, filename: "c.png" });
    const r = await measureThemePalette(ctx.editor, p.id, [img.id]);
    expect(r.measured).toBe(1);
    const all = [...r.dominant, ...r.accent];
    expect(all[0]!.proportion).toBeGreaterThan(0.6);
    const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(all[0]!.hex.slice(i, i + 2), 16));
    expect(Math.abs(cr! - 244) + Math.abs(cg! - 239) + Math.abs(cb! - 230)).toBeLessThan(30);
    await expect(measureThemePalette(ctx.editor, p.id, [])).rejects.toThrow(/ít nhất một ảnh/);
    const stored = (await rawQuery<{ sha256: string }>(`SELECT sha256 FROM "SourceAsset" WHERE id = $1`, [img.id]))[0]!;
    const { createHash } = await import("node:crypto");
    expect(stored.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
  });

  it("Manual AI JSON: fenced answers accepted; invalid JSON, extra fields and specifications rejected with a reason", () => {
    const good = JSON.stringify({ ...dnaFromPreset("KIDS"), uncertainFields: ["motifGroups"] });
    expect(validateThemeJson("Đây là kết quả:\n```json\n" + good + "\n```").theme.presetCode).toBe("KIDS");
    expect(() => validateThemeJson("{ \"schemaVersion\": ")).toThrow(/sai cú pháp/);
    expect(() => validateThemeJson(JSON.stringify({ ...dnaFromPreset("KIDS"), antiSlip: true }))).toThrow(/không đúng cấu trúc/);
    expect(() => validateThemeJson(JSON.stringify({ ...dnaFromPreset("KIDS"), notes: "Độ dày 10 mm" }))).toThrow(/thông số kỹ thuật/);
    expect(() => validateThemeJson(JSON.stringify({ ...dnaFromPreset("KIDS"), dominantColors: [] }))).toThrow(/dominantColors/);
  });
});

describe("ST-B — packs in a project: drafts for preview only", () => {
  it("a draft version can be picked as PREVIEW only; PRODUCTION still needs an approved version; never another material", async () => {
    const p = await createCommercialProject(ctx.editor, { collectionName: "Xem trước", materialCodes: ["SILICON"] });
    const pack = await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "CUSTOM", customTheme: "Kids Premium", name: "Silicon Kids" });
    const ws = await getImagePackWorkspace(ctx.editor, pack.id);
    await expect(confirmProjectImagePack(ctx.editor, { projectId: p.id, materialCode: "SILICON", versionId: ws.version.id, productionMode: "DIRECT_REUSE" })).rejects.toThrow(/đã duyệt/);
    await expect(confirmProjectImagePack(ctx.editor, { projectId: p.id, materialCode: "SILICON", versionId: ws.version.id, productionMode: "SMART_PATTERN_SYNC", usage: "PREVIEW" })).rejects.toThrow(/xem trước/);
    await confirmProjectImagePack(ctx.editor, { projectId: p.id, materialCode: "SILICON", versionId: ws.version.id, productionMode: "DIRECT_REUSE", usage: "PREVIEW" });
    expect((await listProjectImagePacks(ctx.viewer, p.id))[0]).toMatchObject({ usage: "PREVIEW", version: { status: "DRAFT" } });
    // Forged at the database level: PREVIEW + Pattern Sync refused by the CHECK constraint.
    const { error } = await ctx.editor.from("CommercialProjectImagePack").update({ productionMode: "SMART_PATTERN_SYNC", patternSyncStatus: "NOT_STARTED" }).eq("projectId", p.id);
    expect(error).not.toBeNull();
    // Another material's draft is refused even for preview.
    const bali = await createImagePack(ctx.editor, { materialCode: "BALI", themeCode: "NEUTRAL", name: "Bali" });
    const bws = await getImagePackWorkspace(ctx.editor, bali.id);
    await expect(confirmProjectImagePack(ctx.editor, { projectId: p.id, materialCode: "SILICON", versionId: bws.version.id, productionMode: "DIRECT_REUSE", usage: "PREVIEW" })).rejects.toThrow(/cùng chất liệu/);

    // After approval, the same version can be confirmed for production.
    for (const s of ws.slots) {
      const up = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: s.slotCode }, { data: await solid(20 + s.slotCode.charCodeAt(2) * 9, 120, 200, 800, 800), filename: `S${s.slotCode.slice(1)}.png` });
      await saveImageManualQc(ctx.editor, up.image.id, Object.fromEntries(MANUAL_QC_ITEMS.map((i) => [i.key, true])));
      await reviewImagePackImage(ctx.founder, up.image.id, "APPROVED", null);
    }
    await approveImagePackVersion(ctx.founder, ws.version.id, "ok");
    await confirmProjectImagePack(ctx.editor, { projectId: p.id, materialCode: "SILICON", versionId: ws.version.id, productionMode: "DIRECT_REUSE" });
    expect((await listProjectImagePacks(ctx.viewer, p.id))[0]).toMatchObject({ usage: "PRODUCTION", version: { status: "APPROVED" } });
  });

  it("health reports ST-B; existing confirmations keep usage PRODUCTION by default", async () => {
    expect(((await anonClient().rpc("app_health")).data as { smartTemplateB?: boolean }).smartTemplateB).toBe(true);
    const def = await rawQuery<{ d: string }>(`SELECT column_default AS d FROM information_schema.columns WHERE table_name = 'CommercialProjectImagePack' AND column_name = 'usage'`);
    expect(def[0]!.d).toMatch(/PRODUCTION/);
  });
});
