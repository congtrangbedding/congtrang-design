"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import { MATERIAL_CODES, MATERIAL_LABEL } from "@/modules/commercial/constants";
import { IMPORT_MODES, IMPORT_MODE_LABEL, planWrites, type ImportMode, type ImportPlan, type SectionAction } from "@/modules/commercial/material-import";
import { SPEC_LABEL } from "@/modules/commercial/material-sections";
import type { ActionState } from "@/modules/knowledge/errors";
import { applyMaterialImportAction, previewMaterialImportAction } from "@/app/(studio)/smart-template/actions";

type Preview = { ok: true; warnings: string[]; plan: ImportPlan } | { ok: false; errors: string[] };
const ACTION: Record<SectionAction, { label: string; variant: "success" | "warning" | "outline" | "default" }> = {
  FILL: { label: "Bổ sung", variant: "success" },
  UPDATE: { label: "Cập nhật", variant: "warning" },
  APPROVE_ONLY: { label: "Ghi nhận duyệt", variant: "success" },
  MATCH_APPROVED: { label: "Đã trùng khớp · đã duyệt", variant: "default" },
  MATCH_DRAFT: { label: "Trùng khớp · chưa duyệt", variant: "warning" },
  DIFFERENT_KEPT: { label: "Khác tệp · giữ nguyên", variant: "warning" },
  SKIP_APPROVED: { label: "Giữ bản đã duyệt", variant: "default" },
  NOT_SELECTED: { label: "Không chọn", variant: "outline" },
  NONE: { label: "Không có trong tệp", variant: "outline" },
};

/** Material Library JSON import (V1.0 / V2.0): preview every change, choose the scope, confirm, import. */
export function MaterialImportPanel({ isFounder }: { isFounder: boolean }) {
  const router = useRouter();
  const [raw, setRaw] = useState("");
  const [mode, setMode] = useState<ImportMode>("FILL_MISSING");
  const [sel, setSel] = useState<string[]>([]);
  const [mats, setMats] = useState<string[]>([]);
  const [approve, setApprove] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ActionState | null>(null);
  const [checking, startCheck] = useTransition();
  const [applying, startApply] = useTransition();

  const opts = (o?: Partial<{ mode: ImportMode; sel: string[]; mats: string[]; approve: boolean }>) => ({
    mode: o?.mode ?? mode,
    selectedSections: o?.sel ?? sel,
    selectedMaterials: o?.mats ?? mats,
    approveContent: o?.approve ?? approve,
  });
  const check = (o?: Parameters<typeof opts>[0]) =>
    startCheck(async () => {
      setPreview((await previewMaterialImportAction(raw, opts(o))) as Preview);
    });
  const change = (o: Parameters<typeof opts>[0]) => {
    if (o?.mode !== undefined) setMode(o.mode);
    if (o?.sel) setSel(o.sel);
    if (o?.mats) setMats(o.mats);
    if (o?.approve !== undefined) setApprove(o.approve);
    if (o?.mode !== undefined || o?.mats) setConfirmReplace(false);
    if (preview?.ok) check(o);
  };
  const apply = () =>
    startApply(async () => {
      const r = await applyMaterialImportAction(raw, { ...opts(), confirmReplace });
      setResult(r);
      if (r.ok) {
        setPreview(null);
        router.refresh();
      }
    });
  const plan = preview?.ok ? preview.plan : null;
  const writes = plan ? planWrites(plan) : 0;
  const blocked = mode === "REPLACE_MATERIAL" && (!confirmReplace || mats.length === 0);

  return (
    <details className="mb-5 rounded-lg border bg-card p-4" data-testid="material-import">
      <summary className="cursor-pointer font-medium">Nhập nội dung từ JSON (V1.0 / V2.0)</summary>
      <div className="mt-3 grid gap-3">
        <p className="text-xs text-muted-foreground">
          Luôn xem trước rồi mới nhập. Giá trị <code>null</code> trong tệp nghĩa là chưa biết: không ghi, không xóa nội dung đang có. Ảnh, kích thước đã xác
          nhận và thông số đã xác minh không bao giờ bị thay đổi. Xác minh kỹ thuật luôn là bước riêng, không suy ra từ duyệt câu chữ.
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
            setResult(null);
          }}
          className="min-h-32 font-mono text-xs"
          placeholder='{ "version": "2.0", "materials": [ { "code": "BALI", "sections": [ … ] } ] }'
          aria-label="Nội dung JSON"
          data-testid="import-json"
        />
        <fieldset className="grid gap-1.5" data-testid="import-mode">
          <legend className="mb-1 text-sm font-medium">Chế độ nhập</legend>
          {IMPORT_MODES.map((m) => (
            <label key={m} className="inline-flex items-center gap-2 text-sm">
              <input type="radio" name="import-mode" checked={mode === m} onChange={() => change({ mode: m })} data-testid={`import-mode-${m}`} />
              {IMPORT_MODE_LABEL[m]}
              {m === "FILL_MISSING" ? <span className="text-xs text-muted-foreground">(mặc định)</span> : null}
            </label>
          ))}
        </fieldset>
        {mode === "REPLACE_MATERIAL" ? (
          <div className="flex flex-wrap items-center gap-3 rounded-md bg-muted/60 p-2 text-sm" data-testid="replace-scope">
            <span>Chất liệu được thay thế:</span>
            {MATERIAL_CODES.map((c) => (
              <label key={c} className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={mats.includes(c)} onChange={() => change({ mats: mats.includes(c) ? mats.filter((x) => x !== c) : [...mats, c] })} data-testid={`replace-${c}`} />
                {MATERIAL_LABEL[c]}
              </label>
            ))}
          </div>
        ) : null}
        {isFounder ? (
          <label className="inline-flex items-start gap-2 text-sm" data-testid="approve-from-file">
            <input type="checkbox" checked={approve} onChange={(e) => change({ approve: e.target.checked })} className="mt-1" data-testid="import-approve" />
            <span>
              Ghi nhận <strong>duyệt câu chữ</strong> theo tệp (chỉ khi tệp ghi <code>contentApproval = APPROVED</code> và nội dung lưu trùng khớp tệp). Không xác minh thông
              số kỹ thuật.
            </span>
          </label>
        ) : null}
        <div>
          <LoadingButton type="button" variant="outline" pending={checking} disabled={!raw.trim()} onClick={() => check()} data-testid="import-check">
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
        {plan ? (
          <div className="grid gap-3" data-testid="import-preview">
            <div className="rounded-md bg-muted/60 px-3 py-2 text-sm" data-testid="import-current">
              Thư viện hiện tại (trước khi nhập): <strong>{plan.current.withContent}/{plan.current.total}</strong> nhóm có nội dung ·{" "}
              <strong>{plan.current.approved}/{plan.current.total}</strong> đã duyệt câu chữ · <strong>{plan.current.matchingFile}/{plan.current.total}</strong> trùng khớp tệp
            </div>
            <p className="text-sm" data-testid="import-summary">
              <Badge variant="outline">{plan.format}</Badge> {plan.label} · {plan.summary.changedSections} nhóm thay đổi ({plan.summary.changedFields} trường) ·{" "}
              {plan.summary.approvals} ghi nhận duyệt câu chữ · {plan.summary.alreadyApproved} đã trùng khớp và đã duyệt · {plan.summary.matchDraft} trùng khớp chưa duyệt ·{" "}
              {plan.summary.differentKept} khác tệp (giữ nguyên) · {plan.summary.skippedApproved} giữ bản đã duyệt
              {plan.summary.notSelected ? ` · ${plan.summary.notSelected} không chọn` : ""} · thông số: {plan.summary.specsSet} ghi, {plan.unknownSpecs} chưa có dữ liệu (giữ nguyên)
            </p>
            {plan.current.total > 0 && plan.summary.alreadyApproved === plan.current.total ? (
              <Alert variant="success" data-testid="import-already-done">
                Tất cả {plan.current.total} nhóm trong tệp đã có trong thư viện với nội dung trùng khớp và đã được duyệt câu chữ. Không cần nhập lại. Xác minh kỹ thuật vẫn là bước riêng.
              </Alert>
            ) : null}
            {mode === "UPDATE_SELECTED" ? (
              <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="import-selection">
                <span>
                  Đã chọn <strong data-testid="import-selected-count">{sel.length}</strong>/{plan.sections.length} đầu mục
                </span>
                <Button type="button" size="sm" variant="outline" onClick={() => change({ sel: plan.sections.map((x) => x.key) })} data-testid="import-select-all">
                  Chọn tất cả {plan.sections.length}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => change({ sel: [] })} data-testid="import-select-none">
                  Bỏ chọn tất cả
                </Button>
                {MATERIAL_CODES.filter((c) => plan.sections.some((x) => x.materialCode === c)).map((c) => {
                  const keys = plan.sections.filter((x) => x.materialCode === c).map((x) => x.key);
                  return (
                    <Button key={c} type="button" size="sm" variant="ghost" onClick={() => change({ sel: Array.from(new Set([...sel, ...keys])) })} data-testid={`import-select-${c}`}>
                      Chọn tất cả {MATERIAL_LABEL[c]} ({keys.length})
                    </Button>
                  );
                })}
              </div>
            ) : null}
            {preview?.ok ? preview.warnings.map((w, i) => <Alert key={i} variant="warning">{w}</Alert>) : null}
            {plan.fileContentApproved && !approve ? (
              <p className="text-xs text-muted-foreground">Tệp ghi nhà sáng lập đã duyệt câu chữ. Nội dung sẽ được nhập ở trạng thái Nháp nếu chưa ghi nhận duyệt.</p>
            ) : null}
            {MATERIAL_CODES.map((c) => {
              const rows = plan.sections.filter((s) => s.materialCode === c);
              if (!rows.length) return null;
              return (
                <section key={c} className="rounded-md border p-3 text-sm" data-testid={`import-plan-${c}`}>
                  <h4 className="mb-2 font-semibold">{MATERIAL_LABEL[c]}</h4>
                  <ul className="grid gap-2">
                    {rows.map((s) => (
                      <li key={s.key} className="grid gap-1 border-b pb-2 last:border-b-0" data-testid={`import-row-${s.key}`}>
                        <div className="flex flex-wrap items-center gap-2">
                          {mode === "UPDATE_SELECTED" ? (
                            <input type="checkbox" checked={sel.includes(s.key)} onChange={() => change({ sel: sel.includes(s.key) ? sel.filter((x) => x !== s.key) : [...sel, s.key] })} aria-label={`Chọn ${s.key}`} data-testid="import-select" />
                          ) : null}
                          <span className="font-medium">
                            {s.code} · {s.name}
                          </span>
                          <Badge variant={ACTION[s.action].variant} data-testid="import-action">
                            {ACTION[s.action].label}
                          </Badge>
                          {s.approveAfter ? <Badge variant="success">→ Câu chữ đã duyệt</Badge> : null}
                          {s.resetsTechnical ? <Badge variant="warning">Xác minh kỹ thuật sẽ mở lại</Badge> : null}
                        </div>
                        <p className="pl-2 text-xs text-muted-foreground" data-testid="import-reason">
                          {s.reason}
                        </p>
                        {s.approvalNote ? (
                          <p className="pl-2 text-xs text-warning" data-testid="import-approval-note">
                            Chưa ghi nhận duyệt câu chữ: {s.approvalNote}
                          </p>
                        ) : null}
                        {!s.changes.length && s.differences.length && s.action !== "NOT_SELECTED" ? (
                          <dl className="grid gap-0.5 pl-2 text-xs" data-testid="import-differences">
                            {s.differences.map((d) => (
                              <div key={d.field} className="grid gap-1 sm:grid-cols-[9rem_1fr]">
                                <dt className="text-muted-foreground">{d.label}</dt>
                                <dd>
                                  <span className="mr-1">Đang lưu: {d.current ?? "(trống)"}</span>
                                  <span className="text-muted-foreground">· Tệp: {d.file}</span>
                                </dd>
                              </div>
                            ))}
                          </dl>
                        ) : null}
                        {s.changes.length ? (
                          <dl className="grid gap-0.5 pl-2 text-xs">
                            {s.changes.map((ch) => (
                              <div key={ch.field} className="grid gap-1 sm:grid-cols-[9rem_1fr]">
                                <dt className="text-muted-foreground">{ch.label}</dt>
                                <dd>
                                  {ch.from ? <span className="mr-1 text-muted-foreground line-through">{ch.from}</span> : null}
                                  <span>{ch.to}</span>
                                </dd>
                              </div>
                            ))}
                          </dl>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {plan.specs.filter((s) => s.action !== "NONE").length ? (
              <ul className="text-xs">
                {plan.specs
                  .filter((s) => s.action !== "NONE")
                  .map((s) => (
                    <li key={`${s.materialCode}-${s.kind}-${s.key}`}>
                      {s.materialCode} · {SPEC_LABEL[s.key] ?? s.key}: {s.action === "SET" ? `ghi “${JSON.stringify(s.value)}” (chờ xác minh)` : "giữ giá trị đã xác minh"}
                    </li>
                  ))}
              </ul>
            ) : null}
            {mode === "REPLACE_MATERIAL" ? (
              <label className="inline-flex items-start gap-2 text-sm text-warning" data-testid="confirm-replace">
                <input type="checkbox" checked={confirmReplace} onChange={(e) => setConfirmReplace(e.target.checked)} className="mt-1" data-testid="import-confirm-replace" />
                <span>
                  Tôi xác nhận thay thế nội dung thương mại của: {mats.length ? mats.map((m) => MATERIAL_LABEL[m as keyof typeof MATERIAL_LABEL]).join(", ") : "(chưa chọn)"}. Bản cũ được giữ trong lịch sử.
                </span>
              </label>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <LoadingButton type="button" pending={applying} disabled={writes === 0 || blocked || checking} onClick={apply} data-testid="import-apply">
                Xác nhận nhập {writes} mục
              </LoadingButton>
              <Button type="button" variant="ghost" onClick={() => setPreview(null)}>
                Hủy
              </Button>
              {checking ? <InlineLoader label="Đang tính lại…" /> : null}
              {writes === 0 ? <span className="text-xs text-muted-foreground" data-testid="import-nothing">Không có gì mới để nhập.</span> : null}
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
