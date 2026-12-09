"use client";

import { CloudUpload, ImageIcon, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { ProcessingStatus, type StageState } from "@/components/ui/loading";
import { PRODUCT_SHAPE_LABEL, type ProductShape } from "@/modules/commercial/constants";
import { ARTWORK_ACCEPT, ARTWORK_TYPES, checkCompatibility, compatibilitySummary, ratioInfo, type RatioInfo, type TemplateRef } from "@/modules/commercial/artwork-input";
import type { ArtworkChoice } from "@/modules/commercial/artwork-source";
import { listArtworkChoicesAction } from "@/app/(studio)/smart-template/actions";

export type ArtworkSelection =
  | { source: "FILE"; file: File; url: string; name: string; width: number; height: number; ratio: RatioInfo; shape: null }
  | { source: "LIBRARY"; masterArtworkId: string; code: string; statusLabel: string; url: string | null; name: string; width: number; height: number; ratio: RatioInfo; shape: string | null };

const MAX_BYTES = 30 * 1024 * 1024;
const STAGES = ["Đang đọc Artwork", "Đang nhận diện tỷ lệ", "Đang kiểm tra Template tương thích", "Đã sẵn sàng"] as const;

/** Reads the real pixel size of an image (decoding it in the browser). */
function decode(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => (img.naturalWidth && img.naturalHeight ? resolve({ width: img.naturalWidth, height: img.naturalHeight }) : reject(new Error("Ảnh không có kích thước hợp lệ.")));
    img.onerror = () => reject(new Error("Không đọc được ảnh (tệp hỏng hoặc không phải ảnh)."));
    img.src = url;
  });
}

/**
 * Reusable Artwork input (V1.4 PT-01.1): drag & drop / file picker / Kho Artwork, real size + ratio detection, STRICT
 * template compatibility (warning only; never crops, stretches or pads). The source file is never modified and a
 * local file is never uploaded by this component.
 */
export function ArtworkUpload({
  templates,
  onChange,
  disabled = false,
  title = "Nạp Artwork",
  compact = false,
}: {
  templates: TemplateRef[];
  onChange: (s: ArtworkSelection | null) => void;
  disabled?: boolean;
  title?: string;
  /** Narrow places (Template Editor side panel): thumbnail above the details. */
  compact?: boolean;
}) {
  const [sel, setSel] = useState<ArtworkSelection | null>(null);
  const [stages, setStages] = useState<StageState[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [picker, setPicker] = useState(false);
  const lastInput = useRef<File | ArtworkChoice | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = stages !== null && stages.includes("ACTIVE");
  const compat = useMemo(() => (sel ? checkCompatibility(sel, templates) : []), [sel, templates]);
  const summary = compatibilitySummary(compat);

  const step = (i: number, state: StageState) => setStages((s) => (s ?? STAGES.map(() => "PENDING" as StageState)).map((x, k) => (k < i ? "DONE" : k === i ? state : x)));

  const apply = (next: ArtworkSelection | null) => {
    setSel((old) => {
      if (old?.source === "FILE" && old.url !== next?.url) URL.revokeObjectURL(old.url);
      return next;
    });
    onChange(next);
  };

  const fromFile = async (file: File) => {
    lastInput.current = file;
    setError(null);
    setStages(STAGES.map(() => "PENDING"));
    step(0, "ACTIVE");
    let url: string | null = null;
    try {
      if (!(ARTWORK_TYPES as readonly string[]).includes(file.type)) throw new Error("Chỉ nhận PNG, JPG hoặc WebP.");
      if (file.size > MAX_BYTES) throw new Error("Tệp lớn hơn 30 MB.");
      url = URL.createObjectURL(file);
      const size = await decode(url);
      step(1, "ACTIVE");
      const ratio = ratioInfo(size.width, size.height);
      step(2, "ACTIVE");
      step(3, "DONE");
      apply({ source: "FILE", file, url, name: file.name, width: size.width, height: size.height, ratio, shape: null });
    } catch (e) {
      if (url) URL.revokeObjectURL(url);
      setError(e instanceof Error ? e.message : "Không đọc được Artwork.");
      setStages((s) => s?.map((x) => (x === "ACTIVE" ? "ERROR" : x)) ?? null);
    }
  };

  const fromLibrary = async (c: ArtworkChoice) => {
    lastInput.current = c;
    setPicker(false);
    setError(null);
    setStages(STAGES.map(() => "PENDING"));
    step(0, "ACTIVE");
    try {
      let size = c.width && c.height ? { width: c.width, height: c.height } : null;
      if (!size && c.thumbUrl) size = await decode(c.thumbUrl);
      if (!size) throw new Error("Artwork này chưa có kích thước đã lưu.");
      step(1, "ACTIVE");
      const ratio = ratioInfo(size.width, size.height);
      step(2, "ACTIVE");
      step(3, "DONE");
      apply({ source: "LIBRARY", masterArtworkId: c.id, code: c.code, statusLabel: c.statusLabel, url: c.thumbUrl, name: c.title, width: size.width, height: size.height, ratio, shape: c.shape });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được Artwork.");
      setStages((s) => s?.map((x) => (x === "ACTIVE" ? "ERROR" : x)) ?? null);
    }
  };

  const retry = () => {
    const l = lastInput.current;
    if (!l) return;
    if (l instanceof File) void fromFile(l);
    else void fromLibrary(l);
  };
  const remove = () => {
    apply(null);
    setStages(null);
    setError(null);
    lastInput.current = null;
  };

  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (disabled || busy) return;
      e.preventDefault();
      setDrag(true);
    },
    onDragLeave: () => setDrag(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(false);
      const f = e.dataTransfer.files?.[0];
      if (f && !disabled && !busy) void fromFile(f);
    },
  };

  return (
    <div className="grid min-w-0 gap-2" data-testid="artwork-upload" {...dropProps}>
      <input
        ref={fileRef}
        type="file"
        accept={ARTWORK_ACCEPT}
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void fromFile(f);
        }}
        data-testid="artwork-file"
      />
      {!sel ? (
        <div
          className={`grid justify-items-center gap-2 rounded-xl border-2 border-dashed bg-card px-4 py-6 text-center transition-colors ${drag ? "border-primary bg-primary/5" : "border-border"}`}
          data-testid="artwork-dropzone"
          data-drag={drag ? "true" : "false"}
        >
          <CloudUpload className="size-10 text-primary" aria-hidden />
          <p className="text-base font-semibold">{title}</p>
          <p className="text-sm text-muted-foreground">Kéo thả ảnh hoặc chọn từ máy tính</p>
          <p className="text-xs text-muted-foreground">PNG / JPG / WebP</p>
          <Button type="button" disabled={disabled || busy} onClick={() => fileRef.current?.click()} data-testid="artwork-pick">
            <Plus className="size-4" aria-hidden /> Chọn Artwork
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={disabled || busy} onClick={() => setPicker(true)} data-testid="artwork-library-open">
            <ImageIcon className="size-4" aria-hidden /> Chọn từ Kho Artwork
          </Button>
        </div>
      ) : (
        <div className={`grid gap-3 rounded-xl border bg-card p-3 ${compact ? "" : "sm:grid-cols-[160px_minmax(0,1fr)]"} ${drag ? "border-primary" : ""}`} data-testid="artwork-preview">
          <div className="mx-auto flex aspect-square w-full max-w-[200px] items-center justify-center overflow-hidden rounded-md border bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:12px_12px]">
            {sel.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sel.url} alt={sel.name} className="max-h-full max-w-full object-contain" data-testid="artwork-thumb" />
            ) : (
              <ImageIcon className="size-8 text-muted-foreground" aria-hidden />
            )}
          </div>
          <div className="grid min-w-0 content-start gap-1.5 text-xs">
            <p className="truncate text-sm font-semibold" data-testid="artwork-name" title={sel.name}>
              {sel.name}
            </p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 break-words">
              <dt className="text-muted-foreground">Nguồn</dt>
              <dd data-testid="artwork-source">{sel.source === "FILE" ? "Máy tính (không lưu lên hệ thống)" : `Kho Artwork · ${sel.code} · ${sel.statusLabel}`}</dd>
              <dt className="text-muted-foreground">Kích thước</dt>
              <dd data-testid="artwork-size">
                {sel.width} × {sel.height} px
              </dd>
              <dt className="text-muted-foreground">Tỷ lệ</dt>
              <dd data-testid="artwork-ratio">
                {sel.ratio.group} · {sel.ratio.decimal.toFixed(3)} : 1
              </dd>
              {sel.shape ? (
                <>
                  <dt className="text-muted-foreground">Hình dạng</dt>
                  <dd data-testid="artwork-shape">{PRODUCT_SHAPE_LABEL[sel.shape as ProductShape] ?? sel.shape} (theo dữ liệu Kho Artwork)</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">Trạng thái</dt>
              <dd>
                <Badge variant="success" data-testid="artwork-status">
                  Đã sẵn sàng
                </Badge>
              </dd>
              <dt className="text-muted-foreground">Template</dt>
              <dd className="grid gap-1">
                <Badge variant={summary.tone} className="w-fit max-w-full whitespace-normal" data-testid="artwork-compat">
                  {summary.label}
                </Badge>
                {compat.length ? (
                  <ul className="grid gap-0.5" data-testid="artwork-compat-list">
                    {compat.slice(0, 6).map((c) => (
                      <li key={c.template.id} className={c.compatible ? "text-success" : "text-amber-700"}>
                        {c.template.label}: {c.note}
                      </li>
                    ))}
                    {compat.length > 6 ? <li className="text-muted-foreground">… và {compat.length - 6} Template khác</li> : null}
                  </ul>
                ) : null}
              </dd>
            </dl>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={() => fileRef.current?.click()} data-testid="artwork-replace">
                <RefreshCw className="size-3.5" aria-hidden /> Thay ảnh
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={disabled || busy} onClick={() => setPicker(true)}>
                <ImageIcon className="size-3.5" aria-hidden /> Kho Artwork
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={disabled || busy} onClick={remove} data-testid="artwork-remove">
                <Trash2 className="size-3.5" aria-hidden /> Gỡ ảnh
              </Button>
            </div>
          </div>
        </div>
      )}
      {stages && busy ? <ProcessingStatus title="Đang xử lý Artwork" stages={STAGES.map((label, i) => ({ label, state: stages[i]! }))} /> : null}
      {error ? (
        <Alert variant="destructive" data-testid="artwork-error">
          <span className="flex flex-wrap items-center gap-2">
            {error}
            <Button type="button" size="sm" variant="outline" onClick={retry} data-testid="artwork-retry">
              Thử lại
            </Button>
          </span>
        </Alert>
      ) : null}
      {picker ? <LibraryPicker onClose={() => setPicker(false)} onPick={(c) => void fromLibrary(c)} /> : null}
    </div>
  );
}

/** Kho Artwork picker: search by name / code, thumbnails, approval status, filters by stored shape and ratio group. */
function LibraryPicker({ onClose, onPick }: { onClose: () => void; onPick: (c: ArtworkChoice) => void }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ArtworkChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shape, setShape] = useState("");
  const [group, setGroup] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    const id = setTimeout(
      () =>
        start(async () => {
          const r = await listArtworkChoicesAction(q || null);
          if (r.ok) {
            setItems(r.items ?? []);
            setError(null);
          } else setError(r.message ?? "Không tải được Kho Artwork.");
        }),
      q ? 300 : 0,
    );
    return () => clearTimeout(id);
  }, [q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const groupOf = (c: ArtworkChoice) => (c.width && c.height ? ratioInfo(c.width, c.height).group : "Chưa rõ tỷ lệ");
  const shapes = Array.from(new Set((items ?? []).map((c) => c.shape).filter((s): s is string => Boolean(s))));
  const groups = Array.from(new Set((items ?? []).map(groupOf)));
  const shown = (items ?? []).filter((c) => (!shape || c.shape === shape) && (!group || groupOf(c) === group));
  return (
    <div role="dialog" aria-modal="true" aria-label="Chọn từ Kho Artwork" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose} data-testid="artwork-library">
      <div className="grid max-h-[85vh] w-full max-w-3xl grid-rows-[auto_auto_minmax(0,1fr)] gap-3 rounded-xl bg-background p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Chọn từ Kho Artwork</h3>
          <Button type="button" size="sm" variant="ghost" onClick={onClose} aria-label="Đóng">
            <X className="size-4" aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="relative min-w-56 flex-1">
            <Search className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên hoặc mã Artwork" className="h-9 pl-8" autoFocus data-testid="artwork-library-search" />
          </span>
          {shapes.length ? (
            <Select value={shape} onChange={(e) => setShape(e.target.value)} className="h-9 w-40 text-xs" aria-label="Lọc hình dạng">
              <option value="">Mọi hình dạng</option>
              {shapes.map((s) => (
                <option key={s} value={s}>
                  {PRODUCT_SHAPE_LABEL[s as ProductShape] ?? s}
                </option>
              ))}
            </Select>
          ) : null}
          {groups.length > 1 ? (
            <Select value={group} onChange={(e) => setGroup(e.target.value)} className="h-9 w-44 text-xs" aria-label="Lọc tỷ lệ">
              <option value="">Mọi tỷ lệ</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
          ) : null}
        </div>
        <div className="overflow-auto">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          {items === null || (pending && !items.length) ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Đang tải Kho Artwork…</p>
          ) : !shown.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground" data-testid="artwork-library-empty">
              {items.length ? "Không có Artwork phù hợp bộ lọc." : "Kho Artwork chưa có Artwork đã phê duyệt."}
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {shown.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={!c.selectable}
                    onClick={() => onPick(c)}
                    className="grid w-full gap-1 rounded-md border p-2 text-left text-xs hover:border-primary disabled:cursor-not-allowed disabled:opacity-50"
                    data-testid="artwork-library-item"
                  >
                    <span className="flex aspect-square items-center justify-center overflow-hidden rounded bg-muted">
                      {c.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.thumbUrl} alt={c.title} className="max-h-full max-w-full object-contain" />
                      ) : (
                        <ImageIcon className="size-6 text-muted-foreground" aria-hidden />
                      )}
                    </span>
                    <span className="truncate font-medium">{c.title}</span>
                    <span className="text-muted-foreground">{c.code}</span>
                    <span className="flex flex-wrap gap-1">
                      <Badge variant={c.selectable ? "success" : "outline"}>{c.statusLabel}</Badge>
                      {c.width && c.height ? <Badge variant="outline">{groupOf(c)}</Badge> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
