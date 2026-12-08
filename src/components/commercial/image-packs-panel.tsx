"use client";

/* eslint-disable @next/next/no-img-element -- private signed URLs / local object URLs */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type DragEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import { cn } from "@/lib/utils";
import { MATERIAL_LABEL, PRODUCT_SHAPES, PRODUCT_SHAPE_LABEL, type MaterialCode } from "@/modules/commercial/constants";
import {

  MANUAL_QC_ITEMS,
  PACK_SLOTS,
  PACK_THEMES,
  PACK_THEME_LABEL,
  SLOT_EXPECTATION,
  packStatus,
  planBulkUpload,
  resolveImagePack,
  slotStatus,
  type AutoQcCheck,
  type ManualQc,
  type PackTheme,
  type ResolverPack,
  type SlotStatusInput,
} from "@/modules/commercial/image-packs";
import type { SectionCode } from "@/modules/commercial/material-sections";
import type { ActionState } from "@/modules/knowledge/errors";
import {
  approveImagePackVersionAction,
  approveSlotCopyAction,
  archiveImagePackAction,
  createImagePackAction,
  duplicateImagePackAction,
  newImagePackVersionAction,
  reviewImagePackImageAction,
  saveImageManualQcAction,
  saveSlotCopyAction,
  setDefaultImagePackAction,
  setImagePackCoverAction,
  updateImagePackMetaAction,
  uploadImagePackImageAction,
} from "@/app/(studio)/smart-template/actions";
import { SaveIndicator, useAutoSave } from "./material-tabs";

export type PackCardView = {
  id: string;
  name: string;
  themeCode: string;
  customTheme: string | null;
  isDefault: boolean;
  status: string;
  coverUrl: string | null;
  currentVersion: { versionNumber: number; status: string } | null;
  approvedVersionNumber: number | null;
  filled: number;
  approvedImages: number;
};
export type PackImageView = {
  id: string;
  originalFilename: string | null;
  width: number;
  height: number;
  mimeType: string;
  fileSizeBytes: number;
  thumbUrl: string | null;
  previewUrl: string | null;
  standardUrl: string | null;
  originalUrl: string | null;
  autoQc: AutoQcCheck[];
  manualQc: ManualQc;
  approvalStatus: string;
  reviewNote: string | null;
};
export type PackWorkspaceView = {
  pack: { id: string; name: string; themeCode: string; customTheme: string | null; isDefault: boolean; status: string; revision: number; coverImageId: string | null; shapes: string[]; compatibilityNote: string | null };
  versions: { id: string; versionNumber: number; status: string; approvedAt: string | null }[];
  version: { id: string; versionNumber: number; status: string };
  slots: { id: string; slotCode: string; imageId: string | null; copyOverride: Record<string, string> | null; copyApproval: string }[];
  images: PackImageView[];
  sections: { code: string; name: string; headline: string | null; emphasis: string | null; shortDescription: string | null; contentApproval: string; technicalVerification: string }[];
};

const themeName = (p: { themeCode: string; customTheme: string | null }) => (p.themeCode === "CUSTOM" ? `Tùy chỉnh · ${p.customTheme ?? ""}` : PACK_THEME_LABEL[p.themeCode as PackTheme]);
const VERSION_BADGE: Record<string, { label: string; variant: "success" | "warning" | "outline" }> = {
  DRAFT: { label: "Bản nháp", variant: "warning" },
  APPROVED: { label: "Đã duyệt", variant: "success" },
  SUPERSEDED: { label: "Đã thay thế", variant: "outline" },
};

function useRunner() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionState | null>(null);
  const run = (fn: () => Promise<ActionState>, after?: (r: ActionState) => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok && !r.message ? null : r);
      if (r.ok) {
        after?.(r);
        router.refresh();
      }
    });
  return { pending, msg, run, setMsg };
}

// ---------------------------------------------------------------------------
// A. Pack list + create
// ---------------------------------------------------------------------------
function PackList({ code, packs, selectedId, readOnly }: { code: string; packs: PackCardView[]; selectedId: string | null; readOnly: boolean }) {
  const router = useRouter();
  const { pending, msg, run } = useRunner();
  const [theme, setTheme] = useState<PackTheme>("NEUTRAL");
  const [name, setName] = useState("");
  const [custom, setCustom] = useState("");
  return (
    <div className="grid gap-3">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" data-testid="pack-list">
        {packs.map((p) => (
          <li key={p.id}>
            <Link
              href={`?tab=bo-anh&pack=${p.id}`}
              scroll={false}
              className={cn("block overflow-hidden rounded-lg border bg-card transition-colors hover:border-primary/60", selectedId === p.id && "ring-2 ring-primary", p.status === "ARCHIVED" && "opacity-60")}
              data-testid="pack-card"
            >
              <div className="aspect-square bg-muted">
                {p.coverUrl ? <img src={p.coverUrl} alt={p.name} className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Chưa có ảnh đại diện</div>}
              </div>
              <div className="grid gap-1 p-2 text-xs">
                <span className="truncate text-sm font-semibold" title={p.name}>
                  {p.isDefault ? "★ " : ""}
                  {p.name}
                </span>
                <span className="text-muted-foreground">{themeName(p)}</span>
                <span className="flex flex-wrap gap-1">
                  {p.currentVersion ? <Badge variant={VERSION_BADGE[p.currentVersion.status]!.variant}>v{p.currentVersion.versionNumber} · {VERSION_BADGE[p.currentVersion.status]!.label}</Badge> : null}
                  {p.status === "ARCHIVED" ? <Badge variant="outline">Lưu trữ</Badge> : null}
                </span>
                <span data-testid="pack-card-counts">
                  {p.filled}/8 ảnh · {p.approvedImages}/8 đã duyệt
                </span>
              </div>
            </Link>
          </li>
        ))}
        {!packs.length ? <li className="col-span-full text-sm text-muted-foreground">Chưa có bộ ảnh thương mại nào cho chất liệu này.</li> : null}
      </ul>
      {!readOnly ? (
        <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-3" data-testid="pack-create">
          <span className="w-full text-sm font-medium">Tạo bộ ảnh mới</span>
          <Select value={theme} onChange={(e) => setTheme(e.target.value as PackTheme)} aria-label="Concept" className="h-9 w-56" data-testid="pack-create-theme">
            {PACK_THEMES.map((t) => (
              <option key={t} value={t}>
                {PACK_THEME_LABEL[t]}
              </option>
            ))}
          </Select>
          {theme === "CUSTOM" ? <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Tên concept" aria-label="Tên concept tùy chỉnh" className="h-9 w-44" maxLength={80} data-testid="pack-create-custom" /> : null}
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên bộ ảnh, ví dụ: Silicon Neutral Living Premium" aria-label="Tên bộ ảnh" className="h-9 min-w-72 flex-1" maxLength={120} data-testid="pack-create-name" />
          <LoadingButton
            type="button"
            size="sm"
            pending={pending}
            disabled={!name.trim() || (theme === "CUSTOM" && !custom.trim())}
            onClick={() =>
              run(
                () => createImagePackAction(code, { themeCode: theme, customTheme: custom, name }),
                (r) => {
                  setName("");
                  setCustom("");
                  const id = (r as ActionState & { id?: string }).id;
                  if (id) router.push(`?tab=bo-anh&pack=${id}`, { scroll: false });
                },
              )
            }
            data-testid="pack-create-submit"
          >
            Tạo bộ ảnh
          </LoadingButton>
          {msg?.message ? <p className={cn("w-full text-xs", msg.ok ? "text-success" : "text-destructive")}>{msg.message}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// F. Smart bulk upload (≤ 8 files; name detection; preview; one request per file; retry failed)
// ---------------------------------------------------------------------------
type Staged = { key: string; file: File; url: string; slot: SectionCode | null; detected: SectionCode | null; state: "READY" | "UPLOADING" | "DONE" | "ERROR"; error?: string; confirmed: boolean };

function BulkUpload({ code, packId, filledSlots, onStagedChange, assignRef }: { code: MaterialCode; packId: string; filledSlots: SectionCode[]; onStagedChange: (n: number) => void; assignRef: React.MutableRefObject<((key: string, slot: SectionCode) => void) | null> }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [staged, setStaged] = useState<Staged[]>([]);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [over, setOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const plan = useMemo(() => planBulkUpload(staged.filter((s) => s.state !== "DONE").map((s) => ({ filename: s.file.name, slot: s.slot })), code, filledSlots), [staged, code, filledSlots]);
  useEffect(() => onStagedChange(staged.filter((s) => s.state !== "DONE").length), [staged, onStagedChange]);
  useEffect(() => () => staged.forEach((s) => URL.revokeObjectURL(s.url)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    assignRef.current = (key, slot) => setStaged((cur) => cur.map((s) => (s.key === key ? { ...s, slot, confirmed: false } : s)));
  }, [assignRef]);

  const add = (files: File[]) => {
    const images = files.filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type));
    const open = staged.filter((s) => s.state !== "DONE");
    const room = 8 - open.length;
    setNotice(images.length > room ? `Tối đa 8 ảnh mỗi lần nạp: đã bỏ qua ${images.length - room} tệp.` : images.length < files.length ? "Chỉ nhận PNG, JPG, WebP." : null);
    const next = images.slice(0, Math.max(room, 0)).map((file) => {
      const d = planBulkUpload([{ filename: file.name }], code, []).planned[0]!;
      return { key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`, file, url: URL.createObjectURL(file), slot: d.slot, detected: d.slot, state: "READY" as const, confirmed: false };
    });
    setStaged((cur) => [...cur.filter((s) => s.state !== "DONE"), ...next]);
    if (input.current) input.current.value = "";
  };
  const visible = staged.filter((s) => s.state !== "DONE");
  const rows = visible.map((s, i) => ({ s, p: plan.planned[i]! }));
  const savable = rows.filter(({ s, p }) => s.state !== "UPLOADING" && s.slot && (!p.needsConfirmation || s.confirmed));

  async function upload(list: typeof rows) {
    setBusy({ done: 0, total: list.length });
    for (let i = 0; i < list.length; i++) {
      const { s } = list[i]!;
      setStaged((cur) => cur.map((x) => (x.key === s.key ? { ...x, state: "UPLOADING", error: undefined } : x)));
      const fd = new FormData();
      fd.set("materialCode", code);
      fd.set("packId", packId);
      fd.set("slotCode", s.slot!);
      if (s.detected) fd.set("detectedSlot", s.detected);
      fd.set("file", s.file);
      let r: ActionState;
      try {
        r = await uploadImagePackImageAction(fd);
      } catch {
        r = { ok: false, message: "Lỗi mạng hoặc máy chủ. Có thể thử lại." };
      }
      setStaged((cur) => cur.map((x) => (x.key === s.key ? { ...x, state: r.ok ? "DONE" : "ERROR", error: r.ok ? undefined : r.message } : x)));
      setBusy({ done: i + 1, total: list.length });
    }
    setBusy(null);
    router.refresh();
  }

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        add(Array.from(e.dataTransfer.files));
      }}
      className={cn("grid gap-3 rounded-lg border-2 border-dashed p-3", over ? "border-primary bg-primary/5" : "border-border")}
      data-testid="pack-bulk-upload"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Ảnh bộ ảnh thương mại" data-testid="pack-files" onChange={(e) => add(Array.from(e.target.files ?? []))} />
        <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={Boolean(busy)}>
          Chọn tối đa 8 ảnh
        </Button>
        <span className="text-xs text-muted-foreground">
          hoặc kéo thả. Tên file như <code>S01-surface.png</code>, <code>B03…</code>, <code>F08…</code> được tự nhận diện; không gán theo thứ tự file. Chuẩn: PNG 800 × 800, chừa 80 px phía trên cho logo.
        </span>
      </div>
      {notice ? <p className="text-xs text-warning">{notice}</p> : null}
      {rows.length ? (
        <>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" data-testid="pack-staged">
            {rows.map(({ s, p }) => (
              <li
                key={s.key}
                draggable={s.state === "READY" || s.state === "ERROR"}
                onDragStart={(e: DragEvent) => e.dataTransfer.setData("text/staged-key", s.key)}
                className={cn("flex gap-2 rounded-md border bg-card p-2 text-xs", !s.slot && "border-warning", s.state === "ERROR" && "border-destructive")}
                data-testid="pack-staged-item"
              >
                <img src={s.url} alt={s.file.name} className="size-16 shrink-0 rounded object-cover" />
                <div className="grid min-w-0 flex-1 gap-1">
                  <span className="truncate font-medium" title={s.file.name}>
                    {s.file.name}
                  </span>
                  <Select
                    className="h-8 text-xs"
                    value={s.slot ?? ""}
                    aria-label={`Vị trí cho ${s.file.name}`}
                    onChange={(e) => setStaged((cur) => cur.map((x) => (x.key === s.key ? { ...x, slot: (e.target.value || null) as SectionCode | null, confirmed: false } : x)))}
                    data-testid="pack-staged-slot"
                  >
                    <option value="">Chưa phân loại</option>
                    {PACK_SLOTS.map((sl) => (
                      <option key={sl.code} value={sl.code}>
                        {sl.code} · {sl.name}
                      </option>
                    ))}
                  </Select>
                  {p.warnings.map((w, i) => (
                    <span key={i} className="text-warning" data-testid="pack-staged-warning">
                      {w}
                    </span>
                  ))}
                  {p.needsConfirmation && s.slot ? (
                    <label className="inline-flex items-center gap-1">
                      <input type="checkbox" checked={s.confirmed} onChange={(e) => setStaged((cur) => cur.map((x) => (x.key === s.key ? { ...x, confirmed: e.target.checked } : x)))} data-testid="pack-staged-confirm" />
                      Xác nhận
                    </label>
                  ) : null}
                  {s.state === "UPLOADING" ? <InlineLoader label="Đang tải…" /> : null}
                  {s.state === "ERROR" ? (
                    <span className="text-destructive" data-testid="pack-staged-error">
                      {s.error}{" "}
                      <button type="button" className="underline" onClick={() => void upload([{ s, p }])} data-testid="pack-staged-retry">
                        Thử lại
                      </button>
                    </span>
                  ) : null}
                  <button type="button" className="justify-self-start text-muted-foreground underline" onClick={() => setStaged((cur) => cur.filter((x) => x.key !== s.key))}>
                    Bỏ
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <LoadingButton type="button" pending={Boolean(busy)} disabled={!savable.length} onClick={() => void upload(savable)} data-testid="pack-upload-save">
              Lưu {savable.length} ảnh vào bản nháp
            </LoadingButton>
            {busy ? <span role="status" data-testid="pack-upload-progress"><InlineLoader label={`Đang tải ảnh ${Math.min(busy.done + 1, busy.total)}/${busy.total}…`} /></span> : null}
            {plan.unassigned ? <span className="text-xs text-warning">{plan.unassigned} ảnh chưa phân loại: chọn vị trí hoặc kéo vào ô tương ứng bên dưới.</span> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// G–J. Slot grid 4 × 2, preview, replace, QC, approval, own wording
// ---------------------------------------------------------------------------
function Lightbox({ image, onClose }: { image: PackImageView; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Xem ảnh lớn" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6" onClick={onClose} data-testid="pack-lightbox">
      <div className="grid max-h-full gap-2" onClick={(e) => e.stopPropagation()}>
        <img src={image.previewUrl ?? image.thumbUrl ?? ""} alt={image.originalFilename ?? "Ảnh"} className="max-h-[80vh] max-w-[80vw] object-contain" />
        <div className="flex flex-wrap items-center gap-3 text-xs text-white">
          <span>
            {image.originalFilename} · {image.width} × {image.height} · {(image.fileSizeBytes / 1024).toFixed(0)} KB
          </span>
          {image.originalUrl ? (
            <a href={image.originalUrl} target="_blank" rel="noreferrer" className="underline">
              Mở ảnh gốc
            </a>
          ) : null}
          {image.standardUrl ? (
            <a href={image.standardUrl} target="_blank" rel="noreferrer" className="underline">
              Bản chuẩn 800 × 800
            </a>
          ) : null}
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </div>
  );
}

const STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
  "image:MISSING": { label: "Chưa có ảnh", variant: "outline" },
  "image:PENDING": { label: "Ảnh chờ duyệt", variant: "warning" },
  "image:APPROVED": { label: "Ảnh đã duyệt", variant: "success" },
  "image:REJECTED": { label: "Ảnh bị từ chối", variant: "destructive" },
  "auto:PASS": { label: "QC tự động đạt", variant: "success" },
  "auto:WARN": { label: "QC tự động: cảnh báo", variant: "warning" },
  "auto:FAIL": { label: "QC tự động: lỗi", variant: "destructive" },
  "wording:LIBRARY_APPROVED": { label: "Câu chữ thư viện đã duyệt", variant: "success" },
  "wording:LIBRARY_DRAFT": { label: "Câu chữ thư viện chưa duyệt", variant: "warning" },
  "wording:OWN_DRAFT": { label: "Câu chữ riêng chờ duyệt", variant: "warning" },
  "wording:OWN_APPROVED": { label: "Câu chữ riêng đã duyệt", variant: "success" },
  "technical:PENDING": { label: "Công năng chờ xác minh", variant: "warning" },
  "technical:VERIFIED": { label: "Công năng đã xác minh", variant: "success" },
  "technical:REJECTED": { label: "Công năng không đạt", variant: "destructive" },
};

function SlotCard({
  code,
  ws,
  slot,
  image,
  section,
  isFounder,
  editable,
  onDropStaged,
  onPreview,
}: {
  code: string;
  ws: PackWorkspaceView;
  slot: PackWorkspaceView["slots"][number];
  image: PackImageView | null;
  section: PackWorkspaceView["sections"][number] | null;
  isFounder: boolean;
  editable: boolean;
  onDropStaged: (key: string, slot: SectionCode) => void;
  onPreview: (img: PackImageView) => void;
}) {
  const { pending, msg, run } = useRunner();
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [qc, setQc] = useState<ManualQc>(image?.manualQc ?? {});
  const [useOwn, setUseOwn] = useState(Boolean(slot.copyOverride));
  const [copy, setCopy] = useState<Record<string, string>>(slot.copyOverride ?? { headline: section?.headline ?? "", emphasis: section?.emphasis ?? "", shortDescription: section?.shortDescription ?? "" });
  const auto = useAutoSave(useOwn ? copy : null, async (v) => {
    const r = await saveSlotCopyAction(code, slot.id, v);
    return r.ok ? null : (r.message ?? "Không lưu được.");
  }, { enabled: editable });
  const input: SlotStatusInput = { slotCode: slot.slotCode, image: image ? { approvalStatus: image.approvalStatus, manualQc: image.manualQc, autoQc: image.autoQc } : null, copyApproval: slot.copyApproval, section };
  const st = slotStatus(input);
  const name = PACK_SLOTS.find((s) => s.code === slot.slotCode)?.name ?? slot.slotCode;
  const sc = slot.slotCode as SectionCode;
  return (
    <li
      onDragOver={(e) => {
        if (editable && e.dataTransfer.types.includes("text/staged-key")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        const key = e.dataTransfer.getData("text/staged-key");
        setOver(false);
        if (key) {
          e.preventDefault();
          onDropStaged(key, sc);
        }
      }}
      className={cn("flex flex-col overflow-hidden rounded-lg border bg-card", over && "ring-2 ring-primary")}
      data-testid={`pack-slot-${slot.slotCode}`}
    >
      <button type="button" className="relative aspect-square bg-muted" onClick={() => image && onPreview(image)} disabled={!image} aria-label={`Xem lớn ${slot.slotCode}`} data-testid="pack-slot-open">
        {image?.thumbUrl ? (
          <img src={image.thumbUrl} alt={`${slot.slotCode} · ${name}`} className="h-full w-full object-cover" loading="lazy" data-testid="pack-slot-image" />
        ) : (
          <span className="flex h-full flex-col items-center justify-center gap-1 p-3 text-center text-xs text-muted-foreground">
            <span className="font-medium">Chưa có ảnh</span>
            <span>{SLOT_EXPECTATION[sc]}</span>
          </span>
        )}
        <span className="absolute left-2 top-2 rounded bg-card/90 px-1.5 py-0.5 text-xs font-semibold">{slot.slotCode}</span>
        {ws.pack.coverImageId && ws.pack.coverImageId === image?.id ? <span className="absolute right-2 top-2 rounded bg-gold px-1.5 text-xs text-white">Đại diện</span> : null}
      </button>
      <div className="grid gap-1.5 p-2 text-xs">
        <span className="text-sm font-semibold">{name}</span>
        <span className="text-muted-foreground">{SLOT_EXPECTATION[sc]}</span>
        <div className="flex flex-wrap gap-1" data-testid="pack-slot-statuses">
          <Badge variant={STATUS[`image:${st.image}`]!.variant} data-testid="slot-status-image" data-value={st.image}>{STATUS[`image:${st.image}`]!.label}</Badge>
          {st.autoQc !== "NONE" ? <Badge variant={STATUS[`auto:${st.autoQc}`]!.variant} data-testid="slot-status-auto" data-value={st.autoQc}>{STATUS[`auto:${st.autoQc}`]!.label}</Badge> : null}
          <Badge variant={STATUS[`wording:${st.wording}`]!.variant} data-testid="slot-status-wording" data-value={st.wording}>{STATUS[`wording:${st.wording}`]!.label}</Badge>
          <Badge variant={STATUS[`technical:${st.technical}`]!.variant} data-testid="slot-status-technical" data-value={st.technical}>{STATUS[`technical:${st.technical}`]!.label}</Badge>
        </div>
        {image ? (
          <ul className="grid gap-0.5" data-testid="pack-slot-autoqc">
            {image.autoQc.map((c) => (
              <li key={c.key} className={c.status === "FAIL" ? "text-destructive" : c.status === "WARN" ? "text-warning" : "text-muted-foreground"}>
                {c.label}: {c.detail}
              </li>
            ))}
          </ul>
        ) : null}
        {image && editable ? (
          <details className="rounded border px-2 py-1" data-testid="pack-slot-qc">
            <summary className="cursor-pointer">QC thủ công {st.manualQc === "COMPLETE" ? "✓" : `(${MANUAL_QC_ITEMS.filter((i) => image.manualQc?.[i.key]).length}/8)`}</summary>
            <div className="mt-1 grid gap-1">
              {MANUAL_QC_ITEMS.map((i) => (
                <label key={i.key} className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={qc[i.key] === true} disabled={image.approvalStatus === "APPROVED"} onChange={(e) => setQc({ ...qc, [i.key]: e.target.checked })} data-testid={`qc-${i.key}`} />
                  {i.label}
                </label>
              ))}
              <Input value={qc.note ?? ""} onChange={(e) => setQc({ ...qc, note: e.target.value })} placeholder="Ghi chú" aria-label="Ghi chú QC" className="h-8 text-xs" disabled={image.approvalStatus === "APPROVED"} />
              {image.approvalStatus !== "APPROVED" ? (
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => saveImageManualQcAction(code, image.id, qc))} data-testid="qc-save">
                  Lưu QC
                </Button>
              ) : null}
            </div>
          </details>
        ) : null}
        {section ? (
          <details className="rounded border px-2 py-1" data-testid="pack-slot-copy">
            <summary className="cursor-pointer">Câu chữ {slot.copyOverride ? "riêng" : "thư viện"}</summary>
            <div className="mt-1 grid gap-1">
              {!useOwn ? (
                <p className="text-muted-foreground">
                  <strong className="text-foreground">{section.headline ?? "(chưa có)"}</strong> · {section.emphasis} — {section.shortDescription}
                </p>
              ) : (
                <>
                  {(["headline", "emphasis", "shortDescription"] as const).map((k) =>
                    k === "shortDescription" ? (
                      <Textarea key={k} value={copy[k] ?? ""} onChange={(e) => setCopy({ ...copy, [k]: e.target.value })} disabled={!editable} aria-label="Mô tả ngắn riêng" className="min-h-14 text-xs" maxLength={1000} />
                    ) : (
                      <Input key={k} value={copy[k] ?? ""} onChange={(e) => setCopy({ ...copy, [k]: e.target.value })} disabled={!editable} aria-label={k === "headline" ? "Tiêu đề riêng" : "Nhấn mạnh riêng"} className="h-8 text-xs" maxLength={200} />
                    ),
                  )}
                  <SaveIndicator status={auto.status} error={auto.error} />
                </>
              )}
              {editable ? (
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={useOwn}
                    onChange={(e) => {
                      setUseOwn(e.target.checked);
                      if (!e.target.checked) run(() => saveSlotCopyAction(code, slot.id, null));
                    }}
                    data-testid="pack-slot-own-copy"
                  />
                  Ảnh dùng câu chữ khác thư viện (cần duyệt riêng)
                </label>
              ) : null}
              {isFounder && editable && slot.copyApproval === "DRAFT" ? (
                <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => approveSlotCopyAction(code, slot.id, true))} data-testid="pack-slot-copy-approve">
                  Duyệt câu chữ riêng
                </Button>
              ) : null}
            </div>
          </details>
        ) : null}
        {editable ? (
          <div className="flex flex-wrap gap-1 border-t pt-1.5">
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label={`Thay ảnh ${slot.slotCode}`}
              data-testid="pack-slot-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.set("materialCode", code);
                fd.set("packId", ws.pack.id);
                fd.set("slotCode", slot.slotCode);
                fd.set("file", f);
                run(() => uploadImagePackImageAction(fd));
              }}
            />
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => file.current?.click()} data-testid="pack-slot-replace">
              {image ? "Thay ảnh" : "Nạp ảnh"}
            </Button>
            {image && ws.pack.coverImageId !== image.id ? (
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setImagePackCoverAction(code, ws.pack.id, image.id))}>
                Làm ảnh đại diện
              </Button>
            ) : null}
            {isFounder && image && image.approvalStatus !== "APPROVED" ? (
              <Button type="button" size="sm" disabled={pending || st.manualQc !== "COMPLETE" || st.autoQc === "FAIL"} title={st.manualQc !== "COMPLETE" ? "Cần hoàn tất QC thủ công (8/8)" : undefined} onClick={() => run(() => reviewImagePackImageAction(code, image.id, "APPROVED", null))} data-testid="pack-slot-approve">
                Duyệt ảnh
              </Button>
            ) : null}
            {isFounder && image && image.approvalStatus === "PENDING" ? (
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => reviewImagePackImageAction(code, image.id, "REJECTED", null))}>
                Từ chối
              </Button>
            ) : null}
            {isFounder && image && image.approvalStatus !== "PENDING" ? (
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => reviewImagePackImageAction(code, image.id, "PENDING", null))}>
                Mở lại
              </Button>
            ) : null}
          </div>
        ) : null}
        {pending ? <InlineLoader label="Đang lưu…" /> : null}
        {msg?.message ? <p className={msg.ok ? "text-success" : "text-destructive"} role="status">{msg.message}</p> : null}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Workspace (header with autosave, versions, statuses, resolver preview, upload, grid)
// ---------------------------------------------------------------------------
function PackWorkspace({ code, ws, resolverPacks, isFounder, readOnly }: { code: MaterialCode; ws: PackWorkspaceView; resolverPacks: ResolverPack[]; isFounder: boolean; readOnly: boolean }) {
  const router = useRouter();
  const { pending, msg, run } = useRunner();
  const editable = !readOnly && ws.version.status === "DRAFT" && ws.pack.status === "ACTIVE";
  const [meta, setMeta] = useState({ name: ws.pack.name, customTheme: ws.pack.customTheme ?? "", shapes: ws.pack.shapes, note: ws.pack.compatibilityNote ?? "" });
  const revision = useRef(ws.pack.revision);
  useEffect(() => {
    revision.current = ws.pack.revision;
  }, [ws.pack.revision]);
  const autosave = useAutoSave(
    meta,
    async (v) => {
      const r = await updateImagePackMetaAction(code, ws.pack.id, { name: v.name, customTheme: ws.pack.themeCode === "CUSTOM" ? v.customTheme : undefined, shapes: v.shapes, compatibilityNote: v.note }, revision.current);
      if (r.ok && r.revision) revision.current = r.revision;
      return r.ok ? null : (r.message ?? "Không lưu được.");
    },
    { enabled: !readOnly && ws.pack.status === "ACTIVE", isValid: (v) => v.name.trim().length > 0 && (ws.pack.themeCode !== "CUSTOM" || v.customTheme.trim().length > 0) },
  );
  const [preview, setPreview] = useState<PackImageView | null>(null);
  const [stagedCount, setStagedCount] = useState(0);
  const assignRef = useRef<((key: string, slot: SectionCode) => void) | null>(null);
  const [dup, setDup] = useState<{ open: boolean; name: string; theme: PackTheme; custom: string }>({ open: false, name: `${ws.pack.name} (bản sao)`, theme: ws.pack.themeCode as PackTheme, custom: ws.pack.customTheme ?? "" });
  const [note, setNote] = useState("");
  const slotInputs: SlotStatusInput[] = ws.slots.map((s) => {
    const img = ws.images.find((i) => i.id === s.imageId) ?? null;
    return { slotCode: s.slotCode, image: img ? { approvalStatus: img.approvalStatus, manualQc: img.manualQc, autoQc: img.autoQc } : null, copyApproval: s.copyApproval, section: ws.sections.find((x) => x.code === s.slotCode) ?? null };
  });
  const ps = packStatus(ws.version.status, slotInputs);
  const sts = slotInputs.map(slotStatus);
  const contentApproved = sts.filter((x) => x.wording === "LIBRARY_APPROVED" || x.wording === "OWN_APPROVED").length;
  const technical = sts.filter((x) => x.technical === "VERIFIED").length;
  const hasDraft = ws.versions.some((v) => v.status === "DRAFT");
  const themeForResolver = ws.pack.themeCode;
  const suggestion = resolveImagePack(resolverPacks, { materialCode: code, themeCode: themeForResolver, customTheme: ws.pack.customTheme });

  return (
    <div className="grid gap-4" data-testid="pack-workspace">
      <div className="grid gap-3 rounded-lg border bg-card p-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} disabled={readOnly || ws.pack.status !== "ACTIVE"} aria-label="Tên bộ ảnh" className="h-9 max-w-md text-base font-semibold" maxLength={120} data-testid="pack-name" />
            <Badge variant="outline">{themeName(ws.pack)}</Badge>
            {ws.pack.isDefault ? <Badge variant="gold">★ Bộ mặc định</Badge> : null}
            {ws.pack.status === "ARCHIVED" ? <Badge variant="outline">Đã lưu trữ</Badge> : null}
            <SaveIndicator status={autosave.status} error={autosave.error} />
          </div>
          {ws.pack.themeCode === "CUSTOM" ? (
            <Input value={meta.customTheme} onChange={(e) => setMeta({ ...meta, customTheme: e.target.value })} disabled={readOnly} aria-label="Tên concept tùy chỉnh" className="h-8 max-w-xs text-xs" maxLength={80} />
          ) : null}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">Tương thích hình dạng sản phẩm:</span>
            {PRODUCT_SHAPES.map((s) => (
              <label key={s} className="inline-flex items-center gap-1">
                <input type="checkbox" checked={meta.shapes.includes(s)} disabled={readOnly || ws.pack.status !== "ACTIVE"} onChange={() => setMeta({ ...meta, shapes: meta.shapes.includes(s) ? meta.shapes.filter((x) => x !== s) : [...meta.shapes, s] })} />
                {PRODUCT_SHAPE_LABEL[s]}
              </label>
            ))}
            <span className="text-muted-foreground">(không chọn = mọi hình dạng)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="pack-versions">
            <span className="text-muted-foreground">Phiên bản:</span>
            {ws.versions.map((v) => (
              <Link key={v.id} href={`?tab=bo-anh&pack=${ws.pack.id}&ver=${v.id}`} scroll={false} className={cn("rounded border px-2 py-0.5", v.id === ws.version.id ? "border-primary bg-primary/5" : "hover:bg-muted")} data-testid="pack-version">
                v{v.versionNumber} · {VERSION_BADGE[v.status]!.label}
              </Link>
            ))}
          </div>
        </div>
        {!readOnly ? (
          <div className="flex flex-wrap content-start items-start gap-1.5 lg:max-w-sm lg:justify-end">
            {!hasDraft && ws.pack.status === "ACTIVE" ? (
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => newImagePackVersionAction(code, ws.pack.id), () => router.push(`?tab=bo-anh&pack=${ws.pack.id}`, { scroll: false }))} data-testid="pack-new-version">
                Tạo phiên bản mới
              </Button>
            ) : null}
            {ws.pack.status === "ACTIVE" && !ws.pack.isDefault ? (
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setDefaultImagePackAction(code, ws.pack.id))} data-testid="pack-set-default">
                Đặt làm mặc định
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="ghost" onClick={() => setDup({ ...dup, open: !dup.open })} data-testid="pack-duplicate-open">
              Nhân bản
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => archiveImagePackAction(code, ws.pack.id, ws.pack.status === "ACTIVE"))} data-testid="pack-archive">
              {ws.pack.status === "ACTIVE" ? "Lưu trữ" : "Khôi phục"}
            </Button>
          </div>
        ) : null}
        {dup.open ? (
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/60 p-2 text-xs lg:col-span-2" data-testid="pack-duplicate">
            <Input value={dup.name} onChange={(e) => setDup({ ...dup, name: e.target.value })} aria-label="Tên bộ ảnh mới" className="h-8 w-72" maxLength={120} />
            <Select value={dup.theme} onChange={(e) => setDup({ ...dup, theme: e.target.value as PackTheme })} aria-label="Concept bộ mới" className="h-8 w-52">
              {PACK_THEMES.map((t) => (
                <option key={t} value={t}>
                  {PACK_THEME_LABEL[t]}
                </option>
              ))}
            </Select>
            {dup.theme === "CUSTOM" ? <Input value={dup.custom} onChange={(e) => setDup({ ...dup, custom: e.target.value })} aria-label="Concept tùy chỉnh bộ mới" className="h-8 w-40" /> : null}
            <LoadingButton
              type="button"
              size="sm"
              pending={pending}
              onClick={() => run(() => duplicateImagePackAction(code, ws.pack.id, { name: dup.name, themeCode: dup.theme, customTheme: dup.custom }), (r) => {
                const id = (r as ActionState & { id?: string }).id;
                setDup({ ...dup, open: false });
                if (id) router.push(`?tab=bo-anh&pack=${id}`, { scroll: false });
              })}
            >
              Tạo bản sao
            </LoadingButton>
            <span className="text-muted-foreground">Ảnh dùng lại tệp gốc (không sao chép) và phải duyệt lại cho concept mới.</span>
          </div>
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6" data-testid="pack-summary">
        {(
          [
            ["images", "Ảnh đã nạp", `${ps.filled}/8`],
            ["approved", "Ảnh đã duyệt", `${ps.approvedImages}/8`],
            ["content", "Câu chữ đã duyệt", `${contentApproved}/8`],
            ["technical", "Công năng đã xác minh", `${technical}/8`],
            ["pack", "Duyệt bộ ảnh", VERSION_BADGE[ws.version.status]!.label],
            ["publish", "Đủ điều kiện xuất bản", ps.isPublishable ? "Có" : "Chưa"],
          ] as const
        ).map(([k, label, value]) => (
          <div key={k} className="rounded-md border bg-card px-3 py-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold" data-testid={`pack-summary-${k}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {!ps.isPublishable && ws.version.status === "APPROVED" ? (
        <p className="text-xs text-warning" data-testid="pack-publish-blockers">
          Bộ ảnh đã duyệt nhưng chưa đủ điều kiện xuất bản chính thức: {Array.from(new Set(sts.flatMap((s) => s.blockers))).join(" · ")}. Duyệt ảnh không đồng nghĩa với xác minh công năng.
        </p>
      ) : null}
      {isFounder && ws.version.status === "DRAFT" ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm" data-testid="pack-approve">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú duyệt (tùy chọn)" aria-label="Ghi chú duyệt bộ ảnh" className="h-8 w-72 text-xs" maxLength={1000} />
          <LoadingButton type="button" size="sm" pending={pending} disabled={!ps.canApprove} onClick={() => run(() => approveImagePackVersionAction(code, ws.version.id, note))} data-testid="pack-approve-submit">
            Duyệt bộ ảnh v{ws.version.versionNumber}
          </LoadingButton>
          {!ps.canApprove ? <span className="text-xs text-muted-foreground">Cần đủ 8 ảnh đã duyệt (QC thủ công 8/8) và câu chữ riêng đã duyệt. Đang có {ps.readyForPack}/8.</span> : null}
        </div>
      ) : null}
      {msg?.message ? <Alert variant={msg.ok ? "success" : "destructive"}>{msg.message}</Alert> : null}
      {ws.version.status !== "DRAFT" ? (
        <Alert variant="info" data-testid="pack-locked">
          Phiên bản v{ws.version.versionNumber} {ws.version.status === "APPROVED" ? "đã duyệt" : "đã được thay thế"} và không sửa được.{" "}
          {hasDraft ? "Mở bản nháp để chỉnh." : "Bấm “Tạo phiên bản mới” để chỉnh (các phiên bản đã duyệt được giữ nguyên)."}
        </Alert>
      ) : null}
      {editable ? <BulkUpload code={code} packId={ws.pack.id} filledSlots={ws.slots.filter((s) => s.imageId).map((s) => s.slotCode as SectionCode)} onStagedChange={setStagedCount} assignRef={assignRef} /> : null}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="pack-grid">
        {ws.slots.map((s) => (
          <SlotCard
            key={`${s.id}-${s.imageId}-${ws.images.find((i) => i.id === s.imageId)?.approvalStatus}`}
            code={code}
            ws={ws}
            slot={s}
            image={ws.images.find((i) => i.id === s.imageId) ?? null}
            section={ws.sections.find((x) => x.code === s.slotCode) ?? null}
            isFounder={isFounder}
            editable={editable}
            onDropStaged={(key, slot) => assignRef.current?.(key, slot)}
            onPreview={setPreview}
          />
        ))}
      </ul>
      {stagedCount ? <p className="text-xs text-muted-foreground">Kéo ảnh chưa phân loại từ khu nạp ảnh vào ô F01–F08 để gán vị trí.</p> : null}
      <div className="rounded-md border px-3 py-2 text-xs text-muted-foreground" data-testid="pack-resolver">
        <span className="font-medium text-foreground">Đề xuất cho sản phẩm {MATERIAL_LABEL[code]} · {themeName(ws.pack)}: </span>
        {suggestion.kind === "SUGGESTED" ? `${suggestion.pack.name} (ưu tiên ${suggestion.rank}) — ${suggestion.reason}` : suggestion.reason}
        <span> Không bao giờ dùng bộ ảnh của chất liệu khác; người dùng xác nhận trong dự án.</span>
      </div>
      {preview ? <Lightbox image={preview} onClose={() => setPreview(null)} /> : null}
    </div>
  );
}

export function ImagePacksPanel({
  code,
  packs,
  workspace,
  resolverPacks,
  isFounder,
  readOnly,
}: {
  code: MaterialCode;
  packs: PackCardView[];
  workspace: PackWorkspaceView | null;
  resolverPacks: ResolverPack[];
  isFounder: boolean;
  readOnly: boolean;
}) {
  return (
    <div className="grid gap-5" data-testid="image-packs">
      <p className="text-xs text-muted-foreground">
        Bộ ảnh thương mại (lớp C) quản lý riêng với ảnh chụp thực tế (lớp B) và 24 nhóm nội dung (lớp A). Ảnh có thể do AI tạo; duyệt ảnh không xác minh công năng.
        Không gọi API AI trong bước này.
      </p>
      <PackList code={code} packs={packs} selectedId={workspace?.pack.id ?? null} readOnly={readOnly} />
      {workspace ? <PackWorkspace key={`${workspace.pack.id}-${workspace.version.id}`} code={code} ws={workspace} resolverPacks={resolverPacks} isFounder={isFounder} readOnly={readOnly} /> : packs.length ? <p className="text-sm text-muted-foreground">Chọn một bộ ảnh để xem và chỉnh.</p> : null}
    </div>
  );
}

