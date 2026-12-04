"use client";

/* eslint-disable @next/next/no-img-element -- private signed URLs, not optimisable by next/image */
import { ArrowDown, ArrowUp, ImagePlus, Star, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type DragEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import { cn } from "@/lib/utils";
import { SOURCE_TYPE_LABEL, UPLOAD_SOURCE_TYPES, type SourceType } from "@/modules/commercial/constants";
import { moveId, suggestSampleCode } from "@/modules/commercial/grouping";
import type { ActionState } from "@/modules/knowledge/errors";
import {
  archiveDesignAction,
  addFromLibraryAction,
  archiveSourceAssetAction,
  createDesignAction,
  createDesignPerImageAction,
  linkMasterArtworkAction,
  reorderDesignsAction,
  replaceSourceImageAction,
  setInputModeAction,
  setRepresentativeAction,
  updateDesignAction,
  updateSourceAssetAction,
  uploadSourceImageAction,
} from "@/app/(studio)/smart-template/actions";

export type AssetItem = {
  id: string;
  sourceType: string;
  designId: string | null;
  thumbUrl: string | null;
  originalFilename: string | null;
  width: number;
  height: number;
  masterArtworkId: string | null;
};
export type DesignItem = { id: string; sampleName: string; sampleCode: string | null; representativeId: string | null; images: AssetItem[] };
export type MasterOption = { id: string; code: string; title: string };

/** Shared runner: one server action at a time, honest status, refresh after success. */
function useRunner() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionState | null>(null);
  const run = (fn: () => Promise<ActionState>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok && !r.message ? null : r);
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  return { pending, msg, run, setMsg };
}

// ---------------------------------------------------------------------------
// Upload (multi-file, drag & drop, one request per file, real progress)
// ---------------------------------------------------------------------------
export function SourceUploader({ projectId, designs, readOnly }: { projectId: string; designs: { id: string; label: string }[]; readOnly: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [sourceType, setSourceType] = useState<SourceType>("COMMERCIAL_IMAGE");
  const [designId, setDesignId] = useState("");
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);

  async function upload(files: File[]) {
    if (!files.length || busy) return;
    setErrors([]);
    const errs: string[] = [];
    setBusy({ done: 0, total: files.length });
    for (let i = 0; i < files.length; i++) {
      const fd = new FormData();
      fd.set("projectId", projectId);
      fd.set("sourceType", sourceType);
      if (designId) fd.set("designId", designId);
      fd.set("file", files[i]!);
      try {
        const r = await uploadSourceImageAction(fd);
        if (!r.ok) errs.push(r.message ?? `${files[i]!.name}: không tải lên được.`);
      } catch {
        errs.push(`${files[i]!.name}: lỗi mạng hoặc máy chủ. Hãy thử lại.`);
      }
      setBusy({ done: i + 1, total: files.length });
    }
    setErrors(errs);
    setBusy(null);
    if (input.current) input.current.value = "";
    router.refresh();
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!readOnly) void upload(Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/")));
  };

  if (readOnly) return null;
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cn("rounded-lg border-2 border-dashed p-4", over ? "border-primary bg-primary/5" : "border-border")}
      data-testid="source-uploader"
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Loại ảnh</span>
          <Select value={sourceType} onChange={(e) => setSourceType(e.target.value as SourceType)} className="w-56" data-testid="upload-source-type">
            {UPLOAD_SOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {SOURCE_TYPE_LABEL[t]}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Thêm vào mẫu</span>
          <Select value={designId} onChange={(e) => setDesignId(e.target.value)} className="w-56" data-testid="upload-design">
            <option value="">Chưa phân mẫu</option>
            {designs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </Select>
        </label>
        <input
          ref={input}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          id="source-files"
          aria-label="Ảnh nguồn"
          data-testid="source-files"
          onChange={(e) => void upload(Array.from(e.target.files ?? []))}
        />
        <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={Boolean(busy)}>
          <ImagePlus className="size-4" aria-hidden /> Thêm ảnh
        </Button>
        <span className="text-xs text-muted-foreground">hoặc kéo thả nhiều ảnh vào đây (PNG, JPG, WebP). Ảnh gốc được lưu nguyên vẹn.</span>
      </div>
      {busy ? (
        <p className="mt-3 text-sm" role="status" data-testid="upload-progress">
          <InlineLoader label={`Đang tải ảnh ${Math.min(busy.done + 1, busy.total)}/${busy.total}…`} />
        </p>
      ) : null}
      {errors.length ? (
        <Alert variant="destructive" className="mt-3" data-testid="upload-errors">
          <ul className="list-disc pl-5">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Optional Master Artwork (Artwork Mode)
// ---------------------------------------------------------------------------
export function MasterArtworkPicker({ projectId, masters, designs }: { projectId: string; masters: MasterOption[]; designs: { id: string; label: string }[] }) {
  const { pending, msg, run } = useRunner();
  const [masterId, setMasterId] = useState("");
  const [designId, setDesignId] = useState("");
  if (masters.length === 0) {
    return <p className="text-sm text-muted-foreground" data-testid="no-master">Chưa có Master Artwork đã phê duyệt. Commercial Mode không cần Master Artwork.</p>;
  }
  return (
    <div className="flex flex-wrap items-end gap-3" data-testid="master-picker">
      <Select value={masterId} onChange={(e) => setMasterId(e.target.value)} aria-label="Master Artwork đã duyệt" className="w-72">
        <option value="">— Chọn Master Artwork đã duyệt —</option>
        {masters.map((m) => (
          <option key={m.id} value={m.id}>
            {m.code} · {m.title}
          </option>
        ))}
      </Select>
      <Select value={designId} onChange={(e) => setDesignId(e.target.value)} aria-label="Thêm vào mẫu" className="w-56">
        <option value="">Chưa phân mẫu</option>
        {designs.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
          </option>
        ))}
      </Select>
      <LoadingButton type="button" variant="outline" pending={pending} disabled={!masterId} onClick={() => run(() => linkMasterArtworkAction({ projectId, masterArtworkId: masterId, designId: designId || null }), () => setMasterId(""))}>
        Thêm Master Artwork
      </LoadingButton>
      {msg?.message ? <Alert variant={msg.ok ? "success" : "destructive"}>{msg.message}</Alert> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Grouping board: ungrouped images → designs; representative, order, replace, remove
// ---------------------------------------------------------------------------
function Thumb({ a, selected, onToggle, testId }: { a: AssetItem; selected?: boolean; onToggle?: () => void; testId?: string }) {
  return (
    <figure className={cn("relative overflow-hidden rounded-md border bg-muted", selected && "ring-2 ring-primary")} data-testid={testId}>
      {a.thumbUrl ? <img src={a.thumbUrl} alt={a.originalFilename ?? "Ảnh nguồn"} className="aspect-square w-full object-contain" loading="lazy" /> : <div className="aspect-square w-full" />}
      {onToggle ? (
        <label className="absolute left-1.5 top-1.5 rounded bg-card/90 px-1.5 py-0.5 text-xs">
          <input type="checkbox" checked={Boolean(selected)} onChange={onToggle} aria-label={`Chọn ${a.originalFilename ?? "ảnh"}`} data-testid="select-asset" />
        </label>
      ) : null}
      <figcaption className="truncate px-1.5 py-1 text-[11px] text-muted-foreground" title={a.originalFilename ?? ""}>
        {SOURCE_TYPE_LABEL[a.sourceType as SourceType]} · {a.width}×{a.height}
      </figcaption>
    </figure>
  );
}

function AssetControls({ projectId, a, designs, isRep, readOnly }: { projectId: string; a: AssetItem; designs: { id: string; label: string }[]; isRep: boolean; readOnly: boolean }) {
  const { pending, msg, run } = useRunner();
  const file = useRef<HTMLInputElement>(null);
  if (readOnly) return null;
  return (
    <div className="mt-1 grid gap-1 text-xs" data-testid="asset-controls">
      {a.designId && !isRep ? (
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setRepresentativeAction(projectId, a.designId!, a.id))} data-testid="set-representative">
          <Star className="size-3" aria-hidden /> Chọn làm đại diện
        </Button>
      ) : null}
      <details className="rounded border bg-card px-1.5 py-1" data-testid="asset-menu">
      <summary className="cursor-pointer select-none text-muted-foreground">Tùy chỉnh ảnh</summary>
      <div className="mt-1 grid gap-1">
      <Select
        className="h-8 text-xs"
        aria-label="Chuyển sang mẫu"
        value={a.designId ?? ""}
        disabled={pending}
        onChange={(e) => run(() => updateSourceAssetAction(projectId, a.id, { designId: e.target.value || null }))}
        data-testid="asset-design"
      >
        <option value="">Chưa phân mẫu</option>
        {designs.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
          </option>
        ))}
      </Select>
      {a.masterArtworkId ? null : (
        <Select
          className="h-8 text-xs"
          aria-label="Loại ảnh"
          value={a.sourceType}
          disabled={pending}
          onChange={(e) => run(() => updateSourceAssetAction(projectId, a.id, { sourceType: e.target.value as SourceType }))}
        >
          {UPLOAD_SOURCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {SOURCE_TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
      )}
      <div className="flex flex-wrap gap-1">
        {a.masterArtworkId ? null : (
          <>
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Ảnh thay thế"
              data-testid="replace-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.set("projectId", projectId);
                fd.set("assetId", a.id);
                fd.set("file", f);
                run(() => replaceSourceImageAction(fd));
              }}
            />
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => file.current?.click()}>
              Thay ảnh
            </Button>
          </>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            if (window.confirm("Gỡ liên kết ảnh này khỏi dự án? Ảnh gốc không bị xóa và vẫn nằm trong lịch sử.")) run(() => archiveSourceAssetAction(projectId, a.id));
          }}
          data-testid="unlink-asset"
        >
          <Trash2 className="size-3" aria-hidden /> Gỡ khỏi dự án
        </Button>
      </div>
      </div>
      </details>
      {pending ? <InlineLoader label="Đang lưu…" /> : null}
      {msg?.message ? <p className={msg.ok ? "text-success" : "text-destructive"} role="status">{msg.message}</p> : null}
    </div>
  );
}

function DesignCard({ projectId, d, index, total, order, designs, readOnly }: { projectId: string; d: DesignItem; index: number; total: number; order: string[]; designs: { id: string; label: string }[]; readOnly: boolean }) {
  const { pending, msg, run } = useRunner();
  const [name, setName] = useState(d.sampleName);
  const [code, setCode] = useState(d.sampleCode ?? "");
  const dirty = name !== d.sampleName || code !== (d.sampleCode ?? "");
  const rep = d.images.find((i) => i.id === d.representativeId) ?? d.images[0] ?? null;
  return (
    <li className="rounded-lg border bg-card p-3" data-testid="design-card">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="gold" data-testid="design-position">
          {index + 1}
        </Badge>
        {readOnly ? (
          <span className="font-semibold">
            {d.sampleCode ? `${d.sampleCode} · ` : ""}
            {d.sampleName}
          </span>
        ) : (
          <>
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Mã mẫu" aria-label="Mã mẫu" className="h-8 w-24" maxLength={40} data-testid="design-code" />
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Tên mẫu" className="h-8 w-56" maxLength={120} data-testid="design-name" />
            {dirty ? (
              <LoadingButton type="button" size="sm" pending={pending} onClick={() => run(() => updateDesignAction(projectId, d.id, { sampleName: name, sampleCode: code }))} data-testid="design-save">
                Lưu
              </LoadingButton>
            ) : null}
            <span className="ml-auto flex gap-1">
              <Button type="button" size="sm" variant="ghost" disabled={pending || index === 0} onClick={() => run(() => reorderDesignsAction(projectId, moveId(order, d.id, -1)))} aria-label="Đưa mẫu lên" data-testid="design-up">
                <ArrowUp className="size-3.5" aria-hidden />
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={pending || index === total - 1} onClick={() => run(() => reorderDesignsAction(projectId, moveId(order, d.id, 1)))} aria-label="Đưa mẫu xuống" data-testid="design-down">
                <ArrowDown className="size-3.5" aria-hidden />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  if (window.confirm("Gỡ mẫu này? Ảnh của mẫu sẽ chuyển về nhóm chưa phân mẫu (không bị xóa).")) run(() => archiveDesignAction(projectId, d.id));
                }}
                aria-label="Gỡ mẫu"
              >
                <Trash2 className="size-3.5" aria-hidden />
              </Button>
            </span>
          </>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground" data-testid="design-image-count">
        {d.images.length} ảnh{rep ? " · ảnh đại diện có dấu ★" : " · chưa có ảnh"}
      </p>
      {msg?.message ? <p className={cn("mt-1 text-xs", msg.ok ? "text-success" : "text-destructive")} role="status">{msg.message}</p> : null}
      <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {d.images.map((a) => (
          <li key={a.id} className="relative">
            {rep?.id === a.id ? (
              <span className="absolute right-1.5 top-1.5 z-10 rounded bg-gold px-1.5 text-xs text-white" data-testid="representative-mark" title="Ảnh đại diện">
                ★
              </span>
            ) : null}
            <Thumb a={a} testId="design-image" />
            <AssetControls projectId={projectId} a={a} designs={designs} isRep={rep?.id === a.id} readOnly={readOnly} />
          </li>
        ))}
      </ul>
    </li>
  );
}

export function DesignBoard({ projectId, designs, ungrouped, readOnly }: { projectId: string; designs: DesignItem[]; ungrouped: AssetItem[]; readOnly: boolean }) {
  const { pending, msg, run } = useRunner();
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const options = designs.map((d) => ({ id: d.id, label: `${d.sampleCode ? `${d.sampleCode} · ` : ""}${d.sampleName}` }));
  const order = designs.map((d) => d.id);
  const suggested = suggestSampleCode(designs.map((d) => d.sampleCode));
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="grid gap-5">
      <section aria-labelledby="ungrouped-title" data-testid="ungrouped">
        <h3 id="ungrouped-title" className="mb-2 text-sm font-semibold">
          Ảnh chưa phân mẫu ({ungrouped.length})
        </h3>
        {ungrouped.length === 0 ? (
          <p className="text-sm text-muted-foreground">Không có ảnh nào chưa phân mẫu.</p>
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {ungrouped.map((a) => (
                <li key={a.id}>
                  <Thumb a={a} selected={selected.includes(a.id)} onToggle={readOnly ? undefined : () => toggle(a.id)} testId="ungrouped-image" />
                  <AssetControls projectId={projectId} a={a} designs={options} isRep={false} readOnly={readOnly} />
                </li>
              ))}
            </ul>
            {!readOnly ? (
              <div className="mt-3 grid gap-2 rounded-md bg-muted/60 p-3" data-testid="group-form">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>
                    Đã chọn <strong data-testid="selected-count">{selected.length}</strong> / {ungrouped.length} ảnh
                  </span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(selected.length === ungrouped.length ? [] : ungrouped.map((a) => a.id))} data-testid="select-all">
                    {selected.length === ungrouped.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-full text-xs font-medium text-muted-foreground sm:w-auto">A · Mỗi ảnh là một mẫu riêng</span>
                  <LoadingButton
                    type="button"
                    size="sm"
                    variant="outline"
                    pending={pending}
                    disabled={selected.length === 0}
                    onClick={() => run(() => createDesignPerImageAction(projectId, selected), () => setSelected([]))}
                    data-testid="design-per-image"
                  >
                    Tạo {selected.length || ""} mẫu riêng
                  </LoadingButton>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                <span className="w-full text-xs font-medium text-muted-foreground sm:w-auto">B · Gộp nhiều ảnh vào cùng một mẫu</span>
                <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={suggested || "Mã mẫu"} aria-label="Mã mẫu mới" className="h-9 w-28" maxLength={40} data-testid="new-design-code" />
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên mẫu, ví dụ: Tuần lộc" aria-label="Tên mẫu mới" className="h-9 w-60" maxLength={120} data-testid="new-design-name" />
                <LoadingButton
                  type="button"
                  size="sm"
                  pending={pending}
                  disabled={selected.length === 0 || !name.trim()}
                  onClick={() =>
                    run(
                      () => createDesignAction(projectId, { sampleName: name, sampleCode: code || suggested }, selected),
                      () => {
                        setSelected([]);
                        setName("");
                        setCode("");
                      },
                    )
                  }
                  data-testid="create-design"
                >
                  Gộp thành một mẫu
                </LoadingButton>
                </div>
                <p className="text-xs text-muted-foreground">Ứng dụng không tự đoán hai ảnh có cùng thiết kế; bạn quyết định cách phân nhóm.</p>
              </div>
            ) : null}
          </>
        )}
        {msg?.message ? <Alert variant={msg.ok ? "success" : "destructive"} className="mt-2">{msg.message}</Alert> : null}
      </section>
      <section aria-labelledby="designs-title">
        <h3 id="designs-title" className="mb-2 text-sm font-semibold">
          Mẫu sản phẩm ({designs.length})
        </h3>
        {designs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có mẫu. Chọn ảnh ở trên rồi dùng cách A (mỗi ảnh một mẫu) hoặc B (gộp nhiều ảnh vào một mẫu).</p>
        ) : (
          <ol className="grid gap-3" data-testid="designs">
            {designs.map((d, i) => (
              <DesignCard key={`${d.id}-${d.sampleName}-${d.sampleCode}`} projectId={projectId} d={d} index={i} total={designs.length} order={order} designs={options} readOnly={readOnly} />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ST-A.1: image-source mode at the top of the project
// ---------------------------------------------------------------------------
export function InputModeSwitch({ projectId, mode, readOnly }: { projectId: string; mode: string; readOnly: boolean }) {
  const { pending, msg, run } = useRunner();
  const options = [
    { id: "COMMERCIAL", label: "Ảnh thương mại / Lifestyle" },
    { id: "ARTWORK", label: "Master Artwork" },
  ] as const;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="input-mode-switch">
      <span className="text-sm text-muted-foreground">Nguồn hình ảnh:</span>
      <div role="radiogroup" aria-label="Nguồn hình ảnh" className="inline-flex rounded-[var(--radius-control)] border bg-card p-0.5">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mode === o.id}
            disabled={readOnly || pending || mode === o.id}
            onClick={() => run(() => setInputModeAction(projectId, o.id))}
            className={cn("rounded-[calc(var(--radius-control)-2px)] px-3 py-1.5 text-sm", mode === o.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted disabled:hover:bg-transparent")}
            data-testid={`mode-${o.id}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {pending ? <InlineLoader label="Đang lưu…" /> : null}
      {msg?.message ? <span className={cn("text-xs", msg.ok ? "text-success" : "text-destructive")}>{msg.message}</span> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ST-A.1: pick images from the existing commercial asset library (same files, no copy)
// ---------------------------------------------------------------------------
export type LibraryItem = { id: string; projectName: string; originalFilename: string | null; thumbUrl: string | null; width: number; height: number };

export function LibraryPicker({ projectId, items }: { projectId: string; items: LibraryItem[] }) {
  const { pending, msg, run } = useRunner();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <div data-testid="library-picker">
      <Button type="button" variant="outline" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="library-open">
        Chọn từ kho hiện có ({items.length})
      </Button>
      {open ? (
        <div className="mt-3 rounded-md border bg-card p-3">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Kho chưa có ảnh nào ngoài dự án này.</p>
          ) : (
            <>
              <ul className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4 xl:grid-cols-6">
                {items.map((i) => (
                  <li key={i.id}>
                    <label className={cn("block cursor-pointer overflow-hidden rounded-md border bg-muted", picked.includes(i.id) && "ring-2 ring-primary")}>
                      {i.thumbUrl ? <img src={i.thumbUrl} alt={i.originalFilename ?? "Ảnh trong kho"} className="aspect-square w-full object-contain" loading="lazy" /> : <div className="aspect-square" />}
                      <span className="flex items-center gap-1 truncate px-1.5 py-1 text-[11px] text-muted-foreground" title={i.projectName}>
                        <input type="checkbox" checked={picked.includes(i.id)} onChange={() => setPicked((p) => (p.includes(i.id) ? p.filter((x) => x !== i.id) : [...p, i.id]))} data-testid="library-item" />
                        {i.projectName}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex items-center gap-2">
                <LoadingButton type="button" size="sm" pending={pending} disabled={picked.length === 0} onClick={() => run(() => addFromLibraryAction(projectId, picked), () => setPicked([]))} data-testid="library-add">
                  Thêm {picked.length || ""} ảnh vào dự án
                </LoadingButton>
                <span className="text-xs text-muted-foreground">Dùng lại tệp gốc trong kho, không sao chép, không thay đổi dự án khác.</span>
              </div>
            </>
          )}
          {msg?.message ? <Alert variant={msg.ok ? "success" : "destructive"} className="mt-2">{msg.message}</Alert> : null}
        </div>
      ) : null}
    </div>
  );
}
