import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/loading";
import { requireMember } from "@/lib/auth";
import { MATERIAL_LABEL, type MaterialCode } from "@/modules/commercial/constants";
import { MANUAL_QC_ITEMS, PACK_SLOTS, PACK_THEME_LABEL, type PackTheme } from "@/modules/commercial/image-packs";
import { templateReadiness } from "@/modules/commercial/pack-template";
import { listTemplateOverview } from "@/modules/commercial/pack-template-service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Master Template · Smart Template" };

const SLOT_NAME = Object.fromEntries(PACK_SLOTS.map((s) => [s.code, s.name])) as Record<string, string>;

/** V1.4 PT-01: Editable Master Templates = existing Commercial Image Pack images + surface / perspective metadata. */
export default async function MasterTemplatePage() {
  const { supabase } = await requireMember();
  const packs = await listTemplateOverview(supabase);
  return (
    <div className="grid gap-5" data-testid="master-template">
      <div>
        <h2 className="text-xl font-semibold">Master Template — thay họa tiết trên ảnh thương mại có sẵn</h2>
        <p className="text-sm text-muted-foreground">
          Mỗi ảnh của bộ ảnh thương mại trở thành Template khi được thiết lập vùng bề mặt và 4 góc phối cảnh. Ảnh gốc không bị thay đổi. PT-01: thử nghiệm với Silicon F01 và F06.
        </p>
      </div>
      {!packs.length ? (
        <EmptyState title="Chưa có bộ ảnh thương mại" description="Tạo bộ ảnh ở Thư viện chất liệu → tab Bộ ảnh thương mại." />
      ) : (
        packs.map(({ pack, version, slots }) => (
          <Card key={pack.id} data-testid="template-pack">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                {pack.name}
                <Badge variant="outline">{MATERIAL_LABEL[pack.materialCode as MaterialCode]}</Badge>
                <Badge variant="outline">{pack.themeCode === "CUSTOM" ? pack.customTheme : PACK_THEME_LABEL[pack.themeCode as PackTheme]}</Badge>
                {version ? <Badge variant={version.status === "APPROVED" ? "success" : "warning"}>v{version.versionNumber} · {version.status === "DRAFT" ? "bản nháp (chỉ thử nghiệm render)" : version.status === "APPROVED" ? "đã duyệt" : "đã thay thế"}</Badge> : null}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {slots.map((s) => {
                  const r = templateReadiness({
                    hasImage: Boolean(s.image),
                    manualQcComplete: Boolean(s.image && MANUAL_QC_ITEMS.every((i) => (s.image!.manualQc as Record<string, unknown>)?.[i.key] === true)),
                    template: s.template ? { renderCheck: s.template.renderCheck, sourceSha256: s.template.sourceSha256 } : null,
                    imageSha256: s.image?.sha256 ?? null,
                    slotPublishable: false,
                  });
                  return (
                    <li key={s.slotCode} className="grid content-start gap-1.5 rounded-md border p-2 text-xs" data-testid={`template-slot-${s.slotCode}`}>
                      <span className="font-semibold">
                        {s.slotCode} · {SLOT_NAME[s.slotCode]}
                      </span>
                      {s.image?.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.image.thumbUrl} alt={s.slotCode} className="aspect-square w-full rounded object-cover" />
                      ) : (
                        <span className="aspect-square w-full rounded bg-muted" />
                      )}
                      <span className="flex flex-wrap gap-1">
                        <Badge variant={r.uploaded ? "success" : "outline"}>{r.uploaded ? "Đã nạp" : "Chưa nạp"}</Badge>
                        <Badge variant={r.designQc === "COMPLETE" ? "success" : "outline"}>QC thiết kế {r.designQc === "COMPLETE" ? "✓" : "chưa đủ"}</Badge>
                        <Badge variant={r.mapped ? "success" : "outline"} data-testid="status-mapped">{r.mapped ? `Vùng Artwork v${s.template!.versionNumber}` : "Chưa thiết lập vùng"}</Badge>
                        <Badge variant={r.renderCheck === "PASS" ? "success" : r.renderCheck === "FAIL" ? "destructive" : "outline"} data-testid="status-render">
                          {r.renderCheck === "PASS" ? "Render Đạt" : r.renderCheck === "FAIL" ? "Render Chưa đạt" : "Chưa kiểm tra render"}
                        </Badge>
                        <Badge variant={r.readyAsTemplate ? "success" : "outline"} data-testid="status-ready">{r.readyAsTemplate ? "Sẵn sàng làm Template" : "Chưa sẵn sàng"}</Badge>
                        <Badge variant="outline">Xuất bản: chưa (cần xác minh công năng)</Badge>
                      </span>
                      {s.image ? (
                        <Link href={`/smart-template/master-template/${s.image.id}`} className="font-medium underline" data-testid="open-template-editor">
                          {s.template ? "Mở Template Editor" : "Thiết lập Template"}
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
