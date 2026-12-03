"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { processNormalizationAction } from "@/app/(studio)/bo-nho/normalize-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BatchProgress, LoadingButton } from "@/components/ui/loading";
import { METHOD_LABEL, type RegionMethod } from "@/modules/normalize/geometry";

export type PendingRegion = { id: string; referenceId: string; title: string; method: RegionMethod; createdAt: string };
type State = "PENDING" | "RUNNING" | "DONE" | "ERROR" | "CANCELLED";

/**
 * Batch rendering of CONFIRMED regions only (deterministic image processing; no AI call, no cost). One request per
 * image, sequential, cancellable; successful results are kept when a later one fails.
 */
export function NormalizeBatch({ items: initial }: { items: PendingRegion[] }) {
  // The list of this run is kept even when the page re-renders after a server action (processed rows leave "pending").
  const [items] = useState(initial);
  const [selected, setSelected] = useState<string[]>(initial.map((i) => i.id));
  const [status, setStatus] = useState<Record<string, { state: State; message?: string }>>({});
  const [running, setRunning] = useState(false);
  const cancelled = useRef(false);
  const [current, setCurrent] = useState<string | null>(null);
  if (!items.length) return <p className="text-sm text-muted-foreground">Không có vùng chọn nào đang chờ xử lý. Hãy xác nhận vùng sản phẩm trên trang chi tiết của từng tham chiếu.</p>;

  const run = async (ids: string[] = selected) => {
    cancelled.current = false;
    setRunning(true);
    setStatus((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, { state: "PENDING" as State }])) }));
    for (const id of ids) {
      if (cancelled.current) {
        setStatus((s) => ({ ...s, [id]: { state: "CANCELLED" } }));
        continue;
      }
      setStatus((s) => ({ ...s, [id]: { state: "RUNNING" } }));
      setCurrent(items.find((i) => i.id === id)?.title ?? id);
      const r = await processNormalizationAction(id);
      setStatus((s) => ({ ...s, [id]: r.ok ? { state: "DONE" } : { state: "ERROR", message: r.message } }));
    }
    // No automatic refresh: the results of this run stay visible (processed items leave the pending list on reload).
    setCurrent(null);
    setRunning(false);
  };
  const states = Object.values(status);
  const failedIds = Object.entries(status).filter(([, v]) => v.state === "ERROR" || v.state === "CANCELLED").map(([id]) => id);

  return (
    <div className="flex flex-col gap-3" data-testid="normalize-batch">
      <div className="flex flex-wrap items-center gap-3">
        <LoadingButton type="button" onClick={() => run()} pending={running} pendingLabel="Đang chuẩn hóa ảnh…" disabled={selected.length === 0} data-testid="normalize-batch-run">
          {`Xử lý ${selected.length} vùng đã xác nhận`}
        </LoadingButton>
        {!running && failedIds.length ? (
          <Button type="button" variant="outline" size="sm" onClick={() => run(failedIds)}>
            Thử lại {failedIds.length} ảnh lỗi / đã huỷ
          </Button>
        ) : null}
        {running ? (
          <Button type="button" variant="destructive" size="sm" onClick={() => (cancelled.current = true)}>
            Huỷ các ảnh còn lại
          </Button>
        ) : null}
        <span className="text-xs text-muted-foreground">Không gọi AI, không tính phí. Ảnh gốc giữ nguyên.</span>
      </div>
      {states.length ? (
        <BatchProgress
          total={states.length}
          completed={states.filter((x) => x.state === "DONE").length}
          failed={states.filter((x) => x.state === "ERROR").length}
          cancelled={states.filter((x) => x.state === "CANCELLED").length}
          current={current}
        />
      ) : null}
      <table className="w-full text-sm">
        <tbody>
          {items.map((it) => {
            const st = status[it.id];
            return (
              <tr key={it.id} className="border-b border-border/60">
                <td className="w-8 py-1.5">
                  <input type="checkbox" aria-label={`Chọn ${it.title}`} checked={selected.includes(it.id)} disabled={running} onChange={() => setSelected((s) => (s.includes(it.id) ? s.filter((x) => x !== it.id) : [...s, it.id]))} />
                </td>
                <td className="py-1.5">
                  <Link href={`/bo-nho/${it.referenceId}`} className="hover:underline">
                    {it.title}
                  </Link>
                </td>
                <td className="py-1.5 text-xs text-muted-foreground">{METHOD_LABEL[it.method]}</td>
                <td className="py-1.5 text-xs">
                  {st ? (
                    <Badge variant={st.state === "DONE" ? "success" : st.state === "ERROR" ? "destructive" : "outline"}>
                      {{ PENDING: "Chờ", RUNNING: "Đang xử lý", DONE: "Xong", ERROR: "Lỗi", CANCELLED: "Đã huỷ" }[st.state]}
                    </Badge>
                  ) : null}{" "}
                  {st?.message}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
