import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseMaterialLibraryJson, planMaterialImport, planWrites, type CanonicalLibrary, type CurrentSection } from "@/modules/commercial/material-import";
import { MASTER_TEMPLATES, SECTION_DEFS, TEMPLATES_WITHOUT_MATERIAL_CONTENT, sectionStatus, sectionsForTemplate } from "@/modules/commercial/material-sections";

const read = (f: string) => readFileSync(path.resolve(import.meta.dirname, "../fixtures", f), "utf8");
const V1 = read("material-library-v1.json");
const V2 = read("material-library-v2.0-final.json");
const V2_RAW = JSON.parse(V2) as { materials: { code: string; sections: Record<string, unknown>[] }[] };

/** The 24 seeded rows (names only), as the database has them before any import. */
const seeded = (): CurrentSection[] =>
  ["BALI", "CUU", "SILICON"].flatMap((m) =>
    SECTION_DEFS.map((d) => ({
      id: `${m}-${d.code}`, materialCode: m, code: d.code, name: d.name, legacyDisplayCode: null, headline: null, emphasis: null, shortDescription: null,
      detailedDescription: null, requiredImage: null, patternSync: null, verificationRequired: [], contentApproval: "DRAFT", technicalVerification: "PENDING",
    })),
  );
const lib = (raw: string): CanonicalLibrary => {
  const r = parseMaterialLibraryJson(raw);
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.data;
};
/** Applies a plan to in-memory rows (what the database guard + import function do). */
function applied(rows: CurrentSection[], plan: ReturnType<typeof planMaterialImport>): CurrentSection[] {
  return rows.map((r) => {
    const p = plan.sections.find((s) => s.id === r.id);
    if (!p || (!p.changes.length && !p.approveAfter)) return r;
    const next = { ...r, ...p.write } as CurrentSection;
    if (p.changes.length) Object.assign(next, { contentApproval: "DRAFT", technicalVerification: "PENDING" });
    if (p.approveAfter) next.contentApproval = "APPROVED";
    return next;
  });
}

describe("HOMIES MATERIAL LIBRARY V2.0 FINAL — adapter", () => {
  it("3 materials × 8 groups = 24, every Vietnamese text kept verbatim (no rewrite)", () => {
    const l = lib(V2);
    expect(l.format).toBe("V2.0");
    expect(l.fileContentApproved).toBe(true);
    expect(l.approvalRef).toBe("HOMIES MATERIAL LIBRARY 2.0 · duyệt 2026-12-04");
    expect(l.materials.map((m) => [m.code, m.sections.length])).toEqual([["BALI", 8], ["CUU", 8], ["SILICON", 8]]);
    for (const m of l.materials) {
      const raw = V2_RAW.materials.find((x) => x.code === m.code)!;
      for (const s of m.sections) {
        const src = raw.sections.find((x) => x.code === s.code)!;
        for (const f of ["name", "legacyDisplayCode", "headline", "emphasis", "shortDescription", "detailedDescription", "requiredImage", "patternSync"]) {
          expect(s.fields[f as "headline"], `${m.code} ${s.code} ${f}`).toBe(src[f]);
        }
        expect(s.fields.verificationRequired).toEqual(src.verificationRequired);
        expect(s.fileApproved).toBe(true);
      }
    }
    // Spot checks of exact wording (diacritics included).
    const silicon = l.materials[2]!.sections.find((s) => s.code === "F04")!;
    expect(silicon.fields.shortDescription).toBe("Mép thảm được hoàn thiện gọn gàng, không sử dụng viền vải may bo, tạo tổng thể tinh tế.");
    expect(l.materials[1]!.sections.find((s) => s.code === "F07")!.fields.emphasis).toBe("NÂNG NIU ĐÔI CHÂN");
  });

  it("null specifications are unknown: never written, never false / 0", () => {
    const l = lib(V2);
    expect(l.materials.every((m) => m.specs.length === 0)).toBe(true);
    expect(l.materials.map((m) => m.unknownSpecs)).toEqual([14, 14, 14]);
    const p = planMaterialImport(l, { sections: seeded(), specs: [], claims: [] }, { mode: "FILL_MISSING" });
    expect(p.specs).toEqual([]);
    expect(p.unknownSpecs).toBe(42);
  });

  it("invalid V2.0 files are refused with readable errors", () => {
    const bad = JSON.parse(V2);
    bad.materials[0].sections[1].section = "SURFACE"; // F02 must be ABSORPTION
    const r = parseMaterialLibraryJson(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/F02.*không khớp/);
    const dup = JSON.parse(V2);
    dup.materials[0].sections[1].code = "F01";
    expect(parseMaterialLibraryJson(JSON.stringify(dup)).ok).toBe(false);
    const policy = JSON.parse(V2);
    policy.importPolicy.technicalApprovalFromContentApproval = true;
    const w = parseMaterialLibraryJson(JSON.stringify(policy));
    expect(w.ok && w.warnings[0]).toMatch(/không áp dụng/);
  });
});

describe("Import planner — modes, approvals, idempotency", () => {
  it("FILL_MISSING on empty groups: 24 groups filled; content approval recorded only with founder confirmation; technical never verified", () => {
    const l = lib(V2);
    const draft = planMaterialImport(l, { sections: seeded(), specs: [], claims: [] }, { mode: "FILL_MISSING" });
    expect(draft.summary).toMatchObject({ changedSections: 24, approvals: 0, skippedApproved: 0 });
    const withApproval = planMaterialImport(l, { sections: seeded(), specs: [], claims: [] }, { mode: "FILL_MISSING", approveContent: true });
    expect(withApproval.summary.approvals).toBe(24);
    const after = applied(seeded(), withApproval);
    expect(after.every((r) => r.contentApproval === "APPROVED" && r.technicalVerification === "PENDING")).toBe(true);
    // Re-import of the same file: nothing to write (no duplicates).
    const again = planMaterialImport(l, { sections: after, specs: [], claims: [] }, { mode: "FILL_MISSING", approveContent: true });
    expect(planWrites(again)).toBe(0);
    expect(planWrites(planMaterialImport(l, { sections: after, specs: [], claims: [] }, { mode: "REPLACE_MATERIAL", selectedMaterials: ["BALI"], approveContent: true }))).toBe(0);
  });

  it("FILL_MISSING never overwrites existing wording and never touches an approved group", () => {
    const rows = seeded();
    const bali1 = rows.find((r) => r.id === "BALI-F01")!;
    Object.assign(bali1, { headline: "TIÊU ĐỀ RIÊNG", shortDescription: "Mô tả riêng.", contentApproval: "APPROVED" });
    const cuu1 = rows.find((r) => r.id === "CUU-F01")!;
    Object.assign(cuu1, { headline: "TIÊU ĐỀ NHÁP" });
    const p = planMaterialImport(lib(V2), { sections: rows, specs: [], claims: [] }, { mode: "FILL_MISSING", approveContent: true });
    expect(p.sections.find((s) => s.key === "BALI:F01")!.action).toBe("SKIP_APPROVED");
    const c = p.sections.find((s) => s.key === "CUU:F01")!;
    expect(c.action).toBe("FILL");
    expect(c.write.headline).toBeUndefined(); // kept
    expect(c.approveAfter).toBe(false); // stored wording ≠ file wording → not approved from the file
  });

  it("UPDATE_SELECTED changes only the chosen groups (approved ones only when chosen); a wording change reopens technical verification", () => {
    const rows = applied(seeded(), planMaterialImport(lib(V2), { sections: seeded(), specs: [], claims: [] }, { mode: "FILL_MISSING", approveContent: true }));
    const verified = rows.find((r) => r.id === "SILICON-F03")!;
    Object.assign(verified, { technicalVerification: "VERIFIED" });
    const edited = JSON.parse(V2);
    edited.materials[2].sections[2].emphasis = "BÁM SÀN TỐT HƠN";
    edited.materials[2].sections[3].emphasis = "VIỀN MỚI";
    const p = planMaterialImport(lib(JSON.stringify(edited)), { sections: rows, specs: [], claims: [] }, { mode: "UPDATE_SELECTED", selectedSections: ["SILICON:F03"], approveContent: false });
    const f03 = p.sections.find((s) => s.key === "SILICON:F03")!;
    expect(f03).toMatchObject({ action: "UPDATE", resetsTechnical: true, approveAfter: false });
    expect(f03.changes).toEqual([{ field: "emphasis", label: "Tiêu đề nhấn mạnh", from: "TĂNG ĐỘ BÁM SÀN", to: "BÁM SÀN TỐT HƠN" }]);
    expect(p.sections.find((s) => s.key === "SILICON:F04")!.action).toBe("NOT_SELECTED");
    expect(p.summary.notSelected).toBe(23);
  });

  it("REPLACE_MATERIAL is limited to the chosen materials", () => {
    const rows = seeded();
    rows.filter((r) => r.materialCode === "CUU").forEach((r) => Object.assign(r, { headline: "CŨ", shortDescription: "Cũ." }));
    const p = planMaterialImport(lib(V2), { sections: rows, specs: [], claims: [] }, { mode: "REPLACE_MATERIAL", selectedMaterials: ["CUU"] });
    expect(p.sections.filter((s) => s.materialCode === "CUU").every((s) => s.action === "UPDATE")).toBe(true);
    expect(p.sections.filter((s) => s.materialCode !== "CUU").every((s) => s.action === "NOT_SELECTED")).toBe(true);
    expect(p.sections.find((s) => s.key === "CUU:F01")!.changes.find((c) => c.field === "headline")).toEqual({ field: "headline", label: "Tiêu đề chính", from: "CŨ", to: "CHẤT LIỆU LÔNG CỪU" });
  });

  it("specifications: a value is written as PENDING; a VERIFIED value is never overwritten; null never written", () => {
    const f = JSON.parse(V2);
    f.materials[0].technicalSpecifications.thicknessMm = 6;
    f.materials[0].verifiedFeatures.machineWash = false;
    f.materials[1].technicalSpecifications.thicknessMm = 12;
    const specs = [{ materialCode: "CUU", kind: "SPEC", key: "thicknessMm", value: 10, status: "VERIFIED" }];
    const p = planMaterialImport(lib(JSON.stringify(f)), { sections: seeded(), specs, claims: [] }, { mode: "FILL_MISSING" });
    expect(p.specs.map((s) => [s.materialCode, s.kind, s.key, s.action])).toEqual([
      ["BALI", "SPEC", "thicknessMm", "SET"],
      ["BALI", "FEATURE", "machineWash", "SET"], // an explicit false is a value; a null is not
      ["CUU", "SPEC", "thicknessMm", "SKIP_VERIFIED"],
    ]);
    expect(p.unknownSpecs).toBe(39);
  });
});

describe("V1.0 compatibility", () => {
  it("V1.0 blocks map into the 8 groups (surface→F01, backing→F03, edge→F04, features→F07, cleaning→F08); tagline kept; never approved", () => {
    const l = lib(V1);
    expect(l.format).toBe("V1.0");
    expect(l.fileContentApproved).toBe(false);
    const bali = l.materials[0]!;
    expect(bali.tagline).toBe("Gọn nhẹ - Đa dụng - Tinh tế");
    expect(bali.sections.map((s) => s.code)).toEqual(["F01", "F03", "F04", "F07", "F08"]);
    expect(bali.sections[0]!.fields).toEqual({ headline: "BỀ MẶT NỈ BALI", shortDescription: "Chất liệu nỉ với kết cấu sợi nhỏ, bề mặt mịn, thể hiện màu sắc và họa tiết sinh động." });
    const p = planMaterialImport(l, { sections: seeded(), specs: [], claims: [] }, { mode: "FILL_MISSING", approveContent: true });
    expect(p.summary).toMatchObject({ changedSections: 15, approvals: 0 });
    expect(p.taglines).toHaveLength(3);
    // V2.0 after V1.0 (fill missing): V1 wording kept, V2 fills only empty fields → those groups stay DRAFT.
    const after = applied(seeded(), p);
    const v2 = planMaterialImport(lib(V2), { sections: after, specs: [], claims: [] }, { mode: "FILL_MISSING", approveContent: true });
    const f01 = v2.sections.find((s) => s.key === "BALI:F01")!;
    expect(f01.write.headline).toBeUndefined();
    expect(f01.approveAfter).toBe(false);
    expect(v2.sections.find((s) => s.key === "BALI:F02")!.approveAfter).toBe(true); // empty before → exactly the file
  });
});

describe("9 + 6 Master Template compatibility and the four statuses", () => {
  it("every material template has a content group; every group feeds at least one template", () => {
    for (const t of MASTER_TEMPLATES) {
      const n = sectionsForTemplate(t).length;
      if ((TEMPLATES_WITHOUT_MATERIAL_CONTENT as readonly string[]).includes(t)) expect(n, t).toBe(0);
      else expect(n, t).toBeGreaterThan(0);
    }
    for (const d of SECTION_DEFS) expect(d.templates.length, d.code).toBeGreaterThan(0);
    expect(sectionsForTemplate("M03")).toEqual(["F01"]);
    expect(sectionsForTemplate("D03")).toEqual(["F03", "F04", "F05"]);
  });

  it("content approved ≠ image approved ≠ specification verified ≠ ready", () => {
    const s = { headline: "H", shortDescription: "S", contentApproval: "APPROVED", technicalVerification: "PENDING" };
    expect(sectionStatus(s, { approvalStatus: "APPROVED", archivedAt: null })).toMatchObject({ content: "APPROVED", image: "APPROVED", technical: "PENDING", ready: false });
    expect(sectionStatus({ ...s, technicalVerification: "VERIFIED" }, null)).toMatchObject({ image: "MISSING", ready: false });
    expect(sectionStatus({ ...s, contentApproval: "DRAFT", technicalVerification: "VERIFIED" }, { approvalStatus: "APPROVED", archivedAt: null }).ready).toBe(false);
    expect(sectionStatus({ ...s, technicalVerification: "VERIFIED" }, { approvalStatus: "APPROVED", archivedAt: null })).toMatchObject({ ready: true, blockers: [] });
    expect(sectionStatus({ headline: null, shortDescription: null, contentApproval: "DRAFT", technicalVerification: "PENDING" }, null).content).toBe("EMPTY");
  });
});
