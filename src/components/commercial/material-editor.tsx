"use client";

/* eslint-disable @next/next/no-img-element -- private signed URLs */
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import { useActionForm } from "@/components/use-action-form";
import {
  CLAIM_KINDS,
  CLAIM_KIND_LABEL,
  MATERIAL_IMAGE_CATEGORIES,
  MATERIAL_IMAGE_CATEGORY_LABEL,
  PRODUCT_SHAPES,
  PRODUCT_SHAPE_LABEL,
  type ClaimKind,
  type MaterialImageCategory,
  type MaterialSize,
} from "@/modules/commercial/constants";
import { CLAIM_SECTIONS, CLAIM_SECTION_LABEL, type ClaimSection } from "@/modules/commercial/material-import";
import type { ActionState } from "@/modules/knowledge/errors";
import {
  addMaterialClaimAction,
  approveMaterialProfileAction,
  reviewMaterialImageAction,
  setMaterialClaimStatusAction,
  updateMaterialProfileAction,
  uploadMaterialImageAction,
} from "@/app/(studio)/smart-template/actions";

type Profile = {
  code: string;
  displayName: string;
  description: string | null;
  surfaceDescription: string | null;
  edgeDescription: string | null;
  backingDescription: string | null;
  careInstructions: string | null;
  availableSizes: MaterialSize[];
  supportedShapes: string[];
  approvalStatus: string;
  revision: number;
};
type Img = { id: string; category: string; label: string | null; thumbUrl: string | null; approvalStatus: string; archivedAt: string | null; width: number; height: number };
type Claim = { id: string; kind: string; text: string; status: string; section: string | null };

const STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
  APPROVED: { label: "Đã duyệt", variant: "success" },
  PENDING: { label: "Chờ duyệt", variant: "warning" },
  DRAFT: { label: "Nháp", variant: "warning" },
  REJECTED: { label: "Từ chối", variant: "destructive" },
  ARCHIVED: { label: "Lưu trữ", variant: "outline" },
};

function useRunner() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionState | null>(null);
  const run = (fn: () => Promise<ActionState>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok && !r.message ? null : r);
      if (r.ok) router.refresh();
    });
  return { pending, msg, run };
}

export function MaterialProfileForm({ profile, canApprove }: { profile: Profile; canApprove: boolean }) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(updateMaterialProfileAction);
  const approve = useRunner();
  const sizes = profile.availableSizes.map((s) => (s.shape === "ROUND" ? `Ø${s.widthCm}` : `${s.widthCm}x${s.heightCm}`)).join(", ");
  const text = (name: keyof Profile, label: string, hint?: string) => (
    <Field label={label} htmlFor={name} hint={hint ?? "Để trống nếu chưa có thông tin đã kiểm chứng."}>
      <Textarea id={name} name={name} defaultValue={(profile[name] as string | null) ?? ""} maxLength={2000} className="min-h-20" />
    </Field>
  );
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={STATUS[profile.approvalStatus]!.variant} data-testid="profile-status">
          {STATUS[profile.approvalStatus]!.label}
        </Badge>
        <span className="text-xs text-muted-foreground">Phiên bản {profile.revision}. Mọi chỉnh sửa đưa hồ sơ về trạng thái nháp và cần duyệt lại.</span>
        {canApprove && profile.approvalStatus !== "APPROVED" ? (
          <LoadingButton type="button" size="sm" className="ml-auto" pending={approve.pending} onClick={() => approve.run(() => approveMaterialProfileAction(profile.code))} data-testid="approve-profile">
            Phê duyệt hồ sơ
          </LoadingButton>
        ) : null}
      </div>
      {approve.msg?.message ? <Alert variant={approve.msg.ok ? "success" : "destructive"}>{approve.msg.message}</Alert> : null}
      <form onSubmit={onSubmit} className="grid gap-4" key={profile.revision} data-testid="material-profile-form">
        <input type="hidden" name="code" value={profile.code} />
        <input type="hidden" name="revision" value={profile.revision} />
        <Field label="Tên hiển thị" htmlFor="displayName" required error={fieldErrors.displayName}>
          <Input id="displayName" name="displayName" defaultValue={profile.displayName} maxLength={80} required />
        </Field>
        <details className="rounded-md border px-3 py-2" data-testid="legacy-texts">
          <summary className="cursor-pointer text-sm text-muted-foreground">Mô tả cũ (V1.0) — giữ nguyên, nội dung thương mại chính nằm ở 8 nhóm F01–F08</summary>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {text("description", "Mô tả chất liệu")}
            {text("surfaceDescription", "Bề mặt")}
            {text("edgeDescription", "Đường viền / mép")}
            {text("backingDescription", "Mặt sau")}
          </div>
          <div className="mt-4">{text("careInstructions", "Hướng dẫn vệ sinh", "Chỉ ghi hướng dẫn đã kiểm chứng (không tự thêm “giặt máy”, “chống thấm”…).")}</div>
        </details>
        <Field label="Kích thước đã xác minh" htmlFor="availableSizes" hint="Ví dụ: 60x90, 80x120, Ø100. Không suy ra từ ảnh." error={fieldErrors.availableSizes}>
          <Input id="availableSizes" name="availableSizes" defaultValue={sizes} data-testid="material-sizes" />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Hình dạng hỗ trợ</legend>
          <div className="flex flex-wrap gap-2">
            {PRODUCT_SHAPES.map((s) => (
              <label key={s} className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input type="checkbox" name="supportedShapes" value={s} defaultChecked={profile.supportedShapes.includes(s)} />
                {PRODUCT_SHAPE_LABEL[s]}
              </label>
            ))}
          </div>
        </fieldset>
        {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
        <div>
          <LoadingButton type="submit" pending={pending} pendingLabel="Đang lưu…" data-testid="material-save">
            Lưu hồ sơ
          </LoadingButton>
        </div>
      </form>
    </div>
  );
}

export function MaterialImages({ code, images, canApprove, readOnly }: { code: string; images: Img[]; canApprove: boolean; readOnly: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<MaterialImageCategory>("SURFACE");
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const review = useRunner();
  const active = images.filter((i) => !i.archivedAt);

  async function upload(files: File[]) {
    if (!files.length) return;
    const errs: string[] = [];
    setBusy({ done: 0, total: files.length });
    for (let i = 0; i < files.length; i++) {
      const fd = new FormData();
      fd.set("materialCode", code);
      fd.set("category", category);
      fd.set("file", files[i]!);
      try {
        const r = await uploadMaterialImageAction(fd);
        if (!r.ok) errs.push(r.message ?? `${files[i]!.name}: không tải lên được.`);
      } catch {
        errs.push(`${files[i]!.name}: lỗi mạng hoặc máy chủ.`);
      }
      setBusy({ done: i + 1, total: files.length });
    }
    setErrors(errs);
    setBusy(null);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="grid gap-4">
      {!readOnly ? (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border-2 border-dashed p-3" data-testid="material-uploader">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Nhóm ảnh</span>
            <Select value={category} onChange={(e) => setCategory(e.target.value as MaterialImageCategory)} className="w-52" data-testid="material-image-category">
              {MATERIAL_IMAGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {MATERIAL_IMAGE_CATEGORY_LABEL[c]}
                </option>
              ))}
            </Select>
          </label>
          <input ref={input} type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Ảnh chất liệu" data-testid="material-files" onChange={(e) => void upload(Array.from(e.target.files ?? []))} />
          <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => input.current?.click()}>
            Nạp ảnh chụp thực tế
          </Button>
          <span className="text-xs text-muted-foreground">Ảnh mới ở trạng thái “Chờ duyệt”. Không dùng ảnh lấy trên Internet làm ảnh chuẩn.</span>
          {busy ? <InlineLoader label={`Đang tải ảnh ${Math.min(busy.done + 1, busy.total)}/${busy.total}…`} /> : null}
        </div>
      ) : null}
      {errors.length ? (
        <Alert variant="destructive">
          <ul className="list-disc pl-5">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {review.msg?.message ? <Alert variant={review.msg.ok ? "success" : "destructive"}>{review.msg.message}</Alert> : null}
      {MATERIAL_IMAGE_CATEGORIES.map((c) => {
        const list = active.filter((i) => i.category === c);
        return (
          <section key={c} data-testid={`material-images-${c}`}>
            <h3 className="mb-1 text-sm font-semibold">
              {MATERIAL_IMAGE_CATEGORY_LABEL[c]} ({list.length})
            </h3>
            {list.length === 0 ? (
              <p className="text-xs text-muted-foreground">Chưa có ảnh.</p>
            ) : (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {list.map((i) => (
                  <li key={i.id} className="rounded-md border bg-card p-1" data-testid="material-image">
                    {i.thumbUrl ? <img src={i.thumbUrl} alt={i.label ?? MATERIAL_IMAGE_CATEGORY_LABEL[c]} className="aspect-square w-full rounded object-contain" loading="lazy" /> : null}
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                      <Badge variant={STATUS[i.approvalStatus]!.variant} data-testid="material-image-status">
                        {STATUS[i.approvalStatus]!.label}
                      </Badge>
                      {canApprove && i.approvalStatus !== "APPROVED" ? (
                        <Button type="button" size="sm" variant="outline" disabled={review.pending} onClick={() => review.run(() => reviewMaterialImageAction(code, i.id, "APPROVED"))} data-testid="approve-image">
                          Duyệt
                        </Button>
                      ) : null}
                      {canApprove && i.approvalStatus === "PENDING" ? (
                        <Button type="button" size="sm" variant="ghost" disabled={review.pending} onClick={() => review.run(() => reviewMaterialImageAction(code, i.id, "REJECTED"))}>
                          Từ chối
                        </Button>
                      ) : null}
                      {!readOnly ? (
                        <Button type="button" size="sm" variant="ghost" disabled={review.pending} onClick={() => review.run(() => reviewMaterialImageAction(code, i.id, "ARCHIVE"))}>
                          Lưu trữ
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function MaterialClaims({ code, claims, canApprove, readOnly }: { code: string; claims: Claim[]; canApprove: boolean; readOnly: boolean }) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(addMaterialClaimAction);
  const act = useRunner();
  const visible = claims.filter((c) => c.status !== "ARCHIVED");
  return (
    <div className="grid gap-3">
      {visible.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có nội dung bán hàng hay thông số nào.</p> : null}
      <ul className="grid gap-2" data-testid="material-claims">
        {visible.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm">
            <Badge variant="outline">{CLAIM_KIND_LABEL[c.kind as ClaimKind]}</Badge>
            {c.section ? (
              <Badge variant="gold" data-testid="claim-section">
                {CLAIM_SECTION_LABEL[c.section as ClaimSection]}
              </Badge>
            ) : null}
            <span className="flex-1">{c.text}</span>
            <Badge variant={STATUS[c.status]!.variant}>{STATUS[c.status]!.label}</Badge>
            {canApprove && c.status === "DRAFT" ? (
              <Button type="button" size="sm" variant="outline" disabled={act.pending} onClick={() => act.run(() => setMaterialClaimStatusAction(code, c.id, "APPROVED"))} data-testid="approve-claim">
                Duyệt
              </Button>
            ) : null}
            {!readOnly ? (
              <Button type="button" size="sm" variant="ghost" disabled={act.pending} onClick={() => act.run(() => setMaterialClaimStatusAction(code, c.id, "ARCHIVED"))}>
                Lưu trữ
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {act.msg?.message ? <Alert variant={act.msg.ok ? "success" : "destructive"}>{act.msg.message}</Alert> : null}
      {!readOnly ? (
        <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2" data-testid="claim-form">
          <input type="hidden" name="materialCode" value={code} />
          <Select name="kind" aria-label="Loại nội dung" className="w-56" defaultValue="HEADLINE">
            {CLAIM_KINDS.map((k) => (
              <option key={k} value={k}>
                {CLAIM_KIND_LABEL[k]}
              </option>
            ))}
          </Select>
          <Select name="section" aria-label="Dùng cho" className="w-44" defaultValue="">
            <option value="">Chung</option>
            {CLAIM_SECTIONS.map((s) => (
              <option key={s} value={s}>
                {CLAIM_SECTION_LABEL[s]}
              </option>
            ))}
          </Select>
          <Input name="text" aria-label="Nội dung" placeholder="Nội dung đã kiểm chứng" className="min-w-64 flex-1" maxLength={500} aria-invalid={Boolean(fieldErrors.text)} data-testid="claim-text" />
          <LoadingButton type="submit" pending={pending} data-testid="claim-add">
            Thêm
          </LoadingButton>
          {state.message ? <p className={state.ok ? "w-full text-xs text-success" : "w-full text-xs text-destructive"}>{state.message}</p> : null}
        </form>
      ) : null}
      <p className="text-xs text-muted-foreground">Nội dung đã tạo không sửa được: để thay đổi, thêm nội dung mới và lưu trữ nội dung cũ. Chỉ nội dung đã duyệt mới được dùng khi xuất ảnh.</p>
    </div>
  );
}
