"use client";

import { Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { dnaEstimateAction, dnaImportAction, dnaManualPackageAction, dnaRunAction, type DnaEstimateView } from "@/app/(studio)/bo-nho/dna-actions";
import { CopyButton } from "@/components/copy-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import type { DnaView, ProviderStatus } from "@/modules/dna/view";

const newKey = () => `dna-${crypto.randomUUID()}`;

/**
 * Analysis modes: MANUAL (export prompt / import validated JSON), AI_STANDARD (one configured provider) and the
 * optional AI_CROSS_CHECK (second provider, only when ticked). Paid runs need an estimate and an explicit tick.
 */
export function AnalysisControls({
  providers,
  defaultProvider,
  buildSource,
  onResult,
  hasPrevious,
  runLabel = "AI phân tích và điền thông tin",
}: {
  providers: ProviderStatus[];
  defaultProvider: string;
  /** FormData carrying either "referenceId" or "file"; null when no image is selected yet. */
  buildSource: () => FormData | null;
  onResult: (views: DnaView[], message?: string) => void;
  hasPrevious: boolean;
  runLabel?: string;
}) {
  const ready = providers.filter((p) => p.ready);
  const initial = defaultProvider === "MANUAL" || !ready.some((p) => p.id === defaultProvider) ? "MANUAL" : defaultProvider;
  const [mode, setMode] = useState<string>(initial);
  const [second, setSecond] = useState("");
  const [estimate, setEstimate] = useState<DnaEstimateView | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [requestKey, setRequestKey] = useState(newKey);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const selected = providers.find((p) => p.id === mode);

  const withSource = (extra: Record<string, string>) => {
    const fd = buildSource();
    if (!fd) {
      setMessage({ ok: false, text: "Hãy chọn ảnh artwork trước." });
      return null;
    }
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    return fd;
  };

  const doEstimate = (p: string) => {
    setEstimate(null);
    setConfirmPaid(false);
    if (p === "MANUAL") return;
    const fd = withSource({ provider: p });
    if (!fd) return;
    start(async () => {
      const r = await dnaEstimateAction(fd);
      if (r.ok) setEstimate(r.data);
      else setMessage({ ok: false, text: r.message });
    });
  };

  const run = (force: boolean) => {
    const fd = withSource({ provider: mode, requestKey, ...(confirmPaid ? { confirmPaid: "on" } : {}), ...(force ? { force: "on" } : {}), ...(second ? { secondProvider: second } : {}) });
    if (!fd) return;
    setMessage(null);
    start(async () => {
      const r = await dnaRunAction(fd);
      setRequestKey(newKey());
      setConfirmPaid(false);
      if (r.ok) {
        onResult(r.data, r.message);
        setMessage({ ok: true, text: r.message ?? "Đã phân tích. Hãy xem lại từng đề xuất trước khi lưu." });
      } else setMessage({ ok: false, text: r.message });
    });
  };

  const paidNeedsTick = Boolean(selected?.isPaid || providers.find((p) => p.id === second)?.isPaid);

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-dashed border-primary/40 bg-muted/40 p-4" data-testid="dna-controls">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium">Trạng thái nhà cung cấp:</span>
        {providers.map((p) => (
          <Badge key={p.id} variant={p.ready ? (p.id === "MOCK" ? "warning" : "success") : "outline"} title={p.note ?? p.model ?? ""}>
            {p.id === "MOCK" ? "MOCK" : p.label}: {p.ready ? (p.model ? `sẵn sàng (${p.model})` : "sẵn sàng") : "chưa cấu hình"}
          </Badge>
        ))}
        <Badge variant="outline">Thủ công: luôn dùng được</Badge>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs">
          Chế độ phân tích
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
        {mode !== "MANUAL" ? (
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
          <Button type="button" variant="outline" size="sm" onClick={() => doEstimate(mode)} disabled={pending}>
            Ước tính chi phí
          </Button>
        ) : null}
      </div>

      {mode !== "MANUAL" && estimate ? (
        <div className="text-xs" data-testid="dna-estimate">
          {estimate.isPaid ? (
            <span>
              Ước tính ~{estimate.costVnd?.toLocaleString("vi-VN") ?? "?"} VND / ảnh{second ? " (×2 khi kiểm tra chéo)" : ""} (ESTIMATED) · trần{" "}
              {estimate.ceilingVnd?.toLocaleString("vi-VN") ?? "không giới hạn"} VND/ảnh
            </span>
          ) : (
            <span>MOCK: không tính phí, không phải AI thật.</span>
          )}
          {estimate.overCeiling ? <span className="ml-2 text-destructive">Vượt trần: không thể chạy.</span> : null}
          {estimate.note ? <span className="ml-2 text-destructive">{estimate.note}</span> : null}
          {estimate.cachedAt ? <span className="ml-2 text-muted-foreground">Đã có kết quả cho cùng ảnh và cấu hình: bấm phân tích sẽ dùng lại (không tính phí).</span> : null}
        </div>
      ) : null}

      {mode !== "MANUAL" ? (
        <div className="flex flex-wrap items-center gap-3">
          {paidNeedsTick ? (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={confirmPaid} onChange={(e) => setConfirmPaid(e.target.checked)} data-testid="dna-confirm-paid" />
              Tôi đồng ý chi phí ước tính cho lần phân tích này
            </label>
          ) : null}
          <Button type="button" onClick={() => run(false)} disabled={pending || (paidNeedsTick && !confirmPaid)} data-testid="dna-run">
            <Sparkles className="size-4" aria-hidden /> {pending ? "Đang phân tích…" : runLabel}
          </Button>
          {hasPrevious ? (
            <Button type="button" variant="outline" onClick={() => run(true)} disabled={pending || (paidNeedsTick && !confirmPaid)} data-testid="dna-rerun">
              Phân tích lại ảnh{paidNeedsTick ? " (tính phí lại)" : ""}
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => {
                const fd = withSource({});
                if (!fd) return;
                start(async () => {
                  const r = await dnaManualPackageAction(fd);
                  if (r.ok) setPrompt(r.data.prompt);
                  else setMessage({ ok: false, text: r.message });
                });
              }}
              data-testid="dna-export-prompt"
            >
              Xuất prompt phân tích
            </Button>
          </div>
          {prompt ? (
            <div className="flex flex-col gap-1">
              <Textarea readOnly value={prompt} rows={6} className="font-mono text-[11px]" data-testid="dna-prompt" />
              <div>
                <CopyButton text={prompt} label="Sao chép prompt" />
              </div>
            </div>
          ) : null}
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const own = new FormData(e.currentTarget);
              const fd = withSource({});
              if (!fd) return;
              for (const [k, v] of own.entries()) fd.set(k, v);
              start(async () => {
                const r = await dnaImportAction(fd);
                if (r.ok) {
                  onResult(r.data);
                  setMessage({ ok: true, text: "Đã nhập kết quả. Hãy xem lại từng đề xuất trước khi lưu." });
                } else setMessage({ ok: false, text: r.message });
              });
            }}
          >
            <Textarea name="rawJson" rows={4} placeholder="Dán JSON kết quả từ ChatGPT / Gemini…" className="font-mono text-xs" data-testid="dna-import-json" />
            <div className="flex flex-wrap gap-2">
              <Input name="externalSource" placeholder="Nguồn (VD: ChatGPT)" className="w-48" />
              <Input name="model" placeholder="Model (nếu biết)" className="w-48" />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="attest" data-testid="dna-attest" /> Tôi đã đính kèm chính ảnh này khi hỏi AI bên ngoài
            </label>
            <div>
              <Button type="submit" variant="secondary" size="sm" disabled={pending} data-testid="dna-import">
                Nhập kết quả JSON
              </Button>
            </div>
          </form>
        </div>
      )}
      {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}
    </div>
  );
}
