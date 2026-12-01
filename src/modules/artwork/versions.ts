import { candidateStorage } from "@/lib/storage/supabase";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { ImageValidationError, type ValidatedImage } from "@/lib/image-validation";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import type { EngineDeps } from "./engine";
import { getStudioLimits } from "./image-settings";
import { cropOrPad, makePreview, smallPreviewDataUrl, technicalReport, validateCandidateImage, type CropPadSpec } from "./image";
import { extFor, getStorageUsage, storageCheck, versionKeys } from "./storage";
import { FONTS, renderSignature, renderTextLayer, sameExactText, type FontId, type SignatureSpec, type TextLayerSpec } from "./typography";

const store = (client: HomiesClient, deps: EngineDeps) => (deps.candidateStorage ?? candidateStorage)(client);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type VersionMeta = {
  kind: "MANUAL_IMPORT" | "MANUAL_REVISION" | "TEXT_LAYER" | "SIGNATURE" | "CROP_PAD";
  provider?: "MANUAL" | null;
  model?: string | null;
  externalSource?: string | null;
  instructions?: string | null;
  notes?: string | null;
  derivation?: Record<string, unknown> | null;
};

/** Validates, uploads (write-once), checks and stores an image as a new version. The versionId doubles as the idempotency key. */
async function storeVersion(
  client: HomiesClient,
  args: { versionId: string; planId: string; candidateId: string | null; parentVersionId: string | null; refinementId?: string | null; data: Buffer; meta: VersionMeta },
  deps: EngineDeps,
) {
  if (!UUID.test(args.versionId)) throw new DomainError("Mã yêu cầu không hợp lệ. Hãy tải lại trang.");
  const { data: dup } = await client.from("ArtworkVersion").select("id").eq("id", args.versionId).maybeSingle();
  if (dup) throw new DomainError("Ảnh này đã được lưu (yêu cầu bị gửi lặp lại).");
  let v: ValidatedImage;
  try {
    v = await validateCandidateImage(args.data);
  } catch (e) {
    throw new DomainError(e instanceof ImageValidationError ? e.message : "Ảnh không hợp lệ.");
  }
  const plan = assertOk(await client.from("ArtworkPlan").select("id, projectId, aspectRatio, widthCm, heightCm").eq("id", args.planId).single());
  const preview = await makePreview(args.data);
  const limits = await getStudioLimits(client);
  const sc = storageCheck(await getStorageUsage(client, limits.warningPercents), args.data.length + preview.length);
  if (!sc.ok) throw new DomainError(sc.message!);
  const keys = versionKeys(plan.projectId, plan.id, args.versionId, extFor(v.mimeType));
  const s = store(client, deps);
  try {
    await s.put(keys.storageKey, args.data, v.mimeType);
    await s.put(keys.previewKey, preview, "image/webp");
  } catch (e) {
    await s.removeUncommitted(keys.storageKey).catch(() => undefined);
    throw new DomainError(`Không tải ảnh lên được: ${e instanceof Error ? e.message : "lỗi lưu trữ"}. Không có phiên bản nào được tạo.`);
  }
  const report = await technicalReport(args.data, v, { aspectRatio: plan.aspectRatio, widthCm: Number(plan.widthCm), heightCm: Number(plan.heightCm) });
  const { data, error } = await client
    .rpc("save_artwork_version", {
      p_plan_id: plan.id,
      p_candidate_id: args.candidateId as string,
      p_parent_version_id: args.parentVersionId as string,
      p_attempt_id: null as unknown as string,
      p_refinement_id: (args.refinementId ?? null) as string,
      p_meta: {
        id: args.versionId,
        ...keys,
        kind: args.meta.kind,
        provider: args.meta.provider ?? null,
        model: args.meta.model ?? null,
        externalSource: args.meta.externalSource ?? null,
        instructions: args.meta.instructions ?? null,
        notes: args.meta.notes ?? null,
        derivation: args.meta.derivation ?? null,
        mimeType: v.mimeType,
        width: v.width,
        height: v.height,
        fileSizeBytes: v.sizeBytes,
        previewSizeBytes: preview.length,
        sha256: v.sha256,
      } as never,
      p_check_status: report.status,
      p_checks: report.items as never,
    })
    .single();
  if (error) {
    await s.removeUncommitted(keys.storageKey).catch(() => undefined);
    await s.removeUncommitted(keys.previewKey).catch(() => undefined);
    throw toDomainError(error);
  }
  return { version: data!, report, storageWarning: sc.message };
}

// ---------------------------------------------------------------------------
// Manual provider
// ---------------------------------------------------------------------------
export const EXTERNAL_SOURCES = ["ChatGPT", "Gemini", "Khác"] as const;

export async function importManualImage(
  client: HomiesClient,
  args: { planId: string; requestKey: string; data: Buffer; externalSource: string; model: string | null; notes: string | null },
  deps: EngineDeps = {},
) {
  const { data: conf } = await client.from("ArtworkContextConfirmation").select("id, briefId").eq("artworkPlanId", args.planId).order("createdAt", { ascending: false }).limit(1).maybeSingle();
  if (!conf) throw new DomainError("Hãy xác nhận yêu cầu artwork (bước 2) trước khi tải ảnh.");
  return storeVersion(
    client,
    {
      versionId: args.requestKey,
      planId: args.planId,
      candidateId: null,
      parentVersionId: null,
      data: args.data,
      meta: { kind: "MANUAL_IMPORT", provider: "MANUAL", externalSource: args.externalSource, model: args.model?.trim() || null, notes: args.notes?.trim() || null },
    },
    deps,
  );
}

/** Externally edited image imported as a new version of an existing candidate (with the instructions used). */
export async function importManualRevision(
  client: HomiesClient,
  args: { versionId: string; requestKey: string; data: Buffer; instructions: string; externalSource: string; model: string | null; notes: string | null },
  deps: EngineDeps = {},
) {
  if (!args.instructions.trim()) throw new DomainError("Hãy ghi yêu cầu chỉnh sửa đã dùng.");
  const base = assertOk(await client.from("ArtworkVersion").select("id, candidateId, artworkPlanId").eq("id", args.versionId).single());
  const refinement = assertOk(
    await client
      .from("ArtworkRefinementRequest")
      .insert({ candidateId: base.candidateId, baseVersionId: base.id, instructions: args.instructions.trim(), method: "MANUAL_IMPORT", provider: "MANUAL" })
      .select("id")
      .single(),
  );
  return storeVersion(
    client,
    {
      versionId: args.requestKey,
      planId: base.artworkPlanId,
      candidateId: base.candidateId,
      parentVersionId: base.id,
      refinementId: refinement.id,
      data: args.data,
      meta: { kind: "MANUAL_REVISION", provider: "MANUAL", externalSource: args.externalSource, model: args.model?.trim() || null, instructions: args.instructions.trim(), notes: args.notes?.trim() || null },
    },
    deps,
  );
}

// ---------------------------------------------------------------------------
// Deterministic derivatives (no AI): text layer, HOMIES signature, crop/pad
// ---------------------------------------------------------------------------
async function loadVersion(client: HomiesClient, versionId: string, deps: EngineDeps) {
  const v = assertOk(await client.from("ArtworkVersion").select("*").eq("id", versionId).single());
  const data = await store(client, deps).get(v.storageKey);
  return { v, data };
}

export async function textLayerDerivative(
  client: HomiesClient,
  args: { versionId: string; spec: TextLayerSpec; preview: boolean; requestKey?: string },
  deps: EngineDeps = {},
) {
  const { v, data } = await loadVersion(client, args.versionId, deps);
  const plan = assertOk(await client.from("ArtworkPlan").select("exactText").eq("id", v.artworkPlanId).single());
  if (!sameExactText(args.spec.text, plan.exactText)) {
    throw new DomainError(`Nội dung chữ phải đúng nguyên văn: “${plan.exactText}”. Chỉ được đổi chỗ xuống dòng.`);
  }
  let out: Buffer;
  try {
    out = await renderTextLayer(data, { ...args.spec, text: args.spec.text.normalize("NFC") });
  } catch (e) {
    throw new DomainError(e instanceof Error ? e.message : "Không vẽ được lớp chữ.");
  }
  if (args.preview) return { previewUrl: await smallPreviewDataUrl(out) };
  return storeVersion(
    client,
    {
      versionId: args.requestKey ?? "",
      planId: v.artworkPlanId,
      candidateId: v.candidateId,
      parentVersionId: v.id,
      data: out,
      meta: { kind: "TEXT_LAYER", derivation: { type: "TEXT_LAYER", spec: { ...args.spec, text: args.spec.text.normalize("NFC") }, font: FONTS[args.spec.fontId as FontId], sourceVersionId: v.id } },
    },
    deps,
  );
}

export async function signatureDerivative(
  client: HomiesClient,
  args: { versionId: string; spec: SignatureSpec; preview: boolean; confirmNoExisting: boolean; requestKey?: string },
  deps: EngineDeps = {},
) {
  const { v, data } = await loadVersion(client, args.versionId, deps);
  let out: Buffer;
  try {
    out = await renderSignature(data, args.spec);
  } catch (e) {
    throw new DomainError(e instanceof Error ? e.message : "Không vẽ được chữ ký.");
  }
  if (args.preview) return { previewUrl: await smallPreviewDataUrl(out) };
  if (!args.confirmNoExisting) throw new DomainError("Hãy xác nhận ảnh chưa có chữ HOMIES (tránh chữ ký lặp).");
  return storeVersion(
    client,
    {
      versionId: args.requestKey ?? "",
      planId: v.artworkPlanId,
      candidateId: v.candidateId,
      parentVersionId: v.id,
      data: out,
      meta: { kind: "SIGNATURE", derivation: { type: "SIGNATURE", text: "HOMIES", spec: args.spec, sourceVersionId: v.id } },
    },
    deps,
  );
}

export async function cropPadDerivative(client: HomiesClient, args: { versionId: string; spec: CropPadSpec; preview: boolean; requestKey?: string }, deps: EngineDeps = {}) {
  const { v, data } = await loadVersion(client, args.versionId, deps);
  let out: Buffer;
  try {
    out = await cropOrPad(data, args.spec);
  } catch (e) {
    throw new DomainError(e instanceof Error ? e.message : "Không cắt/thêm viền được.");
  }
  if (args.preview) return { previewUrl: await smallPreviewDataUrl(out) };
  return storeVersion(
    client,
    {
      versionId: args.requestKey ?? "",
      planId: v.artworkPlanId,
      candidateId: v.candidateId,
      parentVersionId: v.id,
      data: out,
      meta: { kind: "CROP_PAD", derivation: { type: "CROP_PAD", spec: args.spec, sourceVersionId: v.id, sourceSize: `${v.width}x${v.height}` } },
    },
    deps,
  );
}

// ---------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------
export type CandidateAction = "FAVORITE" | "UNFAVORITE" | "SHORTLIST" | "UNSHORTLIST" | "REJECT" | "RESTORE" | "ARCHIVE" | "SELECT_VERSION" | "SELECT_FOR_REVIEW" | "UNSELECT_FOR_REVIEW";

export async function candidateAction(client: HomiesClient, args: { candidateId: string; action: CandidateAction; reason: string | null; versionId?: string | null; blind?: boolean }) {
  return assertOk(
    await client
      .rpc("artwork_candidate_action", {
        p_candidate_id: args.candidateId,
        p_action: args.action,
        p_reason: (args.reason ?? "") as string,
        p_version_id: (args.versionId ?? null) as string,
        p_blind: Boolean(args.blind),
      })
      .single(),
  );
}

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------
export type StudioWorkspace = Awaited<ReturnType<typeof getStudioWorkspace>>;

export async function getStudioWorkspace(client: HomiesClient, projectId: string) {
  const [confirmations, jobs, attempts, candidates, versions, checks, events, refinements, usage] = await Promise.all([
    client.from("ArtworkContextConfirmation").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
    client.from("ArtworkGenerationJob").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
    client.from("ArtworkGenerationAttempt").select("*").eq("projectId", projectId).order("createdAt").order("slot"),
    client.from("ArtworkCandidate").select("*").eq("projectId", projectId).order("createdAt"),
    client.from("ArtworkVersion").select("*").eq("projectId", projectId).order("createdAt"),
    client.from("ArtworkTechnicalCheck").select("*, version:ArtworkVersion!inner(projectId)").eq("version.projectId", projectId),
    client.from("ArtworkSelectionEvent").select("*, candidate:ArtworkCandidate!inner(projectId)").eq("candidate.projectId", projectId).order("createdAt", { ascending: false }),
    client.from("ArtworkRefinementRequest").select("*, candidate:ArtworkCandidate!inner(projectId)").eq("candidate.projectId", projectId).order("createdAt", { ascending: false }),
    client.from("AiUsageLog").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
  ]);
  return {
    confirmations: assertOk(confirmations),
    jobs: assertOk(jobs),
    attempts: assertOk(attempts),
    candidates: assertOk(candidates),
    versions: assertOk(versions),
    checks: assertOk(checks) as unknown as Tables<"ArtworkTechnicalCheck">[],
    events: assertOk(events) as unknown as Tables<"ArtworkSelectionEvent">[],
    refinements: assertOk(refinements) as unknown as Tables<"ArtworkRefinementRequest">[],
    usage: assertOk(usage),
  };
}

export async function signedVersionUrls(client: HomiesClient, keys: string[], deps: EngineDeps = {}) {
  return store(client, deps).signedUrls(keys, 60 * 30);
}

export async function signedOriginalDownload(client: HomiesClient, versionId: string) {
  const v = assertOk(await client.from("ArtworkVersion").select("storageKey, candidate:ArtworkCandidate!ArtworkVersion_candidateId_fkey(code), versionNumber").eq("id", versionId).single());
  const code = (v.candidate as unknown as { code: string }).code;
  const urls = await candidateStorage(client).signedUrls([v.storageKey], 300, { download: `${code}-v${v.versionNumber}.${v.storageKey.split(".").pop()}` });
  return urls[v.storageKey] ?? null;
}
