"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { COLLECTION_CHECKS, type HumanCheckKey } from "@/modules/quality/constants";
import { importManualEvaluation, runAdjudication, runAiEvaluation, runCrossCheck } from "@/modules/quality/evaluate";
import { advanceQualityLoop, cancelQualityLoop, startQualityLoop, type LoopStep } from "@/modules/quality/loop";
import type { VisionProviderId } from "@/modules/quality/providers";
import { approveCollection, approveVersion, promoteToGolden, revokeApproval, saveFounderEvaluation, saveHumanCheck, savePairwisePreference } from "@/modules/quality/review";
import { getQualitySettings } from "@/modules/quality/settings";
import { runTechnicalQc } from "@/modules/quality/technical-qc";
import type { ImageProviderId } from "@/modules/artwork/providers/types";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";

const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const intOrNaN = (fd: FormData, k: string) => (s(fd, k) === "" ? Number.NaN : Number(s(fd, k)));
const vision = (v: string): VisionProviderId => (v === "OPENAI" || v === "GEMINI" ? v : "MOCK");

async function run(projectId: string, fn: (client: Awaited<ReturnType<typeof requireMember>>["supabase"]) => Promise<string>): Promise<ActionState> {
  const { supabase } = await requireMember();
  let message: string;
  try {
    message = await fn(supabase);
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
    throw e;
  }
  revalidatePath(`/studio/${projectId}`);
  return { ok: true, message };
}

export async function technicalQcAction(projectId: string, versionId: string): Promise<ActionState> {
  return run(projectId, async (c) => {
    const r = await runTechnicalQc(c, versionId);
    return `Đã kiểm tra kỹ thuật: ${r.status}.`;
  });
}

export async function aiEvaluationAction(projectId: string, versionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    const mode = s(fd, "mode");
    if (mode === "PREMIUM") {
      const r = await runCrossCheck(c, { versionId, providers: ["OPENAI", "GEMINI"], requestKey: s(fd, "requestKey"), confirmPaid: fd.has("confirmPaid") });
      return `Đã có ${r.evaluations.length} đánh giá độc lập.`;
    }
    const e = await runAiEvaluation(c, { versionId, providerId: vision(s(fd, "provider")), requestKey: s(fd, "requestKey"), confirmPaid: fd.has("confirmPaid") });
    return `Đã đánh giá (${e.provider}).`;
  });
}

export async function adjudicationAction(projectId: string, versionId: string, crossCheckKey: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    await runAdjudication(c, { versionId, crossCheckKey, providerId: vision(s(fd, "provider")), requestKey: s(fd, "requestKey"), confirmPaid: fd.has("confirmPaid") });
    return "Đã có đánh giá phân xử (không độc lập).";
  });
}

export async function manualEvaluationAction(projectId: string, versionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    await importManualEvaluation(c, { versionId, rawJson: s(fd, "json"), model: s(fd, "model") || null, externalSource: s(fd, "externalSource") || "Khác", attestCandidateAttached: fd.has("attest") });
    return "Đã lưu đánh giá thủ công.";
  });
}

export async function humanCheckAction(projectId: string, versionId: string, checkKey: HumanCheckKey, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    await saveHumanCheck(c, { versionId, checkKey, status: s(fd, "status") === "FAIL" ? "FAIL" : "PASS", note: s(fd, "note") || null, observedText: s(fd, "observedText") || null });
    return "Đã ghi nhận kiểm tra bằng mắt.";
  });
}

export async function founderEvaluationAction(projectId: string, versionId: string, aiScoresVisible: boolean, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    const custom = s(fd, "customSignals").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    await saveFounderEvaluation(c, {
      versionId,
      aestheticScore: intOrNaN(fd, "aestheticScore"),
      commercialScore: intOrNaN(fd, "commercialScore"),
      confidence: s(fd, "confidence") as never,
      firstImpression: s(fd, "firstImpression") || null,
      positiveSignals: [...fd.getAll("positiveSignals").map(String), ...custom],
      negativeSignals: s(fd, "negativeSignals").split(/[,\n]/).map((x) => x.trim()).filter(Boolean),
      commercialRationale: s(fd, "commercialRationale") || null,
      recommendations: s(fd, "recommendations") || null,
      decision: s(fd, "decision") as never,
      comments: s(fd, "comments") || null,
      aiScoresVisible,
    });
    return "Đã lưu đánh giá của nhà sáng lập.";
  });
}

export async function pairwiseAction(projectId: string, versionAId: string, versionBId: string, blind: boolean, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    const p = s(fd, "preference");
    await savePairwisePreference(c, { versionAId, versionBId, preference: (["A", "B", "BOTH", "NEITHER"].includes(p) ? p : "") as never, reason: s(fd, "reason"), blind });
    return "Đã ghi nhận lựa chọn.";
  });
}

export async function approveAction(projectId: string, versionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    await approveVersion(c, { versionId, requestKey: s(fd, "requestKey"), notes: s(fd, "notes") || null, overrideReason: s(fd, "overrideReason") || null, confirmed: fd.has("confirm") });
    return "Đã phê duyệt Master Artwork cho đúng phiên bản này. Kiểm tra in thực tế: PENDING.";
  });
}

export async function revokeAction(projectId: string, approvalId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    await revokeApproval(c, { approvalId, reason: s(fd, "reason") });
    return "Đã thu hồi phê duyệt (lưu lịch sử).";
  });
}

export async function collectionAction(projectId: string, briefId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    const checks = Object.fromEntries(COLLECTION_CHECKS.map((k) => [k.key, fd.has(`c_${k.key}`) ? ("PASS" as const) : ("FAIL" as const)]));
    await approveCollection(c, { briefId, requestKey: s(fd, "requestKey"), checks, notes: s(fd, "notes") || null });
    return "Đã phê duyệt bộ sưu tập.";
  });
}

export async function goldenAction(projectId: string, versionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    const settings = await getQualitySettings(c);
    const g = await promoteToGolden(c, { versionId, title: s(fd, "title"), style: s(fd, "style") || null, reason: s(fd, "reason"), confirmed: fd.has("confirm"), suggestion: settings.goldenSuggestion });
    return `Đã nâng lên Golden Reference (${g.productLineCode}).`;
  });
}

export async function startLoopAction(projectId: string, versionId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(projectId, async (c) => {
    await startQualityLoop(c, {
      versionId,
      imageProvider: (["OPENAI", "GEMINI", "MOCK"].includes(s(fd, "imageProvider")) ? s(fd, "imageProvider") : "MOCK") as ImageProviderId,
      visionProvider: vision(s(fd, "visionProvider")),
      maxCycles: Number(s(fd, "maxCycles")) || 1,
      costCeilingVnd: Number(s(fd, "costCeilingVnd").replace(/[.\s]/g, "")) || 0,
      requestKey: s(fd, "requestKey"),
      optIn: fd.has("optIn"),
    });
    return "Đã bắt đầu vòng lặp có giới hạn. Giữ trang mở.";
  });
}

export async function advanceLoopAction(projectId: string, runId: string): Promise<LoopStep | { error: string }> {
  const { supabase } = await requireMember();
  try {
    const r = await advanceQualityLoop(supabase, runId);
    revalidatePath(`/studio/${projectId}`);
    return r;
  } catch (e) {
    if (e instanceof DomainError) return { error: e.message };
    throw e;
  }
}

export async function cancelLoopAction(projectId: string, runId: string): Promise<ActionState> {
  return run(projectId, async (c) => {
    await cancelQualityLoop(c, runId);
    return "Đã dừng vòng lặp (giữ mọi phiên bản đã tạo).";
  });
}
