import { describe, expect, it } from "vitest";
import type { Tables } from "@/lib/supabase/types";
import { buildRecommendations, compareEvaluations, computeAlignment, reviewState } from "@/modules/quality/analysis";
import { mockEvaluation, validateVisionOutput } from "@/modules/quality/evaluate";
import { GeminiVisionProvider, OpenAIVisionProvider } from "@/modules/quality/providers";
import { meetsGoldenSuggestion } from "@/modules/quality/review";
import { parseCriteriaLines, pickRubric, validateCriterionScores, validateWeights, type Rubric } from "@/modules/quality/rubric";
import { ruleSimilarity, validateArtworkRuleProposals, type ArtworkEvaluationForRules } from "@/modules/quality/rules";
import { DEFAULT_QUALITY_SETTINGS } from "@/modules/quality/settings";
import { exactTextCheck, overallStatus, signatureCheck, type QcItem } from "@/modules/quality/technical-qc";
import { diffText, sameText } from "@/modules/quality/text-check";

type V = Tables<"ArtworkVersion">;
const ver = (n: number, kind: V["kind"], derivation: unknown = null): V =>
  ({ id: `v${n}`, versionNumber: n, kind, derivation, parentVersionId: n > 1 ? `v${n - 1}` : null, sha256: "ab".repeat(32) }) as unknown as V;

const SEASONAL: Rubric = {
  id: "r1",
  version: "v0.1",
  status: "PROPOSED",
  notes: null,
  criteria: [
    { key: "firstImpression", label: "First impression", weight: 20 },
    { key: "composition", label: "Composition", weight: 10 },
  ],
};

const ai = (over: Partial<Tables<"ArtworkAiEvaluation">>): Tables<"ArtworkAiEvaluation"> =>
  ({ id: Math.random().toString(), versionId: "x", projectId: "p", provider: "OPENAI", status: "COMPLETED", independent: true, aestheticScore: 80, commercialScore: 80, confidence: "HIGH", criteria: [], result: {}, createdAt: "2026-12-01T00:00:00Z", mode: "STANDARD", ...over }) as Tables<"ArtworkAiEvaluation">;

describe("Vietnamese exact text", () => {
  it("normalises Unicode (NFC vs NFD) and whitespace, but not letters or diacritics", () => {
    const nfd = "Dê mang lộc về".normalize("NFD");
    expect(sameText(nfd, "Dê  mang\nlộc về")).toBe(true);
    expect(sameText("Dê mang lộc ve", "Dê mang lộc về")).toBe(false);
  });
  it("classifies wrong diacritics, wrong characters, missing and extra characters", () => {
    const d = diffText("Dê mang lộc về", "De mang lôc vềx");
    expect(d.matches).toBe(false);
    expect(d.wrongDiacritics.map((x) => `${x.expected}${x.actual}`)).toEqual(["êe", "ộô"]);
    expect(d.extra).toEqual(["x"]);
    const m = diffText("Vạn sự như ý", "Vạn sự như");
    expect(m.missing.join("").trim()).toBe("ý");
    expect(diffText("An khang", "An khanh").wrongCharacters[0]).toMatchObject({ expected: "g", actual: "h" });
  });
});

describe("deterministic text and brand checks", () => {
  it("AI-drawn text always requires human review; a wrong text layer FAILS", () => {
    expect(exactTextCheck([ver(1, "GENERATED")], "Lộc").item.status).toBe("REQUIRES_HUMAN_REVIEW");
    const bad = exactTextCheck([ver(1, "GENERATED"), ver(2, "TEXT_LAYER", { spec: { text: "Loc" } })], "Lộc");
    expect(bad).toMatchObject({ method: "TEXT_LAYER", item: { status: "FAIL" } });
  });
  it("a matching text layer still needs eyes, and an AI edit after it is flagged", () => {
    const ok = exactTextCheck([ver(1, "GENERATED"), ver(2, "TEXT_LAYER", { spec: { text: "Lộc".normalize("NFD") } })], "Lộc");
    expect(ok.item.status).toBe("REQUIRES_HUMAN_REVIEW");
    const later = exactTextCheck([ver(1, "GENERATED"), ver(2, "TEXT_LAYER", { spec: { text: "Lộc" } }), ver(3, "PROVIDER_EDIT")], "Lộc");
    expect(later.item.detail).toMatch(/v3/);
  });
  it("software signature: PASS at default, WARNING elsewhere, human review when missing or altered later", () => {
    const sig = (spec: object) => ver(2, "SIGNATURE", { text: "HOMIES", spec });
    expect(signatureCheck([ver(1, "GENERATED"), sig({ position: "bottom-right", heightPct: 3.2 })], true).status).toBe("PASS");
    expect(signatureCheck([ver(1, "GENERATED"), sig({ position: "bottom-left", heightPct: 3.2 })], true).status).toBe("WARNING");
    expect(signatureCheck([ver(1, "GENERATED"), sig({ position: "bottom-right", heightPct: 9 })], true).status).toBe("WARNING");
    expect(signatureCheck([ver(1, "GENERATED")], true).status).toBe("REQUIRES_HUMAN_REVIEW");
    expect(signatureCheck([ver(1, "GENERATED"), sig({ position: "bottom-right", heightPct: 3 }), ver(3, "CROP_PAD")], true).status).toBe("REQUIRES_HUMAN_REVIEW");
    expect(signatureCheck([ver(1, "GENERATED"), ver(2, "SIGNATURE", { text: "HOMIE", spec: {} })], true).status).toBe("FAIL");
    expect(signatureCheck([ver(1, "GENERATED")], false).status).toBe("PASS");
  });
  it("overall status is the worst item and NOT_CHECKED is never PASS", () => {
    const it = (status: QcItem["status"]): QcItem => ({ key: status, label: status, status, expected: null, actual: null, detail: "" });
    expect(overallStatus([it("PASS"), it("NOT_CHECKED")])).toBe("NOT_CHECKED");
    expect(overallStatus([it("PASS"), it("WARNING")])).toBe("WARNING");
    expect(overallStatus([it("REQUIRES_HUMAN_REVIEW"), it("FAIL")])).toBe("FAIL");
  });
});

describe("rubrics and criterion scores", () => {
  it("validates weights (unique keys, total 100) and parses settings lines", () => {
    expect(validateWeights([{ key: "a", label: "A", weight: 60 }, { key: "b", label: "B", weight: 40 }])).toBeNull();
    expect(validateWeights([{ key: "a", label: "A", weight: 60 }, { key: "a", label: "B", weight: 40 }])).toMatch(/trùng/);
    expect(validateWeights([{ key: "a", label: "A", weight: 90 }])).toMatch(/100/);
    expect(parseCriteriaLines("a | Á | 60\n\nb|B|40")).toEqual([{ key: "a", label: "Á", weight: 60 }, { key: "b", label: "B", weight: 40 }]);
  });
  it("uses the ACTIVE version, else the newest DRAFT, never a RETIRED one", () => {
    const row = (version: string, status: string, createdAt: string) => ({ id: version, version, status, createdAt, criteria: [], notes: null }) as unknown as Tables<"EvaluationRubric">;
    expect(pickRubric([row("v1", "ACTIVE", "1"), row("v2", "PROPOSED", "2")])!.version).toBe("v1");
    expect(pickRubric([row("v1", "RETIRED", "1"), row("v2", "PROPOSED", "2")])!.version).toBe("v2");
    expect(pickRubric([row("v1", "RETIRED", "1")])).toBeNull();
  });
  it("checks every criterion once within its maximum and computes the total itself", () => {
    const ok = validateCriterionScores(SEASONAL, [{ key: "firstImpression", score: 18, evidence: "" }, { key: "composition", score: 7, evidence: "" }]);
    expect(ok.total).toBe(25);
    expect(() => validateCriterionScores(SEASONAL, [{ key: "firstImpression", score: 21, evidence: "" }, { key: "composition", score: 7, evidence: "" }])).toThrow(/0 đến 20/);
    expect(() => validateCriterionScores(SEASONAL, [{ key: "firstImpression", score: 1, evidence: "" }])).toThrow(/đúng 1 điểm/);
    expect(() => validateCriterionScores(SEASONAL, [{ key: "firstImpression", score: 1, evidence: "" }, { key: "composition", score: 1, evidence: "" }, { key: "x", score: 1, evidence: "" }])).toThrow(/không có trong rubric/);
    expect(validateCriterionScores(null, [])).toEqual({ criteria: [], total: null });
    expect(() => validateCriterionScores(null, [{ key: "a", score: 1, evidence: "" }])).toThrow();
  });
});

describe("vision output validation", () => {
  const v = ver(1, "GENERATED");
  it("rejects malformed output and keeps only known rule codes", () => {
    expect(() => validateVisionOutput({ aestheticScore: 120 }, SEASONAL, "Lộc", new Set())).toThrow(/cấu trúc/);
    const m = mockEvaluation(v, SEASONAL);
    const out = validateVisionOutput({ ...m, recommendations: [{ ...m.recommendations[0]!, relevantRuleCode: "HM-RULE-9999" }] }, SEASONAL, "Lộc", new Set(["HM-RULE-0001"]));
    expect(out.evaluation.recommendations[0]!.relevantRuleCode).toBeNull();
    expect(out.total).toBe(out.criteria.reduce((s, c) => s + c.score, 0));
  });
  it("compares recognised text with the exact text (never trusted as correct)", () => {
    const m = mockEvaluation(v, SEASONAL);
    const out = validateVisionOutput({ ...m, textCheck: { ...m.textCheck, detectedText: "Loc" } }, SEASONAL, "Lộc", new Set());
    expect(out.textComparison!.matches).toBe(false);
  });
});

describe("cross-check, recommendations, review state", () => {
  it("flags disagreement at the threshold, per criterion and on text; never averages", () => {
    const a = ai({ aestheticScore: 90, commercialScore: 80, criteria: [{ key: "c", label: "C", score: 18, max: 20 }] as never, result: { textCheck: { detectedText: "Lộc về" } } as never });
    const b = ai({ provider: "GEMINI", aestheticScore: 82, commercialScore: 79, criteria: [{ key: "c", label: "C", score: 10, max: 20 }] as never, result: { textCheck: { detectedText: "Lộc ve" } } as never });
    const r = compareEvaluations(a, b, 8);
    expect(r.aestheticDiff).toBe(8);
    expect(r.flagged).toBe(true);
    expect(r.criteria[0]!.flagged).toBe(true);
    expect(r.textDisagree).toBe(true);
    expect(compareEvaluations(a, { ...a, id: "z" }, 8).flagged).toBe(false);
  });
  it("puts deterministic corrections first and sorts by severity", () => {
    const qc: QcItem[] = [
      { key: "aspect_ratio", label: "", status: "FAIL", expected: null, actual: null, detail: "lệch" },
      { key: "homies_signature", label: "", status: "WARNING", expected: null, actual: null, detail: "" },
    ];
    const e = ai({ result: { recommendations: [{ weakness: "Màu nhạt", evidence: "", severity: "MEDIUM", correction: "Tăng bão hòa", keepUnchanged: [], relevantRuleCode: null, expectedBenefit: "", risk: "", method: "IMAGE_EDIT" }] } as never });
    const recs = buildRecommendations({ qcItems: qc, evaluations: [e, e], textMethod: "AI_TEXT", humanTextFailed: true });
    expect(recs.map((r) => r.method)).toEqual(["CROP_OR_PADDING", "TEXT_LAYER_CORRECTION", "IMAGE_EDIT", "BRAND_LAYER_CORRECTION"]);
  });
  it("derives the review state without storing it", () => {
    expect(reviewState({ candidateStatus: "ACTIVE", qcStatus: null, founder: null, approved: false, gateEligible: false })).toBe("GENERATED");
    expect(reviewState({ candidateStatus: "ACTIVE", qcStatus: "FAIL", founder: null, approved: false, gateEligible: false })).toBe("NEEDS_REFINEMENT");
    expect(reviewState({ candidateStatus: "ACTIVE", qcStatus: "REQUIRES_HUMAN_REVIEW", founder: null, approved: false, gateEligible: true })).toBe("AWAITING_FOUNDER_APPROVAL");
    expect(reviewState({ candidateStatus: "ACTIVE", qcStatus: "PASS", founder: null, approved: true, gateEligible: true })).toBe("APPROVED");
  });
});

describe("founder alignment", () => {
  const f = (versionId: string, a: number, c: number, createdAt: string) => ({ id: versionId + createdAt, versionId, aestheticScore: a, commercialScore: c, createdAt }) as unknown as Tables<"FounderArtworkEvaluation">;
  it("uses only independent real AI scores made before the founder's first evaluation", () => {
    const res = computeAlignment({
      aiEvaluations: [
        ai({ versionId: "v1", aestheticScore: 90, commercialScore: 80, createdAt: "2026-12-01T01:00:00Z" }),
        ai({ versionId: "v1", provider: "MOCK", aestheticScore: 10, commercialScore: 10, createdAt: "2026-12-01T01:00:00Z" }),
        ai({ versionId: "v2", aestheticScore: 50, commercialScore: 50, createdAt: "2026-12-01T05:00:00Z" }),
        ai({ versionId: "v3", aestheticScore: 70, commercialScore: 70, independent: false, createdAt: "2026-12-01T01:00:00Z" }),
      ],
      founderEvaluations: [f("v1", 94, 86, "2026-12-01T02:00:00Z"), f("v2", 90, 90, "2026-12-01T02:00:00Z"), f("v3", 90, 90, "2026-12-01T02:00:00Z")],
      preferences: [
        { versionAId: "v1", versionBId: "v2", preference: "A" } as Tables<"ArtworkPairwisePreference">,
        { versionAId: "v1", versionBId: "v2", preference: "BOTH" } as Tables<"ArtworkPairwisePreference">,
      ],
      productLineOfProject: { p: "SEASONAL" },
      minSamples: 2,
    });
    expect(res.overall).toMatchObject({ n: 1, maeAesthetic: 4, maeCommercial: 6 });
    expect(res.enoughData).toBe(false);
    expect(res.byProductLine.SEASONAL!.n).toBe(1);
    expect(res.pairwise).toMatchObject({ comparable: 1, agreed: 1, rate: 100, bothOrNeither: 1 });
  });
});

describe("expert rule proposals from artwork evaluations", () => {
  const ev: ArtworkEvaluationForRules = { id: "e1", productLineCode: "SEASONAL", designCode: "A01", aestheticScore: 97, commercialScore: 96, confidence: "VERY_HIGH", firstImpression: "màu sắc bắt mắt", commercialRationale: null, comments: "nhân vật dễ thương", positiveSignals: [], negativeSignals: [] };
  const base = { title: "Màu nổi bật", description: "Ưu tiên màu sắc bắt mắt", productLineCodes: ["SEASONAL", "KIDS"], styles: [], sourceEvaluationIds: ["e1"], supportingComments: ["màu sắc bắt mắt", "câu không có thật"], positiveExamples: [], negativeExamples: [], scopeLimitations: "", potentialConflicts: [], confidence: "HIGH", uncertainty: "", reasoning: "" };
  it("drops invented sources and non-verbatim quotes, caps single-source confidence and scope", () => {
    const out = validateArtworkRuleProposals({ rules: [base, { ...base, sourceEvaluationIds: ["ghost"] }] }, [ev], []);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ confidence: "MEDIUM", productLineCodes: ["SEASONAL"], supportingComments: ["màu sắc bắt mắt"] });
  });
  it("flags possible duplicates without merging", () => {
    expect(ruleSimilarity("Ưu tiên màu sắc bắt mắt", "màu sắc bắt mắt ưu tiên")).toBe(1);
    const out = validateArtworkRuleProposals({ rules: [base] }, [ev], [{ ruleCode: "HM-RULE-0001", statement: "Màu nổi bật: ưu tiên màu sắc bắt mắt", status: "CONFIRMED" }]);
    expect(out[0]!.possibleDuplicates[0]!.ruleCode).toBe("HM-RULE-0001");
  });
});

describe("settings, golden suggestion and provider request shapes (fake SDK clients)", () => {
  it("defaults never select a paid provider and keep automatic refinement off", () => {
    expect(DEFAULT_QUALITY_SETTINGS).toMatchObject({ evaluationProvider: "MANUAL", autoRefinementEnabled: false, disagreementThreshold: 8, maxRefinementCycles: 2 });
  });
  it("golden suggestion is informational (score + confidence)", () => {
    const s = { aesthetic: 95, commercial: 95, minConfidence: "HIGH" as const };
    expect(meetsGoldenSuggestion({ aestheticScore: 96, commercialScore: 95, confidence: "HIGH" }, s)).toBe(true);
    expect(meetsGoldenSuggestion({ aestheticScore: 99, commercialScore: 99, confidence: "MEDIUM" }, s)).toBe(false);
  });
  it("OpenAI: candidate image at high detail, references low, strict schema, no retries", async () => {
    const calls: { body: Record<string, unknown>; opts: Record<string, unknown> }[] = [];
    const fake = { create: async (body: unknown, opts: unknown) => (calls.push({ body: body as never, opts: opts as never }), { output_text: "{}", model: "m", usage: { input_tokens: 1, output_tokens: 2 } }) };
    const p = new OpenAIVisionProvider("k", "configured-model", fake as never);
    const r = await p.evaluate({ system: "s", user: "u", images: [{ role: "CANDIDATE", id: "v", label: "c", mimeType: "image/webp", base64: "AA" }, { role: "REFERENCE", id: "r", label: "g", mimeType: "image/webp", base64: "BB" }], jsonSchema: {}, schemaName: "x", maxOutputTokens: 10, timeoutMs: 1000 });
    expect(r).toMatchObject({ inputTokens: 1, outputTokens: 2 });
    const content = (calls[0]!.body.input as { content: { type: string; detail?: string; text?: string }[] }[])[0]!.content;
    expect(content.filter((c) => c.type === "input_image").map((c) => c.detail)).toEqual(["high", "low"]);
    expect(content[1]!.text).toMatch(/^CANDIDATE IMAGE/);
    expect(calls[0]!.opts.maxRetries).toBe(0);
    expect(new OpenAIVisionProvider(undefined, "m").notConfiguredReason).toMatch(/OPENAI_API_KEY/);
  });
  it("Gemini: inline image data + JSON schema; blocked prompts become SAFETY errors", async () => {
    const fake = { generateContent: async () => ({ text: "{}", modelVersion: "g", usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4 } }) };
    const p = new GeminiVisionProvider("k", "configured-model", fake as never);
    expect(await p.evaluate({ system: "s", user: "u", images: [{ role: "CANDIDATE", id: "v", label: "c", mimeType: "image/webp", base64: "AA" }], jsonSchema: {}, schemaName: "x", maxOutputTokens: 10, timeoutMs: 1000 })).toMatchObject({ inputTokens: 3, outputTokens: 4 });
    const blocked = new GeminiVisionProvider("k", "m", { generateContent: async () => ({ promptFeedback: { blockReason: "SAFETY" } }) } as never);
    await expect(blocked.evaluate({ system: "s", user: "u", images: [], jsonSchema: {}, schemaName: "x", maxOutputTokens: 10, timeoutMs: 1000 })).rejects.toMatchObject({ code: "SAFETY" });
  });
});
