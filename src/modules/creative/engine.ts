/**
 * AI Creative Director engine. Every AI step follows the same safe sequence:
 *   provider configured? → (paid) estimate cost + explicit founder confirmation →
 *   server-side budget reservation (duplicate + budget checks in SQL) → provider call with
 *   timeout → usage completed (tokens, cost) → strict validation → save.
 * Failures are recorded as FAILED runs; a real-provider failure is NEVER replaced by mock output.
 * Nothing incomplete is saved as a concept, brief or rule.
 */
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { briefPrompt, conceptsPrompt, ruleExtractionPrompt, type EvaluationForRules } from "./ai-prompts";
import { APP_DEADLINE_SECONDS, getAiSettings, providerTimeoutMs, type AiSettings } from "./ai-settings";
import { buildContext, type ContextPayload } from "./context";
import { costFromUsage, estimateCostVnd } from "./cost";
import { mockBrief, mockConcepts, mockRuleProposals } from "./mock-data";
import { getProject } from "./projects";
import { buildPrompts, type PlanForPrompt } from "./prompt-factory";
import { createProvider } from "./providers/registry";
import type { CreativeProvider, ProviderImage } from "./providers/types";
import { recordProviderFailure } from "./usage";
import {
  briefOutputSchema,
  conceptSchema,
  conceptsOutputSchema,
  ruleProposalsOutputSchema,
  toDocumentedJsonSchema,
  toProviderJsonSchema,
  type BriefOutput,
} from "./schemas";
import {
  InvalidAiOutputError,
  parseJsonOutput,
  toStoredBrief,
  toStoredConcept,
  validateBrief,
  validateConcepts,
  validateRuleProposals,
  type StoredBrief,
} from "./validate";

export type ExecutableProvider = "MOCK" | "OPENAI" | "GEMINI";
export type EngineDeps = { providerFactory?: (id: ExecutableProvider, settings: AiSettings) => CreativeProvider };

/** AUTO_BRIEF:<hash> (V1.2 optional AI Auto Brief) shares the same reservation / reconciliation path. */
type Operation = "CONCEPTS" | "BRIEF" | "RULE_EXTRACTION" | `AUTO_BRIEF:${string}`;

export function pricingFor(settings: AiSettings, id: ExecutableProvider) {
  return id === "OPENAI" ? settings.openai : id === "GEMINI" ? settings.gemini : { inputVndPer1M: 0, outputVndPer1M: 0 };
}

async function reserve(client: HomiesClient, args: { provider: Tables<"AiUsageLog">["provider"]; model: string | null; operation: Operation; projectId: string | null; requestKey: string; estimate: number }) {
  const usage = assertOk(
    await client
      .rpc("reserve_ai_usage", {
        p_provider: args.provider,
        p_model: args.model ?? "",
        p_operation: args.operation,
        p_project_id: args.projectId as string,
        p_request_key: args.requestKey,
        p_estimated_cost_vnd: args.estimate,
      })
      .single(),
  );
  if (usage.status === "BLOCKED") throw new DomainError(usage.errorMessage ?? "Vượt ngân sách AI tháng này.");
  return usage;
}

async function complete(client: HomiesClient, id: string, status: "SUCCEEDED" | "FAILED", extra: { inputTokens?: number | null; outputTokens?: number | null; cost?: number | null; code?: string; message?: string } = {}) {
  await client.rpc("complete_ai_usage", {
    p_id: id,
    p_status: status,
    p_input_tokens: extra.inputTokens ?? undefined,
    p_output_tokens: extra.outputTokens ?? undefined,
    p_actual_cost_vnd: extra.cost ?? undefined,
    p_error_code: extra.code,
    p_error_message: extra.message,
  });
}

export type Estimate = { provider: ExecutableProvider; isPaid: boolean; costVnd: number | null; inputTokens: number; outputTokens: number; images: number; ready: boolean; note: string };

export type Execution<T> = {
  client: HomiesClient;
  providerId: ExecutableProvider;
  settings: AiSettings;
  deps: EngineDeps;
  operation: Operation;
  projectId: string | null;
  requestKey: string;
  confirmPaid: boolean;
  build: (provider: CreativeProvider) => Promise<{ system: string; user: string; images: ProviderImage[]; schemaName: string; jsonSchema: Record<string, unknown>; mock: () => unknown; snapshotId: string | null }>;
  validate: (raw: unknown) => T;
  onFailure: (usageId: string, snapshotId: string | null, provider: CreativeProvider, message: string) => Promise<void>;
};

/** Time kept after the provider call for validation, persistence and cost reconciliation. */
const RESERVED_AFTER_CALL_MS = 20_000;
const MIN_PROVIDER_WINDOW_MS = 30_000;

export function startDeadline(seconds = APP_DEADLINE_SECONDS, now = Date.now) {
  const end = now() + seconds * 1000;
  return { remainingMs: () => end - now() };
}

export async function execute<T>(x: Execution<T>): Promise<{ value: T; usageId: string; model: string; snapshotId: string | null; provider: CreativeProvider }> {
  const deadline = startDeadline();
  const provider = (x.deps.providerFactory ?? createProvider)(x.providerId, x.settings);
  if (provider.notConfiguredReason) throw new DomainError(provider.notConfiguredReason);
  const built = await x.build(provider);

  let estimate = 0;
  if (provider.isPaid) {
    const e = estimateCostVnd(pricingFor(x.settings, x.providerId), {
      promptChars: built.system.length + built.user.length,
      images: built.images.length,
      maxOutputTokens: x.settings.maxOutputTokens,
    });
    if (!e) throw new DomainError("Chưa cấu hình giá cho nhà cung cấp này trong Cài đặt, nên không thể ước tính chi phí. Không gửi yêu cầu.");
    if (!x.confirmPaid) throw new DomainError(`Yêu cầu có tính phí (ước tính ~${e.costVnd.toLocaleString("vi-VN")} VND). Hãy tích xác nhận chi phí rồi chạy lại.`);
    estimate = e.costVnd;
  }

  // Application deadline: never start (or keep waiting for) a provider call that would outlive the function limit.
  const timeoutMs = Math.min(providerTimeoutMs(x.settings), deadline.remainingMs() - RESERVED_AFTER_CALL_MS);
  if (timeoutMs < MIN_PROVIDER_WINDOW_MS) {
    throw new DomainError("Không còn đủ thời gian xử lý trong giới hạn của máy chủ (chuẩn bị ngữ cảnh quá lâu). Không gửi yêu cầu, không tính phí. Hãy thử lại.");
  }

  const usage = await reserve(x.client, { provider: x.providerId, model: provider.model, operation: x.operation, projectId: x.projectId, requestKey: x.requestKey, estimate });

  let result;
  try {
    result = await provider.generate({
      system: built.system,
      user: built.user,
      images: built.images,
      schemaName: built.schemaName,
      jsonSchema: built.jsonSchema,
      maxOutputTokens: x.settings.maxOutputTokens,
      timeoutMs,
      mock: built.mock,
    });
  } catch (e) {
    const { message } = await recordProviderFailure(x.client, usage.id, e, { paid: provider.isPaid, pricing: provider.isPaid ? pricingFor(x.settings, x.providerId) : null });
    await x.onFailure(usage.id, built.snapshotId, provider, message);
    throw new DomainError(message);
  }

  const cost = provider.isPaid && result.inputTokens !== null && result.outputTokens !== null
    ? costFromUsage(pricingFor(x.settings, x.providerId), result.inputTokens, result.outputTokens)
    : null;
  await complete(x.client, usage.id, "SUCCEEDED", { inputTokens: result.inputTokens, outputTokens: result.outputTokens, cost });

  try {
    const value = x.validate(parseJsonOutput(result.text));
    return { value, usageId: usage.id, model: result.model, snapshotId: built.snapshotId, provider };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Kết quả AI không hợp lệ.";
    await x.onFailure(usage.id, built.snapshotId, provider, message);
    throw e instanceof DomainError ? e : new InvalidAiOutputError(message);
  }
}

async function recordFailedRun(client: HomiesClient, projectId: string | null, kind: "CONCEPTS" | "BRIEF" | "RULE_EXTRACTION", provider: string, model: string | null, snapshotId: string | null, usageId: string | null, message: string) {
  await client.rpc("record_failed_run", {
    p_project_id: projectId as string,
    p_kind: kind,
    p_provider: provider as "MOCK",
    p_model: model ?? "",
    p_snapshot_id: snapshotId as string,
    p_usage_log_id: usageId as string,
    p_error: message,
  });
}

async function saveSnapshot(client: HomiesClient, projectId: string, payload: ContextPayload) {
  return assertOk(
    await client
      .from("CreativeContextSnapshot")
      .insert({
        projectId,
        referenceIds: payload.references.map((r) => r.id),
        ruleIds: payload.rules.map((r) => r.id),
        imagesProvided: payload.references.filter((r) => r.imageProvidedToModel).map((r) => r.id),
        payload: payload as never,
      })
      .select("id")
      .single(),
  ).id;
}

async function requireProject(client: HomiesClient, projectId: string) {
  const project = await getProject(client, projectId);
  if (!project) throw new DomainError("Không tìm thấy dự án.");
  return project;
}

// ---------------------------------------------------------------------------
// Concepts
// ---------------------------------------------------------------------------
export async function estimateConcepts(client: HomiesClient, projectId: string, providerId: ExecutableProvider, deps: EngineDeps = {}): Promise<Estimate> {
  const settings = await getAiSettings(client);
  const provider = (deps.providerFactory ?? createProvider)(providerId, settings);
  const project = await requireProject(client, projectId);
  const { payload } = await buildContext(client, project, { withImages: false });
  const p = conceptsPrompt(payload);
  const imgs = provider.supportsImages ? Math.min(4, payload.references.filter((r) => r.imageAvailable && r.role !== "NEGATIVE").length) : 0;
  const e = provider.isPaid ? estimateCostVnd(pricingFor(settings, providerId), { promptChars: p.system.length + p.user.length, images: imgs, maxOutputTokens: settings.maxOutputTokens }) : null;
  return {
    provider: providerId,
    isPaid: provider.isPaid,
    costVnd: provider.isPaid ? (e?.costVnd ?? null) : 0,
    inputTokens: e?.inputTokens ?? 0,
    outputTokens: e?.outputTokens ?? 0,
    images: imgs,
    ready: provider.notConfiguredReason === null && (!provider.isPaid || e !== null),
    note: provider.notConfiguredReason ?? (provider.isPaid && !e ? "Chưa cấu hình giá." : provider.isPaid ? "Ước tính trước khi chạy" : "Không tính phí"),
  };
}

export async function runConcepts(
  client: HomiesClient,
  args: { projectId: string; providerId: ExecutableProvider; requestKey: string; confirmPaid?: boolean },
  deps: EngineDeps = {},
) {
  const project = await requireProject(client, args.projectId);
  if (["BRIEF_APPROVED", "PROMPTS_READY"].includes(project.status)) throw new DomainError("Brief đã duyệt: không tạo ý tưởng mới cho dự án này.");
  const settings = await getAiSettings(client);
  let payload!: ContextPayload;
  const { value, usageId, model, snapshotId } = await execute({
    client,
    providerId: args.providerId,
    settings,
    deps,
    operation: "CONCEPTS",
    projectId: project.id,
    requestKey: args.requestKey,
    confirmPaid: Boolean(args.confirmPaid),
    build: async (provider) => {
      const ctx = await buildContext(client, project, { withImages: provider.supportsImages });
      payload = ctx.payload;
      const snapshotId = await saveSnapshot(client, project.id, payload);
      const p = conceptsPrompt(payload);
      return { ...p, images: ctx.images, schemaName: "homies_concepts", jsonSchema: toProviderJsonSchema(conceptsOutputSchema), mock: () => mockConcepts(payload), snapshotId };
    },
    validate: (raw) => validateConcepts(raw, payload),
    onFailure: (usageId, snapshotId, provider, message) => recordFailedRun(client, project.id, "CONCEPTS", args.providerId, provider.model, snapshotId, usageId, message),
  });
  return saveConcepts(client, project.id, args.providerId, model, snapshotId, usageId, value.output, payload, value.warnings);
}

async function saveConcepts(client: HomiesClient, projectId: string, provider: "MOCK" | "MANUAL" | "OPENAI" | "GEMINI", model: string | null, snapshotId: string | null, usageId: string | null, output: ReturnType<typeof validateConcepts>["output"], payload: ContextPayload, warnings: string[]) {
  const concepts = output.concepts.map((_, i) => toStoredConcept(output, i, payload, warnings));
  return assertOk(
    await client
      .rpc("save_concept_run", {
        p_project_id: projectId,
        p_provider: provider,
        p_model: model ?? "",
        p_snapshot_id: snapshotId as string,
        p_usage_log_id: usageId as string,
        p_output: { commercialAnalysis: output.commercialAnalysis, recommendation: output.recommendation, warnings } as never,
        p_concepts: concepts as never,
      })
      .single(),
  );
}

/** Package for external ChatGPT/Gemini use (Manual provider). */
export async function manualConceptsPackage(client: HomiesClient, projectId: string) {
  const project = await requireProject(client, projectId);
  const { payload } = await buildContext(client, project, { withImages: false });
  const p = conceptsPrompt(payload);
  return {
    ...p,
    jsonSchema: toDocumentedJsonSchema(conceptsOutputSchema),
    attachImages: payload.references.filter((r) => r.imageAvailable && r.role !== "NEGATIVE").map((r) => ({ id: r.id, title: r.title })),
    missingImages: payload.references.filter((r) => !r.imageAvailable).map((r) => ({ id: r.id, title: r.title })),
  };
}

export async function importManualConcepts(client: HomiesClient, args: { projectId: string; json: string; requestKey: string }) {
  const project = await requireProject(client, args.projectId);
  const { payload } = await buildContext(client, project, { withImages: false });
  const validated = validateConcepts(parseJsonOutput(args.json), payload);
  const snapshotId = await saveSnapshot(client, project.id, payload);
  const usage = await reserve(client, { provider: "MANUAL", model: null, operation: "CONCEPTS", projectId: project.id, requestKey: args.requestKey, estimate: 0 });
  await complete(client, usage.id, "SUCCEEDED");
  return saveConcepts(client, project.id, "MANUAL", null, snapshotId, usage.id, validated.output, payload, validated.warnings);
}

export async function selectConcept(client: HomiesClient, conceptId: string, reason: string) {
  return assertOk(await client.rpc("select_concept", { p_concept_id: conceptId, p_reason: reason.trim() || "Không ghi lý do" }).single());
}

export async function rejectAllConcepts(client: HomiesClient, projectId: string, reason: string) {
  const { data, error } = await client.rpc("reject_concepts", { p_project_id: projectId, p_reason: reason });
  if (error) throw toDomainError(error);
  return data;
}

/** Founder edit = a NEW concept (the AI/mock original is preserved). */
export async function editConcept(client: HomiesClient, parentId: string, patch: Record<string, unknown>) {
  const { data: parent, error } = await client.from("CreativeConcept").select("*").eq("id", parentId).maybeSingle();
  if (error) throw toDomainError(error);
  if (!parent) throw new DomainError("Không tìm thấy ý tưởng.");
  const base = parent.content as Record<string, unknown>;
  const merged = { ...base, ...patch };
  const checked = conceptSchema.safeParse(merged);
  if (!checked.success) throw new DomainError(`Ý tưởng chỉnh sửa chưa hợp lệ: ${checked.error.issues[0]?.message ?? ""}`);
  const content = { ...merged, ...checked.data, exactTexts: base.exactTexts, editedFromConceptId: parentId };
  return assertOk(await client.rpc("save_concept_edit", { p_parent_id: parentId, p_title: checked.data.title, p_content: content as never }).single());
}

// ---------------------------------------------------------------------------
// Master Design Brief
// ---------------------------------------------------------------------------
async function selectedConcept(client: HomiesClient, project: { selectedConceptId: string | null }) {
  if (!project.selectedConceptId) throw new DomainError("Hãy chọn một ý tưởng trước khi tạo brief.");
  const concept = assertOk(await client.from("CreativeConcept").select("*").eq("id", project.selectedConceptId).single());
  const parsed = conceptSchema.safeParse(concept.content);
  if (!parsed.success) throw new DomainError("Ý tưởng đã chọn không hợp lệ.");
  return { row: concept, concept: parsed.data };
}

export async function runBrief(
  client: HomiesClient,
  args: { projectId: string; providerId: ExecutableProvider; requestKey: string; confirmPaid?: boolean },
  deps: EngineDeps = {},
) {
  const project = await requireProject(client, args.projectId);
  if (["BRIEF_APPROVED", "PROMPTS_READY"].includes(project.status)) throw new DomainError("Brief đã được duyệt. Hãy sửa brief để tạo phiên bản mới nếu cần.");
  const { row, concept } = await selectedConcept(client, project);
  const settings = await getAiSettings(client);
  let payload!: ContextPayload;
  const { value, usageId, model, snapshotId } = await execute({
    client,
    providerId: args.providerId,
    settings,
    deps,
    operation: "BRIEF",
    projectId: project.id,
    requestKey: args.requestKey,
    confirmPaid: Boolean(args.confirmPaid),
    build: async (provider) => {
      const ctx = await buildContext(client, project, { withImages: provider.supportsImages });
      payload = ctx.payload;
      const snapshotId = await saveSnapshot(client, project.id, payload);
      const p = briefPrompt(payload, concept);
      return { ...p, images: ctx.images, schemaName: "homies_master_brief", jsonSchema: toProviderJsonSchema(briefOutputSchema), mock: () => mockBrief(payload, concept), snapshotId };
    },
    validate: (raw) => validateBrief(raw, payload),
    onFailure: (usageId, snapshotId, provider, message) => recordFailedRun(client, project.id, "BRIEF", args.providerId, provider.model, snapshotId, usageId, message),
  });
  const stored = toStoredBrief(value, payload, row.title);
  return assertOk(
    await client
      .rpc("save_brief_run", {
        p_project_id: project.id,
        p_concept_id: row.id,
        p_provider: args.providerId,
        p_model: model,
        p_snapshot_id: snapshotId as string,
        p_usage_log_id: usageId,
        p_output: { provider: args.providerId } as never,
        p_content: stored as never,
        p_artworks: value.artworks as never,
      })
      .single(),
  );
}

export async function manualBriefPackage(client: HomiesClient, projectId: string) {
  const project = await requireProject(client, projectId);
  const { concept } = await selectedConcept(client, project);
  const { payload } = await buildContext(client, project, { withImages: false });
  return { ...briefPrompt(payload, concept), jsonSchema: toDocumentedJsonSchema(briefOutputSchema) };
}

export async function importManualBrief(client: HomiesClient, args: { projectId: string; json: string; requestKey: string }) {
  const project = await requireProject(client, args.projectId);
  if (["BRIEF_APPROVED", "PROMPTS_READY"].includes(project.status)) throw new DomainError("Brief đã được duyệt.");
  const { row } = await selectedConcept(client, project);
  const { payload } = await buildContext(client, project, { withImages: false });
  const brief = validateBrief(parseJsonOutput(args.json), payload);
  const usage = await reserve(client, { provider: "MANUAL", model: null, operation: "BRIEF", projectId: project.id, requestKey: args.requestKey, estimate: 0 });
  await complete(client, usage.id, "SUCCEEDED");
  return assertOk(
    await client
      .rpc("save_brief_version", {
        p_project_id: project.id,
        p_concept_id: row.id,
        p_source: "MANUAL",
        p_run_id: null as unknown as string,
        p_content: toStoredBrief(brief, payload, row.title) as never,
        p_artworks: brief.artworks as never,
        p_change_note: "Nhập thủ công từ ChatGPT/Gemini",
      })
      .single(),
  );
}

export type BriefEdit = Partial<Pick<BriefOutput, "designStory" | "targetCustomer" | "commercialObjective" | "mainSubject" | "colorPalette" | "negativeRequirements" | "qualityChecklist" | "supportingElements">> & {
  compositionLayout?: string;
  typographyStyle?: string;
  artworks?: { position: number; layout?: string; uniqueMessage?: string }[];
};

/** Founder edit → new DRAFT version (previous versions preserved; approval required again). */
export async function saveBriefEdit(client: HomiesClient, args: { projectId: string; edit: BriefEdit; changeNote: string }) {
  if (!args.changeNote.trim()) throw new DomainError("Hãy ghi chú thay đổi.", { changeNote: "Bắt buộc." });
  const current = assertOk(await client.from("DesignBrief").select("*").eq("projectId", args.projectId).eq("isCurrent", true).single());
  const stored = current.content as StoredBrief;
  const ai = briefOutputSchema.parse(stored);
  const e = args.edit;
  const next: BriefOutput = {
    ...ai,
    ...(e.designStory !== undefined ? { designStory: e.designStory } : {}),
    ...(e.targetCustomer !== undefined ? { targetCustomer: e.targetCustomer } : {}),
    ...(e.commercialObjective !== undefined ? { commercialObjective: e.commercialObjective } : {}),
    ...(e.mainSubject !== undefined ? { mainSubject: e.mainSubject } : {}),
    ...(e.colorPalette ? { colorPalette: e.colorPalette } : {}),
    ...(e.negativeRequirements ? { negativeRequirements: e.negativeRequirements } : {}),
    ...(e.qualityChecklist ? { qualityChecklist: e.qualityChecklist } : {}),
    ...(e.supportingElements ? { supportingElements: e.supportingElements } : {}),
    composition: { ...ai.composition, ...(e.compositionLayout !== undefined ? { layout: e.compositionLayout } : {}) },
    typography: { ...ai.typography, ...(e.typographyStyle !== undefined ? { style: e.typographyStyle } : {}) },
    artworks: ai.artworks.map((a) => {
      const patch = e.artworks?.find((x) => x.position === a.position);
      return { ...a, ...(patch?.layout !== undefined ? { layout: patch.layout } : {}), ...(patch?.uniqueMessage !== undefined ? { uniqueMessage: patch.uniqueMessage } : {}) };
    }),
  };
  const checked = briefOutputSchema.safeParse(next);
  if (!checked.success) throw new DomainError(`Brief chỉnh sửa chưa hợp lệ: ${checked.error.issues[0]?.path.join(".")}: ${checked.error.issues[0]?.message}`);
  const content = { ...stored, ...checked.data };
  return assertOk(
    await client
      .rpc("save_brief_version", {
        p_project_id: args.projectId,
        p_concept_id: current.conceptId,
        p_source: "FOUNDER_EDIT",
        p_run_id: null as unknown as string,
        p_content: content as never,
        p_artworks: checked.data.artworks as never,
        p_change_note: args.changeNote.trim(),
      })
      .single(),
  );
}

export async function approveBrief(client: HomiesClient, briefId: string) {
  // V1.2.1: wording left to AI ("Để AI đề xuất nội dung chữ") must be confirmed as exact text before approval;
  // an empty exact text would otherwise be read as "no text" downstream.
  const { data: brief } = await client.from("DesignBrief").select("projectId").eq("id", briefId).maybeSingle();
  if (brief) {
    const { data: p } = await client.from("DesignProject").select("exactTexts, briefSelections").eq("id", brief.projectId).maybeSingle();
    const arts = ((p?.briefSelections as { artworks?: { textMode?: string; textLanguage?: string }[] } | null)?.artworks ?? []);
    const pending = arts.map((a, i) => (a.textMode === "AUTO" && a.textLanguage !== "NO_TEXT" && !(p?.exactTexts?.[i] ?? "").trim() ? i + 1 : null)).filter(Boolean);
    if (pending.length) throw new DomainError(`Chưa xác nhận nội dung chữ chính xác cho artwork ${pending.join(", ")}: hãy sửa yêu cầu thiết kế và nhập chữ đã chọn trước khi duyệt brief.`);
  }
  return assertOk(await client.rpc("approve_brief", { p_brief_id: briefId }).single());
}

// ---------------------------------------------------------------------------
// Prompt Factory (deterministic; no AI call, no image generation)
// ---------------------------------------------------------------------------
export async function generatePrompts(client: HomiesClient, projectId: string) {
  const brief = assertOk(await client.from("DesignBrief").select("*").eq("projectId", projectId).eq("isCurrent", true).single());
  if (brief.status !== "APPROVED") throw new DomainError("Founder phải duyệt brief trước khi tạo prompt.");
  const plans = assertOk(await client.from("ArtworkPlan").select("*").eq("briefId", brief.id).order("position"));
  const forPrompt: PlanForPrompt[] = plans.map((p) => ({
    id: p.id,
    position: p.position,
    designCode: p.designCode,
    exactText: p.exactText,
    widthCm: Number(p.widthCm),
    heightCm: Number(p.heightCm),
    aspectRatio: p.aspectRatio,
    shape: p.shape,
    plan: p.plan as PlanForPrompt["plan"],
  }));
  const prompts = buildPrompts(brief.content as StoredBrief, forPrompt);
  const { error } = await client.rpc("save_generation_prompts", { p_brief_id: brief.id, p_prompts: prompts as never });
  if (error) throw toDomainError(error);
  return prompts.length;
}

// ---------------------------------------------------------------------------
// Expert-rule extraction (always PROPOSED; founder approves in Bộ nhớ HOMIES)
// ---------------------------------------------------------------------------
async function evaluationsForRules(client: HomiesClient, ids: string[]): Promise<EvaluationForRules[]> {
  if (ids.length === 0) throw new DomainError("Chọn ít nhất một đánh giá của nhà sáng lập.");
  const rows = assertOk(
    await client
      .from("ExpertEvaluation")
      .select("id, code, aestheticScore, commercialScore, confidence, comment, positiveSignals, negativeSignals, evaluatorType, referenceArtwork:ReferenceArtwork(title, productLine:ProductLine(code))")
      .in("id", ids)
      .eq("evaluatorType", "FOUNDER"),
  );
  return rows.map((e) => ({
    id: e.id,
    code: e.code,
    referenceTitle: e.referenceArtwork?.title ?? "",
    productLineCode: e.referenceArtwork?.productLine?.code ?? "",
    aestheticScore: e.aestheticScore,
    commercialScore: e.commercialScore,
    confidence: e.confidence,
    comment: e.comment,
    positiveSignals: e.positiveSignals ?? [],
    negativeSignals: e.negativeSignals ?? [],
  }));
}

async function existingRuleList(client: HomiesClient) {
  return assertOk(await client.from("ExpertRule").select("ruleCode, statement, status").eq("isCurrent", true));
}

async function saveProposals(client: HomiesClient, provider: "MOCK" | "MANUAL" | "OPENAI" | "GEMINI", model: string | null, usageId: string | null, rules: ReturnType<typeof validateRuleProposals>["rules"]) {
  if (rules.length === 0) throw new DomainError("AI không đưa ra đề xuất hợp lệ nào (các đề xuất không có nguồn đánh giá hợp lệ đã bị loại).");
  return assertOk(
    await client.rpc("save_rule_proposals", {
      p_provider: provider,
      p_model: model ?? "",
      p_usage_log_id: usageId as string,
      p_output: { count: rules.length } as never,
      p_rules: rules as never,
    }),
  );
}

export async function runRuleExtraction(
  client: HomiesClient,
  args: { evaluationIds: string[]; providerId: ExecutableProvider; requestKey: string; confirmPaid?: boolean },
  deps: EngineDeps = {},
) {
  const evaluations = await evaluationsForRules(client, args.evaluationIds);
  const existing = await existingRuleList(client);
  const settings = await getAiSettings(client);
  const { value, usageId, model } = await execute({
    client,
    providerId: args.providerId,
    settings,
    deps,
    operation: "RULE_EXTRACTION",
    projectId: null,
    requestKey: args.requestKey,
    confirmPaid: Boolean(args.confirmPaid),
    build: async () => ({
      ...ruleExtractionPrompt(evaluations, existing),
      images: [],
      schemaName: "homies_rule_proposals",
      jsonSchema: toProviderJsonSchema(ruleProposalsOutputSchema),
      mock: () => mockRuleProposals(evaluations),
      snapshotId: null,
    }),
    validate: (raw) => validateRuleProposals(raw, evaluations),
    onFailure: (usageId, _s, provider, message) => recordFailedRun(client, null, "RULE_EXTRACTION", args.providerId, provider.model, null, usageId, message),
  });
  return saveProposals(client, args.providerId, model, usageId, value.rules);
}

export async function manualRulesPackage(client: HomiesClient, evaluationIds: string[]) {
  const evaluations = await evaluationsForRules(client, evaluationIds);
  return { ...ruleExtractionPrompt(evaluations, await existingRuleList(client)), jsonSchema: toDocumentedJsonSchema(ruleProposalsOutputSchema) };
}

export async function importManualRules(client: HomiesClient, args: { evaluationIds: string[]; json: string; requestKey: string }) {
  const evaluations = await evaluationsForRules(client, args.evaluationIds);
  const validated = validateRuleProposals(parseJsonOutput(args.json), evaluations);
  const usage = await reserve(client, { provider: "MANUAL", model: null, operation: "RULE_EXTRACTION", projectId: null, requestKey: args.requestKey, estimate: 0 });
  await complete(client, usage.id, "SUCCEEDED");
  return saveProposals(client, "MANUAL", null, usage.id, validated.rules);
}
