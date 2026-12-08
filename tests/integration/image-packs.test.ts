/**
 * Phase 06 — ST-A.3 Commercial Image Packs on the LOCAL stack (independent test data; never production).
 * AC01–AC18 at the data / service level. No AI provider anywhere (AiUsageLog unchanged).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { commercialStorage } from "@/lib/storage/supabase";
import { MANUAL_QC_ITEMS, resolveImagePack } from "@/modules/commercial/image-packs";
import {
  approveImagePackVersion,
  approveSlotCopy,
  archiveImagePack,
  assignImagePackSlot,
  confirmProjectImagePack,
  createImagePack,
  duplicateImagePack,
  getImagePackWorkspace,
  listImagePacks,
  newImagePackVersion,
  resolverPacks,
  reviewImagePackImage,
  saveImageManualQc,
  saveSlotCopy,
  setDefaultImagePack,
  uploadImagePackImage,
} from "@/modules/commercial/image-pack-service";
import { applyMaterialImport } from "@/modules/commercial/materials";
import { createCommercialProject } from "@/modules/commercial/projects";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const SLOTS = ["F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08"] as const;
const FULL_QC = Object.fromEntries(MANUAL_QC_ITEMS.map((i) => [i.key, true]));
const count = async (t: string) => Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "${t}"`))[0]!.n);
let seed = 0;
/** Distinct 800 × 800 PNG (test-only; flat colour + slot label). */
async function png(size = 800, w = size) {
  seed++;
  return sharp({ create: { width: w, height: size, channels: 3, background: { r: (seed * 47) % 256, g: (seed * 89) % 256, b: (seed * 131) % 256 } } }).png().toBuffer();
}
async function fullPack(material = "SILICON", theme = "NEUTRAL", name = "Neutral Living Premium") {
  const pack = await createImagePack(ctx.editor, { materialCode: material, themeCode: theme, name });
  for (const s of SLOTS) await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: s }, { data: await png(), filename: `S${s.slice(1)}-test.png` });
  return pack;
}
async function approveAll(packId: string) {
  const ws = await getImagePackWorkspace(ctx.founder, packId);
  for (const sl of ws.slots) {
    await saveImageManualQc(ctx.editor, sl.imageId!, FULL_QC);
    await reviewImagePackImage(ctx.founder, sl.imageId!, "APPROVED", null);
  }
  return approveImagePackVersion(ctx.founder, ws.version.id, "Đã kiểm tra");
}

describe("ST-A.3 — schema, security, separation of layers", () => {
  it("AC17: RLS on 5 tables; members read, writers write, no DELETE; anon / outsider see nothing; pack files private and undeletable", async () => {
    expect(((await anonClient().rpc("app_health")).data as { smartTemplateA3?: boolean }).smartTemplateA3).toBe(true);
    const tables = ["CommercialImagePack", "CommercialImagePackVersion", "CommercialImagePackImage", "CommercialImagePackSlot", "CommercialProjectImagePack"];
    const rows = await rawQuery<{ t: string; rls: boolean; del: boolean; anonSel: boolean }>(
      `SELECT c.relname AS t, c.relrowsecurity AS rls, has_table_privilege('authenticated', c.oid, 'DELETE') AS del, has_table_privilege('anon', c.oid, 'SELECT') AS "anonSel"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = ANY($1) ORDER BY 1`,
      [tables],
    );
    expect(rows).toHaveLength(5);
    for (const r of rows) expect(r, r.t).toMatchObject({ rls: true, del: false, anonSel: false });
    const pack = await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "NEUTRAL", name: "Bảo mật" });
    const { image } = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F01" }, { data: await png(), filename: "S01.png" });
    for (const c of [anonClient(), ctx.outsider]) {
      for (const t of tables) expect((await c.from(t as "CommercialImagePack").select("id").limit(1)).data ?? [], t).toHaveLength(0);
      expect((await c.storage.from("homies-commercial").download(image.storageKey)).data).toBeNull();
      expect((await c.rpc("create_commercial_image_pack", { p_material: "BALI", p_theme: "NEUTRAL", p_custom: "", p_name: "X" })).error).not.toBeNull();
    }
    await expect(createImagePack(ctx.viewer, { materialCode: "BALI", themeCode: "NEUTRAL", name: "Viewer" })).rejects.toThrow();
    await ctx.founder.from("CommercialImagePack").delete().eq("id", pack.id);
    expect(await count("CommercialImagePack")).toBe(1);
    await ctx.founder.storage.from("homies-commercial").remove([image.storageKey]);
    expect(await commercialStorage(ctx.founder).exists(image.storageKey)).toBe(true);
  });

  it("AC12 / AC14 / AC15 / AC13: packs are independent of real photos, the 24 approved groups and the profiles; nothing verifies technical claims", async () => {
    await applyMaterialImport(ctx.founder, readFileSync(path.resolve(import.meta.dirname, "../fixtures/material-library-v2.0-final.json"), "utf8"), { mode: "FILL_MISSING", approveContent: true, isFounder: true });
    const sectionsBefore = await rawQuery(`SELECT * FROM "MaterialContentSection" ORDER BY "materialCode", code`);
    const profilesBefore = await rawQuery(`SELECT * FROM "MaterialProfile" ORDER BY code`);
    const pack = await fullPack();
    await approveAll(pack.id);
    expect(await rawQuery(`SELECT * FROM "MaterialContentSection" ORDER BY "materialCode", code`)).toEqual(sectionsBefore);
    expect(await rawQuery(`SELECT * FROM "MaterialProfile" ORDER BY code`)).toEqual(profilesBefore);
    expect(await count("MaterialImage")).toBe(0); // layer B untouched
    expect(await count("MaterialSpecification")).toBe(0);
    expect(sectionsBefore.every((s) => (s as { technicalVerification: string }).technicalVerification === "PENDING")).toBe(true);
    expect(await count("AiUsageLog")).toBe(0); // AC18
  });
});

describe("ST-A.3 — packs, upload, replace, versions", () => {
  it("AC01 / AC02 / AC03: several concepts per material; 8 images land in F01–F08; same file re-used; non-square / non-800 handled honestly", async () => {
    const neutral = await fullPack("SILICON", "NEUTRAL", "Silicon Neutral Living Premium");
    const xmas = await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "CHRISTMAS", name: "Silicon Christmas Premium" });
    await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "CUSTOM", customTheme: "Mùa thu", name: "Silicon Autumn" });
    await expect(createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "CUSTOM", name: "Thiếu tên" })).rejects.toThrow(/tùy chỉnh/);
    const list = await listImagePacks(ctx.founder, "SILICON");
    expect(list.map((p) => [p.themeCode, p.filled])).toEqual([["NEUTRAL", 8], ["CHRISTMAS", 0], ["CUSTOM", 0]]);
    const ws = await getImagePackWorkspace(ctx.founder, neutral.id);
    expect(ws.slots.map((s) => s.slotCode)).toEqual([...SLOTS]);
    expect(ws.slots.every((s) => s.imageId)).toBe(true);
    expect(ws.pack.coverImageId).toBe(ws.slots[0]!.imageId); // first upload becomes the cover
    const img = ws.images.find((i) => i.id === ws.slots[0]!.imageId)!;
    expect((img.autoQc as { key: string; status: string }[]).map((c) => `${c.key}:${c.status}`)).toEqual(["format:PASS", "dimensions:PASS", "fileSize:PASS", "duplicate:PASS", "slotCode:PASS"]);
    expect(img.standardKey).toBeNull();
    // Same bytes again in the same pack: re-used, not stored twice.
    const bytes = await commercialStorage(ctx.founder).get(img.storageKey);
    const again = await uploadImagePackImage(ctx.editor, { packId: xmas.id, slotCode: "F02" }, { data: bytes, filename: "x.png" });
    expect(again.reused).toBe(false); // another pack keeps its own row
    expect((again.image.autoQc as { key: string; status: string }[]).find((c) => c.key === "duplicate")!.status).toBe("WARN");
    const same = await uploadImagePackImage(ctx.editor, { packId: xmas.id, slotCode: "F03" }, { data: bytes, filename: "x.png" });
    expect(same).toMatchObject({ reused: true });
    expect(same.image.id).toBe(again.image.id);
    // Square 1200 px: original kept, 800 × 800 PNG derived. Non-square: FAIL, never cropped / stretched, cannot be approved.
    const big = await uploadImagePackImage(ctx.editor, { packId: xmas.id, slotCode: "F04" }, { data: await png(1200), filename: "S04.png" });
    expect(big.image).toMatchObject({ width: 1200, height: 1200 });
    expect(big.image.standardKey).toMatch(/-standard\.png$/);
    const std = await sharp(await commercialStorage(ctx.founder).get(big.image.standardKey!)).metadata();
    expect([std.width, std.height, std.format]).toEqual([800, 800, "png"]);
    const wide = await uploadImagePackImage(ctx.editor, { packId: xmas.id, slotCode: "F05" }, { data: await png(800, 1000), filename: "S05.png" });
    expect((wide.image.autoQc as { key: string; status: string }[]).find((c) => c.key === "dimensions")!.status).toBe("FAIL");
    await saveImageManualQc(ctx.editor, wide.image.id, FULL_QC);
    await expect(reviewImagePackImage(ctx.founder, wide.image.id, "APPROVED", null)).rejects.toThrow(/QC tự động/);
  });

  it("AC07 / AC08: replacing one image changes only that slot; other packs untouched; the old image is kept", async () => {
    const a = await fullPack("SILICON", "NEUTRAL", "A");
    const b = await fullPack("SILICON", "TET", "B");
    const before = (await getImagePackWorkspace(ctx.founder, a.id)).slots.map((s) => s.imageId);
    const bBefore = (await getImagePackWorkspace(ctx.founder, b.id)).slots.map((s) => s.imageId);
    const r = await uploadImagePackImage(ctx.editor, { packId: a.id, slotCode: "F05" }, { data: await png(), filename: "S05-new.png" });
    const after = (await getImagePackWorkspace(ctx.founder, a.id)).slots.map((s) => s.imageId);
    expect(after.filter((x, i) => x !== before[i])).toEqual([r.image.id]);
    expect(after[4]).toBe(r.image.id);
    expect((await getImagePackWorkspace(ctx.founder, b.id)).slots.map((s) => s.imageId)).toEqual(bBefore);
    expect((await rawQuery(`SELECT id FROM "CommercialImagePackImage" WHERE id = $1`, [before[4]])).length).toBe(1); // kept
    // An image of another pack cannot be placed here.
    await expect(assignImagePackSlot(ctx.editor, a.id, "F01", bBefore[0]!)).rejects.toThrow(/không thuộc bộ ảnh/);
  });

  it("AC10 / AC11: image approval needs complete manual QC (founder); pack approval needs 8 approved images; approved version immutable; new version; supersede", async () => {
    const pack = await fullPack();
    const ws = await getImagePackWorkspace(ctx.founder, pack.id);
    const first = ws.slots[0]!.imageId!;
    await expect(reviewImagePackImage(ctx.founder, first, "APPROVED", null)).rejects.toThrow(/QC thủ công/);
    await saveImageManualQc(ctx.editor, first, { ...FULL_QC, logoSafeZone: false });
    await expect(reviewImagePackImage(ctx.founder, first, "APPROVED", null)).rejects.toThrow(/QC thủ công/);
    await saveImageManualQc(ctx.editor, first, FULL_QC);
    await expect(reviewImagePackImage(ctx.editor, first, "APPROVED", null)).rejects.toThrow(/nhà sáng lập/);
    await reviewImagePackImage(ctx.founder, first, "APPROVED", null);
    await expect(saveImageManualQc(ctx.editor, first, {})).rejects.toThrow(/đã duyệt/);
    await expect(approveImagePackVersion(ctx.founder, ws.version.id, null)).rejects.toThrow(/8 ảnh đã duyệt/);
    // Own wording on one slot: DRAFT until the founder approves it.
    const slot3 = ws.slots[2]!;
    const copied = await saveSlotCopy(ctx.editor, slot3.id, { headline: "MẶT ĐẾ CAO SU", emphasis: "BÁM SÀN" });
    expect(copied.copyApproval).toBe("DRAFT");
    const v1 = await approveAll(pack.id).catch((e: Error) => e);
    expect(String(v1)).toMatch(/câu chữ riêng/);
    await expect(approveSlotCopy(ctx.editor, slot3.id, true)).rejects.toThrow(/nhà sáng lập/);
    await approveSlotCopy(ctx.founder, slot3.id, true);
    const approved = await approveImagePackVersion(ctx.founder, ws.version.id, "OK");
    expect(approved).toMatchObject({ status: "APPROVED", versionNumber: 1 });
    // Immutable: no upload / assign / copy edit on an approved version.
    await expect(uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F01" }, { data: await png(), filename: "S01.png" })).rejects.toThrow(/phiên bản mới/);
    expect((await ctx.founder.from("CommercialImagePackSlot").update({ imageId: null }).eq("id", ws.slots[1]!.id)).error).not.toBeNull();
    await expect(reviewImagePackImage(ctx.founder, first, "PENDING", null)).rejects.toThrow(/phiên bản bộ ảnh đã duyệt/);
    // New version: draft copies slots + approved own wording; replacing one image; approving supersedes v1.
    const v2 = await newImagePackVersion(ctx.editor, pack.id);
    expect(v2).toMatchObject({ versionNumber: 2, status: "DRAFT" });
    await expect(newImagePackVersion(ctx.editor, pack.id)).rejects.toThrow(/bản nháp/);
    const ws2 = await getImagePackWorkspace(ctx.founder, pack.id);
    expect(ws2.version.id).toBe(v2.id);
    expect(ws2.slots.map((s) => s.imageId)).toEqual(ws.slots.map((s) => s.imageId));
    expect(ws2.slots[2]).toMatchObject({ copyApproval: "APPROVED" });
    const r = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F06" }, { data: await png(), filename: "S06-v2.png" });
    await saveImageManualQc(ctx.editor, r.image.id, FULL_QC);
    await reviewImagePackImage(ctx.founder, r.image.id, "APPROVED", null);
    await approveImagePackVersion(ctx.founder, v2.id, null);
    const versions = await rawQuery<{ versionNumber: number; status: string }>(`SELECT "versionNumber", status FROM "CommercialImagePackVersion" WHERE "packId" = $1 ORDER BY 1`, [pack.id]);
    expect(versions).toEqual([{ versionNumber: 1, status: "SUPERSEDED" }, { versionNumber: 2, status: "APPROVED" }]);
    // A forged "approved own wording" inserted directly is refused.
    const v3 = await newImagePackVersion(ctx.editor, pack.id);
    const forged = await ctx.editor.from("CommercialImagePackSlot").update({ copyOverride: { headline: "GIẢ" }, copyApproval: "APPROVED" }).eq("versionId", v3.id).eq("slotCode", "F01").select("copyApproval").single();
    expect(forged.data?.copyApproval).toBe("DRAFT");
  });

  it("duplicate, default, archive", async () => {
    const pack = await fullPack();
    await approveAll(pack.id);
    const copy = await duplicateImagePack(ctx.editor, pack.id, { name: "Silicon Tết", themeCode: "TET" });
    const ws = await getImagePackWorkspace(ctx.founder, copy.id);
    expect(ws.version).toMatchObject({ versionNumber: 1, status: "DRAFT" });
    expect(ws.images.every((i) => i.approvalStatus === "PENDING")).toBe(true); // reviewed again for the new concept
    expect(await count("CommercialImagePackImage")).toBe(16); // rows, not files
    const objects = Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM storage.objects WHERE bucket_id = 'homies-commercial'`))[0]!.n);
    expect(objects).toBe(24); // 8 originals × 3 files; nothing copied
    await setDefaultImagePack(ctx.editor, pack.id);
    await setDefaultImagePack(ctx.editor, copy.id);
    expect((await rawQuery<{ id: string }>(`SELECT id FROM "CommercialImagePack" WHERE "isDefault"`)).map((r) => r.id)).toEqual([copy.id]);
    const archived = await archiveImagePack(ctx.editor, copy.id, true);
    expect(archived).toMatchObject({ status: "ARCHIVED", isDefault: false });
    await expect(uploadImagePackImage(ctx.editor, { packId: copy.id, slotCode: "F01" }, { data: await png(), filename: "x.png" })).rejects.toThrow(/lưu trữ/);
  });
});

describe("ST-A.3 — resolver and project confirmation (AC16)", () => {
  it("suggests the approved pack of the same material + theme; never another material; project keeps the confirmed version and mode", async () => {
    const neutral = await fullPack("SILICON", "NEUTRAL", "Silicon Neutral");
    await approveAll(neutral.id);
    const bali = await fullPack("BALI", "CHRISTMAS", "Bali Christmas");
    await approveAll(bali.id);
    const packs = await resolverPacks(ctx.founder, "SILICON");
    expect(packs.every((p) => p.materialCode === "SILICON")).toBe(true);
    const r = resolveImagePack([...packs, ...(await resolverPacks(ctx.founder, "BALI"))], { materialCode: "SILICON", themeCode: "CHRISTMAS" });
    expect(r).toMatchObject({ kind: "SUGGESTED", rank: 3 }); // NEUTRAL fallback, not the Bali Christmas pack
    const xmas = await fullPack("SILICON", "CHRISTMAS", "Silicon Christmas");
    expect(resolveImagePack(await resolverPacks(ctx.founder, "SILICON"), { materialCode: "SILICON", themeCode: "CHRISTMAS" })).toMatchObject({ kind: "SUGGESTED", rank: 3 }); // draft not used
    await approveAll(xmas.id);
    const final = resolveImagePack(await resolverPacks(ctx.founder, "SILICON"), { materialCode: "SILICON", themeCode: "CHRISTMAS" });
    expect(final).toMatchObject({ kind: "SUGGESTED", rank: 1 });
    expect(final.kind === "SUGGESTED" && final.pack.id).toBe(xmas.id);

    const project = await createCommercialProject(ctx.editor, { collectionName: "Noel Silicon", materialCodes: ["SILICON"], theme: "Giáng Sinh" });
    const ver = (await listImagePacks(ctx.founder, "SILICON")).find((p) => p.id === xmas.id)!.approvedVersion!;
    const conf = await confirmProjectImagePack(ctx.editor, { projectId: project.id, materialCode: "SILICON", versionId: ver.id, productionMode: "DIRECT_REUSE", reason: "Đề xuất số 1" });
    expect(conf).toMatchObject({ productionMode: "DIRECT_REUSE", patternSyncStatus: "NOT_APPLICABLE" });
    const sync = await confirmProjectImagePack(ctx.editor, { projectId: project.id, materialCode: "SILICON", versionId: ver.id, productionMode: "SMART_PATTERN_SYNC" });
    expect(sync).toMatchObject({ patternSyncStatus: "NOT_STARTED" }); // recorded only; no AI call
    expect(await count("CommercialProjectImagePack")).toBe(1);
    const baliVer = (await listImagePacks(ctx.founder, "BALI"))[0]!.approvedVersion!;
    await expect(confirmProjectImagePack(ctx.editor, { projectId: project.id, materialCode: "SILICON", versionId: baliVer.id, productionMode: "DIRECT_REUSE" })).rejects.toThrow(/cùng chất liệu/);
    await expect(confirmProjectImagePack(ctx.editor, { projectId: project.id, materialCode: "BALI", versionId: baliVer.id, productionMode: "DIRECT_REUSE" })).rejects.toThrow(/chưa chọn chất liệu/);
    expect(await count("AiUsageLog")).toBe(0);
  });
});
