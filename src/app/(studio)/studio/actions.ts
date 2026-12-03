"use server";

import { advance } from "@/lib/advance";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import {
  cancelJob,
  confirmArtworkContext,
  createGenerationJob,
  createRefinementJob,
  reconcileAttempt,
  recoverAttempt,
  retryFailedAttempts,
  runGenerationStep,
  type GenerationMode,
  type ProviderCounts,
  type StepResult,
} from "@/modules/artwork/engine";
import type { ImageProviderId } from "@/modules/artwork/providers/types";
import { FONTS, type FontId, type SignatureSpec, type TextLayerSpec } from "@/modules/artwork/typography";
import {
  candidateAction,
  cropPadDerivative,
  importManualImage,
  importManualRevision,
  signatureDerivative,
  textLayerDerivative,
  type CandidateAction,
} from "@/modules/artwork/versions";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";

const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
const n = (fd: FormData, k: string, d: number) => {
  const v = Number(s(fd, k));
  return Number.isFinite(v) && s(fd, k) !== "" ? v : d;
};

function toState(e: unknown): ActionState {
  if (e instanceof DomainError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
  throw e;
}

const studioPath = (projectId: string) => `/studio/${projectId}`;

/** Deterministic UUID-shaped key per uploaded file (re-submitting the same form re-uses the same keys). */
function derivedKey(base: string, i: number) {
  const h = createHash("sha256").update(`${base}#${i}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// ---------------------------------------------------------------------------
export async function confirmContextAction(projectId: string, planId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await confirmArtworkContext(supabase, {
      projectId,
      planId,
      typographyMode: s(fd, "typographyMode") === "TEXT_LAYER" ? "TEXT_LAYER" : "AI_TEXT",
      referenceIds: fd.getAll("referenceIds").map(String),
      referenceVersionIds: fd.getAll("referenceVersionIds").map(String),
      notes: s(fd, "notes") || null,
      confirmed: { exactText: fd.has("cExactText"), format: fd.has("cFormat"), brief: fd.has("cBrief"), references: fd.has("cReferences") },
    });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(studioPath(projectId));
  redirect(`${studioPath(projectId)}?tp=${planId}&buoc=3`);
}

export async function createJobAction(projectId: string, planId: string, confirmationId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const mode = (s(fd, "mode") === "PREMIUM" ? "PREMIUM" : "SINGLE") as GenerationMode;
  const counts: ProviderCounts = {};
  for (const id of ["OPENAI", "GEMINI", "MOCK"] as ImageProviderId[]) {
    const v = n(fd, `count_${id}`, 0);
    if (v > 0) counts[id] = v;
  }
  let jobId: string;
  try {
    const job = await createGenerationJob(supabase, {
      confirmationId,
      mode,
      counts,
      requestKey: s(fd, "requestKey"),
      confirmPaid: fd.has("confirmPaid"),
      acknowledgeRatio: fd.has("acknowledgeRatio"),
    });
    jobId = job.id;
  } catch (e) {
    return toState(e);
  }
  revalidatePath(studioPath(projectId));
  redirect(`${studioPath(projectId)}?tp=${planId}&buoc=4&job=${jobId}&chay=1`);
}

/** One bounded step (≤ concurrency limit provider calls). The browser calls it again until done or stopped. */
export async function runStepAction(projectId: string, jobId: string): Promise<StepResult | { error: string }> {
  const { supabase } = await requireMember();
  try {
    const r = await runGenerationStep(supabase, jobId);
    revalidatePath(studioPath(projectId));
    return r;
  } catch (e) {
    if (e instanceof DomainError) return { error: e.message };
    throw e;
  }
}

export async function cancelJobAction(projectId: string, jobId: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const n2 = await cancelJob(supabase, jobId);
    revalidatePath(studioPath(projectId));
    return { ok: true, message: `Đã dừng. ${n2} phương án chưa gửi đã được hủy; kết quả đã có được giữ nguyên.` };
  } catch (e) {
    return toState(e);
  }
}

export async function retryFailedAction(projectId: string, jobId: string, planId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const count = await retryFailedAttempts(supabase, jobId, fd.has("confirmPaid"));
    if (!count) return { ok: false, message: "Không có lượt lỗi nào cần thử lại (lượt có kết quả chưa rõ cần đối soát trước)." };
  } catch (e) {
    return toState(e);
  }
  revalidatePath(studioPath(projectId));
  redirect(`${studioPath(projectId)}?tp=${planId}&buoc=4&job=${jobId}&chay=1`);
}

export async function reconcileAction(projectId: string, attemptId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    const cost = s(fd, "actualCostVnd");
    await reconcileAttempt(supabase, { attemptId, charged: s(fd, "charged") !== "no", actualCostVnd: cost ? Number(cost) : null, note: s(fd, "note") });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(studioPath(projectId));
  return { ok: true, message: "Đã ghi nhận đối soát." };
}

export async function recoverAction(projectId: string, attemptId: string): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await recoverAttempt(supabase, attemptId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(studioPath(projectId));
  return { ok: true, message: "Đã khôi phục và lưu ảnh (không gọi API lần nữa)." };
}

// ---------------------------------------------------------------------------
export async function importManualAction(projectId: string, planId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { ok: false, message: "Hãy chọn ít nhất một ảnh.", fieldErrors: { files: "Bắt buộc." } };
  if (files.length > 6) return { ok: false, message: "Tối đa 6 ảnh mỗi lần." };
  const base = s(fd, "requestKey");
  const done: string[] = [];
  try {
    for (const [i, f] of files.entries()) {
      const r = await importManualImage(supabase, {
        planId,
        requestKey: derivedKey(base, i),
        data: Buffer.from(await f.arrayBuffer()),
        externalSource: s(fd, "externalSource") || "Khác",
        model: s(fd, "model") || null,
        notes: s(fd, "notes") || null,
      });
      done.push(`${f.name}: ${r.report.status === "PASSED" ? "đạt kiểm tra cơ bản" : r.report.status === "WARNING" ? "có cảnh báo" : "không đạt kiểm tra"}`);
    }
  } catch (e) {
    revalidatePath(studioPath(projectId));
    const st = toState(e);
    return { ...st, message: `${done.length ? `Đã lưu ${done.length} ảnh. ` : ""}${st.message}` };
  }
  revalidatePath(studioPath(projectId));
  // Auto advance (V1.1): saved images → step 5 (comparison). Nothing is selected or approved automatically.
  return advance(fd, { ok: true, message: `Đã lưu ${done.length} phương án (chi phí API 0 VND). ${done.join("; ")}`, next: `${studioPath(projectId)}?tp=${planId}&buoc=5` });
}

export async function refineAction(projectId: string, planId: string, versionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  let jobId: string;
  try {
    const { job } = await createRefinementJob(supabase, {
      versionId,
      instructions: s(fd, "instructions"),
      provider: (s(fd, "provider") || "MOCK") as ImageProviderId,
      requestKey: s(fd, "requestKey"),
      confirmPaid: fd.has("confirmPaid"),
      acknowledgeRatio: fd.has("acknowledgeRatio"),
    });
    jobId = job.id;
  } catch (e) {
    return toState(e);
  }
  revalidatePath(studioPath(projectId));
  redirect(`${studioPath(projectId)}?tp=${planId}&buoc=4&job=${jobId}&chay=1`);
}

export async function manualRevisionAction(projectId: string, versionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { ok: false, message: "Hãy chọn ảnh đã chỉnh sửa.", fieldErrors: { file: "Bắt buộc." } };
  try {
    await importManualRevision(supabase, {
      versionId,
      requestKey: s(fd, "requestKey"),
      data: Buffer.from(await f.arrayBuffer()),
      instructions: s(fd, "instructions"),
      externalSource: s(fd, "externalSource") || "Khác",
      model: s(fd, "model") || null,
      notes: s(fd, "notes") || null,
    });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(studioPath(projectId));
  return { ok: true, message: "Đã lưu phiên bản chỉnh sửa mới. Các phiên bản cũ được giữ nguyên." };
}

// ---------------------------------------------------------------------------
export type DerivativeResult = { ok: boolean; message?: string; previewUrl?: string };

function readTextSpec(fd: FormData): TextLayerSpec {
  const font = s(fd, "fontId") as FontId;
  return {
    text: s(fd, "text"),
    fontId: font in FONTS ? font : "be-vietnam-pro-extrabold",
    sizePct: n(fd, "sizePct", 9),
    color: s(fd, "color") || "#FFFFFF",
    align: (["left", "centre", "right"].includes(s(fd, "align")) ? s(fd, "align") : "centre") as TextLayerSpec["align"],
    xPct: n(fd, "xPct", 50),
    yPct: n(fd, "yPct", 30),
    lineSpacingPct: n(fd, "lineSpacingPct", 0),
    maxWidthPct: n(fd, "maxWidthPct", 70),
    outlineColor: fd.has("outline") ? s(fd, "outlineColor") || "#000000" : null,
    outlinePx: fd.has("outline") ? n(fd, "outlinePx", 3) : 0,
  };
}

function readSignatureSpec(fd: FormData): SignatureSpec {
  const font = s(fd, "fontId") as FontId;
  return {
    fontId: font in FONTS ? font : "be-vietnam-pro-bold",
    heightPct: n(fd, "heightPct", 3.2),
    color: s(fd, "color") || "#FFFFFF",
    marginPct: n(fd, "marginPct", 3),
    position: s(fd, "position") === "bottom-left" ? "bottom-left" : "bottom-right",
  };
}

export async function derivativeAction(projectId: string, kind: "TEXT_LAYER" | "SIGNATURE" | "CROP_PAD", versionId: string, fd: FormData): Promise<DerivativeResult> {
  const { supabase } = await requireMember();
  const preview = s(fd, "intent") !== "save";
  const requestKey = s(fd, "requestKey");
  try {
    const r =
      kind === "TEXT_LAYER"
        ? await textLayerDerivative(supabase, { versionId, spec: readTextSpec(fd), preview, requestKey })
        : kind === "SIGNATURE"
          ? await signatureDerivative(supabase, { versionId, spec: readSignatureSpec(fd), preview, confirmNoExisting: fd.has("confirmNoExisting"), requestKey })
          : await cropPadDerivative(supabase, {
              versionId,
              preview,
              requestKey,
              spec: {
                mode: s(fd, "mode") === "PAD" ? "PAD" : "CROP",
                targetRatio: s(fd, "targetRatio") || "3:2",
                gravity: (["center", "north", "south", "east", "west"].includes(s(fd, "gravity")) ? s(fd, "gravity") : "center") as "center",
                background: s(fd, "background") || "#FFFFFF",
              },
            });
    if ("previewUrl" in r) return { ok: true, previewUrl: r.previewUrl, message: "Xem trước (chưa lưu)." };
    revalidatePath(studioPath(projectId));
    return { ok: true, message: `Đã lưu phiên bản mới v${r.version.versionNumber}. Bản gốc được giữ nguyên.${r.storageWarning ? ` ${r.storageWarning}` : ""}` };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function candidateActionAction(projectId: string, candidateId: string, action: CandidateAction, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await candidateAction(supabase, { candidateId, action, reason: s(fd, "reason") || null, versionId: s(fd, "versionId") || null, blind: s(fd, "blind") === "1" });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(studioPath(projectId));
  return { ok: true, message: "Đã ghi nhận." };
}
