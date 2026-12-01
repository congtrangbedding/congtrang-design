import { z } from "zod";
import { normalizeTagList } from "@/modules/dna/tags";
import { CLASSIFICATIONS, CONFIDENCE_LEVELS, PRODUCT_LINE_CODES } from "./constants";

/** A score must be an explicit integer 0–100. There is no default. */
export const scoreSchema = z
  .number({ error: (iss) => (iss.input === undefined ? "Bắt buộc nhập điểm." : "Điểm phải là số.") })
  .int("Điểm phải là số nguyên.")
  .min(0, "Điểm tối thiểu là 0.")
  .max(100, "Điểm tối đa là 100.");

const shortText = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`);

const optionalText = (max: number) =>
  shortText(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const tagsSchema = z
  .array(shortText(40).min(1))
  .max(20, "Tối đa 20 thẻ.")
  // NFC, lowercase, single spaces, de-duplicated (HOMIES_TAG_STANDARD.md). Synonyms are applied to AI suggestions only.
  .transform((tags) => normalizeTagList(tags));

export const signalsSchema = z.array(shortText(200).min(1)).max(30, "Tối đa 30 tín hiệu.");

export const referenceMetadataSchema = z.object({
  title: shortText(200).min(1, "Bắt buộc nhập tên tham chiếu."),
  productLineCode: z.enum(PRODUCT_LINE_CODES, { error: "Chọn dòng sản phẩm hợp lệ." }),
  classification: z.enum(CLASSIFICATIONS, { error: "Chọn phân loại hợp lệ." }),
  style: optionalText(120),
  tags: tagsSchema.default([]),
  collection: optionalText(160),
  notes: optionalText(2000),
});
export type ReferenceMetadataInput = z.input<typeof referenceMetadataSchema>;

export const founderEvaluationSchema = z.object({
  referenceArtworkId: z.string().min(1),
  aestheticScore: scoreSchema,
  commercialScore: scoreSchema,
  confidence: z.enum(CONFIDENCE_LEVELS, { error: "Chọn mức độ tự tin." }),
  positiveSignals: signalsSchema.default([]),
  negativeSignals: signalsSchema.default([]),
  comment: optionalText(5000),
});
export type FounderEvaluationInput = z.input<typeof founderEvaluationSchema>;

export const ruleContentSchema = z.object({
  statement: shortText(1000).min(5, "Nội dung quy tắc quá ngắn."),
  rationale: optionalText(2000),
  productLineCodes: z.array(z.enum(PRODUCT_LINE_CODES)).max(6).default([]),
  sourceEvaluationIds: z.array(z.string().min(1)).max(50).default([]),
});
export type RuleContentInput = z.input<typeof ruleContentSchema>;

export const ruleRevisionSchema = ruleContentSchema.extend({
  changeNote: shortText(500).min(1, "Ghi chú thay đổi là bắt buộc khi sửa quy tắc."),
});
export type RuleRevisionInput = z.input<typeof ruleRevisionSchema>;

export const settingsSchema = z.object({
  monthlyAiBudgetVnd: z
    .number({ error: "Ngân sách phải là số." })
    .int("Ngân sách phải là số nguyên.")
    .min(0, "Ngân sách không được âm.")
    .max(1_000_000_000, "Ngân sách quá lớn."),
  qualityTargetScore: scoreSchema,
  maxImageOperationsPerProject: z
    .number({ error: "Giới hạn phải là số." })
    .int("Giới hạn phải là số nguyên.")
    .min(1, "Tối thiểu 1 thao tác.")
    .max(100, "Tối đa 100 thao tác."),
});
export type SettingsInput = z.infer<typeof settingsSchema>;

/** Splits "a, b, c" into trimmed, non-empty parts. */
export function splitList(value: FormDataEntryValue | null, separator: RegExp = /[,\n]/): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Parses a form number field. Empty → undefined (so "required" errors fire; never a default).
 * Non-integer text (e.g. "95.5", "abc") → NaN/fraction, which the schema rejects.
 */
export function parseNumberField(value: FormDataEntryValue | null): number | undefined {
  if (typeof value !== "string" || value.trim() === "") return undefined;
  return Number(value.trim());
}

/** Parses a VND amount, accepting Vietnamese thousand separators: "2.000.000" → 2000000. */
export function parseVndField(value: FormDataEntryValue | null): number | undefined {
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const cleaned = value.trim().replace(/[.\s,₫]|VND/gi, "");
  return /^\d+$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
