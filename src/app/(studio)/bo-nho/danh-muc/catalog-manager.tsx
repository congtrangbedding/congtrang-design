"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createOptionAction, discoverOptionsAction, setOptionStatusAction, updateOptionAction } from "@/app/(studio)/y-tuong/brief-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form-controls";
import { LoadingButton } from "@/components/ui/loading";
import { CATEGORY_LABEL, OPTION_CATEGORIES, type CatalogOption, type OptionCategory } from "@/modules/creative/brief-options";

const split = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
const STATUS_LABEL: Record<string, string> = { ACTIVE: "Đang dùng", PENDING_REVIEW: "Chờ duyệt", ARCHIVED: "Đã lưu trữ", REJECTED: "Đã từ chối" };
const SOURCE_LABEL: Record<string, string> = { SYSTEM: "Khởi tạo", USER: "Người dùng", APPROVED_REFERENCE: "Từ tham chiếu đã duyệt", TREND_EVIDENCE: "Bằng chứng xu hướng", SALES_EVIDENCE: "Bằng chứng bán hàng" };

type Draft = { nameVi: string; description: string; productLines: string; relatedThemes: string; relatedStyles: string; aliases: string; hex: string };
const toDraft = (o?: CatalogOption): Draft => ({
  nameVi: o?.nameVi ?? "",
  description: o?.description ?? "",
  productLines: o?.productLines.join(", ") ?? "",
  relatedThemes: o?.relatedThemes.join(", ") ?? "",
  relatedStyles: o?.relatedStyles.join(", ") ?? "",
  aliases: o?.aliases.join(", ") ?? "",
  hex: o?.attributes.hex?.join(", ") ?? "",
});

export function CatalogManager({ options, productLines, canWrite, initialCategory }: { options: CatalogOption[]; productLines: { code: string; nameVi: string }[]; canWrite: boolean; initialCategory: string }) {
  const router = useRouter();
  const [category, setCategory] = useState<OptionCategory>((OPTION_CATEGORIES as readonly string[]).includes(initialCategory) ? (initialCategory as OptionCategory) : "DESIGN_THEME");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(toDraft());
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const rows = options.filter((o) => o.category === category && (!query || o.nameVi.toLowerCase().includes(query.toLowerCase())));
  const pendingCount = options.filter((o) => o.status === "PENDING_REVIEW").length;

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMessage({ ok: r.ok, text: r.message ?? (r.ok ? "Đã lưu." : "Lỗi.") });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });
  const input = (d: Draft) => ({ category, nameVi: d.nameVi, description: d.description, productLines: split(d.productLines), relatedThemes: split(d.relatedThemes), relatedStyles: split(d.relatedStyles), aliases: split(d.aliases), hex: split(d.hex) });

  const form = (submit: () => void, label: string) => (
    <div className="grid gap-2 rounded-[var(--radius-control)] border border-border p-3 text-xs md:grid-cols-2" data-testid="option-form">
      <Input value={draft.nameVi} onChange={(e) => setDraft((d) => ({ ...d, nameVi: e.target.value }))} placeholder="Tên (tiếng Việt)" aria-label="Tên lựa chọn" />
      <Input value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} placeholder="Mô tả ngắn" aria-label="Mô tả" />
      <Input value={draft.productLines} onChange={(e) => setDraft((d) => ({ ...d, productLines: e.target.value }))} placeholder={`Dòng sản phẩm (${productLines.map((l) => l.code).join(", ")})`} aria-label="Dòng sản phẩm liên quan" />
      <Input value={draft.relatedThemes} onChange={(e) => setDraft((d) => ({ ...d, relatedThemes: e.target.value }))} placeholder="Chủ đề liên quan (tên, cách nhau dấu phẩy)" aria-label="Chủ đề liên quan" />
      <Input value={draft.relatedStyles} onChange={(e) => setDraft((d) => ({ ...d, relatedStyles: e.target.value }))} placeholder="Phong cách liên quan" aria-label="Phong cách liên quan" />
      <Input value={draft.aliases} onChange={(e) => setDraft((d) => ({ ...d, aliases: e.target.value }))} placeholder="Tên gọi khác (chống trùng)" aria-label="Tên gọi khác" />
      {category === "COLOR_PALETTE" || category === "DESIGN_STYLE" ? (
        <Textarea value={draft.hex} onChange={(e) => setDraft((d) => ({ ...d, hex: e.target.value }))} rows={1} placeholder="#RRGGBB, #RRGGBB, …" aria-label="Mã màu" className="md:col-span-2" />
      ) : null}
      <div className="flex gap-2 md:col-span-2">
        <LoadingButton type="button" size="sm" pending={pending} pendingLabel="Đang lưu…" disabled={!draft.nameVi.trim()} onClick={submit} data-testid="option-save">
          {label}
        </LoadingButton>
        {editing ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => { setEditing(null); setDraft(toDraft()); }}>
            Huỷ
          </Button>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4" data-testid="catalog-manager">
      <div className="flex flex-wrap gap-1.5">
        {OPTION_CATEGORIES.map((c) => (
          <Button key={c} type="button" size="sm" variant={c === category ? "default" : "outline"} onClick={() => { setCategory(c); setEditing(null); setDraft(toDraft()); }} data-testid={`cat-${c}`}>
            {CATEGORY_LABEL[c]} ({options.filter((o) => o.category === c).length})
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm trong danh mục…" className="w-64" aria-label="Tìm lựa chọn" />
        {canWrite ? (
          <LoadingButton type="button" variant="outline" size="sm" pending={pending} pendingLabel="Đang tìm…" onClick={() => run(discoverOptionsAction)} data-testid="discover-options">
            Tìm lựa chọn mới từ DNA đã xác nhận (không dùng AI)
          </LoadingButton>
        ) : null}
        {pendingCount ? <Badge variant="warning">{pendingCount} lựa chọn chờ duyệt</Badge> : null}
      </div>
      {canWrite && !editing ? form(() => run(() => createOptionAction(input(draft)), () => setDraft(toDraft())), `Thêm vào “${CATEGORY_LABEL[category]}”`) : null}
      {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}
      <table className="w-full text-sm" data-testid="catalog-table">
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} className="border-b border-border/60 align-top">
              <td className="py-1.5">
                <div className="font-medium">{o.nameVi}</div>
                {o.description ? <div className="text-xs text-muted-foreground">{o.description}</div> : null}
                {editing === o.id ? form(() => run(() => updateOptionAction(o.id, input(draft)), () => setEditing(null)), "Lưu thay đổi") : null}
              </td>
              <td className="py-1.5 text-xs text-muted-foreground">{o.productLines.join(", ") || "mọi dòng"}</td>
              <td className="py-1.5 text-xs">
                {o.attributes.hex ? (
                  <span className="inline-flex overflow-hidden rounded border border-border">
                    {o.attributes.hex.map((h, i) => (
                      <span key={i} className="inline-block h-3 w-4" style={{ background: h }} />
                    ))}
                  </span>
                ) : null}
              </td>
              <td className="py-1.5 text-xs">
                <Badge variant={o.status === "ACTIVE" ? "success" : o.status === "PENDING_REVIEW" ? "warning" : "outline"}>{STATUS_LABEL[o.status]}</Badge> <span className="text-muted-foreground">{SOURCE_LABEL[o.source]}</span>
              </td>
              <td className="py-1.5 text-right text-xs">
                {canWrite ? (
                  <span className="inline-flex gap-1">
                    <Button type="button" size="sm" variant="ghost" onClick={() => { setEditing(o.id); setDraft(toDraft(o)); }}>
                      Sửa
                    </Button>
                    {o.status === "PENDING_REVIEW" ? (
                      <>
                        <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => run(() => setOptionStatusAction(o.id, "ACTIVE"))} data-testid="option-approve">
                          Duyệt
                        </Button>
                        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setOptionStatusAction(o.id, "REJECTED"))}>
                          Từ chối
                        </Button>
                      </>
                    ) : o.status === "ACTIVE" ? (
                      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setOptionStatusAction(o.id, "ARCHIVED"))} data-testid="option-archive">
                        Lưu trữ
                      </Button>
                    ) : (
                      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setOptionStatusAction(o.id, "ACTIVE"))}>
                        Khôi phục
                      </Button>
                    )}
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
