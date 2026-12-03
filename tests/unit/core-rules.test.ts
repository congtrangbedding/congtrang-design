import { describe, expect, it } from "vitest";
import { CORE_RULES, CORE_RULES_VERSION, homiesStandard } from "@/modules/rules/core-rules";
import { SMART_CRITERIA } from "@/modules/dna/smart-score";

describe("Ecommerce Lean Core Rules V3.0", () => {
  it("exactly five rules: HM-R01..R04 SOFT (= the four Smart Score criteria), HM-R05 HARD (HOMIES designs only)", () => {
    expect(CORE_RULES_VERSION).toBe("V3.0");
    expect(CORE_RULES.map((r) => [r.code, r.kind, r.criterion])).toEqual([
      ["HM-R01", "SOFT_RULE", "visualImpact"],
      ["HM-R02", "SOFT_RULE", "artisticQuality"],
      ["HM-R03", "SOFT_RULE", "creativeDifferentiation"],
      ["HM-R04", "SOFT_RULE", "commercialPotential"],
      ["HM-R05", "HARD_RULE", null],
    ]);
    expect(CORE_RULES.filter((r) => r.kind === "SOFT_RULE").map((r) => r.criterion)).toEqual(SMART_CRITERIA.map((c) => c.key));
    expect(CORE_RULES[4]!.appliesTo).toMatch(/không áp cho ảnh tham chiếu/);
    // No fixed style or colour is imposed by any rule.
    expect(CORE_RULES.map((r) => r.summary).join(" ")).not.toMatch(/#[0-9A-F]{6}|bắt buộc màu|phong cách bắt buộc/i);
  });

  it("HM-R05 is checked from existing QC + human checks (pure, no AI): PASS / NEEDS_REVIEW / FAIL", () => {
    const qc = [
      { key: "exact_text", status: "PASS" },
      { key: "homies_signature", status: "PASS" },
      { key: "aspect_ratio", status: "PASS" },
      { key: "orientation", status: "PASS" },
    ];
    const ok = { checkKey: "", status: "PASS" };
    expect(homiesStandard(qc, { exactText: ok, signature: ok, visual: ok }).status).toBe("PASS");
    expect(homiesStandard(qc, { exactText: null, signature: ok, visual: ok }).status).toBe("NEEDS_REVIEW");
    expect(homiesStandard(qc, { exactText: ok, signature: ok, visual: null }).status).toBe("NEEDS_REVIEW");
    expect(homiesStandard([...qc.slice(0, 2), { key: "aspect_ratio", status: "FAIL" }, qc[3]!], { exactText: ok, signature: ok, visual: ok }).status).toBe("FAIL");
    expect(homiesStandard(qc, { exactText: { checkKey: "", status: "FAIL" }, signature: ok, visual: ok }).status).toBe("FAIL");
    expect(homiesStandard(null, { exactText: null, signature: null, visual: null }).status).toBe("NEEDS_REVIEW");
  });
});
