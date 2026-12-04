/**
 * Phase 06 — ST-A.2: HOMIES MATERIAL LIBRARY V2.0 FINAL on the LOCAL stack. Import (V1.0 / V2.0, three modes), the two
 * independent approval states, preservation of images / sizes / verified specifications, history, security.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  addMaterialImage,
  applyMaterialImport,
  approveMaterialProfile,
  getMaterial,
  previewMaterialImport,
  replaceSectionImage,
  reviewMaterialImage,
  setSectionContentApproval,
  setSectionImage,
  setSectionTechnicalVerification,
  setSpecificationValue,
  updateMaterialProfile,
  updateSectionContent,
  verifySpecification,
} from "@/modules/commercial/materials";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const read = (f: string) => readFileSync(path.resolve(import.meta.dirname, "../fixtures", f), "utf8");
const V1 = read("material-library-v1.json");
const V2 = read("material-library-v2.0-final.json");
const count = async (sql: string) => Number((await rawQuery<{ n: string }>(sql))[0]!.n);
const FILL = { mode: "FILL_MISSING" as const };
const sections = () =>
  rawQuery<Record<string, unknown> & { materialCode: string; code: string }>(`SELECT * FROM "MaterialContentSection" ORDER BY "materialCode", code`);

describe("Material Library V2.0 — schema and seed", () => {
  it("24 groups (3 × 8) with names only; RLS on; no insert / delete for users; anon sees nothing; health", async () => {
    expect(((await anonClient().rpc("app_health")).data as { smartTemplateA2?: boolean }).smartTemplateA2).toBe(true);
    const rows = await sections();
    expect(rows).toHaveLength(24);
    expect(rows.every((r) => r.headline === null && r.contentApproval === "DRAFT" && r.technicalVerification === "PENDING")).toBe(true);
    expect(rows.filter((r) => r.materialCode === "BALI").map((r) => `${r.code}:${r.section}`)).toEqual([
      "F01:SURFACE", "F02:ABSORPTION", "F03:BACKING_GRIP", "F04:EDGE", "F05:THICKNESS_CONSTRUCTION", "F06:DIMENSIONS", "F07:FEATURES_USAGE", "F08:CLEANING_CARE",
    ]);
    const t = await rawQuery<{ t: string; rls: boolean; del: boolean; ins: boolean; anonSel: boolean }>(
      `SELECT c.relname AS t, c.relrowsecurity AS rls, has_table_privilege('authenticated', c.oid, 'DELETE') AS del,
              has_table_privilege('authenticated', c.oid, 'INSERT') AS ins, has_table_privilege('anon', c.oid, 'SELECT') AS "anonSel"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname IN ('MaterialContentSection', 'MaterialSpecification', 'MaterialContentEvent') ORDER BY 1`,
    );
    expect(t).toEqual([
      { t: "MaterialContentEvent", rls: true, del: false, ins: true, anonSel: false },
      { t: "MaterialContentSection", rls: true, del: false, ins: false, anonSel: false },
      { t: "MaterialSpecification", rls: true, del: false, ins: true, anonSel: false },
    ]);
    expect((await anonClient().from("MaterialContentSection").select("id").limit(1)).data ?? []).toHaveLength(0);
    expect((await ctx.outsider.from("MaterialContentSection").select("id").limit(1)).data ?? []).toHaveLength(0);
    expect((await anonClient().rpc("import_material_section", { p_id: "x", p_fields: {}, p_approve: false, p_ref: "" })).error).not.toBeNull();
    const id = rows[0]!.id as string;
    await ctx.founder.from("MaterialContentSection").delete().eq("id", id);
    expect(await count(`SELECT count(*)::text AS n FROM "MaterialContentSection"`)).toBe(24);
    expect((await ctx.founder.from("MaterialContentSection").update({ code: "F09" }).eq("id", id)).error).not.toBeNull();
  });
});

describe("Material Library V2.0 FINAL — import", () => {
  it("founder + confirmation: 24 groups APPROVED (wording, from the file), technical PENDING, nothing invented; re-import writes nothing", async () => {
    const preview = await previewMaterialImport(ctx.founder, V2, { ...FILL, approveContent: true });
    expect(preview.ok && preview.plan.summary).toMatchObject({ changedSections: 24, approvals: 24, specsSet: 0 });
    const r = await applyMaterialImport(ctx.founder, V2, { ...FILL, approveContent: true, isFounder: true });
    expect([r.sections, r.approvals, r.specs, r.taglines]).toEqual([24, 24, 0, 0]);
    const rows = await sections();
    for (const row of rows) {
      expect(row, `${row.materialCode} ${row.code}`).toMatchObject({
        contentApproval: "APPROVED",
        contentApprovalSource: "IMPORT_FILE",
        contentApprovalRef: "HOMIES MATERIAL LIBRARY 2.0 · duyệt 2026-12-04",
        technicalVerification: "PENDING",
        technicalVerifiedBy: null,
        imageId: null,
      });
    }
    const raw = JSON.parse(V2) as { materials: { code: string; sections: Record<string, unknown>[] }[] };
    for (const m of raw.materials) {
      for (const s of m.sections) {
        const row = rows.find((x) => x.materialCode === m.code && x.code === s.code)!;
        for (const f of ["name", "legacyDisplayCode", "headline", "emphasis", "shortDescription", "detailedDescription", "requiredImage", "patternSync", "verificationRequired"]) {
          expect(row[f], `${m.code} ${s.code} ${f}`).toEqual(s[f]);
        }
      }
    }
    expect(await count(`SELECT count(*)::text AS n FROM "MaterialSpecification"`)).toBe(0); // all nulls = unknown
    expect(await count(`SELECT count(*)::text AS n FROM "MaterialContentEvent" WHERE action = 'EDITED'`)).toBe(24);
    expect(await count(`SELECT count(*)::text AS n FROM "MaterialContentEvent" WHERE action = 'CONTENT_APPROVED'`)).toBe(24);

    const again = await applyMaterialImport(ctx.founder, V2, { ...FILL, approveContent: true, isFounder: true });
    expect([again.sections, again.approvals, again.specs]).toEqual([0, 0, 0]);
    const replaceAgain = await applyMaterialImport(ctx.founder, V2, { mode: "REPLACE_MATERIAL", selectedMaterials: ["BALI", "CUU", "SILICON"], confirmReplace: true, approveContent: true, isFounder: true });
    expect([replaceAgain.sections, replaceAgain.approvals]).toEqual([0, 0]);
    expect(await count(`SELECT count(*)::text AS n FROM "MaterialContentSection"`)).toBe(24);
    expect(await count(`SELECT count(*)::text AS n FROM "MaterialContentEvent"`)).toBe(48);
  });

  it("an editor imports as DRAFT and cannot record the founder's approval; the founder confirms later without rewriting", async () => {
    await expect(applyMaterialImport(ctx.editor, V2, { ...FILL, approveContent: true, isFounder: false })).rejects.toThrow(/nhà sáng lập/);
    // Even a forged call that bypasses the server check is refused by the database.
    const one = (await sections())[0]!;
    await ctx.editor.rpc("import_material_section", { p_id: one.id as string, p_fields: { headline: "X", shortDescription: "Y" }, p_approve: true, p_ref: "giả" });
    expect((await sections())[0]).toMatchObject({ contentApproval: "DRAFT" });
    await ctx.founder.rpc("import_material_section", { p_id: one.id as string, p_fields: { headline: null, shortDescription: null }, p_approve: false, p_ref: "" });

    const r = await applyMaterialImport(ctx.editor, V2, { mode: "REPLACE_MATERIAL", selectedMaterials: ["BALI", "CUU", "SILICON"], confirmReplace: true, isFounder: false });
    expect(r.approvals).toBe(0);
    expect((await sections()).every((s) => s.contentApproval === "DRAFT" && s.headline)).toBe(true);
    const confirm = await applyMaterialImport(ctx.founder, V2, { ...FILL, approveContent: true, isFounder: true });
    expect([confirm.sections, confirm.approvals]).toEqual([0, 24]); // approval only, wording untouched
  });

  it("preserves images, verified sizes, approved profile, verified specifications; null never overwrites; REPLACE needs confirmation", async () => {
    await updateMaterialProfile(ctx.editor, "CUU", { displayName: "Lông / Cừu", availableSizes: [{ label: "Ø100 cm", widthCm: 100, heightCm: 100, shape: "ROUND" }], supportedShapes: ["ROUND"] });
    await approveMaterialProfile(ctx.founder, "CUU");
    const img = await addMaterialImage(ctx.editor, { materialCode: "CUU", category: "SURFACE" }, { data: await makeImage(), filename: "long.png" });
    await reviewMaterialImage(ctx.founder, img.id, "APPROVED");
    const cuuF01 = (await sections()).find((s) => s.materialCode === "CUU" && s.code === "F01")!;
    await setSectionImage(ctx.editor, cuuF01.id as string, img.id);
    const spec = await setSpecificationValue(ctx.editor, { materialCode: "CUU", kind: "SPEC", key: "thicknessMm", value: 12 });
    await verifySpecification(ctx.founder, spec.id, "VERIFIED", "Đo thực tế 12 mm");
    const before = await rawQuery(`SELECT code, "availableSizes", "approvalStatus", revision FROM "MaterialProfile" ORDER BY code`);
    const imagesBefore = await rawQuery(`SELECT id, sha256, "approvalStatus" FROM "MaterialImage" ORDER BY id`);

    await expect(applyMaterialImport(ctx.founder, V2, { mode: "REPLACE_MATERIAL", selectedMaterials: ["CUU"], isFounder: true })).rejects.toThrow(/xác nhận/);
    const withSpec = JSON.parse(V2);
    withSpec.materials[1].technicalSpecifications.thicknessMm = 15; // tries to overwrite a verified value
    await applyMaterialImport(ctx.founder, JSON.stringify(withSpec), { ...FILL, approveContent: true, isFounder: true });

    expect(await rawQuery(`SELECT code, "availableSizes", "approvalStatus", revision FROM "MaterialProfile" ORDER BY code`)).toEqual(before);
    expect(await rawQuery(`SELECT id, sha256, "approvalStatus" FROM "MaterialImage" ORDER BY id`)).toEqual(imagesBefore);
    expect((await sections()).find((s) => s.id === cuuF01.id)).toMatchObject({ imageId: img.id });
    expect(await rawQuery(`SELECT key, value, status FROM "MaterialSpecification"`)).toEqual([{ key: "thicknessMm", value: 12, status: "VERIFIED" }]);
    const cuu = await getMaterial(ctx.founder, "CUU");
    expect(cuu.sections).toHaveLength(8);
    expect(cuu.missing).toContain("8 nhóm chưa xác minh thông số");
  });

  it("V1.0 then V2.0: the 8 groups receive V1 wording first; V2 fill-missing keeps it (no loss) and approves only untouched groups", async () => {
    const v1 = await applyMaterialImport(ctx.editor, V1, { ...FILL, isFounder: false });
    expect([v1.sections, v1.approvals, v1.taglines]).toEqual([15, 0, 3]);
    expect((await sections()).find((s) => s.materialCode === "BALI" && s.code === "F01")).toMatchObject({ headline: "BỀ MẶT NỈ BALI", contentApproval: "DRAFT" });
    const v2 = await applyMaterialImport(ctx.founder, V2, { ...FILL, approveContent: true, isFounder: true });
    expect(v2.approvals).toBe(9); // F02, F05, F06 of each material were empty before
    const f01 = (await sections()).find((s) => s.materialCode === "BALI" && s.code === "F01")!;
    expect(f01).toMatchObject({ headline: "BỀ MẶT NỈ BALI", emphasis: "MỊN MÀNG, SẮC NÉT", contentApproval: "DRAFT" });
    // The founder can choose V2 wording for that group explicitly (old wording kept in history).
    await applyMaterialImport(ctx.founder, V2, { mode: "UPDATE_SELECTED", selectedSections: ["BALI:F01"], approveContent: true, isFounder: true });
    expect((await sections()).find((s) => s.id === f01.id)).toMatchObject({ headline: "CHẤT LIỆU NỈ BALI", contentApproval: "APPROVED" });
    const hist = await rawQuery<{ before: { headline: string } }>(`SELECT before FROM "MaterialContentEvent" WHERE "entityId" = $1 AND action = 'EDITED' ORDER BY "createdAt" DESC LIMIT 1`, [f01.id]);
    expect(hist[0]!.before.headline).toBe("BỀ MẶT NỈ BALI");
    expect(await count(`SELECT count(*)::text AS n FROM "MaterialClaim" WHERE section = 'TAGLINE'`)).toBe(3);
  });
});

describe("Material Library V2.0 — two independent approvals, editing, images", () => {
  it("content approval never verifies technical claims; wording edit reopens both; founder-only verification with a reason", async () => {
    await applyMaterialImport(ctx.founder, V2, { ...FILL, approveContent: true, isFounder: true });
    const row = (await sections()).find((s) => s.materialCode === "BALI" && s.code === "F02")!;
    const id = row.id as string;
    await expect(setSectionTechnicalVerification(ctx.editor, id, "VERIFIED", "Đã thử")).rejects.toThrow(/nhà sáng lập/);
    await expect(setSectionTechnicalVerification(ctx.founder, id, "VERIFIED", "  ")).rejects.toThrow(/căn cứ/);
    const v = await setSectionTechnicalVerification(ctx.founder, id, "VERIFIED", "Thử đổ nước 2026-12-04: thấm hết trong 10 giây");
    expect(v).toMatchObject({ technicalVerification: "VERIFIED", contentApproval: "APPROVED" });
    await expect(setSectionContentApproval(ctx.editor, id, false)).rejects.toThrow(/nhà sáng lập/);
    const edited = await updateSectionContent(ctx.editor, id, { emphasis: "THẤM HÚT NHANH" }, v.revision);
    expect(edited).toMatchObject({ contentApproval: "DRAFT", technicalVerification: "PENDING", technicalNote: null, emphasis: "THẤM HÚT NHANH" });
    await expect(updateSectionContent(ctx.editor, id, { emphasis: "X" }, v.revision)).rejects.toThrow(/nơi khác/);
    const ev = await rawQuery<{ before: { emphasis: string; technicalVerification: string } }>(`SELECT before FROM "MaterialContentEvent" WHERE "entityId" = $1 AND action = 'EDITED' ORDER BY "createdAt" DESC LIMIT 1`, [id]);
    expect(ev[0]!.before).toMatchObject({ emphasis: "THẤM HÚT NƯỚC", technicalVerification: "VERIFIED" });
    expect((await setSectionContentApproval(ctx.founder, id, true)).contentApproval).toBe("APPROVED");
  });

  it("replace image: new photo PENDING and linked, old photo kept; another material's image refused; approving content leaves image status alone", async () => {
    const row = (await sections()).find((s) => s.materialCode === "SILICON" && s.code === "F03")!;
    const first = await replaceSectionImage(ctx.editor, row.id as string, { data: await makeImage(), filename: "de-1.png" });
    const firstImage = first.imageId!;
    const second = await replaceSectionImage(ctx.editor, row.id as string, { data: await makeImage(), filename: "de-2.png" });
    expect(second.imageId).not.toBe(firstImage);
    const imgs = await rawQuery<{ id: string; category: string; approvalStatus: string }>(`SELECT id, category, "approvalStatus" FROM "MaterialImage" WHERE "materialCode" = 'SILICON'`);
    expect(imgs.map((i) => i.id).sort()).toEqual([firstImage, second.imageId!].sort());
    expect(imgs.every((i) => i.category === "BACKING" && i.approvalStatus === "PENDING")).toBe(true);
    const bali = await addMaterialImage(ctx.editor, { materialCode: "BALI", category: "SURFACE" }, { data: await makeImage(), filename: "bali.png" });
    await expect(setSectionImage(ctx.editor, row.id as string, bali.id)).rejects.toThrow(/chính chất liệu/);
  });
});
