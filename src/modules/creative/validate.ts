/**
 * Post-validation of AI output (after Zod structure checks). Pure functions.
 * Nothing invalid is ever saved as a concept/brief/rule.
 */
import { DomainError } from "@/modules/knowledge/errors";
import type { EvaluationForRules } from "./ai-prompts";
import type { ContextPayload } from "./context";
import { tokens } from "./retrieval";
import {
  briefOutputSchema,
  conceptsOutputSchema,
  ruleProposalsOutputSchema,
  type BriefOutput,
  type ConceptAi,
  type ConceptsOutput,
  type RuleProposalsOutput,
} from "./schemas";

export class InvalidAiOutputError extends DomainError {}

export function parseJsonOutput(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new InvalidAiOutputError("Kết quả AI không phải JSON hợp lệ. Không có gì được lưu.");
  }
}

function zodIssues(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || "(gốc)"}: ${i.message}`)
    .join("; ");
}

/** Jaccard similarity of descriptive words (title, subject, direction, layout). */
export function conceptSimilarity(a: ConceptAi, b: ConceptAi): number {
  const ta = tokens(a.title, a.mainSubject, a.visualDirection, a.layoutDescription);
  const tb = tokens(b.title, b.mainSubject, b.visualDirection, b.layoutDescription);
  const inter = [...ta].filter((x) => tb.has(x)).length;
  const union = new Set([...ta, ...tb]).size || 1;
  return inter / union;
}

export const SIMILARITY_WARNING_THRESHOLD = 0.6;

export type ValidatedConcepts = { output: ConceptsOutput; warnings: string[] };

export function validateConcepts(raw: unknown, ctx: ContextPayload): ValidatedConcepts {
  const parsed = conceptsOutputSchema.safeParse(raw);
  if (!parsed.success) throw new InvalidAiOutputError(`Kết quả ý tưởng không đúng cấu trúc: ${zodIssues(parsed.error)}`);
  const output = parsed.data;
  const known = new Set(ctx.references.map((r) => r.id));
  const warnings: string[] = [];
  for (const c of output.concepts) {
    const unknown = c.relevantReferenceIds.filter((id) => !known.has(id));
    if (unknown.length) warnings.push(`“${c.title}” nhắc tới tham chiếu không có trong ngữ cảnh (đã loại bỏ).`);
    c.relevantReferenceIds = c.relevantReferenceIds.filter((id) => known.has(id));
  }
  const titles = new Set(output.concepts.map((c) => c.title.trim().toLowerCase()));
  if (titles.size < output.concepts.length) warnings.push("Có ý tưởng trùng tiêu đề.");
  for (let i = 0; i < output.concepts.length; i++) {
    for (let j = i + 1; j < output.concepts.length; j++) {
      const s = conceptSimilarity(output.concepts[i]!, output.concepts[j]!);
      if (s >= SIMILARITY_WARNING_THRESHOLD) {
        warnings.push(`Ý tưởng ${i + 1} và ${j + 1} khá giống nhau (độ trùng ${(s * 100).toFixed(0)}%). Cân nhắc yêu cầu ý tưởng mới.`);
      }
    }
  }
  return { output, warnings };
}

/** Concept as stored: AI fields + exact texts from the project (never from AI) + critique. */
export function toStoredConcept(output: ConceptsOutput, index: number, ctx: ContextPayload, warnings: string[]) {
  const c = output.concepts[index]!;
  return {
    ...c,
    exactTexts: ctx.project.exactTexts,
    critique: output.critique.find((x) => x.conceptIndex === index) ?? null,
    isRecommended: output.recommendation.conceptIndex === index,
    recommendationReason: output.recommendation.conceptIndex === index ? output.recommendation.reason : null,
    warnings,
    estimateLabel: "Ước tính ở mức ý tưởng — chưa có artwork thật",
  };
}

export function validateBrief(raw: unknown, ctx: ContextPayload): BriefOutput {
  const parsed = briefOutputSchema.safeParse(raw);
  if (!parsed.success) throw new InvalidAiOutputError(`Brief không đúng cấu trúc: ${zodIssues(parsed.error)}`);
  const brief = parsed.data;
  const n = ctx.project.artworkCount;
  if (brief.artworks.length !== n) {
    throw new InvalidAiOutputError(`Brief có ${brief.artworks.length} artwork nhưng dự án yêu cầu ${n}. Không lưu.`);
  }
  const positions = brief.artworks.map((a) => a.position).sort((a, b) => a - b);
  if (positions.some((p, i) => p !== i + 1)) throw new InvalidAiOutputError("Thứ tự artwork trong brief không hợp lệ (phải là 1..n).");
  if (n > 1 && !brief.collectionIdentity) throw new InvalidAiOutputError("Bộ sưu tập nhiều artwork cần phần nhận diện chung (collectionIdentity).");
  const refIds = new Set(ctx.references.map((r) => r.id));
  const ruleCodes = new Set(ctx.rules.map((r) => r.ruleCode));
  brief.referenceIds = brief.referenceIds.filter((id) => refIds.has(id));
  brief.founderRulesApplied = brief.founderRulesApplied.filter((c) => ruleCodes.has(c));
  brief.artworks.sort((a, b) => a.position - b.position);
  return brief;
}

/** Brief as stored: AI fields + facts injected by code (IDs, exact texts, dimensions, brand rules). */
export function toStoredBrief(brief: BriefOutput, ctx: ContextPayload, conceptTitle: string) {
  return {
    projectCode: ctx.project.code,
    productLine: ctx.productLine.code,
    collection: ctx.project.collectionName,
    conceptTitle,
    exactTexts: ctx.project.exactTexts,
    dimensions: { widthCm: ctx.project.widthCm, heightCm: ctx.project.heightCm, aspectRatio: ctx.project.aspectRatio, shape: ctx.project.shape },
    flatArtwork: true,
    noMockup: true,
    ...brief,
    referenceLabels: brief.referenceIds.map((id) => {
      const r = ctx.references.find((x) => x.id === id);
      return { id, title: r?.title ?? id, goldenCode: r?.goldenCode ?? null, imageAvailable: r?.imageAvailable ?? false };
    }),
  };
}
export type StoredBrief = ReturnType<typeof toStoredBrief>;

const RANK = { LOW: 0, MEDIUM: 1, HIGH: 2 } as const;

/**
 * Guards against hallucinated sources, paraphrased "quotes" and overgeneralisation from a single
 * artwork (confidence capped at MEDIUM and scope limited to that artwork's product line).
 */
export function validateRuleProposals(raw: unknown, evaluations: EvaluationForRules[]): RuleProposalsOutput {
  const parsed = ruleProposalsOutputSchema.safeParse(raw);
  if (!parsed.success) throw new InvalidAiOutputError(`Đề xuất quy tắc không đúng cấu trúc: ${zodIssues(parsed.error)}`);
  const byId = new Map(evaluations.map((e) => [e.id, e]));
  const rules = parsed.data.rules
    .map((r) => {
      const sources = Array.from(new Set(r.sourceEvaluationIds.filter((id) => byId.has(id))));
      if (sources.length === 0) return null;
      const sourceComments = sources.map((id) => byId.get(id)!.comment?.normalize("NFC") ?? "");
      const supportingComments = r.supportingComments.filter((q) => sourceComments.some((c) => c.includes(q.normalize("NFC").trim())));
      let { confidence, productLineCodes, uncertainty } = r;
      if (sources.length === 1) {
        if (RANK[confidence] > RANK.MEDIUM) confidence = "MEDIUM";
        const line = byId.get(sources[0]!)!.productLineCode;
        productLineCodes = [line as (typeof productLineCodes)[number]];
        uncertainty = `${uncertainty} (Chỉ dựa trên 1 đánh giá — chưa đủ để khái quát.)`;
      }
      return { ...r, sourceEvaluationIds: sources, supportingComments, confidence, productLineCodes, uncertainty };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  return { rules };
}
