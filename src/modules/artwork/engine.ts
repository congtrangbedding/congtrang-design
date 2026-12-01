import { randomUUID } from "node:crypto";
import { referenceStorage, candidateStorage } from "@/lib/storage/supabase";
import type { SignedUrlStorage } from "@/lib/storage/types";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import type { ValidatedImage } from "@/lib/image-validation";
import { ImageValidationError } from "@/lib/image-validation";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import type { StoredBrief } from "@/modules/creative/validate";
import { planSize, type SizePlan } from "./aspect";
import { actualCostVnd, maxCostPerImageVnd } from "./cost";
import { getImageSettings, getStudioLimits, type ImageSettings } from "./image-settings";
import { makePreview, technicalReport, validateCandidateImage } from "./image";
import { finalImagePrompt, refinementPrompt, type PromptReference, type TypographyModeCode } from "./prompt";
import { createImageProvider, IMAGE_PROVIDER_LABEL, type ImageProviderFactory } from "./providers/registry";
import { ImageProviderError, type ImageInput, type ImageProviderId } from "./providers/types";
import { ESTIMATED_BYTES_PER_IMAGE, extFor, getStorageUsage, removeRecoveryCopy, saveRecoveryCopy, readRecoveryCopy, storageCheck, versionKeys, type StorageUsage } from "./storage";

export type EngineDeps = {
  providerFactory?: ImageProviderFactory;
  candidateStorage?: (client: HomiesClient) => SignedUrlStorage;
  referenceStorage?: (client: HomiesClient) => SignedUrlStorage;
};

const cands = (client: HomiesClient, deps: EngineDeps) => (deps.candidateStorage ?? candidateStorage)(client);
const refs = (client: HomiesClient, deps: EngineDeps) => (deps.referenceStorage ?? referenceStorage)(client);
const providerFor = (deps: EngineDeps, id: ImageProviderId, s: ImageSettings) => (deps.providerFactory ?? createImageProvider)(id, s);

// ---------------------------------------------------------------------------
// Approved brief (Phase 02 integration)
// ---------------------------------------------------------------------------
export type ApprovedContext = {
  project: Tables<"DesignProject"> & { productLine: Tables<"ProductLine"> };
  brief: Tables<"DesignBrief">;
  plans: Tables<"ArtworkPlan">[];
  prompts: Tables<"GenerationPrompt">[];
};

export async function loadApprovedContext(client: HomiesClient, projectId: string): Promise<ApprovedContext> {
  const project = assertOk(await client.from("DesignProject").select("*, productLine:ProductLine(*)").eq("id", projectId).maybeSingle());
  const { data: brief, error } = await client.from("DesignBrief").select("*").eq("projectId", projectId).eq("isCurrent", true).eq("status", "APPROVED").maybeSingle();
  if (error) throw toDomainError(error);
  if (!brief) throw new DomainError("Dự án chưa có Master Design Brief được duyệt. Hãy duyệt brief ở Phát triển ý tưởng trước.");
  const [plans, prompts] = await Promise.all([
    client.from("ArtworkPlan").select("*").eq("briefId", brief.id).order("position"),
    client.from("GenerationPrompt").select("*").eq("briefId", brief.id),
  ]);
  return { project: project as ApprovedContext["project"], brief, plans: assertOk(plans), prompts: assertOk(prompts) };
}

// ---------------------------------------------------------------------------
// Step 2 — confirmation (immutable snapshot)
// ---------------------------------------------------------------------------
export type ConfirmInput = {
  projectId: string;
  planId: string;
  typographyMode: TypographyModeCode;
  referenceIds: string[];
  referenceVersionIds: string[];
  notes: string | null;
  confirmed: { exactText: boolean; format: boolean; brief: boolean; references: boolean };
};

export async function confirmArtworkContext(client: HomiesClient, input: ConfirmInput) {
  const c = input.confirmed;
  if (!c.exactText || !c.format || !c.brief || !c.references) {
    throw new DomainError("Hãy xác nhận đủ: chữ tiếng Việt, tỉ lệ/kích thước, yêu cầu brief và ảnh tham chiếu.");
  }
  const ctx = await loadApprovedContext(client, input.projectId);
  const plan = ctx.plans.find((p) => p.id === input.planId);
  if (!plan) throw new DomainError("Kế hoạch artwork không thuộc brief đã duyệt hiện tại.");
  const refIds = Array.from(new Set(input.referenceIds)).slice(0, 14);
  const verIds = Array.from(new Set(input.referenceVersionIds)).slice(0, 4);
  const refRows = refIds.length ? assertOk(await client.from("ReferenceArtwork").select("id, title, goldenCode, imageStatus").in("id", refIds)) : [];
  if (refRows.length !== refIds.length) throw new DomainError("Có ảnh tham chiếu không tồn tại.");
  const missing = refRows.filter((r) => r.imageStatus !== "UPLOADED");
  if (missing.length) throw new DomainError(`Ảnh gốc chưa được tải lên: ${missing.map((r) => r.title).join(", ")}. Không thể gửi làm ảnh tham chiếu.`);
  const verRows = verIds.length
    ? assertOk(await client.from("ArtworkVersion").select("id, projectId, artworkPlanId, candidate:ArtworkCandidate!ArtworkVersion_candidateId_fkey(code, status)").in("id", verIds))
    : [];
  for (const v of verRows) {
    const cand = v.candidate as unknown as { code: string; status: string } | null;
    if (v.projectId !== input.projectId || v.artworkPlanId === plan.id || !cand || ["REJECTED", "ARCHIVED"].includes(cand.status)) {
      throw new DomainError("Ảnh tham chiếu bộ sưu tập phải là phương án đang dùng của artwork khác trong cùng dự án.");
    }
  }
  if (verRows.length !== verIds.length) throw new DomainError("Có phiên bản tham chiếu không tồn tại.");
  const brief = ctx.brief.content as unknown as StoredBrief;
  const promptOf = (t: string) => ctx.prompts.find((p) => p.artworkPlanId === plan.id && p.target === t)?.prompt ?? null;
  if (!promptOf("OPENAI_IMAGE") || !promptOf("GEMINI_IMAGE")) throw new DomainError("Chưa có prompt cho artwork này. Hãy tạo prompt ở bước 5 của Phát triển ý tưởng.");
  const snapshot = {
    designCode: plan.designCode,
    exactText: plan.exactText,
    aspectRatio: plan.aspectRatio,
    widthCm: Number(plan.widthCm),
    heightCm: Number(plan.heightCm),
    shape: plan.shape,
    briefVersion: ctx.brief.version,
    plan: plan.plan,
    brief: {
      conceptTitle: brief.conceptTitle,
      designStory: brief.designStory,
      mainSubject: brief.mainSubject,
      composition: brief.composition,
      colorPalette: brief.colorPalette,
      typography: brief.typography,
      brandSignature: brief.brandSignature,
      negativeRequirements: brief.negativeRequirements,
      collectionIdentity: brief.collectionIdentity ?? null,
    },
    prompts: { OPENAI_IMAGE: promptOf("OPENAI_IMAGE"), GEMINI_IMAGE: promptOf("GEMINI_IMAGE"), MANUAL_CHATGPT: promptOf("MANUAL_CHATGPT"), MANUAL_GEMINI: promptOf("MANUAL_GEMINI") },
    references: refRows.map((r) => ({ id: r.id, title: r.title, goldenCode: r.goldenCode })),
    referenceVersions: verRows.map((v) => ({ id: v.id, code: (v.candidate as unknown as { code: string }).code })),
    typographyMode: input.typographyMode,
    notes: input.notes?.trim() || null,
  };
  return assertOk(
    await client
      .from("ArtworkContextConfirmation")
      .insert({
        projectId: input.projectId,
        briefId: ctx.brief.id,
        artworkPlanId: plan.id,
        typographyMode: input.typographyMode,
        referenceIds: refIds,
        referenceVersionIds: verIds,
        snapshot: snapshot as never,
      })
      .select("*")
      .single(),
  );
}

export type ConfirmationSnapshot = {
  designCode: string;
  exactText: string;
  aspectRatio: string;
  widthCm: number;
  heightCm: number;
  prompts: Record<string, string | null>;
  references: { id: string; title: string; goldenCode: string | null }[];
  referenceVersions: { id: string; code: string }[];
  typographyMode: TypographyModeCode;
  notes: string | null;
};

async function loadConfirmation(client: HomiesClient, id: string) {
  const conf = assertOk(await client.from("ArtworkContextConfirmation").select("*").eq("id", id).maybeSingle());
  const brief = assertOk(await client.from("DesignBrief").select("id, status, isCurrent").eq("id", conf.briefId).single());
  if (brief.status !== "APPROVED" || !brief.isCurrent) throw new DomainError("Brief đã thay đổi sau khi xác nhận. Hãy xác nhận lại ở bước 2.");
  return { conf, snap: conf.snapshot as unknown as ConfirmationSnapshot };
}

function promptReferences(snap: ConfirmationSnapshot): PromptReference[] {
  return [
    ...snap.references.map((r) => ({ kind: "reference" as const, label: `${r.title}${r.goldenCode ? ` (${r.goldenCode})` : ""}` })),
    ...snap.referenceVersions.map((v) => ({ kind: "collection" as const, label: `Artwork ${v.code}` })),
  ];
}

// ---------------------------------------------------------------------------
// Step 3 — estimate (shown before any execution; recomputed server-side when creating the job)
// ---------------------------------------------------------------------------
export type GenerationMode = "SINGLE" | "PREMIUM";
export type ProviderCounts = Partial<Record<ImageProviderId, number>>;

export type EstimateLine = {
  provider: ImageProviderId;
  label: string;
  model: string | null;
  count: number;
  perImageVnd: number | null;
  totalVnd: number | null;
  size: SizePlan | null;
  quality: string | null;
  modelStatus: string | null;
  note: string;
  blockers: string[];
};

export type Estimate = {
  mode: GenerationMode;
  lines: EstimateLine[];
  totalVnd: number;
  isPaid: boolean;
  monthly: { budgetVnd: number; spentVnd: number; remainingVnd: number };
  projectCostVnd: number;
  ops: { used: number; pending: number; limit: number; remaining: number };
  storage: StorageUsage;
  storageMessage: string | null;
  needsRatioAck: boolean;
  blockers: string[];
  warnings: string[];
};

function validateCounts(mode: GenerationMode, counts: ProviderCounts): string[] {
  const entries = Object.entries(counts).filter(([, n]) => (n ?? 0) > 0) as [ImageProviderId, number][];
  const total = entries.reduce((s, [, n]) => s + n, 0);
  const errs: string[] = [];
  if (total < 1) errs.push("Chọn ít nhất 1 phương án.");
  if (total > 6) errs.push("Tối đa 6 phương án mỗi lần.");
  if (mode === "SINGLE" && entries.length !== 1) errs.push("Chế độ một nhà cung cấp: chọn đúng một nhà cung cấp.");
  if (mode === "PREMIUM") {
    if (!(counts.OPENAI && counts.GEMINI)) errs.push("Chế độ Premium cần cả OpenAI và Gemini.");
    if (counts.MOCK) errs.push("Chế độ Premium chỉ dùng OpenAI và Gemini.");
  }
  return errs;
}

async function projectImageState(client: HomiesClient, projectId: string) {
  const [attempts, usage] = await Promise.all([
    client.from("ArtworkGenerationAttempt").select("status, errorCode").eq("projectId", projectId),
    client.from("AiUsageLog").select("status, estimatedCostVnd, actualCostVnd, chargeAssumed, provider").eq("projectId", projectId),
  ]);
  const a = assertOk(attempts);
  const notCounted = ["BUDGET_EXCEEDED", "PROJECT_LIMIT", "CONCURRENCY_LIMIT", "NOT_STARTED"];
  const used = a.filter((x) => !["PENDING", "CANCELLED"].includes(x.status) && !(x.status === "FAILED" && notCounted.includes(x.errorCode ?? ""))).length;
  const pending = a.filter((x) => x.status === "PENDING").length;
  const costVnd = assertOk(usage)
    .filter((u) => u.status === "PENDING" || u.status === "SUCCEEDED" || (u.status === "FAILED" && u.chargeAssumed))
    .reduce((s, u) => s + (u.actualCostVnd ?? u.estimatedCostVnd), 0);
  return { used, pending, costVnd };
}

export async function monthlyBudget(client: HomiesClient) {
  const { data, error } = await client.rpc("ai_usage_month");
  if (error) throw toDomainError(error);
  const d = data as unknown as { spentVnd: number; budgetVnd: number; reservedVnd: number };
  return { budgetVnd: Number(d.budgetVnd), spentVnd: Number(d.spentVnd), reservedVnd: Number(d.reservedVnd), remainingVnd: Math.max(0, Number(d.budgetVnd) - Number(d.spentVnd)) };
}

export async function estimateGeneration(
  client: HomiesClient,
  args: { confirmationId: string; mode: GenerationMode; counts: ProviderCounts; operation?: "GENERATE" | "EDIT" },
  deps: EngineDeps = {},
): Promise<Estimate> {
  const { conf, snap } = await loadConfirmation(client, args.confirmationId);
  const [settings, limits, budget, state] = await Promise.all([getImageSettings(client), getStudioLimits(client), monthlyBudget(client), projectImageState(client, conf.projectId)]);
  const storage = await getStorageUsage(client, limits.warningPercents);
  const blockers = validateCounts(args.mode, args.counts);
  const warnings: string[] = [];
  const refCount = snap.references.length + snap.referenceVersions.length + (args.operation === "EDIT" ? 1 : 0);
  const lines: EstimateLine[] = [];
  for (const [id, n] of Object.entries(args.counts) as [ImageProviderId, number][]) {
    if (!n) continue;
    const p = providerFor(deps, id, settings);
    const lineBlockers: string[] = [];
    if (p.notConfiguredReason) lineBlockers.push(p.notConfiguredReason);
    const cap = p.capabilities;
    const quality = id === "OPENAI" ? settings.openai.quality : id === "GEMINI" ? settings.gemini.imageSize : "high";
    let size: SizePlan | null = null;
    if (cap) {
      if (cap.status === "DEPRECATED" || cap.status === "UNKNOWN") warnings.push(`${IMAGE_PROVIDER_LABEL[id]}: ${cap.note}`);
      if (!cap.qualities.includes(quality)) lineBlockers.push(`Model ${cap.model} không hỗ trợ chất lượng/kích thước "${quality}" (hỗ trợ: ${cap.qualities.join(", ") || "không"}).`);
      if (refCount > cap.maxReferenceImages) lineBlockers.push(`Model ${cap.model} nhận tối đa ${cap.maxReferenceImages} ảnh đầu vào; đang chọn ${refCount}.`);
      if (args.operation === "EDIT" && !cap.edit) lineBlockers.push(`Model ${cap.model} không hỗ trợ chỉnh sửa ảnh.`);
      try {
        size = planSize(cap, snap.aspectRatio, id === "OPENAI" ? settings.openai.longEdgePx : 1536);
      } catch (e) {
        lineBlockers.push(e instanceof Error ? e.message : "Tỉ lệ không hợp lệ.");
      }
    }
    const per = maxCostPerImageVnd(id, settings);
    if (p.isPaid && (per === null || per <= 0)) lineBlockers.push(`Chưa cấu hình chi phí tối đa mỗi ảnh cho ${IMAGE_PROVIDER_LABEL[id]}: không thể ước tính nên không chạy.`);
    lines.push({
      provider: id,
      label: IMAGE_PROVIDER_LABEL[id],
      model: p.model,
      count: n,
      perImageVnd: per,
      totalVnd: per === null ? null : per * n,
      size,
      quality,
      modelStatus: cap?.status ?? null,
      note: size?.note ?? "",
      blockers: lineBlockers,
    });
    blockers.push(...lineBlockers);
  }
  const totalVnd = lines.reduce((s, l) => s + (l.totalVnd ?? 0), 0);
  const isPaid = lines.some((l) => l.provider !== "MOCK");
  if (isPaid && totalVnd > budget.remainingVnd) blockers.push(`Vượt ngân sách tháng: còn ${budget.remainingVnd.toLocaleString("vi-VN")} VND, cần tối đa ${totalVnd.toLocaleString("vi-VN")} VND.`);
  const count = lines.reduce((s, l) => s + l.count, 0);
  const remaining = Math.max(0, limits.maxImageOperationsPerProject - state.used - state.pending);
  if (count > remaining) blockers.push(`Vượt giới hạn ${limits.maxImageOperationsPerProject} lượt tạo/chỉnh ảnh của dự án (còn ${remaining}).`);
  const sc = storageCheck(storage, count * ESTIMATED_BYTES_PER_IMAGE);
  if (!sc.ok) blockers.push(sc.message!);
  else if (sc.message) warnings.push(sc.message);
  return {
    mode: args.mode,
    lines,
    totalVnd,
    isPaid,
    monthly: { budgetVnd: budget.budgetVnd, spentVnd: budget.spentVnd, remainingVnd: budget.remainingVnd },
    projectCostVnd: state.costVnd,
    ops: { used: state.used, pending: state.pending, limit: limits.maxImageOperationsPerProject, remaining },
    storage,
    storageMessage: sc.message,
    needsRatioAck: lines.some((l) => l.size !== null && !l.size.exact),
    blockers,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Step 4 — create job + run attempts
// ---------------------------------------------------------------------------
export async function createGenerationJob(
  client: HomiesClient,
  args: { confirmationId: string; mode: GenerationMode; counts: ProviderCounts; requestKey: string; confirmPaid: boolean; acknowledgeRatio: boolean },
  deps: EngineDeps = {},
) {
  const est = await estimateGeneration(client, args, deps);
  if (est.blockers.length) throw new DomainError(est.blockers[0]!);
  if (est.isPaid && !args.confirmPaid) throw new DomainError("Đây là thao tác có tính phí. Hãy xem chi phí ước tính và tích xác nhận trước khi chạy.");
  if (est.needsRatioAck && !args.acknowledgeRatio) throw new DomainError("Nhà cung cấp không tạo được đúng tỉ lệ yêu cầu. Hãy xác nhận sẽ cắt hoặc thêm viền sau khi tạo.");
  const { snap } = await loadConfirmation(client, args.confirmationId);
  const settings = await getImageSettings(client);
  const refsForPrompt = promptReferences(snap);
  const referenceIds = [...snap.references.map((r) => `ref:${r.id}`), ...snap.referenceVersions.map((v) => `ver:${v.id}`)];
  const slots = est.lines.flatMap((l) =>
    Array.from({ length: l.count }, () => {
      const base = (l.provider === "GEMINI" ? snap.prompts.GEMINI_IMAGE : snap.prompts.OPENAI_IMAGE) ?? "";
      return {
        provider: l.provider,
        model: l.model,
        estimatedCostVnd: l.perImageVnd ?? 0,
        referenceIds,
        prompt: finalImagePrompt(base, { typographyMode: snap.typographyMode, exactText: snap.exactText, references: refsForPrompt, notes: snap.notes }),
        params: {
          size: l.size?.providerValue ?? null,
          requestedRatio: snap.aspectRatio,
          ratioExact: l.size?.exact ?? null,
          sizeNote: l.size?.note ?? null,
          quality: l.quality,
          outputFormat: l.provider === "OPENAI" ? settings.openai.outputFormat : "png",
          typographyMode: snap.typographyMode,
        },
      };
    }),
  );
  return assertOk(
    await client
      .rpc("create_artwork_job", {
        p_confirmation_id: args.confirmationId,
        p_mode: args.mode,
        p_request_key: args.requestKey,
        p_slots: slots as never,
        p_settings: { counts: args.counts, totalEstimatedVnd: est.totalVnd, acknowledgeRatio: args.acknowledgeRatio } as never,
      })
      .single(),
  );
}

type Attempt = Tables<"ArtworkGenerationAttempt">;
export type StepResult = { started: number; succeeded: number; failed: number; unknown: number; recoveryPending: number; waiting: number; remaining: number; messages: string[] };

async function loadInputs(client: HomiesClient, ids: string[], deps: EngineDeps): Promise<ImageInput[]> {
  const out: ImageInput[] = [];
  for (const raw of ids) {
    const [kind, id] = raw.split(":") as ["ref" | "ver", string];
    if (kind === "ref") {
      const r = assertOk(await client.from("ReferenceArtwork").select("id, title, storageKey, mimeType, imageStatus").eq("id", id).single());
      if (r.imageStatus !== "UPLOADED" || !r.storageKey) throw new DomainError(`Ảnh tham chiếu "${r.title}" chưa có tệp.`);
      out.push({ id: r.id, label: r.title, mimeType: r.mimeType ?? "image/png", data: await refs(client, deps).get(r.storageKey) });
    } else {
      const v = assertOk(await client.from("ArtworkVersion").select("id, storageKey, mimeType").eq("id", id).single());
      out.push({ id: v.id, label: `version ${v.id}`, mimeType: v.mimeType, data: await cands(client, deps).get(v.storageKey) });
    }
  }
  return out;
}

async function finish(client: HomiesClient, attemptId: string, p: Record<string, unknown>) {
  const { error } = await client.rpc("finish_artwork_attempt", { p_attempt_id: attemptId, ...p } as never);
  if (error) throw toDomainError(error);
}

/** Uploads original + preview, runs technical checks and stores the version. Recovery copy removed on success. */
async function storeAttemptResult(client: HomiesClient, attempt: Attempt, data: Buffer, v: ValidatedImage, deps: EngineDeps) {
  const plan = assertOk(await client.from("ArtworkPlan").select("id, projectId, aspectRatio, widthCm, heightCm").eq("id", attempt.artworkPlanId).single());
  const limits = await getStudioLimits(client);
  const preview = await makePreview(data);
  const usage = await getStorageUsage(client, limits.warningPercents);
  const sc = storageCheck(usage, data.length + preview.length);
  if (!sc.ok) throw new DomainError(sc.message!);
  const versionId = randomUUID();
  const keys = versionKeys(plan.projectId, plan.id, versionId, extFor(v.mimeType));
  const store = cands(client, deps);
  await store.put(keys.storageKey, data, v.mimeType);
  try {
    await store.put(keys.previewKey, preview, "image/webp");
    const report = await technicalReport(data, v, { aspectRatio: plan.aspectRatio, widthCm: Number(plan.widthCm), heightCm: Number(plan.heightCm) });
    let candidateId: string | null = null;
    if (attempt.baseVersionId) {
      candidateId = assertOk(await client.from("ArtworkVersion").select("candidateId").eq("id", attempt.baseVersionId).single()).candidateId;
    }
    const params = attempt.params as Record<string, unknown>;
    const { error } = await client.rpc("save_artwork_version", {
      p_plan_id: plan.id,
      p_candidate_id: candidateId as string,
      p_parent_version_id: attempt.baseVersionId as string,
      p_attempt_id: attempt.id,
      p_refinement_id: (params.refinementRequestId as string) ?? (null as unknown as string),
      p_meta: {
        id: versionId,
        ...keys,
        kind: attempt.baseVersionId ? "PROVIDER_EDIT" : "GENERATED",
        provider: attempt.provider,
        model: attempt.model,
        mimeType: v.mimeType,
        width: v.width,
        height: v.height,
        fileSizeBytes: v.sizeBytes,
        previewSizeBytes: preview.length,
        sha256: v.sha256,
        prompt: attempt.promptSnapshot,
        instructions: (params.instructions as string) ?? null,
      } as never,
      p_check_status: report.status,
      p_checks: report.items as never,
    });
    if (error) throw toDomainError(error);
  } catch (e) {
    await store.removeUncommitted(keys.storageKey).catch(() => undefined);
    await store.removeUncommitted(keys.previewKey).catch(() => undefined);
    throw e;
  }
  await removeRecoveryCopy(attempt.id).catch(() => undefined);
}

async function executeAttempt(client: HomiesClient, pending: Attempt, settings: ImageSettings, deps: EngineDeps): Promise<keyof Omit<StepResult, "remaining" | "messages" | "started"> | "waiting" | "skipped"> {
  const provider = providerFor(deps, pending.provider as ImageProviderId, settings);
  if (provider.notConfiguredReason) {
    await client.rpc("skip_artwork_attempt", { p_attempt_id: pending.id, p_message: provider.notConfiguredReason });
    return "failed";
  }
  const started = assertOk(await client.rpc("start_artwork_attempt", { p_attempt_id: pending.id }).single());
  if (started.status === "PENDING") return "waiting"; // concurrency limit reached: try again in the next step
  if (started.status !== "RUNNING") return started.status === "FAILED" ? "failed" : "skipped";

  let inputs: ImageInput[];
  let base: ImageInput | null = null;
  try {
    inputs = await loadInputs(client, started.referenceIds, deps);
    if (started.baseVersionId) base = (await loadInputs(client, [`ver:${started.baseVersionId}`], deps))[0]!;
  } catch (e) {
    await finish(client, started.id, { p_status: "FAILED", p_error_code: "INPUT_UNAVAILABLE", p_error_message: e instanceof Error ? e.message : "Không đọc được ảnh đầu vào.", p_possibly_charged: false });
    return "failed";
  }
  const params = started.params as { size: string; requestedRatio: string; ratioExact: boolean; sizeNote: string; quality: string | null; outputFormat: "png" | "webp" | "jpeg" };
  const [w, h] = /^\d+x\d+$/.test(params.size ?? "") ? params.size.split("x").map(Number) : [null, null];
  const req = {
    prompt: started.promptSnapshot,
    size: { requestedRatio: params.requestedRatio, providerValue: params.size, width: w ?? null, height: h ?? null, exact: params.ratioExact, note: params.sizeNote },
    quality: params.quality,
    outputFormat: params.outputFormat,
    references: inputs,
    timeoutMs: settings.timeoutSeconds * 1000,
    slot: started.slot,
  };
  let result;
  try {
    result = base ? await provider.edit({ ...req, base }) : await provider.generate(req);
  } catch (e) {
    const err = e instanceof ImageProviderError ? e : new ImageProviderError("UNKNOWN_OUTCOME", e instanceof Error ? e.message : String(e));
    if (err.outcomeUnknown) {
      await finish(client, started.id, { p_status: "UNKNOWN_PROVIDER_STATUS", p_error_code: err.code, p_error_message: `${err.message} ${err.detail ?? ""}`.trim() });
      return "unknown";
    }
    await finish(client, started.id, { p_status: "FAILED", p_error_code: err.code, p_error_message: `${err.message} ${err.detail ?? ""}`.trim(), p_possibly_charged: err.possiblyCharged });
    return "failed";
  }

  const cost = actualCostVnd(started.provider as ImageProviderId, result.usage, settings);
  const usageParams = {
    p_model: result.model,
    p_request_id: result.requestId,
    p_input_tokens: result.usage?.inputTokens ?? null,
    p_output_tokens: result.usage?.outputTokens ?? null,
    p_actual_cost_vnd: cost,
  };
  let validated: ValidatedImage;
  try {
    validated = await validateCandidateImage(result.data);
  } catch (e) {
    const ref = await saveRecoveryCopy(started.id, result.data, { reason: "invalid-output", provider: started.provider }).catch(() => null);
    await finish(client, started.id, {
      ...usageParams,
      p_status: "FAILED",
      p_error_code: "INVALID_OUTPUT",
      p_error_message: `Ảnh trả về không hợp lệ: ${e instanceof ImageValidationError ? e.message : "không đọc được"}`,
      p_possibly_charged: true,
      p_recovery_ref: ref,
    });
    return "failed";
  }
  // Paid result: keep a safety copy before anything else can fail.
  const ref = await saveRecoveryCopy(started.id, result.data, { provider: started.provider, model: result.model, requestId: result.requestId, sentParams: result.sentParams }).catch(() => null);
  await finish(client, started.id, { ...usageParams, p_status: "RECOVERY_PENDING", p_recovery_ref: ref });
  try {
    await storeAttemptResult(client, { ...started, status: "RECOVERY_PENDING", model: result.model }, result.data, validated, deps);
    return "succeeded";
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await client
      .from("ArtworkGenerationAttempt")
      .update({ errorCode: "STORE_FAILED", errorMessage: `Đã nhận ảnh nhưng chưa lưu được: ${msg}${ref ? " Bản sao an toàn đã được giữ; bấm “Khôi phục” để lưu lại (không gọi API lần nữa)." : " Không giữ được bản sao an toàn."}` })
      .eq("id", started.id);
    return "recoveryPending";
  }
}

/** Runs at most `concurrency` pending attempts of a job. The page calls it repeatedly (early stop = stop calling). */
export async function runGenerationStep(client: HomiesClient, jobId: string, deps: EngineDeps = {}): Promise<StepResult> {
  await client.rpc("mark_stale_artwork_attempts");
  const [settings, limits] = await Promise.all([getImageSettings(client), getStudioLimits(client)]);
  const pending = assertOk(await client.from("ArtworkGenerationAttempt").select("*").eq("jobId", jobId).eq("status", "PENDING").order("slot").limit(limits.concurrency));
  const res: StepResult = { started: pending.length, succeeded: 0, failed: 0, unknown: 0, recoveryPending: 0, waiting: 0, remaining: 0, messages: [] };
  const outcomes = await Promise.all(pending.map((a) => executeAttempt(client, a, settings, deps).catch((e) => (res.messages.push(e instanceof Error ? e.message : String(e)), "failed" as const))));
  for (const o of outcomes) if (o in res && o !== "skipped") (res as unknown as Record<string, number>)[o]! += 1;
  const { count } = await client.from("ArtworkGenerationAttempt").select("id", { count: "exact", head: true }).eq("jobId", jobId).eq("status", "PENDING");
  res.remaining = count ?? 0;
  return res;
}

export async function recoverAttempt(client: HomiesClient, attemptId: string, deps: EngineDeps = {}) {
  const a = assertOk(await client.from("ArtworkGenerationAttempt").select("*").eq("id", attemptId).single());
  if (a.status !== "RECOVERY_PENDING" || a.resultVersionId) throw new DomainError("Lượt tạo ảnh này không cần khôi phục.");
  const data = await readRecoveryCopy(a.id);
  if (!data) throw new DomainError("Không tìm thấy bản sao an toàn trên máy chủ này. Kết quả không khôi phục được tự động; hãy tải ảnh thủ công nếu bạn có.");
  const v = await validateCandidateImage(data);
  await storeAttemptResult(client, a, data, v, deps);
}

export async function cancelJob(client: HomiesClient, jobId: string) {
  const { data, error } = await client.rpc("cancel_artwork_job", { p_job_id: jobId });
  if (error) throw toDomainError(error);
  return data;
}

export async function retryFailedAttempts(client: HomiesClient, jobId: string, confirmPaid: boolean) {
  const failed = assertOk(await client.from("ArtworkGenerationAttempt").select("provider").eq("jobId", jobId).eq("status", "FAILED"));
  if (failed.some((f) => f.provider !== "MOCK") && !confirmPaid) throw new DomainError("Thử lại có thể tính phí. Hãy tích xác nhận.");
  const { data, error } = await client.rpc("retry_failed_artwork_attempts", { p_job_id: jobId });
  if (error) throw toDomainError(error);
  return data;
}

export async function reconcileAttempt(client: HomiesClient, args: { attemptId: string; charged: boolean; actualCostVnd: number | null; note: string }) {
  const { error } = await client.rpc("reconcile_artwork_attempt", {
    p_attempt_id: args.attemptId,
    p_charged: args.charged,
    p_actual_cost_vnd: args.actualCostVnd as number,
    p_note: args.note,
  });
  if (error) throw toDomainError(error);
}

// ---------------------------------------------------------------------------
// Refinement through a provider (new version; nothing is overwritten)
// ---------------------------------------------------------------------------
export async function createRefinementJob(
  client: HomiesClient,
  args: { versionId: string; instructions: string; provider: ImageProviderId; requestKey: string; confirmPaid: boolean; acknowledgeRatio: boolean },
  deps: EngineDeps = {},
) {
  if (!args.instructions.trim()) throw new DomainError("Hãy ghi yêu cầu chỉnh sửa cụ thể.");
  const version = assertOk(await client.from("ArtworkVersion").select("id, candidateId, artworkPlanId, projectId").eq("id", args.versionId).single());
  const { data: confRow } = await client
    .from("ArtworkContextConfirmation")
    .select("id")
    .eq("artworkPlanId", version.artworkPlanId)
    .order("createdAt", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!confRow) throw new DomainError("Chưa có xác nhận yêu cầu cho artwork này (bước 2).");
  const est = await estimateGeneration(client, { confirmationId: confRow.id, mode: "SINGLE", counts: { [args.provider]: 1 }, operation: "EDIT" }, deps);
  if (est.blockers.length) throw new DomainError(est.blockers[0]!);
  if (est.isPaid && !args.confirmPaid) throw new DomainError("Chỉnh sửa bằng API có tính phí. Hãy tích xác nhận.");
  if (est.needsRatioAck && !args.acknowledgeRatio) throw new DomainError("Nhà cung cấp không tạo được đúng tỉ lệ yêu cầu. Hãy xác nhận.");
  const { snap } = await loadConfirmation(client, confRow.id);
  const settings = await getImageSettings(client);
  const refinement = assertOk(
    await client
      .from("ArtworkRefinementRequest")
      .insert({ candidateId: version.candidateId, baseVersionId: version.id, instructions: args.instructions.trim(), method: "PROVIDER_EDIT", provider: args.provider })
      .select("*")
      .single(),
  );
  const line = est.lines[0]!;
  const job = assertOk(
    await client
      .rpc("create_artwork_job", {
        p_confirmation_id: confRow.id,
        p_mode: "REFINEMENT",
        p_request_key: args.requestKey,
        p_base_version_id: version.id,
        p_settings: { refinementRequestId: refinement.id } as never,
        p_slots: [
          {
            provider: args.provider,
            model: line.model,
            estimatedCostVnd: line.perImageVnd ?? 0,
            referenceIds: [...snap.references.map((r) => `ref:${r.id}`), ...snap.referenceVersions.map((v) => `ver:${v.id}`)],
            prompt: refinementPrompt(args.instructions, { typographyMode: snap.typographyMode, exactText: snap.exactText, references: promptReferences(snap) }),
            params: {
              size: line.size?.providerValue ?? null,
              requestedRatio: snap.aspectRatio,
              ratioExact: line.size?.exact ?? null,
              sizeNote: line.size?.note ?? null,
              quality: line.quality,
              outputFormat: args.provider === "OPENAI" ? settings.openai.outputFormat : "png",
              typographyMode: snap.typographyMode,
              refinementRequestId: refinement.id,
              instructions: args.instructions.trim(),
            },
          },
        ] as never,
      })
      .single(),
  );
  await client.from("ArtworkRefinementRequest").update({ jobId: job.id }).eq("id", refinement.id);
  return { job, refinement };
}
