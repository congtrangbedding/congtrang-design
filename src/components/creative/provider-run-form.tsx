"use client";

import { useState } from "react";
import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/knowledge/errors";

export type ProviderOption = {
  id: "MOCK" | "OPENAI" | "GEMINI";
  label: string;
  ready: boolean;
  isPaid: boolean;
  model: string | null;
  note: string;
  estimateVnd: number | null;
};

/**
 * Runs an AI step. Paid providers show the server-side estimate and require an explicit
 * confirmation tick. The request key (hidden) makes double submissions harmless.
 */
export function ProviderRunForm({
  action,
  options,
  requestKey,
  submitLabel,
  children,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  options: ProviderOption[];
  requestKey: string;
  submitLabel: string;
  children?: React.ReactNode;
}) {
  const { state, pending, onSubmit } = useActionForm(action);
  const [selected, setSelected] = useState<ProviderOption["id"]>(options.find((o) => o.ready)?.id ?? "MOCK");
  const current = options.find((o) => o.id === selected);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="provider-run-form">
      <input type="hidden" name="requestKey" value={requestKey} />
      {children}
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="mb-1 text-sm font-medium">Nhà cung cấp</legend>
        {options.map((o) => (
          <label
            key={o.id}
            className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm ${selected === o.id ? "border-primary bg-success-soft/40" : "border-border"} ${!o.ready ? "opacity-60" : ""}`}
          >
            <span className="flex items-center gap-2">
              <input type="radio" name="provider" value={o.id} checked={selected === o.id} disabled={!o.ready} onChange={() => setSelected(o.id)} className="accent-[var(--color-primary)]" />
              <span className="font-medium">{o.label}</span>
              {o.id === "MOCK" ? <Badge variant="warning">Mock</Badge> : o.isPaid ? <Badge variant="outline">Có phí</Badge> : null}
            </span>
            <span className="text-xs text-muted-foreground">
              {o.model ? `Model: ${o.model} · ` : ""}
              {o.note}
            </span>
            {o.isPaid && o.estimateVnd !== null ? (
              <span className="text-xs font-medium">Ước tính: ~{o.estimateVnd.toLocaleString("vi-VN")} VND</span>
            ) : null}
          </label>
        ))}
      </fieldset>
      {current?.isPaid ? (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="confirmPaid" value="1" className="mt-1 size-4 accent-[var(--color-primary)]" />
          <span>
            Tôi đồng ý gửi yêu cầu có tính phí tới {current.label} (ước tính ~{current.estimateVnd?.toLocaleString("vi-VN") ?? "?"} VND, tính
            vào ngân sách AI tháng này).
          </span>
        </label>
      ) : null}
      {current?.id === "MOCK" ? (
        <Alert variant="warning">Mock tạo dữ liệu thử nghiệm cố định, không phải AI thật. Kết quả được gắn nhãn “Mock”.</Alert>
      ) : null}
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending || !current?.ready}>
          {pending ? "Đang xử lý…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
