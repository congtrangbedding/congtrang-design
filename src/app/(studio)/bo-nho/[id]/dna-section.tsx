"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { dnaApplyAction } from "@/app/(studio)/bo-nho/dna-actions";
import { AnalysisControls } from "@/components/dna/analysis-controls";
import { DnaDetails, TechnicalFacts } from "@/components/dna/dna-details";
import { LeanDetails, SmartScoreCard } from "@/components/dna/smart-score-card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/form-controls";
import type { PaletteColor } from "@/modules/dna/image-dna";
import { FIELD_LABEL, type ApplicableField } from "@/modules/dna/schemas";
import type { DnaView, ProviderStatus } from "@/modules/dna/view";
import { formatDateTime } from "@/lib/utils";

export type CurrentDna = Record<Exclude<ApplicableField, "colorPalette">, string | string[]> & { colorPalette: PaletteColor[] | null };

const LIST_FIELDS = new Set(["tags", "secondaryStyles", "decorativeMotifs"]);
const ORDER: ApplicableField[] = ["title", "productLineCode", "style", "secondaryStyles", "mainSubject", "decorativeMotifs", "tags", "collection", "notes", "colorPalette"];

const display = (v: unknown) => (Array.isArray(v) ? (v as unknown[]).map((x) => (typeof x === "object" && x ? (x as PaletteColor).hex : String(x))).join(", ") : v ? String(v) : "");
const isEmpty = (v: unknown) => (Array.isArray(v) ? v.length === 0 : !v);

function Swatches({ palette }: { palette: PaletteColor[] }) {
  return (
    <span className="inline-flex overflow-hidden rounded border border-border align-middle">
      {palette.map((c) => (
        <span key={c.hex} className="inline-block h-4 w-5" style={{ background: c.hex }} title={c.hex} />
      ))}
    </span>
  );
}

export function DnaSection({
  referenceId,
  hasImage,
  canWrite,
  providers,
  defaultProvider,
  defaultAnalysisMode = "LEAN",
  current,
  analyses,
}: {
  referenceId: string;
  hasImage: boolean;
  canWrite: boolean;
  providers: ProviderStatus[];
  defaultProvider: string;
  defaultAnalysisMode?: "LEAN" | "DEEP";
  current: CurrentDna;
  analyses: DnaView[];
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(analyses.find((a) => a.status === "COMPLETED")?.id ?? analyses[0]?.id ?? null);
  const [extra, setExtra] = useState<DnaView[]>([]);
  const all = [...extra.filter((e) => !analyses.some((a) => a.id === e.id)), ...analyses];
  const selected = all.find((a) => a.id === selectedId) ?? null;
  return (
    <Card className="mt-6" data-testid="dna-section">
      <CardHeader>
        <CardTitle>Phân tích DNA + Smart Score (AI) — đề xuất cho nhà sáng lập xác nhận</CardTitle>
        <CardDescription>
          AI chỉ đề xuất. Không có gì được ghi vào tham chiếu cho đến khi bạn chọn từng trường và xác nhận. Không bao giờ thay đổi: phân loại, mã Golden, điểm và nhận xét của nhà sáng lập, quy
          tắc đã xác nhận, trạng thái xác minh bán hàng / pháp lý / in ấn, ảnh gốc.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {!hasImage ? (
          <Alert variant="warning">Phân tích DNA cần ảnh gốc thật: hãy tải ảnh lên ở khung bên trên trước. Hệ thống không phân tích từ mô tả và không tạo ảnh thay thế.</Alert>
        ) : canWrite ? (
          <AnalysisControls
            providers={providers}
            defaultProvider={defaultProvider}
            defaultAnalysisMode={defaultAnalysisMode}
            hasPrevious={analyses.length > 0}
            buildSource={() => {
              const fd = new FormData();
              fd.set("referenceId", referenceId);
              return fd;
            }}
            onResult={(v) => {
              setExtra((cur) => [...v, ...cur]);
              setSelectedId(v[0]?.id ?? null);
              router.refresh();
            }}
          />
        ) : (
          <p className="text-xs text-muted-foreground">Tài khoản chỉ xem: không chạy phân tích hoặc cập nhật.</p>
        )}

        {all.length ? (
          <div>
            <h3 className="mb-2 text-sm font-semibold">Lịch sử phân tích (không bao giờ bị xoá)</h3>
            <ul className="flex flex-col gap-1.5 text-xs" data-testid="dna-history">
              {all.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => setSelectedId(a.id)} className={`flex w-full flex-wrap items-center gap-2 rounded px-2 py-1 text-left ${a.id === selectedId ? "bg-muted" : "hover:bg-muted/60"}`}>
                    <span>{formatDateTime(a.createdAt)}</span>
                    <Badge variant={a.provider === "MOCK" ? "warning" : "outline"}>{a.provider}</Badge>
                    <span className="text-muted-foreground">{a.model ?? "—"} · {a.analysisMode} · {a.mode} · {a.promptVersion}</span>
                    {a.lean ? <Badge variant="outline">{a.lean.smart.complete ? `${a.lean.smart.total}/100 · hạng ${a.lean.smart.rank}` : `một phần ${a.lean.smart.available} điểm`}</Badge> : null}
                    <Badge variant={a.status === "COMPLETED" ? "success" : "destructive"}>{a.status === "COMPLETED" ? "Hoàn tất" : "Chưa hoàn tất"}</Badge>
                    {a.outdated ? <Badge variant="warning">Lỗi thời: ảnh đã khác</Badge> : null}
                    {!a.outdated && a.imageStale ? <Badge variant="warning" data-testid="dna-image-stale">Có thể lỗi thời: ảnh đại diện đã đổi (phân tích lại nếu cần)</Badge> : null}
                    {a.applied ? <Badge variant="gold">Đang áp dụng</Badge> : null}
                    {a.confirmations.length ? <span className="text-muted-foreground">đã xác nhận {a.confirmations.length} lần</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Chưa có phân tích nào cho ảnh này.</p>
        )}

        {selected ? (
          <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
            <div className="flex flex-col gap-3">{selected.technical ? <TechnicalFacts technical={selected.technical} palette={selected.palette} /> : null}</div>
            {selected.lean ? (
              <div className="flex flex-col gap-4">
                <SmartScoreCard result={selected.lean} provider={selected.provider} model={selected.model} />
                <LeanDetails result={selected.lean} />
              </div>
            ) : (
              <details open={selected.status !== "COMPLETED"}>
                <summary className="cursor-pointer text-sm font-semibold">Chi tiết DNA của lần phân tích này</summary>
                <div className="mt-3">
                  <DnaDetails view={selected} />
                </div>
              </details>
            )}
          </div>
        ) : null}

        {selected?.status === "COMPLETED" ? <CompareTable key={selected.id} referenceId={referenceId} selected={selected} current={current} canWrite={canWrite} /> : null}
      </CardContent>
    </Card>
  );
}

function CompareTable({ referenceId, selected, current, canWrite }: { referenceId: string; selected: DnaView; current: CurrentDna; canWrite: boolean }) {
  const router = useRouter();
  const rows = ORDER.filter((f) => selected.proposed[f] !== undefined);
  // Default choices: only fields that are EMPTY today (user-entered values are preserved by default).
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((f) => [f, isEmpty(current[f]) && !selected.outdated])));
  const [edited, setEdited] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((f) => [f, display(selected.proposed[f])])));
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fields = rows.filter((f) => chosen[f]);
  if (rows.length === 0) return null;

  const apply = () => {
    const values: Record<string, unknown> = {};
    for (const f of fields) {
      if (f === "colorPalette") continue;
      values[f] = LIST_FIELDS.has(f) ? edited[f]!.split(",").map((s) => s.trim()).filter(Boolean) : edited[f];
    }
    start(async () => {
      const r = await dnaApplyAction({ referenceId, analysisId: selected.id, fields, values, confirmed });
      setMessage({ ok: r.ok, text: r.ok ? (r.message ?? "Đã cập nhật.") : r.message });
      if (r.ok) {
        setConfirmed(false);
        router.refresh();
      }
    });
  };

  return (
    <>
          <div data-testid="dna-compare">
            <h3 className="mb-2 text-sm font-semibold">So sánh thông tin cũ và mới</h3>
            {selected.outdated ? <Alert variant="warning" className="mb-2">Phân tích này lỗi thời (ảnh khác ảnh hiện tại): không thể áp dụng.</Alert> : null}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="w-8 py-1">Chọn</th>
                    <th className="py-1">Trường</th>
                    <th className="py-1">Hiện tại</th>
                    <th className="py-1">Đề xuất (sửa được)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((f) => (
                    <tr key={f} className="border-b border-border/60 align-top" data-testid={`dna-row-${f}`}>
                      <td className="py-1.5">
                        <input type="checkbox" aria-label={`Áp dụng trường ${f}`} checked={Boolean(chosen[f])} disabled={!canWrite || selected.outdated} onChange={(e) => setChosen((c) => ({ ...c, [f]: e.target.checked }))} />
                      </td>
                      <td className="py-1.5 font-medium">{FIELD_LABEL[f]}</td>
                      <td className="py-1.5 text-muted-foreground">{f === "colorPalette" ? current.colorPalette ? <Swatches palette={current.colorPalette} /> : "—" : display(current[f]) || "—"}</td>
                      <td className="py-1.5">
                        {f === "colorPalette" ? (
                          <Swatches palette={selected.palette} />
                        ) : f === "notes" ? (
                          <Textarea rows={2} value={edited[f] ?? ""} onChange={(e) => setEdited((c) => ({ ...c, [f]: e.target.value }))} disabled={!canWrite} className="text-xs" />
                        ) : (
                          <Input value={edited[f] ?? ""} onChange={(e) => setEdited((c) => ({ ...c, [f]: e.target.value }))} disabled={!canWrite} className="h-8 text-xs" />
                        )}
                        {f === "tags" && selected.result?.tags.some((t) => !t.known) ? (
                          <p className="mt-1 text-[11px] text-warning">Thẻ ngoài từ vựng (chưa được đưa vào đề xuất): {selected.result.tags.filter((t) => !t.known).map((t) => t.tag).join(", ")}. Thêm tay nếu bạn đồng ý.</p>
                        ) : null}
                        {f === "collection" && selected.result?.collection ? (
                          <p className="mt-1 text-[11px] text-muted-foreground">{selected.result.collection.existing ? "Trùng tên bộ sưu tập đã có." : "Tên mới (không cấp mã bộ)."}</p>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canWrite ? (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="dna-apply-confirm" />
                  Tôi đã xem lại và xác nhận cập nhật {fields.length} trường đã chọn
                </label>
                <Button type="button" onClick={apply} disabled={pending || !confirmed || fields.length === 0 || selected.outdated} data-testid="dna-apply">
                  {pending ? "Đang cập nhật…" : "Áp dụng các đề xuất đã chọn"}
                </Button>
              </div>
            ) : null}
          </div>
        
      {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}
    </>
  );
}
