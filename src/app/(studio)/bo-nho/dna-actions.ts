"use server";

import { revalidatePath } from "next/cache";
import { hasRole, requireMember } from "@/lib/auth";
import { getMaxUploadBytes } from "@/lib/config";
import { InvalidAiOutputError } from "@/modules/creative/validate";
import {
  applyDna,
  estimateDna,
  getAnalysis,
  importManualDna,
  manualDnaPackage,
  runDnaAnalysis,
  runDnaCrossCheck,
  type AnalysisMode,
  type DnaSource,
} from "@/modules/dna/analyze";
import { toDnaView, type DnaView } from "@/modules/dna/view";
import { DomainError } from "@/modules/knowledge/errors";
import type { VisionProviderId } from "@/modules/quality/providers";

export type DnaActionResult<T> = { ok: true; data: T; message?: string } | { ok: false; message: string };

const PROVIDERS: VisionProviderId[] = ["OPENAI", "GEMINI", "MOCK"];

function fail(e: unknown): { ok: false; message: string } {
  if (e instanceof DomainError || e instanceof InvalidAiOutputError) return { ok: false, message: e.message };
  console.error("[dna] unexpected error", e instanceof Error ? e.message : e);
  return { ok: false, message: "Lỗi không mong muốn khi phân tích. Không có thay đổi nào được áp dụng." };
}

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};

function provider(fd: FormData, key = "provider"): VisionProviderId {
  const p = str(fd, key) as VisionProviderId;
  if (!PROVIDERS.includes(p)) throw new DomainError("Chọn nhà cung cấp AI hợp lệ.");
  return p;
}

async function source(fd: FormData): Promise<DnaSource> {
  const referenceId = str(fd, "referenceId");
  if (referenceId) return { referenceId };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw new DomainError("Hãy chọn ảnh artwork trước khi phân tích.", { file: "Chọn một tệp ảnh." });
  if (file.size > getMaxUploadBytes()) throw new DomainError(`Tệp quá lớn. Tối đa ${Math.round(getMaxUploadBytes() / 1048576)} MB.`);
  // Product region confirmed in the browser for an unsaved upload (validated again by the engine).
  const regionText = str(fd, "region");
  let region: unknown = null;
  if (regionText) {
    try {
      region = JSON.parse(regionText);
    } catch {
      throw new DomainError("Vùng sản phẩm không hợp lệ: hãy chọn lại vùng.");
    }
  }
  return { upload: Buffer.from(await file.arrayBuffer()), region: region as never };
}

/** Explicit analysis mode. A request without one keeps the historical behaviour (DEEP); the UI always sends it. */
function analysisMode(fd: FormData): AnalysisMode {
  const m = str(fd, "analysisMode");
  if (m && m !== "LEAN" && m !== "DEEP") throw new DomainError("Chế độ phân tích không hợp lệ.");
  return m === "LEAN" ? "LEAN" : "DEEP";
}

/**
 * Only analyses of a SAVED reference change server-rendered pages. Analyses of an unsaved upload (Thêm tham chiếu) must
 * not refresh the route: the unsaved form (selected file, typed values) has to stay exactly as it is.
 */
function revalidateFor(fd: FormData) {
  if (str(fd, "referenceId")) revalidatePath("/bo-nho", "layout");
}

async function writer() {
  const ctx = await requireMember();
  if (!hasRole(ctx, ["FOUNDER", "EDITOR"])) throw new DomainError("Tài khoản chỉ xem không chạy phân tích hoặc cập nhật tham chiếu.");
  return ctx;
}

export type DnaEstimateView = {
  mode: AnalysisMode;
  provider: string;
  model: string | null;
  isPaid: boolean;
  ready: boolean;
  note: string | null;
  costVnd: number | null;
  ceilingVnd: number | null;
  overCeiling: boolean;
  cachedAt: string | null;
  requestCount: number;
  remainingBudgetVnd: number;
  monthlyBudgetVnd: number;
  imageSource: string;
};

export async function dnaEstimateAction(fd: FormData): Promise<DnaActionResult<DnaEstimateView>> {
  try {
    const { supabase } = await writer();
    const e = await estimateDna(supabase, await source(fd), provider(fd), {}, analysisMode(fd));
    return {
      ok: true,
      data: {
        mode: e.mode,
        provider: e.provider,
        model: e.model,
        isPaid: e.isPaid,
        ready: e.ready,
        note: e.note,
        costVnd: e.costVnd,
        ceilingVnd: e.ceilingVnd,
        overCeiling: e.overCeiling,
        cachedAt: e.cached?.createdAt ?? null,
        requestCount: e.requestCount,
        remainingBudgetVnd: e.budget.remainingVnd,
        monthlyBudgetVnd: e.budget.monthlyBudgetVnd,
        imageSource: e.imageSource,
      },
    };
  } catch (e) {
    return fail(e);
  }
}

/** AI_STANDARD (one provider) or AI_CROSS_CHECK (second provider explicitly chosen). One request per click. */
export async function dnaRunAction(fd: FormData): Promise<DnaActionResult<DnaView[]>> {
  try {
    const { supabase } = await writer();
    const src = await source(fd);
    const requestKey = str(fd, "requestKey");
    if (requestKey.length < 8) throw new DomainError("Thiếu mã yêu cầu.");
    const confirmPaid = fd.get("confirmPaid") === "on";
    const force = fd.get("force") === "on";
    const second = str(fd, "secondProvider");
    const mode = analysisMode(fd);
    if (second && mode === "LEAN") throw new DomainError("Chế độ LEAN không kiểm tra chéo (một yêu cầu AI). Hãy dùng DEEP nếu cần ý kiến thứ hai.");
    if (second) {
      const r = await runDnaCrossCheck(supabase, { source: src, providers: [provider(fd), provider(fd, "secondProvider")], requestKey, confirmPaid, force });
      revalidateFor(fd);
      return { ok: true, data: r.results.map((x) => toDnaView(x.analysis, x.cached)) };
    }
    const r = await runDnaAnalysis(supabase, { source: src, providerId: provider(fd), requestKey, confirmPaid, force, analysisMode: mode });
    revalidateFor(fd);
    return { ok: true, data: [toDnaView(r.analysis, r.cached)], message: r.cached ? "Dùng lại kết quả đã có cho cùng ảnh và cùng cấu hình (không tính phí lại)." : undefined };
  } catch (e) {
    return fail(e);
  }
}

export async function dnaManualPackageAction(fd: FormData): Promise<DnaActionResult<{ prompt: string; sha256: string }>> {
  try {
    const { supabase } = await writer();
    const p = await manualDnaPackage(supabase, await source(fd), {}, analysisMode(fd));
    return { ok: true, data: { prompt: p.prompt, sha256: p.technical.sha256 } };
  } catch (e) {
    return fail(e);
  }
}

export async function dnaImportAction(fd: FormData): Promise<DnaActionResult<DnaView[]>> {
  try {
    const { supabase } = await writer();
    const row = await importManualDna(supabase, {
      source: await source(fd),
      rawJson: str(fd, "rawJson"),
      model: str(fd, "model") || null,
      externalSource: str(fd, "externalSource") || "Không ghi",
      attestImageAttached: fd.get("attest") === "on",
      expectedSha256: str(fd, "expectedSha256") || null,
      analysisMode: analysisMode(fd),
    });
    revalidateFor(fd);
    return { ok: true, data: [toDnaView(row, false)] };
  } catch (e) {
    return fail(e);
  }
}

/** Field-by-field confirmation for an existing reference. Values are what the user confirmed (possibly edited). */
export async function dnaApplyAction(args: { referenceId: string; analysisId: string; fields: string[]; values: Record<string, unknown>; confirmed: boolean }): Promise<DnaActionResult<null>> {
  try {
    const { supabase } = await writer();
    if (!args.confirmed) throw new DomainError("Hãy tích xác nhận trước khi cập nhật tham chiếu.");
    const a = await getAnalysis(supabase, args.analysisId);
    if (!a || (a.referenceArtworkId && a.referenceArtworkId !== args.referenceId)) throw new DomainError("Không tìm thấy kết quả phân tích của tham chiếu này.");
    await applyDna(supabase, args);
    revalidatePath("/", "layout");
    return { ok: true, data: null, message: `Đã cập nhật ${args.fields.length} trường đã chọn. Phân loại, mã Golden và đánh giá không thay đổi.` };
  } catch (e) {
    return fail(e);
  }
}

/** Batch: the browser calls this once per selected reference, sequentially; cancelling stops the remaining calls. */
export async function dnaBatchItemAction(args: {
  referenceId: string;
  provider: string;
  requestKey: string;
  confirmPaid: boolean;
  analysisMode?: AnalysisMode;
  batchKey?: string;
  approvedBatchVnd?: number;
}): Promise<DnaActionResult<{ cached: boolean; analysisId: string; status: string; total: number | null; coverage: number | null; rank: string | null; costVnd: number | null }>> {
  try {
    const { supabase } = await writer();
    if (!PROVIDERS.includes(args.provider as VisionProviderId)) throw new DomainError("Chọn nhà cung cấp AI hợp lệ.");
    if (args.analysisMode && args.analysisMode !== "LEAN" && args.analysisMode !== "DEEP") throw new DomainError("Chế độ phân tích không hợp lệ.");
    if (args.batchKey && !args.requestKey.startsWith(`${args.batchKey}#`)) throw new DomainError("Mã yêu cầu không thuộc lô đã duyệt.");
    const r = await runDnaAnalysis(supabase, {
      source: { referenceId: args.referenceId },
      providerId: args.provider as VisionProviderId,
      requestKey: args.requestKey,
      confirmPaid: args.confirmPaid,
      analysisMode: args.analysisMode ?? "DEEP",
      batch: args.batchKey ? { key: args.batchKey, approvedVnd: Number(args.approvedBatchVnd) || 0 } : null,
    });
    // No route revalidation: the batch keeps its own progress list (results are visible on the reference pages).
    let costVnd: number | null = null;
    if (!r.cached && r.analysis.usageLogId) {
      const { data: u } = await supabase.from("AiUsageLog").select("actualCostVnd, estimatedCostVnd").eq("id", r.analysis.usageLogId).maybeSingle();
      costVnd = u ? Number(u.actualCostVnd ?? u.estimatedCostVnd) : null;
    }
    return { ok: true, data: { cached: r.cached, analysisId: r.analysis.id, status: r.analysis.status, total: r.analysis.smartTotal, coverage: r.analysis.smartCoverage, rank: r.analysis.smartRank, costVnd } };
  } catch (e) {
    return fail(e);
  }
}
