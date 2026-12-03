import { describe, expect, it } from "vitest";
import { LEAN_DOCUMENTED_JSON_SCHEMA, LEAN_JSON_SCHEMA, LEAN_LIMITS, LEAN_PROMPT_VERSION, leanAnalysisSchema, mockLean } from "@/modules/dna/lean";
import { configKeyFor } from "@/modules/dna/analyze";
import {
  RANK_BANDS,
  SMART_CRITERIA,
  SMART_MAX_TOTAL,
  SMART_RUBRIC_VERSION,
  SmartScoreError,
  compareByScore,
  computeSmartScore,
  matchesScoreFilter,
  rankFor,
  type ScoreSummary,
  type SmartScoreInput,
} from "@/modules/dna/smart-score";
import { canAutoAdvance, markStale, type StepDef } from "@/lib/auto-advance";

const full = (scores: [number | null, number | null, number | null, number | null]): SmartScoreInput =>
  Object.fromEntries(SMART_CRITERIA.map((c, i) => [c.key, { score: scores[i] ?? null, reason: "lý do" }])) as SmartScoreInput;

describe("HOMIES Smart Score rubric (Lean)", () => {
  it("1. V3.0: four criteria 30/20/20/30 = HM-R01..R04, total exactly 100; learning value is not scored", () => {
    expect(SMART_CRITERIA.map((c) => [c.key, c.rule, c.max])).toEqual([
      ["visualImpact", "HM-R01", 30],
      ["artisticQuality", "HM-R02", 20],
      ["creativeDifferentiation", "HM-R03", 20],
      ["commercialPotential", "HM-R04", 30],
    ]);
    expect(SMART_MAX_TOTAL).toBe(100);
    expect(SMART_RUBRIC_VERSION).toBe("smart-3.0");
    expect(LEAN_JSON_SCHEMA).not.toHaveProperty(["properties", "smartScore", "properties", "learningValue"]);
    expect(LEAN_JSON_SCHEMA).toHaveProperty(["properties", "learningNotes"]);
  });

  it("2. scores respect each criterion maximum (validator and schema)", () => {
    expect(() => computeSmartScore(full([31, 20, 20, 30]))).toThrow(SmartScoreError);
    expect(() => computeSmartScore(full([30, 20, 20, 31]))).toThrow(/commercialPotential/);
    expect(() => computeSmartScore(full([-1, 20, 20, 30]))).toThrow();
    expect(() => computeSmartScore(full([12.5, 20, 20, 30]))).toThrow();
    const base = mockLean();
    for (const [k, bad] of [["visualImpact", 31], ["artisticQuality", 21], ["creativeDifferentiation", 7.5], ["commercialPotential", -1]] as const) {
      const r = leanAnalysisSchema.safeParse({ ...base, smartScore: { ...base.smartScore, [k]: { score: bad, reason: "x" } } });
      expect(r.success, `${k}=${bad}`).toBe(false);
    }
    const longReason = leanAnalysisSchema.safeParse({ ...base, smartScore: { ...base.smartScore, visualImpact: { score: 10, reason: "x".repeat(121) } } });
    expect(longReason.success).toBe(false);
  });

  it("3. the total is computed by the server from the criteria; an AI-provided total is ignored", () => {
    const parsed = leanAnalysisSchema.parse({ ...mockLean(), totalScore: 100, smartScore: { ...mockLean().smartScore } });
    expect("totalScore" in parsed).toBe(false);
    const s = computeSmartScore(parsed.smartScore);
    expect(s.total).toBe(26 + 17 + 15 + 24);
    expect(s.learningValue).toBeNull();
    expect(s.complete).toBe(true);
    expect(s.coverage).toBe(1);
    expect(LEAN_JSON_SCHEMA).not.toHaveProperty(["properties", "totalScore"]);
  });

  it("4–6. missing criteria are not zero: partial result with coverage, no official rank", () => {
    const s = computeSmartScore(full([20, null, 18, null]));
    expect(s.complete).toBe(false);
    expect(s.total).toBeNull();
    expect(s.available).toBe(38);
    expect(s.availableWeight).toBe(30 + 20);
    expect(s.coverage).toBe(0.5);
    expect(s.rank).toBeNull();
    expect(s.recommendation).toMatch(/Chưa đủ dữ liệu/);
    const none = computeSmartScore(full([null, null, null, null]));
    expect(none).toMatchObject({ total: null, available: 0, coverage: 0, rank: null });
  });

  it("ranks: S 95–100, A 85–94, B 75–84, C 65–74, D below 65 (low scores are never rejected)", () => {
    expect([100, 95, 94, 85, 84, 75, 74, 65, 64, 0].map(rankFor)).toEqual(["S", "S", "A", "A", "B", "B", "C", "C", "D", "D"]);
    expect(RANK_BANDS.find((b) => b.rank === "S")!.recommendation).toBe("Ứng viên tham chiếu xuất sắc.");
    expect(computeSmartScore(full([5, 5, 5, 5])).recommendation).toBe("Xem lại giá trị học hỏi cụ thể.");
  });

  it("10. library filters keep incomplete scores out of score bands; sorting puts complete rankings first", () => {
    const sc = (total: number | null, lv: number | null, createdAt: string): ScoreSummary => ({ total, available: total ?? 30, coverage: total === null ? 0.6 : 1, rank: total === null ? null : rankFor(total), learningValue: lv, confidence: "MEDIUM", createdAt });
    const rows = [
      { id: "a", createdAt: "2026-12-01", score: sc(96, 5, "2026-12-01") },
      { id: "b", createdAt: "2026-12-03", score: sc(null, 10, "2026-12-03") },
      { id: "c", createdAt: "2026-12-02", score: sc(80, 9, "2026-12-02") },
      { id: "d", createdAt: "2026-12-04", score: null },
      { id: "e", createdAt: "2026-11-30", score: sc(70, 3, "2026-11-30") },
    ];
    const ids = (f: Parameters<typeof matchesScoreFilter>[1]) => rows.filter((r) => matchesScoreFilter(r.score, f)).map((r) => r.id);
    expect(ids("s")).toEqual(["a"]);
    expect(ids("a")).toEqual([]);
    expect(ids("b")).toEqual(["c"]);
    expect(ids("duoi75")).toEqual(["e"]);
    expect(ids("chua")).toEqual(["d"]);
    expect(ids(undefined)).toHaveLength(5);
    expect([...rows].sort((x, y) => compareByScore("diem", x, y)).map((r) => r.id)).toEqual(["a", "c", "e", "d", "b"]);
    // V3.0 no longer scores learning value: "hoc" (old links) sorts by date.
    expect([...rows].sort((x, y) => compareByScore("hoc", x, y)).map((r) => r.id)).toEqual(["d", "b", "c", "a", "e"]);
    // Scores of an older rubric never enter V3.0 bands or score sorting (no direct comparison).
    const old = { id: "o", createdAt: "2026-12-05", score: { ...sc(99, 9, "2026-12-05")!, rubricVersion: "smart-1.0" } };
    expect(matchesScoreFilter(old.score, "s")).toBe(false);
    expect(matchesScoreFilter(old.score, "chua")).toBe(true);
    expect([...rows, old].sort((x, y) => compareByScore("diem", x, y))[0]!.id).toBe("a");
    expect([...rows].sort((x, y) => compareByScore("moi", x, y)).map((r) => r.id)).toEqual(["d", "b", "c", "a", "e"]);
  });
});

describe("LEAN schema and cache key", () => {
  it("the exported manual schema carries numeric ranges, nullable scores, enums, item counts and string lengths", () => {
    const vi = ((LEAN_DOCUMENTED_JSON_SCHEMA.properties as Record<string, { properties: Record<string, { properties: Record<string, unknown> }> }>).smartScore!.properties.visualImpact!.properties.score) as { anyOf: Record<string, unknown>[] };
    expect(vi.anyOf).toEqual(expect.arrayContaining([expect.objectContaining({ type: "integer", minimum: 0, maximum: 30 }), { type: "null" }]));
    expect(LEAN_DOCUMENTED_JSON_SCHEMA).toMatchObject({ required: expect.arrayContaining(["smartScore", "strengths", "confidence"]), additionalProperties: false });
    expect(LEAN_LIMITS).toContain("- smartScore.visualImpact.score: số nguyên từ 0 đến 30");
    expect(LEAN_LIMITS).toContain("- smartScore.commercialPotential.score: số nguyên từ 0 đến 30");
    expect(LEAN_LIMITS).not.toContain("learningValue");
    expect(LEAN_LIMITS).toContain("- strengths: tối đa 3 phần tử");
    expect(LEAN_LIMITS).toContain("- suggestedTitle: tối đa 120 ký tự");
    expect(LEAN_LIMITS).toContain("- smartScore.visualImpact.reason: tối đa 120 ký tự");
  });

  it("cache key includes provider, model, mode, prompt/schema version, rubric version and reasoning effort", () => {
    const ai = { openai: { model: "m", inputVndPer1M: 1, outputVndPer1M: 1, reasoningEffort: "low" as const } };
    const lean = configKeyFor("OPENAI", "m", "LEAN", ai as never);
    expect(lean).toBe(`OPENAI:m:${LEAN_PROMPT_VERSION}:${SMART_RUBRIC_VERSION}:re-low`);
    expect(configKeyFor("OPENAI", "m", "DEEP")).toBe("OPENAI:m:dna-1.2");
    expect(configKeyFor("OPENAI", "m", "LEAN", { openai: { ...ai.openai, reasoningEffort: "medium" } } as never)).not.toBe(lean);
    expect(configKeyFor("OPENAI", "m2", "LEAN", ai as never)).not.toBe(lean);
  });
});

describe("Auto step navigation (pure decision)", () => {
  type Id = "a" | "b" | "c";
  const step = (over: Partial<StepDef<Id>> = {}): StepDef<Id> => ({ stepId: "a", label: "A", nextStepId: "b", ...over });
  const ok = { status: "SUCCESS" as const, validated: true, completionKey: "k1" };

  it("1. success with validation advances", () => {
    expect(canAutoAdvance(step(), ok, true).advance).toBe(true);
  });
  it("2–3. failure, processing or failed validation never advances; elapsed time / HTTP 200 alone is not proof", () => {
    expect(canAutoAdvance(step(), { ...ok, status: "ERROR" }, true).advance).toBe(false);
    expect(canAutoAdvance(step(), { ...ok, status: "PROCESSING" }, true).advance).toBe(false);
    expect(canAutoAdvance(step(), { ...ok, validated: false }, true).advance).toBe(false);
    expect(canAutoAdvance(step(), { status: "SUCCESS", validated: true }, true).advance).toBe(false);
  });
  it("4–5. cost confirmation and user approval cannot be skipped; persistence is required when declared", () => {
    expect(canAutoAdvance(step({ requiresCostConfirmation: true }), ok, true)).toMatchObject({ advance: false, reason: "Cần xác nhận chi phí." });
    expect(canAutoAdvance(step({ requiresCostConfirmation: true }), { ...ok, costConfirmed: true }, true).advance).toBe(true);
    expect(canAutoAdvance(step({ requiresApproval: true }), ok, true)).toMatchObject({ advance: false, reason: "Cần người dùng xác nhận." });
    expect(canAutoAdvance(step({ requiresPersistence: true }), { ...ok, approved: true }, true).advance).toBe(false);
  });
  it("8. auto advance OFF (global or per step) never advances; the last step never advances", () => {
    expect(canAutoAdvance(step(), ok, false).advance).toBe(false);
    expect(canAutoAdvance(step({ autoAdvanceEnabled: false }), ok, true).advance).toBe(false);
    expect(canAutoAdvance(step({ nextStepId: null }), ok, true).advance).toBe(false);
  });
  it("7. a changed input marks every dependent completed step STALE (results kept, refresh needed)", () => {
    const out = markStale<Id>(["a", "b", "c"], "a", { a: ok, b: ok, c: { status: "PENDING" } });
    expect(out.a!.status).toBe("SUCCESS");
    expect(out.b!.status).toBe("STALE");
    expect(out.c!.status).toBe("PENDING");
    expect(canAutoAdvance(step({ stepId: "b", nextStepId: "c" }), out.b, true).advance).toBe(false);
  });
});
