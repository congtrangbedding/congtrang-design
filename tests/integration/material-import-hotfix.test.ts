/**
 * HOTFIX ST-A.2 — regression with the founder's real file HOMIES_MATERIAL_LIBRARY_V2.0_FINAL.json (LOCAL stack).
 *
 * Production symptom (2026-12-08): after a successful import (24 groups written + content approval recorded at
 * 04:02 UTC), every later preview said "0 nhóm thay đổi · 0 ghi nhận duyệt · 24 không đổi" with no reason, and the
 * success message disappeared on re-check — it looked as if nothing had been imported. The preview now states, per
 * group, WHY nothing changes (identical + already approved / identical but not approved / different and kept …),
 * shows what the library currently holds, and why an approval cannot be recorded.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addMaterialImage, applyMaterialImport, listMaterials, previewMaterialImport, reviewMaterialImage, setSectionImage, setSpecificationValue, updateSectionContent, verifySpecification } from "@/modules/commercial/materials";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const FINAL = readFileSync(path.resolve(import.meta.dirname, "../fixtures/material-library-v2.0-final.json"), "utf8");
/** SHA-256 of the founder's HOMIES_MATERIAL_LIBRARY_V2.0_FINAL.json (repository root and Downloads copy, 2026-12-08). */
const FOUNDER_FILE_SHA256 = "32fa956d16da4022a6b33c6003607e74569217fbbd71749f166fc1572f1a031f";
const FILL = { mode: "FILL_MISSING" as const };
const ALL24 = ["BALI", "CUU", "SILICON"].flatMap((m) => ["F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08"].map((c) => `${m}:${c}`));
const sections = () => rawQuery<Record<string, unknown> & { id: string; materialCode: string; code: string }>(`SELECT * FROM "MaterialContentSection" ORDER BY "materialCode", code`);
const preview = async (opt: Parameters<typeof previewMaterialImport>[2], client = ctx.founder) => {
  const p = await previewMaterialImport(client, FINAL, opt);
  if (!p.ok) throw new Error(p.errors.join("; "));
  return p.plan;
};
const approvedPerMaterial = async () => Object.fromEntries((await listMaterials(ctx.founder)).map((m) => [m.profile.code, `${m.contentApproved}/${m.sectionCount}`]));

describe("HOTFIX ST-A.2 — the founder's FINAL file", () => {
  it("the fixture is byte-identical to the founder's file", () => {
    expect(createHash("sha256").update(readFileSync(path.resolve(import.meta.dirname, "../fixtures/material-library-v2.0-final.json"))).digest("hex")).toBe(FOUNDER_FILE_SHA256);
  });

  it("1. empty library: 24 groups detected as to-fill with their wording in the preview; after confirmation BALI / CUU / SILICON = 8/8 approved, technical pending", async () => {
    expect(await approvedPerMaterial()).toEqual({ BALI: "0/8", CUU: "0/8", SILICON: "0/8" });
    const p = await preview({ ...FILL, approveContent: true, canApprove: true });
    expect(p.current).toEqual({ total: 24, withContent: 0, approved: 0, matchingFile: 0 }); // rows exist, content does not
    expect(p.summary).toMatchObject({ changedSections: 24, approvals: 24, alreadyApproved: 0, matchDraft: 0, differentKept: 0 });
    const f04 = p.sections.find((s) => s.key === "SILICON:F04")!;
    expect(f04.action).toBe("FILL");
    expect(f04.changes.find((c) => c.field === "shortDescription")!.to).toBe("Mép thảm được hoàn thiện gọn gàng, không sử dụng viền vải may bo, tạo tổng thể tinh tế.");
    expect(f04.changes.map((c) => c.field).sort()).toEqual(["detailedDescription", "emphasis", "headline", "legacyDisplayCode", "patternSync", "requiredImage", "shortDescription", "verificationRequired"].sort());
    const r = await applyMaterialImport(ctx.founder, FINAL, { ...FILL, approveContent: true, isFounder: true });
    expect([r.sections, r.approvals]).toEqual([24, 24]);
    expect(await approvedPerMaterial()).toEqual({ BALI: "8/8", CUU: "8/8", SILICON: "8/8" });
    expect((await sections()).every((s) => s.technicalVerification === "PENDING")).toBe(true);
  });

  it("5. production situation reproduced: re-preview after a successful import explains that everything is identical and already approved (FILL and 24/24 selected)", async () => {
    await applyMaterialImport(ctx.founder, FINAL, { ...FILL, approveContent: true, isFounder: true });
    for (const opt of [
      { ...FILL, approveContent: true, canApprove: true },
      { mode: "UPDATE_SELECTED" as const, selectedSections: ALL24, approveContent: true, canApprove: true },
    ]) {
      const p = await preview(opt);
      expect(p.current).toEqual({ total: 24, withContent: 24, approved: 24, matchingFile: 24 });
      expect(p.summary).toMatchObject({ changedSections: 0, approvals: 0, alreadyApproved: 24, matchDraft: 0, differentKept: 0, skippedApproved: 0, notSelected: 0 });
      for (const s of p.sections) {
        expect(s.action, s.key).toBe("MATCH_APPROVED");
        expect(s.reason).toMatch(/^Nội dung đã trùng khớp tệp và đã được duyệt câu chữ \(ghi nhận theo tệp “HOMIES MATERIAL LIBRARY 2\.0 · duyệt 2026-12-04” ngày \d{4}-\d{2}-\d{2}\)/);
        expect(s.approvalNote).toBeNull();
      }
    }
    const again = await applyMaterialImport(ctx.founder, FINAL, { mode: "UPDATE_SELECTED", selectedSections: ALL24, approveContent: true, isFounder: true });
    expect([again.sections, again.approvals]).toEqual([0, 0]); // no duplicate, no rewrite
    expect(Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "MaterialContentEvent"`))[0]!.n)).toBe(48);
  });

  it("3. identical wording but not approved: shown as such with the exact blocker; the founder's tick records approval only (no rewrite)", async () => {
    await applyMaterialImport(ctx.editor, FINAL, { ...FILL, isFounder: false }); // editor import = DRAFT
    expect(await approvedPerMaterial()).toEqual({ BALI: "0/8", CUU: "0/8", SILICON: "0/8" });
    const untick = await preview({ ...FILL, approveContent: false, canApprove: true });
    expect(untick.summary).toMatchObject({ changedSections: 0, approvals: 0, matchDraft: 24 });
    expect(untick.sections[0]).toMatchObject({ action: "MATCH_DRAFT", approvalNote: "Chưa tích “Ghi nhận duyệt câu chữ theo tệp”." });
    const editor = await preview({ ...FILL, approveContent: false, canApprove: false }, ctx.editor);
    expect(editor.sections[0]!.approvalNote).toBe("Chỉ tài khoản nhà sáng lập được ghi nhận duyệt câu chữ.");
    const tick = await preview({ ...FILL, approveContent: true, canApprove: true });
    expect(tick.summary).toMatchObject({ changedSections: 0, approvals: 24 });
    expect(tick.sections.every((s) => s.action === "APPROVE_ONLY" && s.changes.length === 0)).toBe(true);
    const r = await applyMaterialImport(ctx.founder, FINAL, { ...FILL, approveContent: true, isFounder: true });
    expect([r.sections, r.approvals]).toEqual([0, 24]);
    expect(await approvedPerMaterial()).toEqual({ BALI: "8/8", CUU: "8/8", SILICON: "8/8" });
  });

  it("2 + 4. library with other wording: differences shown field by field; approved content never overwritten by FILL; UPDATE_SELECTED replaces only what is chosen", async () => {
    await applyMaterialImport(ctx.founder, FINAL, { ...FILL, approveContent: true, isFounder: true });
    const bali1 = (await sections()).find((s) => s.materialCode === "BALI" && s.code === "F01")!;
    await updateSectionContent(ctx.founder, bali1.id, { emphasis: "MỊN MÀNG" }); // differs from the file → DRAFT
    const { data: reapproved } = await ctx.founder.from("MaterialContentSection").update({ contentApproval: "APPROVED" }).eq("id", bali1.id).select("contentApproval").single();
    expect(reapproved!.contentApproval).toBe("APPROVED"); // the founder approved the new wording in the app
    const cuu2 = (await sections()).find((s) => s.materialCode === "CUU" && s.code === "F02")!;
    await updateSectionContent(ctx.editor, cuu2.id, { headline: "THẤM HÚT (bản nháp)" }); // differs, DRAFT

    const fill = await preview({ ...FILL, approveContent: true, canApprove: true });
    expect(fill.current).toEqual({ total: 24, withContent: 24, approved: 23, matchingFile: 22 });
    const b = fill.sections.find((s) => s.key === "BALI:F01")!;
    expect(b.action).toBe("DIFFERENT_KEPT");
    expect(b.differences).toEqual([{ field: "emphasis", label: "Tiêu đề nhấn mạnh", current: "MỊN MÀNG", file: "MỊN MÀNG, SẮC NÉT" }]);
    expect(b.approvalNote).toBeNull(); // approved in the app: nothing to record
    const c = fill.sections.find((s) => s.key === "CUU:F02")!;
    expect(c.action).toBe("DIFFERENT_KEPT");
    expect(c.approvalNote).toBe("Nội dung lưu sẽ khác tệp ở: Tiêu đề chính (chế độ hiện tại giữ nguyên các trường này).");
    expect(fill.summary).toMatchObject({ changedSections: 0, approvals: 0, alreadyApproved: 22, differentKept: 2 });
    await applyMaterialImport(ctx.founder, FINAL, { ...FILL, approveContent: true, isFounder: true });
    expect((await sections()).find((s) => s.id === bali1.id)).toMatchObject({ emphasis: "MỊN MÀNG", contentApproval: "APPROVED" }); // not overwritten

    const upd = await preview({ mode: "UPDATE_SELECTED", selectedSections: ["CUU:F02"], approveContent: true, canApprove: true });
    expect(upd.sections.find((s) => s.key === "CUU:F02")).toMatchObject({ action: "UPDATE", approveAfter: true });
    expect(upd.sections.find((s) => s.key === "BALI:F01")).toMatchObject({ action: "NOT_SELECTED", reason: "Chưa được chọn để cập nhật." });
    await applyMaterialImport(ctx.founder, FINAL, { mode: "UPDATE_SELECTED", selectedSections: ["CUU:F02"], approveContent: true, isFounder: true });
    expect((await sections()).find((s) => s.id === cuu2.id)).toMatchObject({ headline: "KHẢ NĂNG THẤM HÚT", contentApproval: "APPROVED" });
    expect(await approvedPerMaterial()).toEqual({ BALI: "8/8", CUU: "8/8", SILICON: "8/8" });
  });

  it("6 + 7. all 24 selected on a partly filled library; images, sizes and verified specifications preserved; technical never approved", async () => {
    const img = await addMaterialImage(ctx.editor, { materialCode: "BALI", category: "SURFACE" }, { data: await makeImage(), filename: "be-mat.png" });
    await reviewMaterialImage(ctx.founder, img.id, "APPROVED");
    const bali1 = (await sections()).find((s) => s.materialCode === "BALI" && s.code === "F01")!;
    await setSectionImage(ctx.editor, bali1.id, img.id);
    const spec = await setSpecificationValue(ctx.editor, { materialCode: "SILICON", kind: "SPEC", key: "thicknessMm", value: 3 });
    await verifySpecification(ctx.founder, spec.id, "VERIFIED", "Đo thực tế");
    const imagesBefore = await rawQuery(`SELECT id, sha256, "approvalStatus", "archivedAt" FROM "MaterialImage" ORDER BY id`);
    const profilesBefore = await rawQuery(`SELECT code, "availableSizes", "supportedShapes", "approvalStatus" FROM "MaterialProfile" ORDER BY code`);

    const p = await preview({ mode: "UPDATE_SELECTED", selectedSections: ALL24, approveContent: true, canApprove: true });
    expect(p.summary).toMatchObject({ changedSections: 24, approvals: 24, notSelected: 0 });
    const r = await applyMaterialImport(ctx.founder, FINAL, { mode: "UPDATE_SELECTED", selectedSections: ALL24, approveContent: true, isFounder: true });
    expect([r.sections, r.approvals, r.specs]).toEqual([24, 24, 0]);

    expect(await rawQuery(`SELECT id, sha256, "approvalStatus", "archivedAt" FROM "MaterialImage" ORDER BY id`)).toEqual(imagesBefore);
    expect(await rawQuery(`SELECT code, "availableSizes", "supportedShapes", "approvalStatus" FROM "MaterialProfile" ORDER BY code`)).toEqual(profilesBefore);
    expect((await sections()).find((s) => s.id === bali1.id)).toMatchObject({ imageId: img.id });
    expect(await rawQuery(`SELECT key, value, status FROM "MaterialSpecification"`)).toEqual([{ key: "thicknessMm", value: 3, status: "VERIFIED" }]);
    expect((await sections()).every((s) => s.contentApproval === "APPROVED" && s.technicalVerification === "PENDING")).toBe(true);
    expect(await approvedPerMaterial()).toEqual({ BALI: "8/8", CUU: "8/8", SILICON: "8/8" });
  });
});
