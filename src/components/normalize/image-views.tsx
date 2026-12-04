"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { processNormalizationAction, setDisplayedNormalizationAction } from "@/app/(studio)/bo-nho/normalize-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils";
import { palettePercents } from "@/modules/dna/palette";
import { VARIANT_LABEL, methodLabel } from "@/modules/normalize/geometry";
import { ROUND_MODE_CODE, type RoundMode } from "@/modules/normalize/ellipse";
import { QC_STATUS_LABEL, type QcStatus } from "@/modules/normalize/qc";
import { SHAPE_LABEL, type ProductShape } from "@/modules/normalize/shape-detect";

const CHECKER = { backgroundImage: "repeating-conic-gradient(#e5e5e5 0% 25%, #ffffff 0% 50%)", backgroundSize: "16px 16px" };
type View = "NORMALIZED" | "ORIGINAL" | "COMPARE";

/** Original / normalized artwork / before-after comparison. Normalized is shown first when a confirmed one exists. */
export function ImageViews({ title, originalUrl, normalizedUrl }: { title: string; originalUrl: string | null; normalizedUrl: string | null }) {
  const [view, setView] = useState<View>(normalizedUrl ? "NORMALIZED" : "ORIGINAL");
  if (!normalizedUrl || !originalUrl) return null;
  const tab = (v: View, label: string) => (
    <Button type="button" size="sm" variant={view === v ? "default" : "outline"} onClick={() => setView(v)} data-testid={`view-${v}`}>
      {label}
    </Button>
  );
  /* eslint-disable @next/next/no-img-element -- short-lived signed URLs of private images */
  return (
    <div className="flex flex-col gap-2" data-testid="image-views">
      <div className="flex flex-wrap gap-2">
        {tab("NORMALIZED", "Artwork chuẩn hóa")}
        {tab("ORIGINAL", "Ảnh gốc")}
        {tab("COMPARE", "So sánh trước / sau")}
      </div>
      {view === "COMPARE" ? (
        <div className="grid grid-cols-2 gap-2">
          <figure>
            <img src={originalUrl} alt={`${title} (ảnh gốc)`} className="w-full rounded border border-border" />
            <figcaption className="mt-1 text-center text-xs text-muted-foreground">Ảnh gốc (giữ nguyên)</figcaption>
          </figure>
          <figure>
            <div className="rounded border border-border" style={CHECKER}>
              <img src={normalizedUrl} alt={`${title} (chuẩn hóa)`} className="w-full" />
            </div>
            <figcaption className="mt-1 text-center text-xs text-muted-foreground">Artwork chuẩn hóa</figcaption>
          </figure>
        </div>
      ) : view === "NORMALIZED" ? (
        <div className="rounded border border-border" style={CHECKER}>
          <img src={normalizedUrl} alt={`${title} (chuẩn hóa)`} className="mx-auto max-h-[70vh]" data-testid="normalized-image" />
        </div>
      ) : (
        <img src={originalUrl} alt={`${title} (ảnh gốc)`} className="mx-auto max-h-[70vh] rounded border border-border" />
      )}
    </div>
  );
  /* eslint-enable @next/next/no-img-element */
}

export type NormalizationItem = {
  id: string;
  method: string;
  variant: string | null;
  productShape: string | null;
  reviewStatus: "CONFIRMED" | "NEEDS_REVIEW";
  incomplete: boolean;
  qc: { key: string; label: string; status: "PASS" | "WARN" | "FAIL"; detail?: string }[] | null;
  status: "REGION_CONFIRMED" | "PROCESSED";
  createdAt: string;
  width: number | null;
  height: number | null;
  thumbUrl: string | null;
  palette: { hex: string; proportion: number }[];
  displayed: boolean;
  /** V2.0 report fields (null for older rows). */
  qcStatus?: QcStatus | null;
  modeUsed?: string | null;
  limitations?: string[];
  userAccepted?: boolean;
};

export function NormalizationHistory({ referenceId, items, canWrite }: { referenceId: string; items: NormalizationItem[]; canWrite: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (!items.length) return <p className="text-sm text-muted-foreground">Chưa có vùng chọn nào. Ảnh gốc đang được hiển thị.</p>;
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const r = await fn();
      setMessage(r.ok ? null : { ok: false, text: r.message ?? "Lỗi." });
      if (r.ok) router.refresh();
    });
  return (
    <div className="flex flex-col gap-2" data-testid="normalization-history">
      {items.map((n) => {
        const pct = palettePercents(n.palette);
        return (
          <div key={n.id} className="flex flex-wrap items-center gap-3 rounded border border-border p-2 text-xs">
            {n.thumbUrl ? (
              <div className="size-14 shrink-0 rounded" style={CHECKER}>
                {/* eslint-disable-next-line @next/next/no-img-element -- signed URL */}
                <img src={n.thumbUrl} alt="" className="size-14 object-contain" />
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <span>
                {formatDateTime(n.createdAt)} · {methodLabel(n.method)}
                {n.width ? ` · ${n.width}×${n.height}px` : ""}
              </span>
              <span className="flex flex-wrap items-center gap-1">
                {n.status === "PROCESSED" ? <Badge variant="success">Đã chuẩn hóa</Badge> : <Badge variant="warning">Chờ chuẩn hóa</Badge>}
                {n.variant ? <Badge variant="outline">{VARIANT_LABEL[n.variant] ?? n.variant}</Badge> : null}
                {n.productShape ? <Badge variant="outline">Hình dạng: {SHAPE_LABEL[n.productShape as ProductShape] ?? n.productShape}</Badge> : null}
                {n.status === "PROCESSED" && n.reviewStatus === "NEEDS_REVIEW" ? <Badge variant="warning" data-testid="needs-review">Cần xác nhận</Badge> : null}
                {n.qcStatus ? (
                  <Badge variant={n.qcStatus === "PASS" ? "success" : "warning"} data-testid="history-qc-status">
                    QC: {QC_STATUS_LABEL[n.qcStatus]}
                    {n.userAccepted ? " · bạn đã chấp nhận giới hạn" : ""}
                  </Badge>
                ) : null}
                {n.modeUsed ? <Badge variant="outline">{ROUND_MODE_CODE[n.modeUsed as RoundMode] ?? n.modeUsed}</Badge> : null}
                {n.incomplete ? <Badge variant="warning">Bị che một phần, không phục dựng</Badge> : null}
                {n.displayed ? <Badge variant="gold">Đang hiển thị</Badge> : null}
                {n.palette.map((c, i) => (
                  <span key={c.hex} className="inline-flex items-center gap-1">
                    <span className="inline-block size-3 rounded border border-border" style={{ background: c.hex }} /> {pct[i]}%
                  </span>
                ))}
              </span>
              {n.qc?.some((c) => c.status !== "PASS") ? (
                <ul className="list-disc pl-4 text-[11px] text-warning" data-testid="history-qc-warnings">
                  {n.qc.filter((c) => c.status !== "PASS").map((c) => (
                    <li key={c.key}>
                      {c.label}: {c.detail ?? c.status}
                    </li>
                  ))}
                </ul>
              ) : null}
              {n.limitations?.length ? (
                <ul className="list-disc pl-4 text-[11px] text-muted-foreground">
                  {n.limitations.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              ) : null}
            </div>
            {canWrite ? (
              <div className="ml-auto flex gap-2">
                {n.status === "REGION_CONFIRMED" ? (
                  <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => run(() => processNormalizationAction(n.id))}>
                    Xử lý
                  </Button>
                ) : !n.displayed ? (
                  <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setDisplayedNormalizationAction(referenceId, n.id))}>
                    Hiển thị ảnh này
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setDisplayedNormalizationAction(referenceId, null))}>
                    Hiển thị ảnh gốc
                  </Button>
                )}
              </div>
            ) : null}
          </div>
        );
      })}
      {message ? <Alert variant="destructive">{message.text}</Alert> : null}
    </div>
  );
}
