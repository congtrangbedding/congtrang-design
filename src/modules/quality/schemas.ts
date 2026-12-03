import { z } from "zod";
import { schemaLimitsBlock, toDocumentedJsonSchema, toProviderJsonSchema } from "@/modules/creative/schemas";
import { RECOMMENDATION_METHODS, SEVERITIES } from "./constants";

const text = (max: number) => z.string().max(max);
const level = z.enum(["LOW", "MEDIUM", "HIGH"]);

/** Structured output of one independent visual + commercial evaluation (same schema for every provider). */
export const visionEvaluationSchema = z.object({
  aestheticScore: z.number().int().min(0).max(100),
  commercialScore: z.number().int().min(0).max(100),
  confidence: z.enum(["LOW", "MEDIUM", "HIGH", "VERY_HIGH"]),
  criteria: z.array(z.object({ key: text(60), score: z.number().int().min(0).max(100), evidence: text(500) })).max(20),
  strengths: z.array(text(400)).max(8),
  weaknesses: z.array(text(400)).max(8),
  visibleEvidence: z.array(z.object({ observation: text(400), location: text(120) })).max(10),
  technicalIssues: z.array(z.object({ issue: text(400), severity: z.enum(SEVERITIES), location: text(120) })).max(10),
  textCheck: z.object({
    detectedText: text(400),
    missingCharacters: z.array(text(20)).max(30),
    incorrectCharacters: z.array(text(40)).max(30),
    incorrectDiacritics: z.array(text(40)).max(30),
    unexpectedText: z.array(text(200)).max(10),
    readability: level,
    confidence: level,
    evidenceLocation: text(200),
  }),
  brandCheck: z.object({
    homiesTextVisible: z.boolean(),
    spelledExactlyHomies: z.boolean().nullable(),
    location: text(120),
    sizeAppropriate: z.boolean().nullable(),
    overlapsImportantContent: z.boolean().nullable(),
    duplicateSignature: z.boolean(),
    unexpectedSlogan: z.boolean(),
    unauthorizedWatermark: z.boolean(),
    notes: text(400),
  }),
  referenceComparison: text(800),
  tooCloseToReference: z.boolean(),
  recommendations: z
    .array(
      z.object({
        weakness: text(300),
        evidence: text(400),
        severity: z.enum(SEVERITIES),
        correction: text(500),
        keepUnchanged: z.array(text(200)).max(8),
        relevantRuleCode: z.string().max(40).nullable(),
        expectedBenefit: text(300),
        risk: text(300),
        method: z.enum(RECOMMENDATION_METHODS),
      }),
    )
    .max(8),
  limitations: z.array(text(400)).max(8),
});
export type VisionEvaluation = z.infer<typeof visionEvaluationSchema>;
export const VISION_JSON_SCHEMA = toProviderJsonSchema(visionEvaluationSchema);
/** Same source, all limits kept: for the manual (ChatGPT / Gemini by hand) package. */
export const VISION_DOCUMENTED_JSON_SCHEMA = toDocumentedJsonSchema(visionEvaluationSchema);
export const VISION_LIMITS = schemaLimitsBlock(visionEvaluationSchema);

// ---------------------------------------------------------------------------
// Rule proposals from founder ARTWORK evaluations
// ---------------------------------------------------------------------------
export const artworkRuleProposalsSchema = z.object({
  rules: z
    .array(
      z.object({
        title: text(160),
        description: text(1000),
        productLineCodes: z.array(z.enum(["FAMILY", "KIDS", "LIVING_SET", "SEASONAL", "GIFT", "SIGNATURE"])).max(6),
        styles: z.array(text(80)).max(6),
        sourceEvaluationIds: z.array(z.string().max(80)).min(1).max(20),
        supportingComments: z.array(text(1000)).max(10),
        positiveExamples: z.array(text(200)).max(6),
        negativeExamples: z.array(text(200)).max(6),
        scopeLimitations: text(600),
        potentialConflicts: z.array(text(300)).max(6),
        confidence: level,
        uncertainty: text(800),
        reasoning: text(1500),
      }),
    )
    .max(6),
});
export type ArtworkRuleProposals = z.infer<typeof artworkRuleProposalsSchema>;
export const ARTWORK_RULES_JSON_SCHEMA = toProviderJsonSchema(artworkRuleProposalsSchema);
export const ARTWORK_RULES_LIMITS = schemaLimitsBlock(artworkRuleProposalsSchema);
