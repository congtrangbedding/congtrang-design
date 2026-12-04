"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form-controls";
import { LoadingButton } from "@/components/ui/loading";
import { CLAIM_SECTION_LABEL, type MaterialPlan } from "@/modules/commercial/material-import";
import type { ActionState } from "@/modules/knowledge/errors";
import { applyMaterialImportAction, previewMaterialImportAction } from "@/app/(studio)/smart-template/actions";

type Preview = { ok: true; warnings: string[]; plan: MaterialPlan[] } | { ok: false; errors: string[] };

/** ST-A.1 — paste / load a Material Library JSON, preview every change, then import as DRAFT. */
export function MaterialImportPanel() {
  const router = useRouter();
  const [raw, setRaw] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ActionState | null>(null);
  const [checking, startCheck] = useTransition();
  const [applying, startApply] = useTransition();

  const check = () =>
    startCheck(async () => {
      setResult(null);
      setPreview((await previewMaterialImportAction(raw)) as Preview);
    });
  const apply = () =>
    startApply(async () => {
      const r = await applyMaterialImportAction(raw);
      setResult(r);
      if (r.ok) {
        setPreview(null);
        setRaw("");
        router.refresh();
      }
    });
  const total = preview?.ok ? preview.plan.reduce((n, m) => n + m.fieldChanges.length + m.claimsToAdd.length, 0) : 0;

  return (
    <details className="mb-5 rounded-lg border bg-card p-4" data-testid="material-import">
      <summary className="cursor-pointer font-medium">Nhập nội dung từ JSON</summary>
      <div className="mt-3 grid gap-3">
        <p className="text-xs text-muted-foreground">
          Nội dung được nhập ở trạng thái <strong>Nháp</strong> (hồ sơ đã duyệt sẽ quay về Nháp). Kích thước, hình dạng, ảnh và tên hồ sơ không bị thay
          đổi; trường không có trong tệp được giữ nguyên. Nhà sáng lập phê duyệt sau khi kiểm tra.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept="application/json,.json"
            aria-label="Tệp JSON"
            className="text-sm"
            data-testid="import-file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                setRaw(await f.text());
                setPreview(null);
              }
            }}
          />
          <span className="text-xs text-muted-foreground">hoặc dán nội dung bên dưới</span>
        </div>
        <Textarea
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setPreview(null);
          }}
          className="min-h-40 font-mono text-xs"
          placeholder='{ "materials": [ { "code": "BALI", "surface": { "headline": "…", "description": "…" } } ] }'
          aria-label="Nội dung JSON"
          data-testid="import-json"
        />
        <div>
          <LoadingButton type="button" variant="outline" pending={checking} disabled={!raw.trim()} onClick={check} data-testid="import-check">
            Kiểm tra &amp; xem trước
          </LoadingButton>
        </div>
        {preview && !preview.ok ? (
          <Alert variant="destructive" data-testid="import-errors">
            <p className="font-medium">JSON chưa hợp lệ, chưa nhập gì:</p>
            <ul className="list-disc pl-5">
              {preview.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {preview?.ok ? (
          <div className="grid gap-3" data-testid="import-preview">
            {preview.warnings.map((w, i) => (
              <Alert key={i} variant="warning">
                {w}
              </Alert>
            ))}
            {preview.plan.map((m) => (
              <section key={m.code} className="rounded-md border p-3 text-sm" data-testid={`import-plan-${m.code}`}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{m.displayName}</span>
                  <Badge variant="outline">{m.code}</Badge>
                  <span className="text-xs text-muted-foreground" data-testid="import-counts">
                    {m.fieldChanges.length} nội dung hồ sơ · {m.claimsToAdd.length} tiêu đề mới
                    {m.fieldsUnchanged + m.claimsExisting ? ` · ${m.fieldsUnchanged + m.claimsExisting} mục đã có (bỏ qua)` : ""}
                  </span>
                </div>
                {m.warnings.map((w, i) => (
                  <p key={i} className="mb-1 text-xs text-warning">
                    {w}
                  </p>
                ))}
                {m.fieldChanges.length ? (
                  <dl className="grid gap-1.5">
                    {m.fieldChanges.map((f) => (
                      <div key={f.field} className="grid gap-0.5 sm:grid-cols-[12rem_1fr]">
                        <dt className="text-muted-foreground">{f.label}</dt>
                        <dd>
                          {f.from ? <span className="mr-1 text-xs text-muted-foreground line-through">{f.from}</span> : null}
                          {f.to}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {m.claimsToAdd.length ? (
                  <ul className="mt-2 grid gap-1">
                    {m.claimsToAdd.map((c, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{CLAIM_SECTION_LABEL[c.section]}</Badge>
                        <span className="font-medium">{c.text}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <LoadingButton type="button" pending={applying} disabled={total === 0} onClick={apply} data-testid="import-apply">
                Nhập {total} mục vào hồ sơ (Nháp)
              </LoadingButton>
              <Button type="button" variant="ghost" onClick={() => setPreview(null)}>
                Hủy
              </Button>
              {total === 0 ? <span className="text-xs text-muted-foreground">Không có gì mới để nhập.</span> : null}
            </div>
          </div>
        ) : null}
        {result?.message ? (
          <Alert variant={result.ok ? "success" : "destructive"} data-testid="import-result">
            {result.message}
          </Alert>
        ) : null}
      </div>
    </details>
  );
}
