"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { dnaBatchItemAction, dnaEstimateAction, type DnaEstimateView } from "@/app/(studio)/bo-nho/dna-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { BatchProgress, LoadingButton } from "@/components/ui/loading";
import type { ProviderStatus } from "@/modules/dna/view";

type Item = { id: string; title: string; code: string | null; analyses: number };
type State = "PENDING" | "PROCESSING" | "SUCCESS" | "NEEDS_REVIEW" | "FAILED" | "CANCELLED";
type Status = { state: State; message?: string; analysisId?: string; cached?: boolean; score?: string | null; costVnd?: number | null };

const LABEL: Record<State, string> = { PENDING: "Chờ", PROCESSING: "Đang xử lý", SUCCESS: "Thành công", NEEDS_REVIEW: "Cần xem lại", FAILED: "Lỗi", CANCELLED: "Đã huỷ" };
const VARIANT: Record<State, "success" | "destructive" | "outline" | "warning"> = { PENDING: "outline", PROCESSING: "outline", SUCCESS: "success", NEEDS_REVIEW: "warning", FAILED: "destructive", CANCELLED: "outline" };

/**
 * Batch analysis, resumable per item: the browser sends ONE short request per image (never one long request for the
 * whole batch), keeps successful items, can cancel the rest and retry failed items only. The founder approves ONE
 * budget for the batch (≤ the configured limit); the server refuses any item that would exceed it. Nothing is saved
 * into knowledge memory automatically: results are proposals reviewed on each reference page.
 */
export function BatchRunner({ items, providers, maxBatch, defaultAnalysisMode, maxBatchBudgetVnd }: { items: Item[]; providers: ProviderStatus[]; maxBatch: number; defaultAnalysisMode: "LEAN" | "DEEP"; maxBatchBudgetVnd: number | null }) {
  const ready = providers.filter((p) => p.ready);
  const [selected, setSelected] = useState<string[]>([]);
  const [provider, setProvider] = useState(ready[0]?.id ?? "");
  const [mode, setMode] = useState<"LEAN" | "DEEP">(defaultAnalysisMode);
  const [estimate, setEstimate] = useState<DnaEstimateView | null>(null);
  const [approved, setApproved] = useState<number>(0);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [running, setRunning] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);
  const paid = providers.find((p) => p.id === provider)?.isPaid ?? false;

  const reset = () => {
    setEstimate(null);
    setConfirmPaid(false);
  };
  const toggle = (id: string) => {
    reset();
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= maxBatch ? s : [...s, id]));
  };

  const total = estimate?.costVnd != null ? estimate.costVnd * selected.length : null;

  const doEstimate = async () => {
    setError(null);
    reset();
    if (!selected[0] || !provider) return;
    setEstimating(true);
    try {
      const fd = new FormData();
      fd.set("referenceId", selected[0]);
      fd.set("provider", provider);
      fd.set("analysisMode", mode);
      const r = await dnaEstimateAction(fd);
      if (r.ok) {
        setEstimate(r.data);
        const t = r.data.costVnd != null ? Math.ceil(r.data.costVnd * selected.length) : 0;
        setApproved(maxBatchBudgetVnd !== null ? Math.min(t, maxBatchBudgetVnd) : t);
      } else setError(r.message);
    } finally {
      setEstimating(false);
    }
  };

  const run = async (ids: string[]) => {
    cancelled.current = false;
    setRunning(true);
    // One batch key per approval: every item request key is "<batchKey>#…", the server sums the batch's spending.
    const batchKey = `batch-${crypto.randomUUID()}`;
    setStatus((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, { state: "PENDING" } as Status])) }));
    try {
      for (const id of ids) {
        if (cancelled.current) {
          setStatus((s) => ({ ...s, [id]: { state: "CANCELLED" } }));
          continue;
        }
        setCurrent(items.find((i) => i.id === id)?.title ?? id);
        setStatus((s) => ({ ...s, [id]: { state: "PROCESSING" } }));
        const r = await dnaBatchItemAction({ referenceId: id, provider, requestKey: `${batchKey}#${crypto.randomUUID()}`, confirmPaid, analysisMode: mode, batchKey: paid ? batchKey : undefined, approvedBatchVnd: paid ? approved : undefined });
        setStatus((s) => ({
          ...s,
          [id]: r.ok
            ? {
                state: r.data.status !== "COMPLETED" || (mode === "LEAN" && r.data.total === null) ? "NEEDS_REVIEW" : "SUCCESS",
                analysisId: r.data.analysisId,
                cached: r.data.cached,
                score: mode === "LEAN" ? (r.data.total !== null ? `${r.data.total}/100 · ${r.data.rank}` : r.data.coverage !== null ? `một phần (phủ ${Math.round(r.data.coverage * 100)}%)` : null) : null,
                costVnd: r.data.costVnd,
              }
            : { state: "FAILED", message: r.message },
        }));
      }
    } finally {
      setCurrent(null);
      setRunning(false);
      // The approval covered this run only; a retry needs a new confirmation.
      setConfirmPaid(false);
    }
  };

  const states = Object.values(status);
  const count = (st: State) => states.filter((x) => x.state === st).length;
  const reported = states.reduce((s, x) => s + (x.costVnd ?? 0), 0);
  const failedIds = Object.entries(status)
    .filter(([, v]) => v.state === "FAILED" || v.state === "CANCELLED")
    .map(([id]) => id);
  const canRun = !running && selected.length > 0 && !!provider && !!estimate && !estimate.overCeiling && (!paid || (confirmPaid && approved > 0));

  return (
    <div className="flex flex-col gap-4" data-testid="dna-batch">
      {ready.length === 0 ? <Alert variant="warning">Chưa có nhà cung cấp AI nào sẵn sàng. Dùng chế độ Thủ công trên trang chi tiết của từng tham chiếu, hoặc cấu hình trong Cài đặt.</Alert> : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          Chế độ
          <Select value={mode} onChange={(e) => { setMode(e.target.value as "LEAN" | "DEEP"); reset(); }} className="w-56" disabled={running} data-testid="batch-mode">
            <option value="LEAN">LEAN: DNA rút gọn + Smart Score</option>
            <option value="DEEP">DEEP: DNA đầy đủ</option>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Nhà cung cấp
          <Select value={provider} onChange={(e) => { setProvider(e.target.value); reset(); }} className="w-64" disabled={running}>
            {ready.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </label>
        <LoadingButton type="button" variant="outline" size="sm" onClick={doEstimate} pending={estimating} pendingLabel="Đang ước tính…" disabled={running || selected.length === 0 || !provider}>
          Ước tính tổng chi phí
        </LoadingButton>
        <span className="text-xs text-muted-foreground">
          Đã chọn {selected.length}/{maxBatch} (giới hạn mỗi lượt). Chạy lần lượt từng ảnh, mỗi ảnh một yêu cầu.
        </span>
      </div>
      {estimate ? (
        <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border bg-card p-3 text-xs" data-testid="dna-batch-estimate">
          <span>
            {estimate.isPaid
              ? `Ước tính tối đa ~${total?.toLocaleString("vi-VN") ?? "?"} VND cho ${selected.length} ảnh (~${estimate.costVnd?.toLocaleString("vi-VN") ?? "?"} VND/ảnh, ${selected.length} yêu cầu, ESTIMATED). Ảnh đã có kết quả cùng cấu hình được dùng lại, không tính phí.`
              : "MOCK: không tính phí, không phải AI thật."}
            {estimate.overCeiling ? " Vượt trần chi phí mỗi ảnh: sẽ bị từ chối." : ""}
            {estimate.note ? ` ${estimate.note}` : ""}
          </span>
          <span>
            Chế độ {estimate.mode} · {estimate.provider}
            {estimate.model ? ` · ${estimate.model}` : ""} · ngân sách tháng còn lại {estimate.remainingBudgetVnd.toLocaleString("vi-VN")} VND
          </span>
          {paid ? (
            <label className="flex flex-wrap items-center gap-2">
              Ngân sách duyệt cho cả lô (VND)
              <Input type="number" min={1} max={maxBatchBudgetVnd ?? undefined} value={approved} onChange={(e) => { setApproved(Math.max(0, Math.floor(Number(e.target.value) || 0))); setConfirmPaid(false); }} className="h-8 w-32" disabled={running} data-testid="batch-budget" />
              <span className="text-muted-foreground">giới hạn cấu hình: {maxBatchBudgetVnd?.toLocaleString("vi-VN") ?? "không giới hạn"} VND. Máy chủ dừng lô khi chạm mức này.</span>
            </label>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {paid ? (
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={confirmPaid} onChange={(e) => setConfirmPaid(e.target.checked)} disabled={running || !estimate || approved <= 0} data-testid="batch-confirm" /> Tôi duyệt ngân sách {approved.toLocaleString("vi-VN")} VND cho cả lô (không hỏi lại từng ảnh)
          </label>
        ) : null}
        <LoadingButton type="button" onClick={() => run(selected)} pending={running} pendingLabel="Đang phân tích…" disabled={!canRun} data-testid="dna-batch-run">
          Phân tích {selected.length} ảnh
        </LoadingButton>
        {running ? (
          <Button type="button" variant="destructive" size="sm" onClick={() => (cancelled.current = true)}>
            Huỷ các ảnh còn lại
          </Button>
        ) : null}
        {!running && failedIds.length ? (
          <Button type="button" variant="outline" size="sm" onClick={() => run(failedIds)} disabled={paid && !confirmPaid} data-testid="batch-retry-failed" title={paid ? "Cần tích duyệt ngân sách lại" : undefined}>
            Thử lại {failedIds.length} ảnh lỗi / đã huỷ
          </Button>
        ) : null}
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {states.length ? (
        <BatchProgress
          total={states.length}
          completed={count("SUCCESS") + count("NEEDS_REVIEW")}
          needsReview={count("NEEDS_REVIEW")}
          failed={count("FAILED")}
          cancelled={count("CANCELLED")}
          current={current}
          costLabel={`Chi phí báo cáo: ${Math.round(reported).toLocaleString("vi-VN")} VND${total !== null ? ` · ước tính ${total.toLocaleString("vi-VN")} VND` : ""}`}
        />
      ) : null}
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-8 py-1" />
            <th className="py-1">Tham chiếu</th>
            <th className="py-1">Lần phân tích trước</th>
            <th className="py-1">Kết quả lượt này</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const st = status[it.id];
            return (
              <tr key={it.id} className="border-b border-border/60" data-testid={`batch-row-${it.id}`}>
                <td className="py-1.5">
                  <input type="checkbox" aria-label={`Chọn ${it.title}`} checked={selected.includes(it.id)} onChange={() => toggle(it.id)} disabled={running} />
                </td>
                <td className="py-1.5">
                  <Link href={`/bo-nho/${it.id}`} className="hover:underline">
                    {it.title}
                  </Link>{" "}
                  {it.code ? <Badge variant="gold">{it.code}</Badge> : null}
                </td>
                <td className="py-1.5 text-xs text-muted-foreground">{it.analyses}</td>
                <td className="py-1.5 text-xs">
                  {st ? <Badge variant={VARIANT[st.state]}>{LABEL[st.state]}</Badge> : null} {st?.cached ? "dùng lại kết quả cũ" : null} {st?.score ? <span>{st.score}</span> : null} {st?.message}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">Kết quả chỉ là đề xuất: không có gì được lưu vào Bộ nhớ HOMIES tự động. Mở từng tham chiếu để xem điểm và xác nhận từng trường.</p>
    </div>
  );
}
