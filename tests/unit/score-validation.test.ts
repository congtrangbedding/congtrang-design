import { describe, expect, it } from "vitest";
import {
  founderEvaluationSchema,
  parseNumberField,
  parseVndField,
  scoreSchema,
  settingsSchema,
} from "@/modules/knowledge/schemas";

describe("score validation (0–100, explicit integer)", () => {
  it.each([0, 1, 50, 95, 100])("accepts %s", (v) => {
    expect(scoreSchema.safeParse(v).success).toBe(true);
  });

  it.each([-1, 101, 95.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects %s", (v) => {
    expect(scoreSchema.safeParse(v).success).toBe(false);
  });

  it("rejects a missing score with a 'required' message (no default)", () => {
    const r = scoreSchema.safeParse(undefined);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe("Bắt buộc nhập điểm.");
  });

  it("founder evaluation requires both scores and confidence", () => {
    const r = founderEvaluationSchema.safeParse({ referenceArtworkId: "x" });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["aestheticScore", "commercialScore", "confidence"]));
  });

  it("founder evaluation never defaults scores to 100", () => {
    const r = founderEvaluationSchema.safeParse({ referenceArtworkId: "x", confidence: "HIGH" });
    expect(r.success).toBe(false);
  });

  it("accepts a complete founder evaluation", () => {
    const r = founderEvaluationSchema.safeParse({
      referenceArtworkId: "x",
      aestheticScore: 88,
      commercialScore: 91,
      confidence: "HIGH",
    });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ aestheticScore: 88, commercialScore: 91, positiveSignals: [], negativeSignals: [] });
  });
});

describe("form number parsing", () => {
  it("empty → undefined so the 'required' error fires", () => {
    expect(parseNumberField("")).toBeUndefined();
    expect(parseNumberField("  ")).toBeUndefined();
    expect(parseNumberField(null)).toBeUndefined();
  });

  it("does not coerce decimals into integers", () => {
    expect(parseNumberField("95.5")).toBe(95.5);
    expect(scoreSchema.safeParse(parseNumberField("95.5")).success).toBe(false);
  });

  it("parses Vietnamese VND formatting", () => {
    expect(parseVndField("2.000.000")).toBe(2_000_000);
    expect(parseVndField("1 500 000 ₫")).toBe(1_500_000);
    expect(Number.isNaN(parseVndField("abc"))).toBe(true);
  });
});

describe("settings validation", () => {
  it("accepts defaults", () => {
    expect(settingsSchema.safeParse({ monthlyAiBudgetVnd: 2_000_000, qualityTargetScore: 95, maxImageOperationsPerProject: 12 }).success).toBe(true);
  });
  it("rejects negative budget, target > 100, zero operations", () => {
    expect(settingsSchema.safeParse({ monthlyAiBudgetVnd: -1, qualityTargetScore: 95, maxImageOperationsPerProject: 12 }).success).toBe(false);
    expect(settingsSchema.safeParse({ monthlyAiBudgetVnd: 1, qualityTargetScore: 101, maxImageOperationsPerProject: 12 }).success).toBe(false);
    expect(settingsSchema.safeParse({ monthlyAiBudgetVnd: 1, qualityTargetScore: 95, maxImageOperationsPerProject: 0 }).success).toBe(false);
  });
});
