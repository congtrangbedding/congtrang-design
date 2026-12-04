import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseMaterialLibraryJson, planMaterialImport, type CurrentProfile } from "@/modules/commercial/material-import";

const FIXTURE = readFileSync(path.resolve(import.meta.dirname, "../fixtures/material-library-v1.json"), "utf8");
const empty = (code: string, displayName: string, approvalStatus = "DRAFT"): CurrentProfile => ({
  code,
  displayName,
  approvalStatus,
  description: null,
  surfaceDescription: null,
  edgeDescription: null,
  backingDescription: null,
  careInstructions: null,
});
const PROFILES = [empty("BALI", "Nỉ"), empty("CUU", "Lông / Cừu"), empty("SILICON", "Cao su")];

describe("Material Library JSON import (pure)", () => {
  it("founder file HOMIES MATERIAL LIBRARY 1.0: 3 materials × (5 texts + 6 headlines), no technical-claim warning", () => {
    const r = parseMaterialLibraryJson(FIXTURE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings).toEqual([]);
    const plan = planMaterialImport(r.data, PROFILES, []);
    expect(plan.map((m) => [m.code, m.fieldChanges.length, m.claimsToAdd.length, m.warnings.length])).toEqual([
      ["BALI", 5, 6, 0],
      ["CUU", 5, 6, 0],
      ["SILICON", 5, 6, 0],
    ]);
    const bali = plan[0]!;
    expect(bali.fieldChanges.find((f) => f.field === "careInstructions")!.to).toMatch(/^Sử dụng máy hút bụi/);
    expect(bali.fieldChanges.find((f) => f.field === "description")!.to).toMatch(/^Thiết kế gọn nhẹ/); // features → general description
    expect(bali.claimsToAdd.map((c) => `${c.section}:${c.text}`)).toEqual([
      "TAGLINE:Gọn nhẹ - Đa dụng - Tinh tế",
      "SURFACE:BỀ MẶT NỈ BALI",
      "EDGE:ĐƯỜNG VIỀN MAY CHẮC CHẮN",
      "BACKING:MẶT ĐẾ THIẾT KẾ GỌN GÀNG",
      "FEATURES:TIỆN DỤNG CHO MỌI GÓC NHÀ",
      "CLEANING:DỄ DÀNG VỆ SINH",
    ]);
  });

  it("re-import is idempotent: identical texts and live headlines are skipped", () => {
    const r = parseMaterialLibraryJson(FIXTURE);
    if (!r.ok) throw new Error("fixture");
    const first = planMaterialImport(r.data, PROFILES, []);
    const profiles = first.map((m) => ({ ...empty(m.code, m.displayName), ...Object.fromEntries(m.fieldChanges.map((f) => [f.field, f.to])) }));
    const claims = first.flatMap((m) => m.claimsToAdd.map((c) => ({ materialCode: m.code, kind: c.kind, section: c.section, text: c.text, status: "DRAFT" })));
    const again = planMaterialImport(r.data, profiles, claims);
    expect(again.map((m) => [m.fieldChanges.length, m.claimsToAdd.length, m.fieldsUnchanged, m.claimsExisting])).toEqual([
      [0, 0, 5, 6],
      [0, 0, 5, 6],
      [0, 0, 5, 6],
    ]);
    // An archived headline counts as gone: it would be proposed again.
    const archived = claims.map((c) => ({ ...c, status: "ARCHIVED" }));
    expect(planMaterialImport(r.data, profiles, archived)[0]!.claimsToAdd).toHaveLength(6);
  });

  it("absent fields keep existing content; an approved profile is warned to return to DRAFT; technical promises flagged", () => {
    const data = { materials: [{ code: "SILICON" as const, surface: { description: "Đế chống trượt, chống thấm nước tuyệt đối." } }] };
    const plan = planMaterialImport(data, [{ ...empty("SILICON", "Cao su", "APPROVED"), edgeDescription: "Giữ nguyên" }], []);
    expect(plan[0]!.fieldChanges.map((f) => f.field)).toEqual(["surfaceDescription"]);
    expect(plan[0]!.warnings.join(" ")).toMatch(/về Nháp/);
    expect(plan[0]!.warnings.join(" ")).toMatch(/chống trượt, chống thấm/);
  });

  it("invalid files are rejected with readable errors; APPROVED in the file is ignored", () => {
    expect(parseMaterialLibraryJson("{ not json")).toMatchObject({ ok: false });
    const bad = parseMaterialLibraryJson(JSON.stringify({ materials: [{ code: "WOOL" }] }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(" ")).toMatch(/BALI, CUU hoặc SILICON/);
    expect(parseMaterialLibraryJson(JSON.stringify({ materials: [{ code: "CUU" }, { code: "CUU" }] })).ok).toBe(false);
    expect(parseMaterialLibraryJson(JSON.stringify({ materials: [] })).ok).toBe(false);
    expect(parseMaterialLibraryJson(JSON.stringify({ materials: [{ code: "CUU", tagline: "x".repeat(501) }] })).ok).toBe(false);
    const approved = parseMaterialLibraryJson(JSON.stringify({ approvalStatus: "APPROVED", materials: [{ code: "CUU", tagline: "A" }] }));
    expect(approved.ok && approved.warnings[0]).toMatch(/bị bỏ qua/);
  });
});
