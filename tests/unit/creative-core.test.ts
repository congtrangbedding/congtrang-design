import { describe, expect, it } from "vitest";
import { estimateCostVnd, costFromUsage } from "@/modules/creative/cost";
import { buildPrompts, type PlanForPrompt } from "@/modules/creative/prompt-factory";
import { retrieveKnowledge, type CandidateReference, type CandidateRule } from "@/modules/creative/retrieval";
import { projectInputSchema, toProviderJsonSchema, conceptsOutputSchema } from "@/modules/creative/schemas";
import { checkExactText, normalizeExactText } from "@/modules/creative/vietnamese-text";
import { conceptSimilarity, validateBrief, validateConcepts, validateRuleProposals, toStoredBrief } from "@/modules/creative/validate";
import { mockBrief, mockConcepts } from "@/modules/creative/mock-data";
import type { ContextPayload } from "@/modules/creative/context";

const NFD = "Chúc mừng năm mới".normalize("NFD");

describe("exact Vietnamese text", () => {
  it("normalises to NFC and collapses whitespace", () => {
    expect(normalizeExactText(`  ${NFD}  `)).toBe("Chúc mừng năm mới".normalize("NFC"));
  });
  it.each(["Tết Đinh Mùi", "NGÃ BA ĐẸP", "Ánh Dương", "Lộc về nhà"])("accepts %s", (t) => expect(checkExactText(t).ok).toBe(true));
  it.each(["Táº¿t", "Lá»™c", "Ä‘áº¹p", "bad\u0007char", "x".repeat(121)])("rejects %j", (t) => expect(checkExactText(t).ok).toBe(false));
});

const baseInput = {
  name: "Tết 2027",
  productLineCode: "SEASONAL" as const,
  theme: "Dê mang lộc",
  productType: "SINGLE_MAT" as const,
  artworkCount: 1,
  exactTexts: ["Lộc về nhà"],
  shape: "RECTANGLE" as const,
  widthCm: 60,
  heightCm: 40,
  aspectRatio: "3:2",
  qualityTarget: 95,
};

describe("project input", () => {
  it("accepts the HOMIES defaults", () => expect(projectInputSchema.safeParse(baseInput).success).toBe(true));
  it("enforces artwork count per product type", () => {
    expect(projectInputSchema.safeParse({ ...baseInput, productType: "COMBO_3", artworkCount: 2, exactTexts: ["a", "b"] }).success).toBe(false);
    expect(projectInputSchema.safeParse({ ...baseInput, productType: "COMBO_3", artworkCount: 3, exactTexts: ["A", "B", "C"] }).success).toBe(true);
    expect(projectInputSchema.safeParse({ ...baseInput, productType: "CUSTOM_COLLECTION", artworkCount: 1 }).success).toBe(false);
  });
  it("requires one exact text per artwork and stores them in NFC", () => {
    expect(projectInputSchema.safeParse({ ...baseInput, productType: "COMBO_2", artworkCount: 2, exactTexts: ["chỉ một"] }).success).toBe(false);
    const r = projectInputSchema.parse({ ...baseInput, exactTexts: [NFD] });
    expect(r.exactTexts[0]).toBe("Chúc mừng năm mới".normalize("NFC"));
  });
  it("rejects corrupted text", () => {
    expect(projectInputSchema.safeParse({ ...baseInput, exactTexts: ["Táº¿t"] }).success).toBe(false);
  });
});

const ref = (o: Partial<CandidateReference> & { id: string }): CandidateReference => ({
  title: o.id,
  classification: "POSITIVE_REFERENCE",
  goldenCode: null,
  productLineCode: "KIDS",
  collection: null,
  style: null,
  tags: [],
  imageStatus: "AWAITING_UPLOAD",
  previewKey: null,
  evaluations: [],
  ...o,
});
const rule = (o: Partial<CandidateRule> & { id: string }): CandidateRule => ({
  ruleCode: o.id, statement: "quy tắc", rationale: null, status: "CONFIRMED", productLineCodes: [], ...o,
});

describe("knowledge retrieval", () => {
  const refs = [
    ref({ id: "golden-seasonal", classification: "GOLDEN_REFERENCE", productLineCode: "SEASONAL", collection: "Tết Đinh Mùi 2027", tags: ["tết", "con dê"],
      evaluations: [{ id: "e1", code: "HM-EXP-0001", evaluatorType: "FOUNDER", aestheticScore: 100, commercialScore: 100, overallScore: null, confidence: "VERY_HIGH", comment: "c", positiveSignals: [], negativeSignals: [], createdAt: "2026-11-30" }] }),
    ref({ id: "golden-kids", classification: "GOLDEN_REFERENCE", productLineCode: "KIDS" }),
    ref({ id: "pos-kids-1", productLineCode: "KIDS" }),
    ref({ id: "pos-kids-2", productLineCode: "KIDS" }),
    ref({ id: "pos-kids-3", productLineCode: "KIDS" }),
    ref({ id: "pos-kids-4", productLineCode: "KIDS" }),
    ref({ id: "pos-family-unrelated", productLineCode: "FAMILY" }),
    ref({ id: "neg-kids", classification: "NEGATIVE_REFERENCE", productLineCode: "KIDS" }),
    ref({ id: "neg-gift", classification: "NEGATIVE_REFERENCE", productLineCode: "GIFT" }),
  ];
  const rules = [
    rule({ id: "r-seasonal", productLineCodes: ["SEASONAL"] }),
    rule({ id: "r-kids", productLineCodes: ["KIDS"] }),
    rule({ id: "r-general", productLineCodes: [] }),
    rule({ id: "r-proposed", status: "PROPOSED", productLineCodes: ["KIDS"] }),
    rule({ id: "r-archived", status: "ARCHIVED", productLineCodes: ["KIDS"] }),
  ];

  it("a KIDS project never receives the SEASONAL golden reference", () => {
    const r = retrieveKnowledge({ productLineCode: "KIDS", theme: "Gấu ngủ" }, refs, rules);
    expect(r.golden.map((x) => x.id)).toEqual(["golden-kids"]);
    expect(r.negative.map((x) => x.id)).toEqual(["neg-kids"]);
    expect(r.positive.map((x) => x.id)).not.toContain("pos-family-unrelated");
  });

  it("applies configurable limits (default 3 positive)", () => {
    expect(retrieveKnowledge({ productLineCode: "KIDS", theme: "x" }, refs, rules).positive).toHaveLength(3);
    expect(retrieveKnowledge({ productLineCode: "KIDS", theme: "x" }, refs, rules, { golden: 1, positive: 1, negative: 0, rules: 1 }).positive).toHaveLength(1);
  });

  it("a SEASONAL Tết project ranks HM-GOLDEN-SEASONAL-001 with explained reasons", () => {
    const r = retrieveKnowledge({ productLineCode: "SEASONAL", theme: "Tết con dê", collectionName: "Tết Đinh Mùi 2027" }, refs, rules);
    expect(r.golden[0]?.id).toBe("golden-seasonal");
    expect(r.golden[0]?.reasons.join(" ")).toMatch(/Cùng dòng sản phẩm.*Cùng bộ sưu tập/);
  });

  it("uses only CONFIRMED rules that apply to the line (or are general)", () => {
    const r = retrieveKnowledge({ productLineCode: "KIDS", theme: "x" }, refs, rules);
    expect(r.rules.map((x) => x.id)).toEqual(["r-kids", "r-general"]);
    expect(r.excludedProposedRules).toBe(1);
  });
});

const ctx: ContextPayload = {
  project: {
    id: "p", code: "HM-PRJ-0001", name: "Combo Tết", collectionName: "CB-HOMIES-001", theme: "Tết", targetCustomer: null, productType: "COMBO_3",
    artworkCount: 3, exactTexts: ["Lộc về nhà", "An khang thịnh vượng", "Vạn sự như ý"], shape: "RECTANGLE", widthCm: 60, heightCm: 40, aspectRatio: "3:2",
    preferredStyle: null, colorPreferences: null, personalization: null, commercialObjectives: null, additionalRequirements: null, qualityTarget: 95,
  },
  productLine: { code: "SEASONAL", nameVi: "Theo mùa", description: null, styleCharacteristics: null, targetCustomer: null, commercialPositioning: null, designRestrictions: null },
  rubric: null,
  references: [{ id: "ref-1", role: "GOLDEN", title: "Dê", classification: "GOLDEN_REFERENCE", goldenCode: "G", productLineCode: "SEASONAL", collection: null, style: null, tags: [], imageAvailable: false, imageProvidedToModel: false, reasons: [], founderEvaluations: [], historicalAiScores: [] }],
  rules: [{ id: "rule-1", ruleCode: "HM-RULE-0001", statement: "s", rationale: null }],
  limitations: [],
};

describe("AI output validation", () => {
  it("accepts the mock concepts, drops unknown reference ids, and warns on near-duplicates", () => {
    const raw = mockConcepts(ctx);
    raw.concepts[0]!.relevantReferenceIds.push("hallucinated-id");
    const { output, warnings } = validateConcepts(raw, ctx);
    expect(output.concepts).toHaveLength(3);
    expect(output.concepts[0]!.relevantReferenceIds).not.toContain("hallucinated-id");
    expect(warnings.join(" ")).toMatch(/không có trong ngữ cảnh/);

    const dup = mockConcepts(ctx);
    dup.concepts[1] = { ...dup.concepts[0]! };
    dup.concepts[1].title = dup.concepts[0]!.title + " 2";
    expect(validateConcepts(dup, ctx).warnings.join(" ")).toMatch(/khá giống nhau/);
    expect(conceptSimilarity(mockConcepts(ctx).concepts[0]!, mockConcepts(ctx).concepts[1]!)).toBeLessThan(0.6);
  });

  it("rejects malformed concept output (wrong count, bad HEX)", () => {
    const raw = mockConcepts(ctx);
    expect(() => validateConcepts({ ...raw, concepts: raw.concepts.slice(0, 2) }, ctx)).toThrow(/không đúng cấu trúc/);
    raw.concepts[0]!.colorPalette[0]!.hex = "red";
    expect(() => validateConcepts(raw, ctx)).toThrow();
  });

  it("brief must plan exactly one artwork per required design, with collection identity for combos", () => {
    const concept = mockConcepts(ctx).concepts[0]!;
    const ok = validateBrief(mockBrief(ctx, concept), ctx);
    expect(ok.artworks).toHaveLength(3);
    const two = mockBrief(ctx, concept);
    two.artworks = two.artworks.slice(0, 2);
    expect(() => validateBrief(two, ctx)).toThrow(/2 artwork nhưng dự án yêu cầu 3/);
    const noIdentity = { ...mockBrief(ctx, concept), collectionIdentity: null };
    expect(() => validateBrief(noIdentity, ctx)).toThrow(/collectionIdentity/);
  });

  it("guards rule proposals: valid sources only, verbatim quotes, no overgeneralisation from one artwork", () => {
    const evals = [{ id: "ev1", code: "HM-EXP-0001", referenceTitle: "Dê", productLineCode: "SEASONAL", aestheticScore: 100, commercialScore: 100, confidence: "VERY_HIGH", comment: "màu sắc bắt mắt dễ tạo ấn tượng", positiveSignals: ["Eye-catching colors"], negativeSignals: [] }];
    const out = validateRuleProposals(
      {
        rules: [
          { title: "A", description: "d", productLineCodes: ["SEASONAL", "KIDS", "FAMILY"], sourceEvaluationIds: ["ev1"], supportingComments: ["màu sắc bắt mắt", "câu bịa đặt"], confidence: "HIGH", uncertainty: "u", reasoning: "r" },
          { title: "B", description: "d", productLineCodes: [], sourceEvaluationIds: ["unknown"], supportingComments: [], confidence: "LOW", uncertainty: "u", reasoning: "r" },
        ],
      },
      evals,
    );
    expect(out.rules).toHaveLength(1);
    expect(out.rules[0]).toMatchObject({ confidence: "MEDIUM", productLineCodes: ["SEASONAL"], supportingComments: ["màu sắc bắt mắt"] });
    expect(out.rules[0]!.uncertainty).toMatch(/1 đánh giá/);
  });
});

describe("Image Prompt Factory", () => {
  const concept = mockConcepts(ctx).concepts[0]!;
  const stored = toStoredBrief(validateBrief(mockBrief(ctx, concept), ctx), ctx, concept.title);
  const plans: PlanForPrompt[] = stored.artworks.map((a, i) => ({
    id: `plan-${i + 1}`, position: a.position, designCode: `HM-PRJ-0001-A0${i + 1}`, exactText: ctx.project.exactTexts[i]!,
    widthCm: 60, heightCm: 40, aspectRatio: "3:2", shape: "RECTANGLE", plan: a,
  }));
  const prompts = buildPrompts(stored, plans);

  it("creates one prompt per artwork per target (no combined multi-artwork prompt)", () => {
    expect(prompts).toHaveLength(12);
    expect(new Set(prompts.map((p) => `${p.artworkPlanId}:${p.target}`)).size).toBe(12);
  });

  it("every prompt preserves the exact text, ratio, HOMIES signature, flat/no-mockup/no-watermark rules", () => {
    for (const p of prompts) {
      const exact = ctx.project.exactTexts[Number(p.artworkPlanId.split("-")[1]) - 1]!;
      expect(p.prompt).toContain(`"${exact}"`);
      for (const other of ctx.project.exactTexts.filter((t) => t !== exact)) expect(p.prompt).not.toContain(`"${other}"`);
      expect(p.prompt).toContain("3:2");
      expect(p.prompt).toContain('"HOMIES"');
      expect(p.prompt).toMatch(/bottom-right/);
      expect(p.prompt).toMatch(/No mockup/i);
      expect(p.prompt).toMatch(/No watermark/i);
      expect(p.prompt).toContain(stored.colorPalette[0]!.hex);
      expect(p.prompt).toMatch(/Collection consistency/);
    }
  });

  it("names references by title/golden code (never a raw id) and flags missing images", () => {
    expect(prompts[0]!.prompt).toContain("Style references (direction only, do not copy): Dê (G) — no image available");
    expect(prompts[0]!.prompt).not.toContain("ref-1");
  });

  it("keeps the same creative requirement block across all four targets", () => {
    const forPlan1 = prompts.filter((p) => p.artworkPlanId === "plan-1");
    const block = forPlan1[0]!.prompt.split("\n").slice(1).join("\n");
    for (const p of forPlan1) expect(p.prompt).toContain(block);
  });
});

describe("cost estimation", () => {
  it("needs configured prices; never guesses", () => {
    expect(estimateCostVnd({ inputVndPer1M: null, outputVndPer1M: 100 }, { promptChars: 3000, images: 0, maxOutputTokens: 1000 })).toBeNull();
  });
  it("estimates input + max output tokens, and recomputes from real usage", () => {
    const e = estimateCostVnd({ inputVndPer1M: 50_000, outputVndPer1M: 200_000 }, { promptChars: 3000, images: 2, maxOutputTokens: 10_000 })!;
    expect(e.inputTokens).toBe(1000 + 3000);
    expect(e.costVnd).toBe(Math.ceil((4000 * 50_000 + 10_000 * 200_000) / 1_000_000));
    expect(costFromUsage({ inputVndPer1M: 50_000, outputVndPer1M: 200_000 }, 2000, 3000)).toBe(700);
  });
});

describe("provider JSON schema", () => {
  it("contains only plain objects (it is passed to the Manual panel, a Client Component)", () => {
    const s = toProviderJsonSchema(conceptsOutputSchema);
    const check = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(check);
      if (v && typeof v === "object") {
        expect(Object.getPrototypeOf(v)).toBe(Object.prototype);
        // Zod 4 adds a hidden "~standard" property; React refuses such objects.
        expect(Reflect.ownKeys(v)).toEqual(Object.keys(v));
        Object.values(v).forEach(check);
      }
    };
    check(s);
  });

  it("is strict: every object lists all properties as required and forbids extras", () => {
    const s = toProviderJsonSchema(conceptsOutputSchema);
    const check = (n: Record<string, unknown>) => {
      if (n.type === "object") {
        expect(n.additionalProperties).toBe(false);
        expect((n.required as string[]).sort()).toEqual(Object.keys(n.properties as object).sort());
      }
      for (const v of Object.values(n)) {
        if (Array.isArray(v)) v.forEach((x) => x && typeof x === "object" && check(x as Record<string, unknown>));
        else if (v && typeof v === "object") check(v as Record<string, unknown>);
      }
    };
    check(s);
  });
});
