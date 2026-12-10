"use client";

import { useEffect, useState } from "react";
import { ArtworkUpload, type ArtworkSelection } from "@/components/commercial/artwork-upload";
import { Badge } from "@/components/ui/badge";
import { InlineLoader } from "@/components/ui/loading";
import type { TemplateRef } from "@/modules/commercial/artwork-input";
import type { AutoFitPlan } from "@/modules/commercial/auto-fit";
import { planAutoFitAction } from "@/app/(studio)/smart-template/actions";

const DECISION: Record<AutoFitPlan["decision"], { label: string; tone: "success" | "warning" | "destructive" }> = {
  EXACT: { label: "Đúng tỷ lệ — tự phủ kín", tone: "success" },
  EXTEND: { label: "Mở rộng nền — chờ quản trị nghiệm thu", tone: "warning" },
  NONE: { label: "Không phù hợp", tone: "destructive" },
};

/**
 * V1.4 PT-01.1 / PT-01.2 — Step 01 of the production flow: artwork input + Smart Auto Fit against every saved template.
 * Zero configuration: no ratio, crop or mask choice here (technical settings belong to Master Template admins).
 * Steps 02–03 (template + materials, batch render) belong to PT-03 and are NOT simulated here.
 */
export function ProductionArtworkInput({ templates }: { templates: TemplateRef[] }) {
  const [sel, setSel] = useState<ArtworkSelection | null>(null);
  const key = sel ? (sel.source === "LIBRARY" ? `lib:${sel.masterArtworkId}` : `file:${sel.url}`) : null;
  const [plans, setPlans] = useState<{ key: string; plans: AutoFitPlan[] | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!sel || !key || !templates.length) return;
    let alive = true;
    (async () => {
      const fd = new FormData();
      if (sel.source === "LIBRARY") fd.set("masterArtworkId", sel.masterArtworkId);
      else fd.set("artwork", sel.file);
      fd.set("aspects", JSON.stringify(templates.map((t) => t.productAspect)));
      const r = await planAutoFitAction(fd);
      if (alive) setPlans({ key, plans: r.ok ? (r.plans ?? null) : null, error: r.ok ? null : (r.message ?? "Không phân tích được Artwork.") });
    })();
    return () => {
      alive = false;
    };
  }, [sel, key, templates]);
  const current = plans && plans.key === key ? plans : null;
  return (
    <div className="grid gap-3" data-testid="production-artwork">
      <ArtworkUpload templates={templates} onChange={setSel} />
      {sel && templates.length ? (
        <div className="grid gap-2 rounded-md border p-3 text-xs" data-testid="production-autofit">
          <p className="font-semibold">Tự khớp với Template đã lưu (không cần chọn tỷ lệ, cắt hay mask)</p>
          {!current ? (
            <InlineLoader label="Đang phân tích tỷ lệ và mép Artwork…" />
          ) : current.error ? (
            <p className="text-destructive">{current.error}</p>
          ) : (
            <ul className="grid gap-1.5">
              {templates.map((t, i) => {
                const p = current.plans?.[i];
                if (!p) return null;
                return (
                  <li key={t.id} className="grid gap-0.5" data-testid="production-autofit-item">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{t.label}</span>
                      <Badge variant={DECISION[p.decision].tone}>{DECISION[p.decision].label}</Badge>
                    </span>
                    <span className="text-muted-foreground">{p.decision === "NONE" ? p.reasons.slice(1).join(" ") : p.summary}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground" data-testid="production-next">
        {sel
          ? "Artwork đã sẵn sàng. Bước 02 (chọn Template và chất liệu) và Bước 03 (tạo bộ ảnh hàng loạt, QC, xuất ZIP) thuộc PT-03 — chưa triển khai; chưa có ảnh nào được tạo."
          : "Bước 01 — Artwork đầu vào. Hệ thống tự đọc kích thước, nhận diện tỷ lệ và tự khớp với các Template đã lưu; không tự cắt hay kéo giãn, chỉ đề xuất mở rộng nền khi mép là nền đơn giản."}
      </p>
    </div>
  );
}
