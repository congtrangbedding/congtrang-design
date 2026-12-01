"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { dnaBatchItemAction, dnaEstimateAction, type DnaEstimateView } from "@/app/(studio)/bo-nho/dna-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import type { ProviderStatus } from "@/modules/dna/view";

type Item = { id: string; title: string; code: string | null; analyses: number };
type Status = { state: "PENDING" | "RUNNING" | "DONE" | "CACHED" | "ERROR" | "CANCELLED"; message?: string; analysisId?: string };

/**
 * Lightweight batch: the browser runs ONE analysis at a time (each is its own short request, within hosting limits),
 * keeps successful partial results and can cancel the remaining items. No server queue, nothing runs in the background.
 */
export function BatchRunner({ items, providers, maxBatch }: { items: Item[]; providers: ProviderStatus[]; maxBatch: number }) {
  const ready = providers.filter((p) => p.ready);
  const [selected, setSelected] = useState<string[]>([]);
  const [provider, setProvider] = useState(ready[0]?.id ?? "");
  const [estimate, setEstimate] = useState<DnaEstimateView | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= maxBatch ? s : [...s, id]));

  const doEstimate = async () => {
    setError(null);
    setEstimate(null);
    if (!selected[0] || !provider) return;
    const fd = new FormData();
    fd.set("referenceId", selected[0]);
    fd.set("provider", provider);
    const r = await dnaEstimateAction(fd);
    if (r.ok) setEstimate(r.data);
    else setError(r.message);
  };

  const run = async () => {
    cancelled.current = false;
    setRunning(true);
    setStatus(Object.fromEntries(selected.map((id) => [id, { state: "PENDING" } as Status])));
    for (const id of selected) {
      if (cancelled.current) {
        setStatus((s) => ({ ...s, [id]: { state: "CANCELLED" } }));
        continue;
      }
      setStatus((s) => ({ ...s, [id]: { state: "RUNNING" } }));
      const r = await dnaBatchItemAction({ referenceId: id, provider, requestKey: `dna-${crypto.randomUUID()}`, confirmPaid });
      setStatus((s) => ({ ...s, [id]: r.ok ? { state: r.data.cached ? "CACHED" : "DONE", analysisId: r.data.analysisId } : { state: "ERROR", message: r.message } }));
    }
    setRunning(false);
    setConfirmPaid(false);
  };

  const total = estimate?.costVnd != null ? estimate.costVnd * selected.length : null;
  const paid = providers.find((p) => p.id === provider)?.isPaid ?? false;

  return (
    <div className="flex flex-col gap-4" data-testid="dna-batch">
      {ready.length === 0 ? <Alert variant="warning">Chưa có nhà cung cấp AI nào sẵn sàng. Dùng chế độ Thủ công trên trang chi tiết của từng tham chiếu, hoặc cấu hình trong Cài đặt.</Alert> : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          Nhà cung cấp
          <Select value={provider} onChange={(e) => { setProvider(e.target.value); setEstimate(null); }} className="w-64" disabled={running}>
            {ready.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </label>
        <Button type="button" variant="outline" size="sm" onClick={doEstimate} disabled={running || selected.length === 0 || !provider}>
          Ước tính tổng chi phí
        </Button>
        <span className="text-xs text-muted-foreground">
          Đã chọn {selected.length}/{maxBatch} (giới hạn mỗi lượt, Cài đặt → Phân tích DNA). Chạy lần lượt từng ảnh.
        </span>
      </div>
      {estimate ? (
        <p className="text-xs" data-testid="dna-batch-estimate">
          {estimate.isPaid
            ? `Ước tính tối đa ~${total?.toLocaleString("vi-VN") ?? "?"} VND cho ${selected.length} ảnh (~${estimate.costVnd?.toLocaleString("vi-VN") ?? "?"} VND/ảnh, ESTIMATED). Ảnh đã có kết quả cùng cấu hình sẽ dùng lại, không tính phí.`
            : "MOCK: không tính phí, không phải AI thật."}
          {estimate.overCeiling ? " Vượt trần chi phí mỗi ảnh: sẽ bị từ chối." : ""}
          {estimate.note ? ` ${estimate.note}` : ""}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {paid ? (
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={confirmPaid} onChange={(e) => setConfirmPaid(e.target.checked)} disabled={running || !estimate} /> Tôi đồng ý tổng chi phí ước tính
          </label>
        ) : null}
        <Button type="button" onClick={run} disabled={running || selected.length === 0 || !provider || !estimate || (paid && !confirmPaid)} data-testid="dna-batch-run">
          {running ? "Đang phân tích…" : `Phân tích ${selected.length} ảnh`}
        </Button>
        {running ? (
          <Button type="button" variant="destructive" size="sm" onClick={() => (cancelled.current = true)}>
            Huỷ các ảnh còn lại
          </Button>
        ) : null}
      </div>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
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
              <tr key={it.id} className="border-b border-border/60">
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
                  {st ? (
                    <Badge variant={st.state === "DONE" || st.state === "CACHED" ? "success" : st.state === "ERROR" ? "destructive" : "outline"}>
                      {{ PENDING: "Chờ", RUNNING: "Đang chạy", DONE: "Xong", CACHED: "Dùng lại kết quả cũ", ERROR: "Lỗi", CANCELLED: "Đã huỷ" }[st.state]}
                    </Badge>
                  ) : null}{" "}
                  {st?.message}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">Kết quả chỉ là đề xuất: mở từng tham chiếu để so sánh và xác nhận từng trường.</p>
    </div>
  );
}
