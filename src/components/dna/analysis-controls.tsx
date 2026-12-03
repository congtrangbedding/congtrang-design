"use client";

import { Sparkles } from "lucide-react";
import { useState, useTransition, type KeyboardEvent } from "react";
import { dnaEstimateAction, dnaImportAction, dnaManualPackageAction, dnaRunAction, type DnaEstimateView } from "@/app/(studio)/bo-nho/dna-actions";
import { CopyButton } from "@/components/copy-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { LoadingButton, ProcessingStatus, type StageState } from "@/components/ui/loading";
import { useWorkflowPrefs } from "@/components/workflow-prefs";
import type { DnaView, ProviderStatus } from "@/modules/dna/view";

const newKey = () => `dna-${crypto.randomUUID()}`;
/** Enter inside this panel must never submit the surrounding "Thêm tham chiếu" form. */
const blockEnter = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") e.preventDefault();
};

export type AnalysisMode = "LEAN" | "DEEP";
export type AnalysisPhase = "IDLE" | "ESTIMATED" | "RUNNING" | "DONE" | "ERROR";
export type AnalysisConfig = { analysisMode: AnalysisMode; provider: string };

const STAGES = ["Kiểm tra ảnh đầu vào", "Chuẩn bị dữ liệu", "Gửi yêu cầu AI", "Chờ kết quả AI", "Kiểm tra JSON", "Tính Smart Score", "Hoàn tất"] as const;
type Run = { phase: "RUNNING" | "DONE" | "ERROR"; cached?: boolean; failedAt?: number; manual?: boolean };

/** Actual stages. Steps 2–6 happen on the server inside ONE request: while it runs the status is indeterminate. */
function stagesFor(run: Run | null, mode: AnalysisMode): { label: string; state: StageState; detail?: string }[] {
  if (!run) return [];
  return STAGES.map((label, i) => {
    const n = i + 1;
    if (n === 6 && mode === "DEEP") return { label, state: "SKIPPED" as StageState };
    if (run.manual && (n === 3 || n === 4)) return { label, state: "SKIPPED" as StageState, detail: "chế độ thủ công, không gọi API" };
    if (run.cached && (n === 3 || n === 4)) return { label, state: "SKIPPED" as StageState, detail: "dùng lại kết quả đã có" };
    if (run.phase === "DONE") return { label, state: "DONE" as StageState };
    if (run.phase === "ERROR") return { label, state: (n < (run.failedAt ?? 2) ? "DONE" : n === (run.failedAt ?? 2) ? "ERROR" : "PENDING") as StageState };
    if (n === 1) return { label, state: "DONE" as StageState };
    if (n === 2) return { label, state: "ACTIVE" as StageState, detail: "các bước 2–6 chạy trên máy chủ trong một yêu cầu; không có tiến độ chi tiết" };
    return { label, state: "PENDING" as StageState };
  });
}

/** Where a failure happened, from the server message (validation vs provider vs preparation). */
function failedStage(message: string): number {
  if (/cấu trúc|JSON|Smart Score|ngoài khoảng/i.test(message)) return 5;
  if (/nhà cung cấp|hết thời gian|timeout|API|OpenAI|Gemini|kết nối|chưa rõ/i.test(message)) return 4;
  if (/ảnh|checksum|vùng/i.test(message)) return 1;
  return 2;
}

/**
 * Analysis panel. Modes: LEAN (compact DNA + Smart Score, one request; default) or DEEP (full DNA, optional, may
 * add a cross-check). Sources: MANUAL (export prompt / import validated JSON) or one configured provider. Paid runs
 * show the estimate first (mode, provider, model, cost, request count, remaining budget) and need an explicit tick.
 */
export function AnalysisControls({
  providers,
  defaultProvider,
  defaultAnalysisMode = "LEAN",
  buildSource,
  onResult,
  onPhase,
  hasPrevious,
  runLabel = "AI phân tích và điền thông tin",
  numbered = false,
}: {
  providers: ProviderStatus[];
  defaultProvider: string;
  defaultAnalysisMode?: AnalysisMode;
  /** FormData carrying either "referenceId" or "file" (+ optional "region"); null when no image is selected yet. */
  buildSource: () => FormData | null;
  onResult: (views: DnaView[], message?: string, config?: AnalysisConfig) => void;
  /** Stepper hook: phase changes and the configuration in effect (a config change after a result marks it stale). */
  onPhase?: (phase: AnalysisPhase, config: AnalysisConfig & { costConfirmed: boolean; paid: boolean }) => void;
  hasPrevious: boolean;
  runLabel?: string;
  /** Render the "3. Chế độ phân tích" / "4. Chi phí và xác nhận" headings (reference creation flow). */
  numbered?: boolean;
}) {
  const { showProcessingStatus } = useWorkflowPrefs();
  const ready = providers.filter((p) => p.ready);
  const initial = defaultProvider === "MANUAL" || !ready.some((p) => p.id === defaultProvider) ? "MANUAL" : defaultProvider;
  const [mode, setMode] = useState<string>(initial);
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>(defaultAnalysisMode);
  const [second, setSecond] = useState("");
  const [estimate, setEstimate] = useState<DnaEstimateView | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [requestKey, setRequestKey] = useState(newKey);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  /** SHA-256 of the image the prompt was exported for: importing an answer for another image is refused. */
  const [exportedSha, setExportedSha] = useState<string | null>(null);
  const [manual, setManual] = useState({ rawJson: "", externalSource: "", model: "", attest: false });
  const [run, setRun] = useState<Run | null>(null);
  const [pending, start] = useTransition();
  const selected = providers.find((p) => p.id === mode);
  const paidNeedsTick = Boolean(selected?.isPaid || providers.find((p) => p.id === second)?.isPaid);

  const emit = (phase: AnalysisPhase, over: Partial<{ analysisMode: AnalysisMode; provider: string; costConfirmed: boolean }> = {}) =>
    onPhase?.(phase, { analysisMode: over.analysisMode ?? analysisMode, provider: over.provider ?? mode, costConfirmed: over.costConfirmed ?? confirmPaid, paid: paidNeedsTick });

  const withSource = (extra: Record<string, string>) => {
    const fd = buildSource();
    if (!fd) {
      setMessage({ ok: false, text: "Hãy chọn ảnh artwork trước." });
      return null;
    }
    fd.set("analysisMode", analysisMode);
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    return fd;
  };

  const doEstimate = (p: string, am: AnalysisMode = analysisMode) => {
    setEstimate(null);
    setConfirmPaid(false);
    if (p === "MANUAL") return emit("IDLE", { provider: p, analysisMode: am, costConfirmed: false });
    const fd = withSource({ provider: p, analysisMode: am });
    if (!fd) return;
    start(async () => {
      const r = await dnaEstimateAction(fd);
      if (r.ok) {
        setEstimate(r.data);
        emit("ESTIMATED", { provider: p, analysisMode: am, costConfirmed: false });
      } else setMessage({ ok: false, text: r.message });
    });
  };

  const changeAnalysisMode = (am: AnalysisMode) => {
    setAnalysisMode(am);
    if (am === "LEAN") setSecond("");
    doEstimate(mode, am);
  };

  const doRun = (force: boolean) => {
    const fd = withSource({ provider: mode, requestKey, ...(confirmPaid ? { confirmPaid: "on" } : {}), ...(force ? { force: "on" } : {}), ...(second && analysisMode === "DEEP" ? { secondProvider: second } : {}) });
    if (!fd) return;
    setMessage(null);
    setRun({ phase: "RUNNING" });
    emit("RUNNING");
    start(async () => {
      try {
        const r = await dnaRunAction(fd);
        if (r.ok) {
          const cached = r.data.every((v) => v.cached);
          const incomplete = r.data.find((v) => v.status !== "COMPLETED");
          setRun(incomplete ? { phase: "ERROR", failedAt: 5 } : { phase: "DONE", cached });
          onResult(r.data, r.message, { analysisMode, provider: mode });
          setMessage({ ok: !incomplete, text: r.message ?? (incomplete ? (incomplete.incompleteReason ?? "Kết quả chưa hoàn tất.") : "Đã phân tích. Hãy xem lại từng đề xuất trước khi lưu.") });
          emit(incomplete ? "ERROR" : "DONE");
        } else {
          setRun({ phase: "ERROR", failedAt: failedStage(r.message) });
          setMessage({ ok: false, text: r.message });
          emit("ERROR");
        }
      } finally {
        // One request key per click: a double click re-sends the same key and is refused by the server.
        setRequestKey(newKey());
        setConfirmPaid(false);
      }
    });
  };

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-dashed border-primary/40 bg-muted/40 p-4" data-testid="dna-controls">
      {numbered ? <p className="text-sm font-semibold">3. Chế độ phân tích</p> : null}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium">Trạng thái nhà cung cấp:</span>
        {providers.map((p) => (
          <Badge key={p.id} variant={p.ready ? (p.id === "MOCK" ? "warning" : "success") : "outline"} title={p.note ?? p.model ?? ""}>
            {p.id === "MOCK" ? "MOCK" : p.label}: {p.ready ? (p.model ? `sẵn sàng (${p.model})` : "sẵn sàng") : "chưa cấu hình"}
          </Badge>
        ))}
        <Badge variant="outline">Thủ công: luôn dùng được</Badge>
      </div>
      <fieldset className="flex flex-wrap items-center gap-2 text-xs" data-testid="analysis-mode">
        <legend className="sr-only">Chế độ phân tích</legend>
        {(["LEAN", "DEEP"] as const).map((m) => (
          <Button key={m} type="button" size="sm" variant={analysisMode === m ? "default" : "outline"} aria-pressed={analysisMode === m} onClick={() => changeAnalysisMode(m)} disabled={pending} data-testid={`analysis-mode-${m}`}>
            {m === "LEAN" ? "LEAN: DNA rút gọn + Smart Score (1 yêu cầu)" : "DEEP: DNA đầy đủ (tuỳ chọn)"}
          </Button>
        ))}
        <span className="text-muted-foreground">{analysisMode === "LEAN" ? "Mặc định, tiết kiệm chi phí." : "Chi tiết hơn, tốn nhiều token hơn. Không bao giờ tự chuyển sang DEEP."}</span>
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          Nguồn phân tích
          <Select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value);
              setSecond("");
              doEstimate(e.target.value);
            }}
            data-testid="dna-provider"
            className="w-64"
          >
            <option value="MANUAL">Thủ công (xuất prompt / nhập JSON)</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id} disabled={!p.ready}>
                AI: {p.label}
                {p.ready ? "" : " (chưa cấu hình)"}
              </option>
            ))}
          </Select>
        </label>
        {mode !== "MANUAL" && analysisMode === "DEEP" ? (
          <label className="flex flex-col gap-1 text-xs">
            Kiểm tra chéo (tuỳ chọn, tốn thêm 1 lần gọi)
            <Select value={second} onChange={(e) => setSecond(e.target.value)} className="w-56" data-testid="dna-second-provider">
              <option value="">Không (mặc định)</option>
              {ready
                .filter((p) => p.id !== mode)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    + {p.label}
                  </option>
                ))}
            </Select>
          </label>
        ) : null}
        {mode !== "MANUAL" ? (
          <LoadingButton type="button" variant="outline" size="sm" onClick={() => doEstimate(mode)} pending={pending && !run} pendingLabel="Đang ước tính…" disabled={pending}>
            Ước tính chi phí
          </LoadingButton>
        ) : null}
      </div>

      {numbered && mode !== "MANUAL" ? <p className="text-sm font-semibold">4. Chi phí và xác nhận</p> : null}
      {mode !== "MANUAL" && estimate ? (
        <div className="grid gap-1 rounded-[var(--radius-control)] border border-border bg-card p-3 text-xs sm:grid-cols-2" data-testid="dna-estimate">
          <span>Chế độ: {estimate.mode}</span>
          <span>
            Nhà cung cấp: {estimate.provider}
            {estimate.model ? ` · ${estimate.model}` : ""}
          </span>
          <span>
            Chi phí ước tính:{" "}
            {estimate.isPaid ? `~${estimate.costVnd?.toLocaleString("vi-VN") ?? "?"} VND / ảnh${second ? " (×2 khi kiểm tra chéo)" : ""} (ESTIMATED, chưa phải chi phí thực)` : "0 VND (MOCK: không phải AI thật)"}
          </span>
          <span>
            Số yêu cầu AI: {second && analysisMode === "DEEP" ? 2 : estimate.requestCount} · trần {estimate.ceilingVnd?.toLocaleString("vi-VN") ?? "không giới hạn"} VND/ảnh
          </span>
          <span data-testid="budget-remaining">
            Ngân sách tháng còn lại: {estimate.remainingBudgetVnd.toLocaleString("vi-VN")} / {estimate.monthlyBudgetVnd.toLocaleString("vi-VN")} VND
          </span>
          <span>Ảnh gửi cho AI: {estimate.imageSource === "ORIGINAL" ? "ảnh gốc (thu nhỏ để phân tích)" : "vùng sản phẩm đã chuẩn hóa"}</span>
          {estimate.overCeiling ? <span className="text-destructive">Vượt trần: không thể chạy.</span> : null}
          {estimate.note ? <span className="text-destructive">{estimate.note}</span> : null}
          {estimate.cachedAt ? <span className="text-muted-foreground sm:col-span-2">Đã có kết quả cho cùng ảnh và cấu hình: bấm phân tích sẽ dùng lại (không tính phí).</span> : null}
        </div>
      ) : null}

      {mode !== "MANUAL" ? (
        <div className="flex flex-wrap items-center gap-3">
          {paidNeedsTick ? (
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={confirmPaid}
                onChange={(e) => {
                  setConfirmPaid(e.target.checked);
                  emit(estimate ? "ESTIMATED" : "IDLE", { costConfirmed: e.target.checked });
                }}
                data-testid="dna-confirm-paid"
              />
              Tôi đồng ý chi phí ước tính cho lần phân tích này
            </label>
          ) : null}
          <LoadingButton type="button" onClick={() => doRun(false)} pending={pending && run?.phase === "RUNNING"} pendingLabel="Đang phân tích…" disabled={pending || (paidNeedsTick && !confirmPaid)} data-testid="dna-run">
            <Sparkles className="size-4" aria-hidden /> {runLabel}
          </LoadingButton>
          {hasPrevious ? (
            <Button type="button" variant="outline" onClick={() => doRun(true)} disabled={pending || (paidNeedsTick && !confirmPaid)} data-testid="dna-rerun">
              Phân tích lại ảnh{paidNeedsTick ? " (tính phí lại)" : ""}
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div>
            <LoadingButton
              type="button"
              variant="outline"
              size="sm"
              pending={pending && !run}
              pendingLabel="Đang chuẩn bị…"
              onClick={() => {
                const fd = withSource({});
                if (!fd) return;
                start(async () => {
                  const r = await dnaManualPackageAction(fd);
                  if (r.ok) {
                    setPrompt(r.data.prompt);
                    setExportedSha(r.data.sha256);
                  } else setMessage({ ok: false, text: r.message });
                });
              }}
              data-testid="dna-export-prompt"
            >
              Xuất prompt phân tích ({analysisMode})
            </LoadingButton>
          </div>
          {prompt ? (
            <div className="flex flex-col gap-1">
              <Textarea readOnly value={prompt} rows={6} className="font-mono text-[11px]" data-testid="dna-prompt" />
              <div>
                <CopyButton text={prompt} label="Sao chép prompt" />
              </div>
            </div>
          ) : null}
          {/*
            Not a <form>: this panel is rendered inside the "Thêm tham chiếu" form, and a nested form makes the browser
            submit natively (full page reload, selected file and typed JSON lost). Controlled fields + type="button".
            No "name" attributes either, so these fields never leak into the parent form's submission.
          */}
          <div className="flex flex-col gap-2" data-testid="dna-manual-import">
            <Textarea value={manual.rawJson} onChange={(e) => setManual((m) => ({ ...m, rawJson: e.target.value }))} rows={6} placeholder="Dán JSON kết quả từ ChatGPT / Gemini (có thể kèm khung ```json)…" className="font-mono text-xs" data-testid="dna-import-json" aria-label="JSON kết quả" />
            <div className="flex flex-wrap gap-2">
              <Input value={manual.externalSource} onChange={(e) => setManual((m) => ({ ...m, externalSource: e.target.value }))} placeholder="Nguồn (VD: ChatGPT)" className="w-48" aria-label="Nguồn" onKeyDown={blockEnter} />
              <Input value={manual.model} onChange={(e) => setManual((m) => ({ ...m, model: e.target.value }))} placeholder="Model (nếu biết)" className="w-48" aria-label="Model" onKeyDown={blockEnter} />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={manual.attest} onChange={(e) => setManual((m) => ({ ...m, attest: e.target.checked }))} data-testid="dna-attest" /> Tôi đã đính kèm chính ảnh này khi hỏi AI bên ngoài
            </label>
            <div>
              <LoadingButton
                type="button"
                variant="secondary"
                size="sm"
                pending={pending && run?.phase === "RUNNING"}
                pendingLabel="Đang kiểm tra…"
                disabled={pending}
                data-testid="dna-import"
                onClick={() => {
                  if (!manual.rawJson.trim()) return setMessage({ ok: false, text: "Chưa dán JSON kết quả." });
                  if (!manual.attest) return setMessage({ ok: false, text: "Chưa xác nhận: hãy tích “Tôi đã đính kèm chính ảnh này khi hỏi AI bên ngoài”." });
                  const fd = withSource({ rawJson: manual.rawJson, externalSource: manual.externalSource, model: manual.model, attest: "on", ...(exportedSha ? { expectedSha256: exportedSha } : {}) });
                  if (!fd) return;
                  setMessage(null);
                  setRun({ phase: "RUNNING", manual: true });
                  emit("RUNNING");
                  start(async () => {
                    const r = await dnaImportAction(fd);
                    if (r.ok) {
                      setRun({ phase: "DONE", manual: true });
                      onResult(r.data, undefined, { analysisMode, provider: "MANUAL" });
                      setMessage({ ok: true, text: "Đã nhập kết quả phân tích DNA thành công. Vui lòng kiểm tra thông tin trước khi lưu." });
                      emit("DONE");
                    } else {
                      setRun({ phase: "ERROR", manual: true, failedAt: failedStage(r.message) });
                      setMessage({ ok: false, text: r.message });
                      emit("ERROR");
                    }
                  });
                }}
              >
                Nhập kết quả JSON
              </LoadingButton>
            </div>
          </div>
        </div>
      )}
      {showProcessingStatus && run ? <ProcessingStatus stages={stagesFor(run, analysisMode)} title={analysisMode === "LEAN" ? "Tiến trình: Visual DNA + Smart Score (LEAN)" : "Tiến trình: DNA đầy đủ (DEEP)"} /> : null}
      {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}
    </div>
  );
}
