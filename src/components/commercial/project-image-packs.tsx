"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { MATERIAL_LABEL, type MaterialCode } from "@/modules/commercial/constants";
import type { ActionState } from "@/modules/knowledge/errors";
import { confirmProjectImagePackAction } from "@/app/(studio)/smart-template/actions";

export type ProjectPackRow = {
  materialCode: MaterialCode;
  suggestion: { kind: "SUGGESTED"; rank: number; packId: string; packName: string; versionId: string; versionNumber: number; reason: string } | { kind: "MANUAL" | "MISSING"; reason: string };
  candidates: { packId: string; packName: string; versionId: string; versionNumber: number }[];
  confirmed: { packName: string; versionNumber: number; versionStatus: string; productionMode: string; patternSyncStatus: string } | null;
};

/** Smart Image Pack Resolver in a project: the user confirms the suggested (or a chosen) approved pack per material. */
export function ProjectImagePacks({ projectId, rows, readOnly }: { projectId: string; rows: ProjectPackRow[]; readOnly: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionState | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const confirm = (material: string, versionId: string, mode: "DIRECT_REUSE" | "SMART_PATTERN_SYNC", reason: string) =>
    start(async () => {
      const r = await confirmProjectImagePackAction(projectId, material, versionId, mode, reason);
      setMsg(r);
      if (r.ok) router.refresh();
    });
  if (!rows.length) return <p className="text-sm text-muted-foreground">Chọn chất liệu có bán ở “Thông tin sản phẩm” để nhận đề xuất bộ ảnh.</p>;
  return (
    <div className="grid gap-3" data-testid="project-image-packs">
      {rows.map((r) => {
        const sel = choice[r.materialCode] ?? (r.suggestion.kind === "SUGGESTED" ? r.suggestion.versionId : "");
        const picked = r.candidates.find((c) => c.versionId === sel) ?? null;
        return (
          <div key={r.materialCode} className="grid gap-2 rounded-md border p-3 text-sm" data-testid={`project-pack-${r.materialCode}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{MATERIAL_LABEL[r.materialCode]}</span>
              {r.suggestion.kind === "SUGGESTED" ? (
                <Badge variant="success" data-testid="project-pack-suggestion">
                  Đề xuất: {r.suggestion.packName} v{r.suggestion.versionNumber} (ưu tiên {r.suggestion.rank})
                </Badge>
              ) : (
                <Badge variant={r.suggestion.kind === "MANUAL" ? "warning" : "outline"} data-testid="project-pack-suggestion">
                  {r.suggestion.kind === "MANUAL" ? "Cần chọn thủ công" : "Thiếu dữ liệu"}
                </Badge>
              )}
              <Link href={`/smart-template/chat-lieu/${r.materialCode}?tab=bo-anh`} className="text-xs text-muted-foreground underline">
                Quản lý bộ ảnh
              </Link>
            </div>
            <p className="text-xs text-muted-foreground">{r.suggestion.reason}</p>
            {r.confirmed ? (
              <p className="text-xs" data-testid="project-pack-confirmed">
                Đã xác nhận: <strong>{r.confirmed.packName} v{r.confirmed.versionNumber}</strong> ·{" "}
                {r.confirmed.productionMode === "DIRECT_REUSE" ? "Dùng trực tiếp" : "Smart Pattern Sync (chưa triển khai, chưa bắt đầu)"}
                {r.confirmed.versionStatus === "SUPERSEDED" ? " · đã có phiên bản mới hơn được duyệt" : ""}
              </p>
            ) : null}
            {!readOnly && r.candidates.length ? (
              <div className="flex flex-wrap items-center gap-2">
                <Select className="h-8 w-72 text-xs" value={sel} onChange={(e) => setChoice({ ...choice, [r.materialCode]: e.target.value })} aria-label={`Bộ ảnh cho ${r.materialCode}`}>
                  <option value="">— Chọn bộ ảnh đã duyệt —</option>
                  {r.candidates.map((c) => (
                    <option key={c.versionId} value={c.versionId}>
                      {c.packName} · v{c.versionNumber}
                    </option>
                  ))}
                </Select>
                <Button type="button" size="sm" disabled={pending || !picked} onClick={() => picked && confirm(r.materialCode, picked.versionId, "DIRECT_REUSE", r.suggestion.kind === "SUGGESTED" && r.suggestion.versionId === picked.versionId ? r.suggestion.reason : "Chọn thủ công")} data-testid="project-pack-direct">
                  Xác nhận · Dùng trực tiếp
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={pending || !picked} onClick={() => picked && confirm(r.materialCode, picked.versionId, "SMART_PATTERN_SYNC", "Cần thay họa tiết theo mẫu mới")} data-testid="project-pack-sync">
                  Ghi nhận cần Smart Pattern Sync
                </Button>
              </div>
            ) : null}
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">
        Dùng trực tiếp: giữ nguyên ảnh nguồn đã duyệt, không gọi AI; logo ghép ở bước render sau. Smart Pattern Sync chỉ được ghi nhận, chưa triển khai trong ST-A.3. Không bao
        giờ dùng bộ ảnh của chất liệu khác.
      </p>
      {msg?.message ? <p className={msg.ok ? "text-xs text-success" : "text-xs text-destructive"} role="status">{msg.message}</p> : null}
    </div>
  );
}
