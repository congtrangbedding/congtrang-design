"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { MATERIAL_LABEL, type MaterialCode } from "@/modules/commercial/constants";
import { PACK_COMPATIBILITY_LABEL, type PackCandidate } from "@/modules/commercial/image-packs";
import type { ActionState } from "@/modules/knowledge/errors";
import { confirmProjectImagePackAction } from "@/app/(studio)/smart-template/actions";

export type ProjectPackRow = {
  materialCode: MaterialCode;
  suggestion: { kind: "SUGGESTED"; rank: number; packId: string; packName: string; versionId: string; versionNumber: number; reason: string; compatibility: PackCandidate["compatibility"] } | { kind: "MANUAL" | "MISSING"; reason: string };
  candidates: PackCandidate[];
  confirmed: { packName: string; versionNumber: number; versionStatus: string; productionMode: string; patternSyncStatus: string; usage: string } | null;
};

/**
 * Smart Image Pack Resolver in a project: the user confirms the suggested (or a chosen) pack per material. Approved
 * versions = production; a draft may only be picked for preview / preparation and is never publishable.
 */
export function ProjectImagePacks({ projectId, rows, readOnly, conceptLabel }: { projectId: string; rows: ProjectPackRow[]; readOnly: boolean; conceptLabel: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionState | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const confirm = (material: string, c: PackCandidate, mode: "DIRECT_REUSE" | "SMART_PATTERN_SYNC", reason: string) =>
    start(async () => {
      const r = await confirmProjectImagePackAction(projectId, material, c.versionId, mode, reason, c.usage);
      setMsg(r);
      if (r.ok) router.refresh();
    });
  if (!rows.length) return <p className="text-sm text-muted-foreground">Chọn chất liệu có bán ở “Thông tin sản phẩm” để nhận đề xuất bộ ảnh.</p>;
  return (
    <div className="grid gap-3" data-testid="project-image-packs">
      <p className="text-xs text-muted-foreground" data-testid="project-pack-concept">
        Concept dùng để đề xuất: <strong>{conceptLabel}</strong>
      </p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => {
          const sel = choice[r.materialCode] ?? (r.suggestion.kind === "SUGGESTED" ? r.suggestion.versionId : "");
          const picked = r.candidates.find((c) => c.versionId === sel) ?? null;
          const approved = r.candidates.filter((c) => c.usage === "PRODUCTION");
          const drafts = r.candidates.filter((c) => c.usage === "PREVIEW");
          return (
            <div key={r.materialCode} className="grid content-start gap-2 rounded-md border p-3 text-sm" data-testid={`project-pack-${r.materialCode}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{MATERIAL_LABEL[r.materialCode]}</span>
                <Link href={`/smart-template/chat-lieu/${r.materialCode}?tab=bo-anh`} className="text-xs text-muted-foreground underline">
                  Quản lý bộ ảnh
                </Link>
              </div>
              {r.suggestion.kind === "SUGGESTED" ? (
                <Badge variant="success" className="w-fit" data-testid="project-pack-suggestion">
                  Đề xuất: {r.suggestion.packName} v{r.suggestion.versionNumber} (ưu tiên {r.suggestion.rank})
                </Badge>
              ) : (
                <Badge variant={r.suggestion.kind === "MANUAL" ? "warning" : "outline"} className="w-fit" data-testid="project-pack-suggestion">
                  {r.suggestion.kind === "MANUAL" ? "Cần chọn thủ công" : "Thiếu bộ ảnh đã duyệt"}
                </Badge>
              )}
              <p className="text-xs text-muted-foreground">{r.suggestion.reason}</p>
              {picked ? (
                <p className="flex flex-wrap gap-1 text-xs" data-testid="project-pack-compat">
                  <Badge variant={picked.compatibility === "MATCH" ? "success" : "outline"}>{PACK_COMPATIBILITY_LABEL[picked.compatibility]}</Badge>
                  <Badge variant={picked.themeMatch ? "success" : "outline"}>{picked.themeMatch ? "Đúng concept" : "Khác concept"}</Badge>
                  {picked.usage === "PREVIEW" ? <Badge variant="warning">Bản nháp · chỉ xem trước · {picked.filled ?? 0}/8 ảnh</Badge> : <Badge variant="success">Đã duyệt</Badge>}
                </p>
              ) : null}
              {r.confirmed ? (
                <p className="text-xs" data-testid="project-pack-confirmed">
                  {r.confirmed.usage === "PREVIEW" ? "Đang xem trước" : "Đã xác nhận"}: <strong>{r.confirmed.packName} v{r.confirmed.versionNumber}</strong> ·{" "}
                  {r.confirmed.usage === "PREVIEW"
                    ? "bản nháp, chưa đủ điều kiện xuất bản"
                    : r.confirmed.productionMode === "DIRECT_REUSE"
                      ? "Dùng trực tiếp"
                      : "Smart Pattern Sync (chưa triển khai, chưa bắt đầu)"}
                  {r.confirmed.versionStatus === "SUPERSEDED" ? " · đã có phiên bản mới hơn được duyệt" : ""}
                  {r.confirmed.usage === "PREVIEW" && r.confirmed.versionStatus === "APPROVED" ? " · phiên bản này đã được duyệt, hãy xác nhận lại để dùng cho sản xuất" : ""}
                </p>
              ) : null}
              {!readOnly && r.candidates.length ? (
                <div className="grid gap-2">
                  <Select className="h-8 text-xs" value={sel} onChange={(e) => setChoice({ ...choice, [r.materialCode]: e.target.value })} aria-label={`Bộ ảnh cho ${r.materialCode}`} data-testid="project-pack-select">
                    <option value="">— Chọn bộ ảnh —</option>
                    {approved.length ? (
                      <optgroup label="Đã duyệt (dùng cho sản xuất)">
                        {approved.map((c) => (
                          <option key={c.versionId} value={c.versionId}>
                            {c.packName} · v{c.versionNumber}
                            {c.themeMatch ? " · đúng concept" : ""}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {drafts.length ? (
                      <optgroup label="Bản nháp (chỉ xem trước / chuẩn bị)">
                        {drafts.map((c) => (
                          <option key={c.versionId} value={c.versionId}>
                            {c.packName} · v{c.versionNumber} nháp · {c.filled ?? 0}/8 ảnh
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                  </Select>
                  <div className="flex flex-wrap gap-2">
                    {picked?.usage === "PREVIEW" ? (
                      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => confirm(r.materialCode, picked, "DIRECT_REUSE", "Bản nháp để xem trước")} data-testid="project-pack-preview">
                        Dùng để xem trước
                      </Button>
                    ) : (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          disabled={pending || !picked}
                          onClick={() => picked && confirm(r.materialCode, picked, "DIRECT_REUSE", r.suggestion.kind === "SUGGESTED" && r.suggestion.versionId === picked.versionId ? r.suggestion.reason : "Chọn thủ công")}
                          data-testid="project-pack-direct"
                        >
                          Xác nhận · Dùng trực tiếp
                        </Button>
                        <Button type="button" size="sm" variant="ghost" disabled={pending || !picked} onClick={() => picked && confirm(r.materialCode, picked, "SMART_PATTERN_SYNC", "Cần thay họa tiết theo mẫu mới")} data-testid="project-pack-sync">
                          Ghi nhận cần Smart Pattern Sync
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Dùng trực tiếp: giữ nguyên ảnh của bộ đã duyệt, không gọi AI, không đổi họa tiết sản phẩm. Smart Pattern Sync chỉ được ghi nhận, chưa triển khai. Bản nháp chỉ để xem trước, không bao
        giờ đủ điều kiện xuất bản. Không bao giờ dùng bộ ảnh của chất liệu khác.
      </p>
      {msg?.message ? (
        <p className={msg.ok ? "text-xs text-success" : "text-xs text-destructive"} role="status">
          {msg.message}
        </p>
      ) : null}
    </div>
  );
}
