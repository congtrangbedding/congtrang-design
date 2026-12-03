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

type JsonNode = Record<string, unknown>;
const walkJson = (node: unknown, visit: (n: JsonNode) => void) => {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((v) => walkJson(v, visit));
  visit(node as JsonNode);
  for (const v of Object.values(node as JsonNode)) walkJson(v, visit);
};

/**
 * SINGLE SOURCE for every exported JSON Schema: generated from the same Zod schema that validates the answer.
 * Keeps every limit (minLength / maxLength / minItems / maxItems / enum / pattern), including nested object and
 * array fields. Every object lists all its properties as required and forbids extras (strict structured output).
 * Used as-is for MANUAL prompts (ChatGPT / Gemini by hand).
 */
export function toDocumentedJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-7", io: "output" }) as JsonNode;
  delete json.$schema;
  walkJson(json, (n) => {
    if (n.type === "object" && n.properties && typeof n.properties === "object") {
      n.required = Object.keys(n.properties as object);
      n.additionalProperties = false;
    }
  });
  // Plain JSON objects only: the schema is passed from Server to Client Components (Manual panel).
  return JSON.parse(JSON.stringify(json)) as Record<string, unknown>;
}

/**
 * JSON Schema for provider structured output (OpenAI strict mode / Gemini responseJsonSchema): the documented schema
 * minus string length keywords, which not every provider's strict mode accepts. The limits are still given to the
 * model in the prompt (schemaLimitsBlock) and Zod re-validates them on the response; nothing is truncated.
 */
export function toProviderJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = toDocumentedJsonSchema(schema);
  walkJson(json, (n) => {
    if (n.type === "string") {
      delete n.minLength;
      delete n.maxLength;
    }
  });
  return json;
}

export type FieldLimit = { path: string; kind: "string" | "array" | "enum" | "number"; min?: number; max?: number; values?: string[]; integer?: boolean };

/** Every constrained field with its path (objects: a.b, array items: a[].b), read from the documented schema. */
export function schemaFieldLimits(schema: z.ZodType, opts: { numbers?: boolean } = {}): FieldLimit[] {
  const out: FieldLimit[] = [];
  const visit = (node: unknown, path: string) => {
    if (!node || typeof node !== "object") return;
    const n = node as JsonNode;
    for (const alt of (n.anyOf as unknown[] | undefined) ?? []) visit(alt, path);
    if (Array.isArray(n.enum)) out.push({ path, kind: "enum", values: (n.enum as unknown[]).filter((v) => v !== null).map(String) });
    else if (n.type === "string" && (typeof n.maxLength === "number" || typeof n.minLength === "number")) {
      out.push({ path, kind: "string", min: n.minLength as number | undefined, max: n.maxLength as number | undefined });
    } else if (opts.numbers && (n.type === "integer" || n.type === "number") && (typeof n.maximum === "number" || typeof n.minimum === "number")) {
      out.push({ path, kind: "number", min: n.minimum as number | undefined, max: n.maximum as number | undefined, integer: n.type === "integer" });
    }
    if (n.type === "array") {
      if (typeof n.maxItems === "number" || typeof n.minItems === "number") out.push({ path, kind: "array", min: n.minItems as number | undefined, max: n.maxItems as number | undefined });
      visit(n.items, `${path}[]`);
    }
    if (n.type === "object" && n.properties) for (const [k, v] of Object.entries(n.properties as JsonNode)) visit(v, path ? `${path}.${k}` : k);
  };
  visit(toDocumentedJsonSchema(schema), "");
  return out;
}

export const LIMITS_INSTRUCTION =
  "TUÂN THỦ TUYỆT ĐỐI giới hạn của TỪNG trường trong JSON Schema, kể cả trường nằm trong object hoặc trong phần tử của mảng: số ký tự tối đa (maxLength), số phần tử tối đa (maxItems) và giá trị cho phép (enum). Nếu nội dung dài hơn giới hạn, hãy viết ngắn gọn lại; không được vượt giới hạn. Câu trả lời vượt giới hạn sẽ bị từ chối toàn bộ, hệ thống không tự cắt bớt.";

/** Human-readable limits block appended to prompts (AI providers and manual exports). */
/**
 * Numeric ranges are listed only when asked (LEAN Smart Score): earlier prompts stay byte-identical (e.g. the Phase 04
 * blind evaluation prompt must not mention score field names beyond its schema).
 */
export function schemaLimitsBlock(schema: z.ZodType, opts: { numbers?: boolean } = {}): string {
  const lines = schemaFieldLimits(schema, opts).map((l) => {
    if (l.kind === "enum") return `- ${l.path}: một trong ${l.values!.join(" | ")}`;
    if (l.kind === "number") return `- ${l.path}: ${l.integer ? "số nguyên" : "số"} từ ${l.min ?? "-∞"} đến ${l.max ?? "+∞"}`;
    const unit = l.kind === "string" ? "ký tự" : "phần tử";
    const range = l.min !== undefined && l.min > 0 && l.max !== undefined ? `${l.min}–${l.max} ${unit}` : l.max !== undefined ? `tối đa ${l.max} ${unit}` : `tối thiểu ${l.min} ${unit}`;
    return `- ${l.path}: ${range}`;
  });
  return `${LIMITS_INSTRUCTION}\nGIỚI HẠN TỪNG TRƯỜNG:\n${lines.join("\n")}`;
}
