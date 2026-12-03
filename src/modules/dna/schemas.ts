import { z } from "zod";
import { schemaLimitsBlock, toDocumentedJsonSchema, toProviderJsonSchema } from "@/modules/creative/schemas";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";

/** Bump when the prompt or schema changes: part of the cache key, so a new version never reuses old answers. */
export const DNA_PROMPT_VERSION = "dna-1.2";

const text = (max: number) => z.string().max(max);
const level = z.enum(["LOW", "MEDIUM", "HIGH"]);
const line = z.enum(PRODUCT_LINE_CODES);

/** Structured Visual DNA of ONE reference image (same schema for OpenAI, Gemini, Mock and Manual import). */
export const dnaAnalysisSchema = z.object({
  suggestedTitle: text(200),
  detectedText: text(500),
  primaryProductLine: line.nullable(),
  alternativeProductLines: z.array(line).max(3),
  classificationReason: text(800),
  classificationUncertainty: level,
  primaryStyle: text(120),
  secondaryStyles: z.array(text(60)).max(4),
  suggestedCollection: text(160).nullable(),
  mainSubject: text(200),
  characterType: text(120).nullable(),
  characterEmotion: text(200).nullable(),
  supportingElements: z.array(text(120)).max(10),
  decorativeElements: z.array(text(80)).max(12),
  composition: z.object({ type: text(160), focalPoint: text(200), visualHierarchy: text(400), negativeSpace: text(200) }),
  color: z.object({ harmony: text(200), contrast: text(200), dominantColorNames: z.array(text(40)).max(6) }),
  artisticTechniques: z.array(text(120)).max(6),
  emotionalDirection: text(300),
  culturalCharacteristics: z.array(text(200)).max(6),
  observations: z.array(z.object({ observation: text(300), location: text(120) })).max(12),
  typography: z.object({
    language: text(40),
    vietnameseDiacritics: z.enum(["PRESENT", "ABSENT", "NO_TEXT", "UNCERTAIN"]),
    arrangement: text(200),
    style: text(200),
    readability: z.enum(["LOW", "MEDIUM", "HIGH", "NO_TEXT"]),
    textColor: text(80),
    brandText: text(80),
    brandPlacement: text(120),
    unexpectedWatermarks: z.array(text(120)).max(5),
    confidence: level,
  }),
  suggestedTags: z.array(text(60)).max(20),
  visualStrengths: z.array(text(300)).max(8),
  visualWeaknesses: z.array(text(300)).max(8),
  commercial: z.object({
    firstImpression: text(300),
    thumbnailAttractiveness: text(300),
    emotionalAppeal: text(300),
    colorAttractiveness: text(300),
    vietnameseMarketRelevance: text(300),
    messageReadability: text(300),
    perceivedDifferentiation: text(300),
    potentialCustomerFit: text(300),
    seasonalRelevance: text(300),
  }),
  commercialHypotheses: z.array(text(300)).max(6),
  suggestedNotes: text(1500),
  uncertainFields: z.array(text(60)).max(20),
  limitations: z.array(text(300)).max(8),
});
export type DnaAnalysis = z.infer<typeof dnaAnalysisSchema>;
export const DNA_JSON_SCHEMA = toProviderJsonSchema(dnaAnalysisSchema);
/** Same source, all limits kept (nested fields included): exported to ChatGPT / Gemini in the manual mode. */
export const DNA_DOCUMENTED_JSON_SCHEMA = toDocumentedJsonSchema(dnaAnalysisSchema);
export const DNA_LIMITS = schemaLimitsBlock(dnaAnalysisSchema);

/** Fields a founder can apply to a reference (field-by-field). Never: classification, Golden code, scores, statuses. */
export const APPLICABLE_FIELDS = [
  "title",
  "productLineCode",
  "style",
  "secondaryStyles",
  "tags",
  "collection",
  "notes",
  "mainSubject",
  "decorativeMotifs",
  "colorPalette",
] as const;
export type ApplicableField = (typeof APPLICABLE_FIELDS)[number];

export const FIELD_LABEL: Record<ApplicableField, string> = {
  title: "Tên tham chiếu",
  productLineCode: "Dòng sản phẩm",
  style: "Phong cách chính",
  secondaryStyles: "Phong cách phụ",
  tags: "Thẻ",
  collection: "Bộ sưu tập",
  notes: "Ghi chú",
  mainSubject: "Chủ thể chính",
  decorativeMotifs: "Hoạ tiết trang trí",
  colorPalette: "Bảng màu (đo từ ảnh)",
};

const short = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);
const list = (maxItems: number, maxLen: number) => z.array(short(maxLen).min(1)).max(maxItems, `Tối đa ${maxItems} mục.`);

/** Values the founder confirms (after editing). Validated here and again in apply_reference_dna(). */
export const dnaValuesSchema = z.object({
  title: short(200).min(1, "Bắt buộc nhập tên tham chiếu.").optional(),
  productLineCode: line.optional(),
  style: short(120).optional(),
  secondaryStyles: list(4, 60).optional(),
  tags: list(20, 40).optional(),
  collection: short(160).optional(),
  notes: short(2000).optional(),
  mainSubject: short(200).optional(),
  decorativeMotifs: list(12, 80).optional(),
});
export type DnaValues = z.infer<typeof dnaValuesSchema>;
