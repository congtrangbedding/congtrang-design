/**
 * AI visual + commercial evaluation of ONE immutable artwork version.
 * Sequence: load actual image (else INCOMPLETE, no call) → knowledge context (Phase 02 retrieval) → estimate →
 * explicit paid confirmation → atomic reservation (project ceiling + shared monthly budget) → one provider call (no
 * automatic retry) → usage completed → strict validation (schema, rubric maxima, computed total) → immutable row.
 * The first assessment never sees founder scores, other AI scores or the target score.
 */
import { randomUUID } from "node:crypto";
import { candidateStorage, previewStorage } from "@/lib/storage/supabase";
import type { SignedUrlStorage } from "@/lib/storage/types";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import type { EngineDeps } from "@/modules/artwork/engine";
import { getAiSettings, getRetrievalLimits, type AiSettings } from "@/modules/creative/ai-settings";
import { loadCandidates } from "@/modules/creative/context";
import { costFromUsage, estimateCostVnd } from "@/modules/creative/cost";
import { classifyProviderError } from "@/modules/creative/providers/types";
import { retrieveKnowledge } from "@/modules/creative/retrieval";
import { InvalidAiOutputError, parseJsonOutput } from "@/modules/creative/validate";
import { createVisionProvider, type VisionImage, type VisionProviderFactory, type VisionProviderId } from "./providers";
import { rubricForProductLine, validateCriterionScores, type Rubric } from "./rubric";
import { VISION_JSON_SCHEMA, visionEvaluationSchema, type VisionEvaluation } from "./schemas";
import { getQualitySettings } from "./settings";
import { diffText, type TextDiff } from "./text-check";

export type EvalDeps = EngineDeps & {
  visionFactory?: VisionProviderFactory;
  previewStorage?: (client: HomiesClient) => SignedUrlStorage;
};

const MAX_REFERENCE_IMAGES = 3;
/** Conservative token allowance: the candidate is sent at high detail (counted as 3 images). */
const CANDIDATE_IMAGE_WEIGHT = 3;
const EVAL_MAX_OUTPUT_TOKENS = 6000;

type Version = Tables<"ArtworkVersion">;
export type KnowledgeContext = {
  briefId: string;
  briefVersion: number;
  productLine: string;
  rubric: { id: string; version: string; status: string } | null;
  references: { id: string; role: string; title: string; goldenCode: string | null; imageProvided: boolean; founderEvaluationIds: string[] }[];
  missingReferenceImages: { id: string; title: string }[];
  rules: { id: string; ruleCode: string }[];
  excludedProposedRules: number;
  candidateImage: "PREVIEW_WEBP";
};

export type PreparedEvaluation = {
  version: Version;
  plan: Tables<"ArtworkPlan">;
  rubric: Rubric | null;
  system: string;
  user: string;
  images: VisionImage[];
  knowledge: KnowledgeContext;
  candidateImageError: string | null;
  ruleCodes: Set<string>;
};

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------
const SYSTEM = `You are an independent senior evaluator of commercial home-textile artwork (printed rugs) for HOMIES, a Vietnamese brand.
Evaluate ONLY the CANDIDATE IMAGE you are given. Reference images are context for the brand's taste; they are not the candidate.
Rules:
- Base every observation on what is visible in the candidate image. Never invent details. If something cannot be seen, say so in limitations.
- aestheticScore (visual quality) and commercialScore (visual commercial potential: first impression, appeal, message) are separate 0–100 scores. Commercial score is NOT a sales prediction; never claim revenue or proven sales.
- Do not reward closeness to a reference: originality matters. Set tooCloseToReference=true if the candidate looks like a copy of a reference.
- Score each rubric criterion as an integer from 0 to its maximum. Do not output a total.
- textCheck: transcribe EXACTLY the visible text (Vietnamese diacritics included). List missing / incorrect characters and wrong diacritics compared with the expected text. If unsure, lower textCheck.confidence; never guess that the text is correct.
- brandCheck: report whether a small "HOMIES" text is visible, exact spelling, location, size, overlap, duplicates, slogans and watermarks. Use null when you cannot tell.
- technicalIssues: visible defects (artifacts, cut-off text, deformed shapes, mockup instead of flat artwork, extra text). Use BLOCKING only for defects that must be fixed before approval.
- recommendations: specific, actionable corrections. Prefer deterministic methods (TEXT_LAYER_CORRECTION, BRAND_LAYER_CORRECTION, CROP_OR_PADDING) for text, logo placement and dimensions; IMAGE_EDIT for artistic corrections; REGENERATE only when a controlled correction is not enough. relevantRuleCode only from the provided rules.
- Write all text in Vietnamese.`;

function buildUser(args: { plan: Tables<"ArtworkPlan">; brief: Tables<"DesignBrief">; productLine: Tables<"ProductLine">; rubric: Rubric | null; knowledge: ReturnType<typeof retrieveKnowledge>; adjudication?: string }) {
  const { plan, brief, productLine, rubric, knowledge } = args;
  const briefText = JSON.stringify(brief.content).slice(0, 6000);
  const ctx = {
    artwork: { designCode: plan.designCode, expectedExactText: plan.exactText, aspectRatio: plan.aspectRatio, sizeCm: `${Number(plan.widthCm)}x${Number(plan.heightCm)}`, shape: plan.shape, plan: plan.plan },
    productLine: { code: productLine.code, name: productLine.nameVi, style: productLine.styleCharacteristics, restrictions: productLine.designRestrictions },
    approvedBriefExcerpt: briefText,
    brandDefaults: "Flat artwork (no mockup). Small 'HOMIES' text at bottom right. No other logo, slogan or watermark.",
    rubric: rubric ? { version: rubric.version, status: rubric.status === "ACTIVE" ? "founder-approved" : "DRAFT (provisional, expert-informed)", criteria: rubric.criteria.map((c) => ({ key: c.key, label: c.label, max: c.weight })) } : "No rubric for this product line: return an empty criteria array.",
    confirmedFounderRules: knowledge.rules.map((r) => ({ ruleCode: r.ruleCode, statement: r.statement })),
    references: [...knowledge.golden, ...knowledge.positive, ...knowledge.negative].map((r) => ({
      id: r.id,
      role: r.classification,
      title: r.title,
      goldenCode: r.goldenCode,
      founderNotes: r.evaluations
        .filter((e) => e.evaluatorType === "FOUNDER")
        .map((e) => ({ aesthetic: e.aestheticScore, commercial: e.commercialScore, comment: e.comment, positiveSignals: e.positiveSignals })),
      note: "Reference scores are calibration context only.",
    })),
  };
  return `${args.adjudication ? `ADJUDICATION: two independent evaluations disagreed. Their summaries are below; form your OWN judgement from the image.\n${args.adjudication}\n\n` : ""}CONTEXT (JSON):\n${JSON.stringify(ctx, null, 2)}\n\nTASK: Evaluate the CANDIDATE IMAGE and return the JSON object.`;
}

// ---------------------------------------------------------------------------
// Preparation (actual images + exact knowledge context)
// ---------------------------------------------------------------------------
export async function prepareEvaluation(client: HomiesClient, versionId: string, deps: EvalDeps = {}, adjudication?: string): Promise<PreparedEvaluation> {
  const version = assertOk(await client.from("ArtworkVersion").select("*").eq("id", versionId).maybeSingle());
  if (!version) throw new DomainError("Không tìm thấy phiên bản artwork.");
  const plan = assertOk(await client.from("ArtworkPlan").select("*").eq("id", version.artworkPlanId).single());
  const brief = assertOk(await client.from("DesignBrief").select("*").eq("id", plan.briefId).single());
  if (brief.status !== "APPROVED" || !brief.isCurrent) throw new DomainError("Artwork không thuộc brief hiện tại đã duyệt.");
  const project = assertOk(await client.from("DesignProject").select("*, productLine:ProductLine(*)").eq("id", version.projectId).single());
  const productLine = project.productLine as unknown as Tables<"ProductLine">;
  const [rubric, candidates, limits] = await Promise.all([rubricForProductLine(client, productLine.id), loadCandidates(client), getRetrievalLimits(client)]);
  const knowledge = retrieveKnowledge(
    { productLineCode: productLine.code, collectionName: project.collectionName, theme: project.theme, name: project.name, preferredStyle: project.preferredStyle },
    candidates.references,
    candidates.rules,
    limits,
  );

  const images: VisionImage[] = [];
  let candidateImageError: string | null = null;
  try {
    const data = await (deps.candidateStorage ?? candidateStorage)(client).get(version.previewKey);
    images.push({ role: "CANDIDATE", id: version.id, label: `${plan.designCode} v${version.versionNumber}`, mimeType: "image/webp", base64: data.toString("base64") });
  } catch (e) {
    candidateImageError = e instanceof Error ? e.message.slice(0, 200) : "không đọc được ảnh";
  }
  const store = (deps.previewStorage ?? previewStorage)(client);
  const refs = [...knowledge.golden, ...knowledge.positive];
  const missing: { id: string; title: string }[] = [];
  const provided = new Set<string>();
  for (const r of refs) {
    if (r.imageStatus !== "UPLOADED" || !r.previewKey) {
      missing.push({ id: r.id, title: r.title });
      continue;
    }
    if (provided.size >= MAX_REFERENCE_IMAGES) continue;
    try {
      const data = await store.get(r.previewKey);
      images.push({ role: "REFERENCE", id: r.id, label: `${r.classification}${r.goldenCode ? ` ${r.goldenCode}` : ""}: ${r.title}`, mimeType: "image/webp", base64: data.toString("base64") });
      provided.add(r.id);
    } catch {
      missing.push({ id: r.id, title: r.title });
    }
  }
  const all = [...knowledge.golden, ...knowledge.positive, ...knowledge.negative];
  return {
    version,
    plan,
    rubric,
    system: SYSTEM,
    user: buildUser({ plan, brief, productLine, rubric, knowledge, adjudication }),
    images,
    candidateImageError,
    ruleCodes: new Set(knowledge.rules.map((r) => r.ruleCode)),
    knowledge: {
      briefId: brief.id,
      briefVersion: brief.version,
      productLine: productLine.code,
      rubric: rubric ? { id: rubric.id, version: rubric.version, status: rubric.status } : null,
      references: all.map((r) => ({
        id: r.id,
        role: r.classification,
        title: r.title,
        goldenCode: r.goldenCode,
        imageProvided: provided.has(r.id),
        founderEvaluationIds: r.evaluations.filter((e) => e.evaluatorType === "FOUNDER").map((e) => e.id),
      })),
      missingReferenceImages: missing,
      rules: knowledge.rules.map((r) => ({ id: r.id, ruleCode: r.ruleCode })),
      excludedProposedRules: knowledge.excludedProposedRules,
      candidateImage: "PREVIEW_WEBP",
    },
  };
}

// ---------------------------------------------------------------------------
// Validation (pure)
// ---------------------------------------------------------------------------
export type ValidatedEvaluation = {
  evaluation: VisionEvaluation;
  criteria: ReturnType<typeof validateCriterionScores>["criteria"];
  total: number | null;
  textComparison: TextDiff | null;
};

export function validateVisionOutput(raw: unknown, rubric: Rubric | null, exactText: string, ruleCodes: Set<string>): ValidatedEvaluation {
  const parsed = visionEvaluationSchema.safeParse(raw);
  if (!parsed.success) {
    throw new InvalidAiOutputError(`Kết quả đánh giá không đúng cấu trúc: ${parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  const e = parsed.data;
  let crit;
  try {
    crit = validateCriterionScores(rubric, e.criteria);
  } catch (err) {
    throw new InvalidAiOutputError(err instanceof Error ? err.message : "Điểm tiêu chí không hợp lệ.");
  }
  const evaluation = { ...e, recommendations: e.recommendations.map((r) => ({ ...r, relevantRuleCode: r.relevantRuleCode && ruleCodes.has(r.relevantRuleCode) ? r.relevantRuleCode : null })) };
  const detected = e.textCheck.detectedText.trim();
  return { evaluation, criteria: crit.criteria, total: crit.total, textComparison: exactText.trim() && detected ? diffText(exactText, detected) : null };
}

/** Deterministic MOCK output derived from the version checksum (labelled; never a real assessment). */
export function mockEvaluation(version: Version, rubric: Rubric | null): VisionEvaluation {
  const b = Buffer.from(version.sha256.slice(0, 8), "hex");
  const frac = 0.6 + (b[2]! % 30) / 100;
  return {
    aestheticScore: 60 + (b[0]! % 30),
    commercialScore: 55 + (b[1]! % 35),
    confidence: "LOW",
    criteria: (rubric?.criteria ?? []).map((c) => ({ key: c.key, score: Math.round(c.weight * frac), evidence: "MOCK — không phải quan sát thật" })),
    strengths: ["MOCK — không phải đánh giá thật"],
    weaknesses: ["MOCK — không phải đánh giá thật"],
    visibleEvidence: [],
    technicalIssues: [],
    textCheck: { detectedText: "", missingCharacters: [], incorrectCharacters: [], incorrectDiacritics: [], unexpectedText: [], readability: "LOW", confidence: "LOW", evidenceLocation: "MOCK không đọc chữ" },
    brandCheck: { homiesTextVisible: false, spelledExactlyHomies: null, location: "không xác định (MOCK)", sizeAppropriate: null, overlapsImportantContent: null, duplicateSignature: false, unexpectedSlogan: false, unauthorizedWatermark: false, notes: "MOCK" },
    referenceComparison: "MOCK — không so sánh thật",
    tooCloseToReference: false,
    recommendations: [
      { weakness: "MOCK: tiêu điểm chưa đủ nổi bật", evidence: "MOCK", severity: "MEDIUM", correction: "Tăng độ tương phản của nhân vật chính.", keepUnchanged: ["Bố cục", "Chữ"], relevantRuleCode: null, expectedBenefit: "MOCK", risk: "MOCK", method: "IMAGE_EDIT" },
    ],
    limitations: ["MOCK — dữ liệu thử nghiệm, không phải đánh giá AI thật."],
  };
}

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------
function pricing(settings: AiSettings, id: VisionProviderId) {
  return id === "OPENAI" ? settings.openai : id === "GEMINI" ? settings.gemini : { inputVndPer1M: 0, outputVndPer1M: 0 };
}

export async function estimateEvaluation(client: HomiesClient, versionId: string, providerId: VisionProviderId, deps: EvalDeps = {}) {
  const settings = await getAiSettings(client);
  const provider = (deps.visionFactory ?? createVisionProvider)(providerId, settings);
  const prep = await prepareEvaluation(client, versionId, deps);
  const refs = prep.images.filter((i) => i.role === "REFERENCE").length;
  const e = provider.isPaid
    ? estimateCostVnd(pricing(settings, providerId), { promptChars: prep.system.length + prep.user.length, images: CANDIDATE_IMAGE_WEIGHT + refs, maxOutputTokens: Math.min(settings.maxOutputTokens, EVAL_MAX_OUTPUT_TOKENS) })
    : { costVnd: 0, inputTokens: 0, outputTokens: 0 };
  return { provider: providerId, isPaid: provider.isPaid, ready: provider.notConfiguredReason === null && e !== null, note: provider.notConfiguredReason ?? (e ? null : "Chưa nhập giá token trong Cài đặt."), costVnd: e?.costVnd ?? null, prep };
}

export type RunEvaluationArgs = {
  versionId: string;
  providerId: VisionProviderId;
  requestKey: string;
  confirmPaid: boolean;
  mode?: "STANDARD" | "PREMIUM" | "ADJUDICATION";
  crossCheckKey?: string | null;
  adjudication?: string;
};

async function saveIncomplete(client: HomiesClient, prep: PreparedEvaluation, args: { provider: Tables<"ArtworkAiEvaluation">["provider"]; model: string | null; mode: string; reason: string; usageLogId?: string | null; crossCheckKey?: string | null; raw?: unknown }) {
  const { data, error } = await client
    .from("ArtworkAiEvaluation")
    .insert({
      versionId: prep.version.id,
      projectId: prep.version.projectId,
      artworkPlanId: prep.version.artworkPlanId,
      sha256: prep.version.sha256,
      provider: args.provider,
      model: args.model,
      mode: args.mode,
      crossCheckKey: args.crossCheckKey ?? null,
      status: "INCOMPLETE",
      incompleteReason: args.reason.slice(0, 1000),
      knowledgeContext: prep.knowledge as never,
      rubricId: prep.rubric?.id ?? null,
      rubricVersion: prep.rubric?.version ?? null,
      usageLogId: args.usageLogId ?? null,
      result: (args.raw === undefined ? {} : { rawRejected: String(typeof args.raw === "string" ? args.raw : JSON.stringify(args.raw)).slice(0, 4000) }) as never,
    })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

async function saveCompleted(client: HomiesClient, prep: PreparedEvaluation, v: ValidatedEvaluation, args: { provider: Tables<"ArtworkAiEvaluation">["provider"]; model: string | null; mode: string; usageLogId: string | null; crossCheckKey?: string | null; independent: boolean; extra?: Record<string, unknown> }) {
  const e = v.evaluation;
  const { data, error } = await client
    .from("ArtworkAiEvaluation")
    .insert({
      versionId: prep.version.id,
      projectId: prep.version.projectId,
      artworkPlanId: prep.version.artworkPlanId,
      sha256: prep.version.sha256,
      provider: args.provider,
      model: args.model,
      mode: args.mode,
      crossCheckKey: args.crossCheckKey ?? null,
      independent: args.independent,
      status: "COMPLETED",
      aestheticScore: e.aestheticScore,
      commercialScore: e.commercialScore,
      confidence: e.confidence,
      rubricId: prep.rubric?.id ?? null,
      rubricVersion: prep.rubric?.version ?? null,
      rubricTotal: v.total,
      criteria: v.criteria as never,
      result: {
        strengths: e.strengths,
        weaknesses: e.weaknesses,
        visibleEvidence: e.visibleEvidence,
        technicalIssues: e.technicalIssues,
        textCheck: e.textCheck,
        textComparison: v.textComparison,
        brandCheck: e.brandCheck,
        referenceComparison: e.referenceComparison,
        tooCloseToReference: e.tooCloseToReference,
        recommendations: e.recommendations,
        limitations: e.limitations,
        rubricStatus: prep.rubric?.status ?? null,
        ...args.extra,
      } as never,
      knowledgeContext: prep.knowledge as never,
      usageLogId: args.usageLogId,
    })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

export async function runAiEvaluation(client: HomiesClient, args: RunEvaluationArgs, deps: EvalDeps = {}) {
  const mode = args.mode ?? "STANDARD";
  const aiSettings = await getAiSettings(client);
  const quality = await getQualitySettings(client);
  const provider = (deps.visionFactory ?? createVisionProvider)(args.providerId, aiSettings);
  if (provider.notConfiguredReason) throw new DomainError(provider.notConfiguredReason);
  const prep = await prepareEvaluation(client, args.versionId, deps, args.adjudication);

  if (prep.candidateImageError || !prep.images.some((i) => i.role === "CANDIDATE")) {
    await saveIncomplete(client, prep, { provider: args.providerId, model: provider.model, mode, reason: `Không đọc được ảnh artwork thật (${prep.candidateImageError ?? "thiếu"}). Không gửi yêu cầu, không đánh giá từ mô tả.`, crossCheckKey: args.crossCheckKey });
    throw new DomainError("Không đọc được ảnh artwork thật: đánh giá được đánh dấu CHƯA HOÀN TẤT, không gửi yêu cầu nào.");
  }

  let estimate = 0;
  if (provider.isPaid) {
    const refs = prep.images.filter((i) => i.role === "REFERENCE").length;
    const e = estimateCostVnd(pricing(aiSettings, args.providerId), { promptChars: prep.system.length + prep.user.length, images: CANDIDATE_IMAGE_WEIGHT + refs, maxOutputTokens: Math.min(aiSettings.maxOutputTokens, EVAL_MAX_OUTPUT_TOKENS) });
    if (!e) throw new DomainError("Chưa cấu hình giá cho nhà cung cấp này trong Cài đặt: không ước tính được chi phí, không gửi yêu cầu.");
    if (!args.confirmPaid) throw new DomainError(`Đánh giá có tính phí (ước tính ~${e.costVnd.toLocaleString("vi-VN")} VND). Hãy tích xác nhận chi phí.`);
    estimate = e.costVnd;
  }

  const { data: usage, error: rErr } = await client
    .rpc("reserve_quality_usage", {
      p_provider: args.providerId,
      p_model: provider.model ?? "",
      p_operation: `QUALITY_EVAL_${args.providerId}`,
      p_project_id: prep.version.projectId,
      p_request_key: args.requestKey,
      p_estimated_cost_vnd: estimate,
      p_project_cap_vnd: (quality.maxCostPerProjectVnd ?? null) as number,
    })
    .single();
  if (rErr) throw toDomainError(rErr);
  if (usage!.status === "BLOCKED") throw new DomainError(usage!.errorMessage ?? "Vượt ngân sách AI.");

  let result;
  try {
    result = await provider.evaluate({
      system: prep.system,
      user: prep.user,
      images: prep.images,
      jsonSchema: VISION_JSON_SCHEMA,
      schemaName: "homies_artwork_evaluation",
      maxOutputTokens: Math.min(aiSettings.maxOutputTokens, EVAL_MAX_OUTPUT_TOKENS),
      timeoutMs: aiSettings.timeoutSeconds * 1000,
      mock: () => mockEvaluation(prep.version, prep.rubric),
    });
  } catch (e) {
    const err = classifyProviderError(e);
    const ambiguous = ["TIMEOUT", "NETWORK", "UNKNOWN"].includes(err.code);
    await client
      .from("AiUsageLog")
      .update({ status: "FAILED", errorCode: err.code, errorMessage: `${err.message} ${err.detail ?? ""}`.trim().slice(0, 1000), chargeAssumed: ambiguous && provider.isPaid, completedAt: new Date().toISOString() })
      .eq("id", usage!.id)
      .eq("status", "PENDING");
    throw new DomainError(`${err.message}${ambiguous ? " Kết quả chưa rõ: có thể đã bị tính phí. Không tự gửi lại." : ""}`);
  }

  const cost = provider.isPaid && result.inputTokens !== null && result.outputTokens !== null ? costFromUsage(pricing(aiSettings, args.providerId), result.inputTokens, result.outputTokens) : null;
  await client.rpc("complete_ai_usage", {
    p_id: usage!.id,
    p_status: "SUCCEEDED",
    p_input_tokens: result.inputTokens ?? undefined,
    p_output_tokens: result.outputTokens ?? undefined,
    p_actual_cost_vnd: cost ?? undefined,
  });

  let validated: ValidatedEvaluation;
  let raw: unknown = result.text;
  try {
    raw = parseJsonOutput(result.text);
    validated = validateVisionOutput(raw, prep.rubric, prep.plan.exactText, prep.ruleCodes);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Kết quả AI không hợp lệ.";
    await saveIncomplete(client, prep, { provider: args.providerId, model: result.model, mode, reason: message, usageLogId: usage!.id, crossCheckKey: args.crossCheckKey, raw });
    throw new DomainError(`${message} Đánh giá được lưu là CHƯA HOÀN TẤT (không có điểm).`);
  }
  return saveCompleted(client, prep, validated, { provider: args.providerId, model: result.model, mode, usageLogId: usage!.id, crossCheckKey: args.crossCheckKey, independent: mode !== "ADJUDICATION" });
}

/** MODE C: two independent evaluations of the same image, same context and rubric. Neither sees the other. */
export async function runCrossCheck(client: HomiesClient, args: { versionId: string; providers: [VisionProviderId, VisionProviderId]; requestKey: string; confirmPaid: boolean }, deps: EvalDeps = {}) {
  if (args.providers[0] === args.providers[1]) throw new DomainError("Kiểm tra chéo cần hai nhà cung cấp khác nhau.");
  const crossCheckKey = args.requestKey;
  const out = [];
  for (const [i, p] of args.providers.entries()) {
    out.push(await runAiEvaluation(client, { versionId: args.versionId, providerId: p, requestKey: `${args.requestKey}#${i + 1}`, confirmPaid: args.confirmPaid, mode: "PREMIUM", crossCheckKey }, deps));
  }
  return { crossCheckKey, evaluations: out };
}

/** Optional adjudication after a flagged disagreement (explicit budget authorisation; not independent). */
export async function runAdjudication(client: HomiesClient, args: { versionId: string; crossCheckKey: string; providerId: VisionProviderId; requestKey: string; confirmPaid: boolean }, deps: EvalDeps = {}) {
  const evals = assertOk(await client.from("ArtworkAiEvaluation").select("*").eq("crossCheckKey", args.crossCheckKey).eq("status", "COMPLETED"));
  if (evals.length < 2) throw new DomainError("Cần hai đánh giá hoàn tất để phân xử.");
  const summary = evals
    .map((e, i) => {
      const r = e.result as { strengths?: string[]; weaknesses?: string[] };
      return `Evaluation ${i + 1}: aesthetic ${e.aestheticScore}, commercial ${e.commercialScore}, confidence ${e.confidence}. Strengths: ${(r.strengths ?? []).join("; ")}. Weaknesses: ${(r.weaknesses ?? []).join("; ")}.`;
    })
    .join("\n");
  return runAiEvaluation(client, { versionId: args.versionId, providerId: args.providerId, requestKey: args.requestKey, confirmPaid: args.confirmPaid, mode: "ADJUDICATION", crossCheckKey: args.crossCheckKey, adjudication: summary }, deps);
}

// ---------------------------------------------------------------------------
// MANUAL provider: export the package, paste the JSON answer back
// ---------------------------------------------------------------------------
export async function manualEvaluationPackage(client: HomiesClient, versionId: string, deps: EvalDeps = {}) {
  const prep = await prepareEvaluation(client, versionId, deps);
  const attach = prep.images.map((i) => (i.role === "CANDIDATE" ? `1. Ảnh artwork cần đánh giá: ${i.label} (tải bản gốc ở Artwork Studio)` : `- Ảnh tham chiếu ${i.label}`));
  return {
    prompt: `${prep.system}\n\n${prep.user}\n\nĐÍNH KÈM ẢNH (bắt buộc ảnh artwork thật):\n${attach.join("\n")}\n\nTrả về DUY NHẤT một đối tượng JSON đúng schema sau:\n${JSON.stringify(VISION_JSON_SCHEMA)}`,
    jsonSchema: VISION_JSON_SCHEMA,
    missingReferenceImages: prep.knowledge.missingReferenceImages,
  };
}

export async function importManualEvaluation(
  client: HomiesClient,
  args: { versionId: string; rawJson: string; model: string | null; externalSource: string; attestCandidateAttached: boolean },
  deps: EvalDeps = {},
) {
  if (!args.attestCandidateAttached) throw new DomainError("Hãy xác nhận đã đính kèm ẢNH artwork thật khi đánh giá (không đánh giá từ mô tả).");
  const prep = await prepareEvaluation(client, args.versionId, deps);
  const validated = validateVisionOutput(parseJsonOutput(args.rawJson), prep.rubric, prep.plan.exactText, prep.ruleCodes);
  return saveCompleted(client, prep, validated, {
    provider: "MANUAL",
    model: args.model?.trim() || null,
    mode: "MANUAL_IMPORT",
    usageLogId: null,
    independent: true,
    extra: { externalSource: args.externalSource, attestation: "Nhà sáng lập xác nhận đã đính kèm ảnh artwork thật." },
  });
}

export const newRequestKey = () => randomUUID();
