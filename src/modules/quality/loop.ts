/**
 * Smart Quality Loop — optional bounded automatic refinement (DISABLED by default).
 * Each call advances ONE step (browser-driven, nothing runs in the background):
 *   start cycle: pick the most severe IMAGE_EDIT recommendation → cost check against the run ceiling →
 *                Phase 03 refinement job (new immutable version)
 *   finish cycle: generation step → technical QC on the NEW image → AI evaluation of the NEW image →
 *                 compare with the base evaluation (same provider) → continue / stop.
 * Stops on: max cycles (≤ 2), insufficient improvement, repeated or new technical failure, ambiguous provider outcome,
 * cost ceiling, budget refusal, user cancel. It never approves and never adjusts scores.
 */
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { cancelJob, createRefinementJob, estimateGeneration, runGenerationStep } from "@/modules/artwork/engine";
import type { ImageProviderId } from "@/modules/artwork/providers/types";
import { buildRecommendations, resultOf } from "./analysis";
import { estimateEvaluation, runAiEvaluation, type EvalDeps } from "./evaluate";
import type { VisionProviderId } from "./providers";
import { getQualitySettings } from "./settings";
import { runTechnicalQc, type QcItem } from "./technical-qc";

export type LoopCycle = {
  n: number;
  baseVersionId: string;
  baseEvaluationId: string;
  instruction: string;
  jobId: string;
  estimatedCostVnd: number;
  state: "GENERATING" | "DONE";
  newVersionId?: string;
  newEvaluationId?: string;
  qcStatus?: string;
  improvement?: number;
  evaluationCostVnd?: number;
};
type Run = Tables<"QualityLoopRun">;
const cyclesOf = (r: Run) => (r.cycles as unknown as LoopCycle[]) ?? [];
const avg = (e: Tables<"ArtworkAiEvaluation">) => ((e.aestheticScore ?? 0) + (e.commercialScore ?? 0)) / 2;

async function update(client: HomiesClient, run: Run, patch: { cycles?: LoopCycle[]; status?: Run["status"]; stopReason?: string | null }) {
  const { data, error } = await client
    .from("QualityLoopRun")
    .update({ ...(patch.cycles ? { cycles: patch.cycles as never } : {}), ...(patch.status ? { status: patch.status } : {}), ...(patch.stopReason !== undefined ? { stopReason: patch.stopReason } : {}) })
    .eq("id", run.id)
    .eq("status", "RUNNING")
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}
const stop = (client: HomiesClient, run: Run, reason: string, cycles?: LoopCycle[]) => update(client, run, { status: "STOPPED", stopReason: reason, cycles });
const complete = (client: HomiesClient, run: Run, reason: string, cycles?: LoopCycle[]) => update(client, run, { status: "COMPLETED", stopReason: reason, cycles });

async function latestEvaluation(client: HomiesClient, versionId: string, provider: string) {
  const { data } = await client.from("ArtworkAiEvaluation").select("*").eq("versionId", versionId).eq("provider", provider as never).eq("status", "COMPLETED").order("createdAt", { ascending: false }).limit(1).maybeSingle();
  return data;
}

export async function startQualityLoop(
  client: HomiesClient,
  args: { versionId: string; imageProvider: ImageProviderId; visionProvider: VisionProviderId; maxCycles: number; costCeilingVnd: number; requestKey: string; optIn: boolean },
) {
  const settings = await getQualitySettings(client);
  if (!settings.autoRefinementEnabled) throw new DomainError("Chế độ tự động đang TẮT trong Cài đặt → Kiểm duyệt.");
  if (!args.optIn) throw new DomainError("Hãy tích xác nhận cho phép tự động chỉnh sửa có giới hạn (có thể tính phí).");
  const maxCycles = Math.min(args.maxCycles, settings.maxRefinementCycles, 2);
  const ceiling = Math.min(args.costCeilingVnd, settings.autoLoopCostCeilingVnd ?? 0);
  if (maxCycles < 1) throw new DomainError("Số vòng tối đa phải từ 1 đến 2.");
  const v = assertOk(await client.from("ArtworkVersion").select("id, candidateId, projectId").eq("id", args.versionId).single());
  const base = await latestEvaluation(client, v.id, args.visionProvider);
  if (!base) throw new DomainError("Hãy chạy “AI đánh giá” cho phiên bản này (cùng nhà cung cấp) trước: vòng lặp cần điểm gốc để so sánh.");
  const { data, error } = await client
    .from("QualityLoopRun")
    .insert({
      candidateId: v.candidateId,
      projectId: v.projectId,
      startVersionId: v.id,
      imageProvider: args.imageProvider,
      visionProvider: args.visionProvider,
      maxCycles,
      costCeilingVnd: ceiling,
      minImprovement: settings.minImprovementPoints,
      requestKey: args.requestKey,
    })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

export async function cancelQualityLoop(client: HomiesClient, runId: string) {
  const run = assertOk(await client.from("QualityLoopRun").select("*").eq("id", runId).single());
  if (run.status !== "RUNNING") return run;
  const last = cyclesOf(run).at(-1);
  if (last?.state === "GENERATING") await cancelJob(client, last.jobId).catch(() => undefined);
  return update(client, run, { status: "CANCELLED", stopReason: "Người dùng dừng vòng lặp." });
}

export type LoopStep = { status: Run["status"]; message: string; cycles: number };

export async function advanceQualityLoop(client: HomiesClient, runId: string, deps: EvalDeps = {}): Promise<LoopStep> {
  let run = assertOk(await client.from("QualityLoopRun").select("*").eq("id", runId).single());
  if (run.status !== "RUNNING") return { status: run.status, message: run.stopReason ?? "Đã kết thúc.", cycles: cyclesOf(run).length };
  const cycles = cyclesOf(run);
  const last = cycles.at(-1);
  const spent = cycles.reduce((s, c) => s + c.estimatedCostVnd + (c.evaluationCostVnd ?? 0), 0);

  // ---- finish the running cycle ---------------------------------------------------------------
  if (last?.state === "GENERATING") {
    await runGenerationStep(client, last.jobId, deps);
    const job = assertOk(await client.from("ArtworkGenerationJob").select("status").eq("id", last.jobId).single());
    if (job.status === "PENDING" || job.status === "RUNNING") return { status: "RUNNING", message: `Vòng ${last.n}: đang tạo phiên bản mới…`, cycles: cycles.length };
    const attempt = assertOk(await client.from("ArtworkGenerationAttempt").select("status, resultVersionId").eq("jobId", last.jobId).limit(1).single());
    if (job.status !== "SUCCEEDED" || !attempt.resultVersionId) {
      run = await stop(client, run, `Vòng ${last.n}: nhà cung cấp ảnh lỗi hoặc kết quả chưa rõ (${job.status}). Dừng, không tự gửi lại.`);
      return { status: run.status, message: run.stopReason!, cycles: cycles.length };
    }
    const newVersionId = attempt.resultVersionId;
    const qc = await runTechnicalQc(client, newVersionId, deps);
    const done: LoopCycle = { ...last, state: "DONE", newVersionId, qcStatus: qc.status };
    if (qc.status === "FAIL") {
      run = await stop(client, run, `Vòng ${last.n}: phiên bản mới không đạt kiểm tra kỹ thuật. Dừng.`, [...cycles.slice(0, -1), done]);
      return { status: run.status, message: run.stopReason!, cycles: cycles.length };
    }
    const est = await estimateEvaluation(client, newVersionId, run.visionProvider as VisionProviderId, deps);
    if ((est.costVnd ?? 0) + spent > run.costCeilingVnd) {
      run = await stop(client, run, `Vòng ${last.n}: đánh giá phiên bản mới sẽ vượt trần chi phí ${run.costCeilingVnd.toLocaleString("vi-VN")} VND. Dừng (hãy đánh giá thủ công).`, [...cycles.slice(0, -1), done]);
      return { status: run.status, message: run.stopReason!, cycles: cycles.length };
    }
    let evaluation;
    try {
      evaluation = await runAiEvaluation(client, { versionId: newVersionId, providerId: run.visionProvider as VisionProviderId, requestKey: `${run.requestKey}-eval-${last.n}`, confirmPaid: true }, deps);
    } catch (e) {
      run = await stop(client, run, `Vòng ${last.n}: không đánh giá được phiên bản mới (${e instanceof Error ? e.message : "lỗi"}). Dừng.`, [...cycles.slice(0, -1), done]);
      return { status: run.status, message: run.stopReason!, cycles: cycles.length };
    }
    const base = assertOk(await client.from("ArtworkAiEvaluation").select("*").eq("id", last.baseEvaluationId).single());
    const improvement = Math.round((avg(evaluation) - avg(base)) * 10) / 10;
    const evalCost = evaluation.usageLogId ? (assertOk(await client.from("AiUsageLog").select("actualCostVnd, estimatedCostVnd").eq("id", evaluation.usageLogId).single()).actualCostVnd ?? est.costVnd ?? 0) : 0;
    const finished = [...cycles.slice(0, -1), { ...done, newEvaluationId: evaluation.id, improvement, evaluationCostVnd: evalCost }];
    if (improvement < run.minImprovement) {
      run = await stop(client, run, `Vòng ${last.n}: cải thiện ${improvement} điểm < ${run.minImprovement}. Dừng; hãy so sánh trước/sau và tự chọn phiên bản.`, finished);
    } else if (finished.length >= run.maxCycles) {
      run = await complete(client, run, `Đã chạy đủ ${run.maxCycles} vòng. Không tự phê duyệt: hãy so sánh trước/sau.`, finished);
    } else {
      run = await update(client, run, { cycles: finished });
    }
    return { status: run.status, message: `Vòng ${last.n}: điểm trung bình thay đổi ${improvement >= 0 ? "+" : ""}${improvement}.`, cycles: finished.length };
  }

  // ---- start a new cycle ---------------------------------------------------------------------
  if (cycles.length >= run.maxCycles) {
    run = await complete(client, run, `Đã chạy đủ ${run.maxCycles} vòng.`);
    return { status: run.status, message: run.stopReason!, cycles: cycles.length };
  }
  const baseVersionId = last?.newVersionId ?? run.startVersionId;
  const baseEval = last?.newEvaluationId
    ? assertOk(await client.from("ArtworkAiEvaluation").select("*").eq("id", last.newEvaluationId).single())
    : await latestEvaluation(client, baseVersionId, run.visionProvider);
  if (!baseEval) {
    run = await stop(client, run, "Không có đánh giá gốc để so sánh. Dừng.");
    return { status: run.status, message: run.stopReason!, cycles: cycles.length };
  }
  const report = assertOk(await client.from("ArtworkQcReport").select("*").eq("versionId", baseVersionId).order("createdAt", { ascending: false }).limit(1).maybeSingle());
  const recs = buildRecommendations({ qcItems: (report?.checks as unknown as QcItem[]) ?? [], evaluations: [baseEval], textMethod: report?.textMethod === "TEXT_LAYER" ? "TEXT_LAYER" : "AI_TEXT", humanTextFailed: false });
  const rec = recs.find((r) => r.method === "IMAGE_EDIT");
  if (!rec) {
    run = await complete(client, run, recs.length ? "Đề xuất còn lại cần sửa chữ / chữ ký / khung hoặc chỉnh tay (không tự động)." : "Không còn đề xuất chỉnh sửa bằng AI.");
    return { status: run.status, message: run.stopReason!, cycles: cycles.length };
  }
  const instruction = `${rec.correction}${rec.keepUnchanged.length ? ` Giữ nguyên: ${rec.keepUnchanged.join(", ")}.` : ""}`;
  const v = assertOk(await client.from("ArtworkVersion").select("artworkPlanId").eq("id", baseVersionId).single());
  const conf = assertOk(await client.from("ArtworkContextConfirmation").select("id").eq("artworkPlanId", v.artworkPlanId).order("createdAt", { ascending: false }).limit(1).single());
  const est = await estimateGeneration(client, { confirmationId: conf.id, mode: "SINGLE", counts: { [run.imageProvider]: 1 }, operation: "EDIT" }, deps);
  const editCost = est.lines[0]?.perImageVnd ?? 0;
  const evalEst = (await estimateEvaluation(client, baseVersionId, run.visionProvider as VisionProviderId, deps)).costVnd ?? 0;
  if (spent + editCost + evalEst > run.costCeilingVnd) {
    run = await stop(client, run, `Vòng ${cycles.length + 1} cần ~${(editCost + evalEst).toLocaleString("vi-VN")} VND, vượt trần ${run.costCeilingVnd.toLocaleString("vi-VN")} VND của vòng lặp. Dừng.`);
    return { status: run.status, message: run.stopReason!, cycles: cycles.length };
  }
  let job;
  try {
    ({ job } = await createRefinementJob(client, { versionId: baseVersionId, instructions: instruction, provider: run.imageProvider as ImageProviderId, requestKey: `${run.requestKey}-edit-${cycles.length + 1}`, confirmPaid: true, acknowledgeRatio: false }, deps));
  } catch (e) {
    run = await stop(client, run, `Không tạo được yêu cầu chỉnh sửa: ${e instanceof Error ? e.message : "lỗi"}. Dừng.`);
    return { status: run.status, message: run.stopReason!, cycles: cycles.length };
  }
  const cycle: LoopCycle = { n: cycles.length + 1, baseVersionId, baseEvaluationId: baseEval.id, instruction, jobId: job.id, estimatedCostVnd: editCost, state: "GENERATING" };
  run = await update(client, run, { cycles: [...cycles, cycle] });
  return { status: run.status, message: `Vòng ${cycle.n}: bắt đầu chỉnh sửa — “${rec.weakness}”.`, cycles: cycle.n };
}

export const loopSummary = (run: Run) => cyclesOf(run);
export { resultOf };
