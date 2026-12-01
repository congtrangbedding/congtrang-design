import { z } from "zod";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";
import { PRODUCT_TYPE_COUNT, PRODUCT_TYPES, SHAPES } from "./constants";
import { checkExactText } from "./vietnamese-text";

// ---------------------------------------------------------------------------
// Project input (founder form)
// ---------------------------------------------------------------------------
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Tối đa ${max} ký tự.`)
    .optional()
    .transform((v) => (v ? v : undefined));

export const projectInputSchema = z
  .object({
    name: z.string().trim().min(1, "Bắt buộc nhập tên dự án.").max(160),
    productLineCode: z.enum(PRODUCT_LINE_CODES, { error: "Chọn dòng sản phẩm." }),
    collectionName: optional(160),
    theme: z.string().trim().min(1, "Bắt buộc nhập chủ đề thiết kế.").max(300),
    targetCustomer: optional(500),
    productType: z.enum(PRODUCT_TYPES, { error: "Chọn loại sản phẩm." }),
    artworkCount: z.number({ error: "Số artwork phải là số." }).int().min(1).max(12),
    exactTexts: z.array(z.string()).min(1).max(12),
    shape: z.enum(SHAPES),
    widthCm: z.number({ error: "Chiều rộng phải là số." }).positive("Chiều rộng phải > 0.").max(1000),
    heightCm: z.number({ error: "Chiều cao phải là số." }).positive("Chiều cao phải > 0.").max(1000),
    aspectRatio: z.string().trim().regex(/^\d+(\.\d+)?:\d+(\.\d+)?$/, "Tỉ lệ dạng 3:2."),
    preferredStyle: optional(500),
    colorPreferences: optional(500),
    personalization: optional(1000),
    commercialObjectives: optional(1000),
    additionalRequirements: optional(2000),
    qualityTarget: z.number().int().min(0).max(100),
  })
  .superRefine((v, ctx) => {
    const fixed = PRODUCT_TYPE_COUNT[v.productType];
    if (fixed !== null && v.artworkCount !== fixed) {
      ctx.addIssue({ code: "custom", path: ["artworkCount"], message: `Loại sản phẩm này cần đúng ${fixed} artwork.` });
    }
    if (v.productType === "CUSTOM_COLLECTION" && v.artworkCount < 2) {
      ctx.addIssue({ code: "custom", path: ["artworkCount"], message: "Bộ sưu tập tùy chỉnh cần ít nhất 2 artwork." });
    }
    if (v.exactTexts.length !== v.artworkCount) {
      ctx.addIssue({ code: "custom", path: ["exactTexts"], message: `Cần đúng ${v.artworkCount} dòng chữ (mỗi artwork một dòng).` });
    }
    v.exactTexts.forEach((t, i) => {
      const r = checkExactText(t);
      if (!r.ok) ctx.addIssue({ code: "custom", path: ["exactTexts", i], message: `Artwork ${i + 1}: ${r.error}` });
    });
  })
  .transform((v) => ({ ...v, exactTexts: v.exactTexts.map((t) => (checkExactText(t) as { value: string }).value) }));
export type ProjectInput = z.input<typeof projectInputSchema>;
export type ProjectData = z.output<typeof projectInputSchema>;

// ---------------------------------------------------------------------------
// AI output: concepts (roles A–D combined in one structured request)
// ---------------------------------------------------------------------------
const text = (max = 2000) => z.string().min(1).max(max);
const level = z.enum(["LOW", "MEDIUM", "HIGH"]);

export const paletteColorSchema = z.object({
  hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Mã màu phải dạng #RRGGBB"),
  name: text(80),
  role: text(120),
});

export const conceptSchema = z.object({
  title: text(160),
  designStory: text(),
  targetCustomer: text(800),
  commercialRationale: text(),
  visualDirection: text(),
  colorPalette: z.array(paletteColorSchema).min(3).max(8),
  mainSubject: text(800),
  supportingElements: z.array(text(300)).min(1).max(10),
  typographyDirection: text(800),
  layoutDescription: text(),
  differentiationStrategy: text(),
  risks: z.array(text(400)).min(1).max(8),
  relevantFounderKnowledge: z.array(text(500)).max(10),
  relevantReferenceIds: z.array(z.string().max(80)).max(10),
  conceptEstimate: z.object({
    commercialAppeal: level,
    firstImpression: level,
    rationale: text(800),
  }),
});
export type ConceptAi = z.infer<typeof conceptSchema>;

export const conceptsOutputSchema = z.object({
  commercialAnalysis: z.object({
    targetCustomerInsight: text(),
    purchaseMotivation: text(),
    seasonalSuitability: text(),
    vietnamMarketRelevance: text(),
    firstImpressionStrategy: text(),
    hypotheses: z.array(text(500)).min(1).max(10),
    evidenceFromFounderKnowledge: z.array(text(500)).max(10),
  }),
  concepts: z.array(conceptSchema).length(3),
  critique: z
    .array(
      z.object({
        conceptIndex: z.number().int().min(0).max(2),
        weaknesses: z.array(text(400)).min(1).max(8),
        similarityToReferences: text(600),
        improvement: text(800),
      }),
    )
    .length(3),
  recommendation: z.object({ conceptIndex: z.number().int().min(0).max(2), reason: text() }),
});
export type ConceptsOutput = z.infer<typeof conceptsOutputSchema>;

// ---------------------------------------------------------------------------
// AI output: Master Design Brief (exact text, dimensions, IDs are injected by code, not AI)
// ---------------------------------------------------------------------------
export const briefArtworkSchema = z.object({
  position: z.number().int().min(1).max(12),
  title: text(160),
  layout: text(),
  uniqueMessage: text(800),
  individualVariation: text(800),
  keyElements: z.array(text(300)).min(1).max(10),
});

export const briefOutputSchema = z.object({
  designStory: text(),
  targetCustomer: text(800),
  commercialObjective: text(),
  colorPalette: z.array(paletteColorSchema).min(3).max(8),
  composition: z.object({
    layout: text(),
    focalPoint: text(800),
    negativeSpace: text(800),
    safeMarginCm: z.number().min(0).max(20),
  }),
  mainSubject: text(800),
  supportingElements: z.array(text(300)).min(1).max(12),
  typography: z.object({
    style: text(800),
    placement: text(800),
    hierarchy: text(800),
  }),
  brandSignature: z.object({ placement: text(200), sizeNote: text(300) }),
  negativeRequirements: z.array(text(300)).min(1).max(20),
  founderRulesApplied: z.array(z.string().max(40)).max(20),
  referenceIds: z.array(z.string().max(80)).max(10),
  qualityChecklist: z.array(text(300)).min(3).max(20),
  collectionIdentity: z
    .object({
      sharedVisualLanguage: text(),
      sharedPalette: text(800),
      characterConsistency: text(800),
      typographyConsistency: text(800),
      decorativeConsistency: text(800),
    })
    .nullable(),
  artworks: z.array(briefArtworkSchema).min(1).max(12),
});
export type BriefOutput = z.infer<typeof briefOutputSchema>;

// ---------------------------------------------------------------------------
// AI output: proposed expert rules
// ---------------------------------------------------------------------------
export const ruleProposalsOutputSchema = z.object({
  rules: z
    .array(
      z.object({
        title: text(160),
        description: text(1000),
        productLineCodes: z.array(z.enum(PRODUCT_LINE_CODES)).max(6),
        sourceEvaluationIds: z.array(z.string().max(80)).min(1).max(20),
        supportingComments: z.array(text(1000)).max(10),
        confidence: level,
        uncertainty: text(800),
        reasoning: text(1500),
      }),
    )
    .max(6),
});
export type RuleProposalsOutput = z.infer<typeof ruleProposalsOutputSchema>;

/**
 * JSON Schema for provider structured output (OpenAI strict mode / Gemini responseJsonSchema).
 * Strict mode requires every object to list all properties as required and forbid extras.
 */
export function toProviderJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-7", io: "output" }) as Record<string, unknown>;
  delete json.$schema;
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (n.type === "object" && n.properties && typeof n.properties === "object") {
      n.required = Object.keys(n.properties as object);
      n.additionalProperties = false;
    }
    // String length keywords are not accepted by every provider's strict mode;
    // Zod re-validates lengths on the response anyway.
    if (n.type === "string") {
      delete n.minLength;
      delete n.maxLength;
    }
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach(walk);
      else walk(v);
    }
  };
  walk(json);
  // Plain JSON objects only: the schema is passed from Server to Client Components (Manual panel),
  // which rejects objects with non-plain prototypes.
  return JSON.parse(JSON.stringify(json)) as Record<string, unknown>;
}
