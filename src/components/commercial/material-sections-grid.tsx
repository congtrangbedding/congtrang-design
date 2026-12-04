"use client";

/* eslint-disable @next/next/no-img-element -- private signed URLs */
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import { cn } from "@/lib/utils";
import { PATTERN_SYNC_LABEL, SPEC_KEYS, SPEC_LABEL, VERIFICATION_LABEL, sectionDef, sectionStatus, type SectionStatus } from "@/modules/commercial/material-sections";
import type { ActionState } from "@/modules/knowledge/errors";
import {
  replaceSectionImageAction,
  setSectionContentApprovalAction,
  setSectionImageAction,
  setSectionTechnicalAction,
  setSpecificationAction,
  updateSectionContentAction,
  verifySpecificationAction,
} from "@/app/(studio)/smart-template/actions";

export type SectionView = {
  id: string;
  code: string;
  name: string;
  legacyDisplayCode: string | null;
  headline: string | null;
  emphasis: string | null;
  shortDescription: string | null;
  detailedDescription: string | null;
  requiredImage: string | null;
  patternSync: string | null;
  verificationRequired: string[];
  imageId: string | null;
  contentApproval: string;
  contentApprovalSource: string | null;
  contentApprovalRef: string | null;
  technicalVerification: string;
  technicalNote: string | null;
  revision: number;
};
export type ImageOption = { id: string; label: string; category: string; approvalStatus: string; archivedAt: string | null; thumbUrl: string | null };
export type SpecView = { id: string; kind: string; key: string; value: unknown; status: string; source: string; note: string | null };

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
  return { pending, msg, run };
}

const STATUS_BADGE: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
  "content:APPROVED": { label: "Câu chữ đã duyệt", variant: "success" },
  "content:DRAFT": { label: "Câu chữ: Nháp", variant: "warning" },
  "content:EMPTY": { label: "Chưa có nội dung", variant: "outline" },
  "image:APPROVED": { label: "Ảnh đã duyệt", variant: "success" },
  "image:PENDING": { label: "Ảnh chờ duyệt", variant: "warning" },
  "image:REJECTED": { label: "Ảnh bị từ chối", variant: "destructive" },
  "image:MISSING": { label: "Chưa có ảnh", variant: "outline" },
  "technical:VERIFIED": { label: "Thông số đã xác minh", variant: "success" },
  "technical:PENDING": { label: "Thông số chờ xác minh", variant: "warning" },
  "technical:REJECTED": { label: "Thông số không đạt", variant: "destructive" },
};

function Statuses({ st }: { st: SectionStatus }) {
  return (
    <div className="flex flex-wrap gap-1" data-testid="section-statuses">
      {(["content", "image", "technical"] as const).map((k) => {
        const b = STATUS_BADGE[`${k}:${st[k]}`]!;
        return (
          <Badge key={k} variant={b.variant} data-testid={`status-${k}`} data-value={st[k]}>
            {b.label}
          </Badge>
        );
      })}
      <Badge variant={st.ready ? "success" : "outline"} data-testid="status-ready" data-value={st.ready ? "READY" : "NOT_READY"} title={st.blockers.join(" · ")}>
        {st.ready ? "Sẵn sàng sản xuất" : "Chưa sẵn sàng sản xuất"}
      </Badge>
    </div>
  );
}

function SectionCard({ code, s, images, canApprove, readOnly }: { code: string; s: SectionView; images: ImageOption[]; canApprove: boolean; readOnly: boolean }) {
  const { pending, msg, run } = useRunner();
  const [editing, setEditing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [note, setNote] = useState(s.technicalNote ?? "");
  const file = useRef<HTMLInputElement>(null);
  const image = images.find((i) => i.id === s.imageId) ?? null;
  const st = sectionStatus(s, image);
  const def = sectionDef(s.code);
  const candidates = images.filter((i) => !i.archivedAt);
  const [draft, setDraft] = useState({
    headline: s.headline ?? "",
    emphasis: s.emphasis ?? "",
    shortDescription: s.shortDescription ?? "",
    detailedDescription: s.detailedDescription ?? "",
    requiredImage: s.requiredImage ?? "",
  });

  return (
    <li className="flex flex-col overflow-hidden rounded-lg border bg-card" data-testid={`section-card-${s.code}`}>
      <div className="relative aspect-[4/3] bg-muted">
        {image?.thumbUrl ? (
          <img src={image.thumbUrl} alt={`${s.code} · ${s.name}`} className="h-full w-full object-cover" loading="lazy" data-testid="section-image" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1 p-4 text-center text-xs text-muted-foreground" data-testid="section-image-missing">
            <span className="font-medium">Chưa có ảnh</span>
            {s.requiredImage ? <span>Cần: {s.requiredImage}</span> : null}
          </div>
        )}
        <span className="absolute left-2 top-2 rounded bg-card/90 px-1.5 py-0.5 text-xs font-semibold">
          {s.code}
          {s.legacyDisplayCode ? <span className="font-normal text-muted-foreground"> · {s.legacyDisplayCode}</span> : null}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{s.name}</span>
          {s.patternSync ? (
            <Badge variant="outline" className="ml-auto" title="Pattern Sync">
              Pattern Sync: {PATTERN_SYNC_LABEL[s.patternSync] ?? s.patternSync}
            </Badge>
          ) : null}
        </div>
        {editing ? (
          <div className="grid gap-1.5" data-testid="section-edit">
            {(
              [
                ["headline", "Tiêu đề chính", 200],
                ["emphasis", "Tiêu đề nhấn mạnh", 200],
                ["shortDescription", "Mô tả ngắn", 1000],
                ["detailedDescription", "Mô tả chi tiết", 2000],
                ["requiredImage", "Yêu cầu hình ảnh", 500],
              ] as const
            ).map(([k, label, max]) =>
              k === "shortDescription" || k === "detailedDescription" ? (
                <Textarea key={k} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} aria-label={label} placeholder={label} maxLength={max} className="min-h-16 text-sm" />
              ) : (
                <Input key={k} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} aria-label={label} placeholder={label} maxLength={max} className="h-9 text-sm" />
              ),
            )}
            <p className="text-xs text-warning">Lưu thay đổi sẽ đưa nhóm này về Nháp và Chờ xác minh; bản cũ được giữ trong lịch sử.</p>
            <div className="flex gap-2">
              <LoadingButton type="button" size="sm" pending={pending} onClick={() => run(() => updateSectionContentAction(code, s.id, draft, s.revision), () => setEditing(false))} data-testid="section-save">
                Lưu
              </LoadingButton>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Hủy
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-1" data-testid="section-content">
            {s.headline ? <p className="text-base font-bold tracking-tight" data-testid="section-headline">{s.headline}</p> : <p className="text-sm text-muted-foreground">Chưa có tiêu đề.</p>}
            {s.emphasis ? <p className="text-xs font-semibold uppercase tracking-wide text-[#7a5a16]" data-testid="section-emphasis">{s.emphasis}</p> : null}
            {s.shortDescription ? <p className="text-sm">{s.shortDescription}</p> : null}
            {s.detailedDescription ? (
              <details className="text-sm text-muted-foreground">
                <summary className="cursor-pointer text-xs">Mô tả chi tiết</summary>
                <p className="mt-1">{s.detailedDescription}</p>
              </details>
            ) : null}
          </div>
        )}
        <Statuses st={st} />
        {s.contentApproval === "APPROVED" && s.contentApprovalSource === "IMPORT_FILE" ? (
          <p className="text-[11px] text-muted-foreground" data-testid="approval-source">
            Duyệt câu chữ theo tệp: {s.contentApprovalRef}
          </p>
        ) : null}
        {s.verificationRequired.length ? (
          <div className="flex flex-wrap items-center gap-1 text-[11px]" data-testid="verification-required">
            <span className="text-muted-foreground">Cần xác minh:</span>
            {s.verificationRequired.map((v) => (
              <span key={v} className="rounded bg-secondary px-1.5 py-0.5">
                {VERIFICATION_LABEL[v] ?? v}
              </span>
            ))}
          </div>
        ) : null}
        {s.technicalNote ? <p className="text-[11px] text-muted-foreground">Ghi chú xác minh: {s.technicalNote}</p> : null}
        {def ? <p className="text-[11px] text-muted-foreground">Dùng cho template: {def.templates.join(", ")}</p> : null}

        {!readOnly ? (
          <div className="mt-auto flex flex-wrap gap-1 border-t pt-2">
            {!editing ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)} data-testid="section-edit-open">
                Sửa
              </Button>
            ) : null}
            {canApprove && st.content === "DRAFT" ? (
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setSectionContentApprovalAction(code, s.id, true))} data-testid="section-approve">
                Duyệt câu chữ
              </Button>
            ) : null}
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label={`Ảnh cho ${s.code}`}
              data-testid="section-image-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.set("materialCode", code);
                fd.set("sectionId", s.id);
                fd.set("file", f);
                run(() => replaceSectionImageAction(fd));
              }}
            />
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => file.current?.click()} data-testid="section-image-replace">
              {image ? "Thay ảnh" : "Nạp ảnh"}
            </Button>
            {candidates.length ? (
              <Select className="h-8 w-40 text-xs" aria-label="Chọn ảnh có sẵn" value={s.imageId ?? ""} disabled={pending} onChange={(e) => run(() => setSectionImageAction(code, s.id, e.target.value || null))} data-testid="section-image-select">
                <option value="">— Ảnh có sẵn —</option>
                {candidates.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.label}
                  </option>
                ))}
              </Select>
            ) : null}
            {canApprove ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setVerifying((v) => !v)} data-testid="section-verify-open">
                Xác minh thông số
              </Button>
            ) : null}
          </div>
        ) : null}
        {verifying ? (
          <div className="grid gap-1.5 rounded-md bg-muted/60 p-2" data-testid="section-verify">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label="Căn cứ xác minh" placeholder="Căn cứ: kết quả thử nghiệm, tài liệu nhà cung cấp…" maxLength={1000} className="min-h-14 text-xs" />
            <div className="flex flex-wrap gap-1">
              <Button type="button" size="sm" disabled={pending} onClick={() => run(() => setSectionTechnicalAction(code, s.id, "VERIFIED", note), () => setVerifying(false))} data-testid="section-verified">
                Đạt
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setSectionTechnicalAction(code, s.id, "REJECTED", note), () => setVerifying(false))}>
                Không đạt
              </Button>
              {s.technicalVerification !== "PENDING" ? (
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setSectionTechnicalAction(code, s.id, "PENDING", null), () => setVerifying(false))}>
                  Mở lại
                </Button>
              ) : null}
            </div>
            <p className="text-[11px] text-muted-foreground">Xác minh kỹ thuật độc lập với duyệt câu chữ. Nhóm chưa xác minh không được xuất ảnh.</p>
          </div>
        ) : null}
        {pending ? <InlineLoader label="Đang lưu…" /> : null}
        {msg?.message ? <p className={cn("text-xs", msg.ok ? "text-success" : "text-destructive")} role="status">{msg.message}</p> : null}
      </div>
    </li>
  );
}

export function MaterialSectionsGrid({ code, sections, images, canApprove, readOnly }: { code: string; sections: SectionView[]; images: ImageOption[]; canApprove: boolean; readOnly: boolean }) {
  const counts = sections.reduce(
    (a, s) => {
      const st = sectionStatus(s, images.find((i) => i.id === s.imageId) ?? null);
      a.content += st.content === "APPROVED" ? 1 : 0;
      a.image += st.image === "APPROVED" ? 1 : 0;
      a.technical += st.technical === "VERIFIED" ? 1 : 0;
      a.ready += st.ready ? 1 : 0;
      return a;
    },
    { content: 0, image: 0, technical: 0, ready: 0 },
  );
  return (
    <div className="grid gap-3">
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4" data-testid="section-summary">
        {(
          [
            ["content", "Câu chữ đã duyệt"],
            ["image", "Ảnh đã duyệt"],
            ["technical", "Thông số đã xác minh"],
            ["ready", "Sẵn sàng sản xuất"],
          ] as const
        ).map(([k, label]) => (
          <div key={k} className="rounded-md border bg-card px-3 py-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold" data-testid={`summary-${k}`}>
              {counts[k]}/{sections.length}
            </dd>
          </div>
        ))}
      </dl>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4" data-testid="section-grid">
        {sections.map((s) => (
          <SectionCard key={`${s.id}-${s.revision}`} code={code} s={s} images={images} canApprove={canApprove} readOnly={readOnly} />
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Technical specifications / verified features (null = unknown: no row)
// ---------------------------------------------------------------------------
const SPEC_STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" }> = {
  PENDING: { label: "Chờ xác minh", variant: "warning" },
  VERIFIED: { label: "Đã xác minh", variant: "success" },
  REJECTED: { label: "Không đạt", variant: "destructive" },
};
const showValue = (v: unknown) => (typeof v === "boolean" ? (v ? "Có" : "Không") : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v));

function SpecRow({ code, kind, k, spec, canApprove, readOnly }: { code: string; kind: "SPEC" | "FEATURE"; k: string; spec: SpecView | undefined; canApprove: boolean; readOnly: boolean }) {
  const { pending, msg, run } = useRunner();
  const [value, setValue] = useState("");
  return (
    <li className="grid gap-1 border-b py-2 text-sm last:border-b-0 sm:grid-cols-[14rem_1fr_auto] sm:items-center" data-testid={`spec-${kind}-${k}`}>
      <span>{SPEC_LABEL[k] ?? k}</span>
      <span>
        {spec ? (
          <>
            <strong>{showValue(spec.value)}</strong>{" "}
            <Badge variant={SPEC_STATUS[spec.status]!.variant} data-testid="spec-status">
              {SPEC_STATUS[spec.status]!.label}
            </Badge>
          </>
        ) : (
          <span className="text-muted-foreground" data-testid="spec-unknown">
            Chưa có dữ liệu
          </span>
        )}
        {msg?.message ? <span className={cn("ml-2 text-xs", msg.ok ? "text-success" : "text-destructive")}>{msg.message}</span> : null}
      </span>
      {!readOnly ? (
        <span className="flex flex-wrap items-center gap-1">
          <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "FEATURE" ? "có / không" : "Giá trị"} aria-label={`Giá trị ${SPEC_LABEL[k] ?? k}`} className="h-8 w-28 text-xs" />
          <Button type="button" size="sm" variant="outline" disabled={pending || !value.trim()} onClick={() => run(() => setSpecificationAction(code, kind, k, value), () => setValue(""))}>
            Lưu
          </Button>
          {canApprove && spec && spec.status !== "VERIFIED" ? (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => verifySpecificationAction(code, spec.id, "VERIFIED", null))}>
              Xác minh
            </Button>
          ) : null}
        </span>
      ) : null}
    </li>
  );
}

export function SpecificationPanel({ code, specs, canApprove, readOnly }: { code: string; specs: SpecView[]; canApprove: boolean; readOnly: boolean }) {
  return (
    <div className="grid gap-4 md:grid-cols-2" data-testid="spec-panel">
      {(["SPEC", "FEATURE"] as const).map((kind) => (
        <section key={kind}>
          <h3 className="mb-1 text-sm font-semibold">{kind === "SPEC" ? "Thông số kỹ thuật" : "Công năng đã xác minh"}</h3>
          <ul>
            {SPEC_KEYS[kind].map((k) => (
              <SpecRow key={k} code={code} kind={kind} k={k} spec={specs.find((s) => s.kind === kind && s.key === k)} canApprove={canApprove} readOnly={readOnly} />
            ))}
          </ul>
        </section>
      ))}
      <p className="text-xs text-muted-foreground md:col-span-2">
        “Chưa có dữ liệu” nghĩa là chưa biết, không phải “không”. Giá trị mới luôn ở trạng thái Chờ xác minh; nhập JSON không bao giờ ghi đè giá trị đã xác minh.
      </p>
    </div>
  );
}
