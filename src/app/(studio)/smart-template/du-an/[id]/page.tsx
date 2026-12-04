import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectInfoForm } from "@/components/commercial/project-info-form";
import { DesignBoard, MasterArtworkPicker, SourceUploader, type AssetItem } from "@/components/commercial/source-workspace";
import { PlannedStep } from "@/components/commercial/smart-template-tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { INPUT_MODE_LABEL, SOURCE_TYPE_LABEL, type InputMode, type SourceType } from "@/modules/commercial/constants";
import { getCommercialWorkspace, listLinkableMasterArtworks, type AssetView } from "@/modules/commercial/projects";
import { DomainError } from "@/modules/knowledge/errors";
import { updateCommercialProjectAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dự án · Smart Template" };

const item = (a: AssetView): AssetItem => ({
  id: a.id,
  sourceType: a.sourceType,
  designId: a.designId,
  thumbUrl: a.thumbUrl,
  originalFilename: a.originalFilename,
  width: a.width,
  height: a.height,
  masterArtworkId: a.masterArtworkId,
});

export default async function CommercialProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, role } = await requireMember();
  let ws;
  try {
    ws = await getCommercialWorkspace(supabase, id);
  } catch (e) {
    if (e instanceof DomainError) notFound();
    throw e;
  }
  const readOnly = role === "VIEWER";
  const { project, grouping, history } = ws;
  const masters = project.inputMode === "ARTWORK" || ws.assets.some((a) => a.masterArtworkId) ? await listLinkableMasterArtworks(supabase) : [];
  const designs = grouping.groups.map((g) => ({
    id: g.design.id,
    sampleName: g.design.sampleName,
    sampleCode: g.design.sampleCode,
    representativeId: g.representative?.id ?? null,
    images: g.images.map(item),
  }));
  const options = designs.map((d) => ({ id: d.id, label: `${d.sampleCode ? `${d.sampleCode} · ` : ""}${d.sampleName}` }));
  const s = grouping.stats;

  return (
    <div className="grid gap-6" data-testid="commercial-workspace">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/smart-template" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Danh sách dự án
        </Link>
        <h2 className="text-xl font-semibold" data-testid="project-title">
          {project.collectionName}
        </h2>
        <Badge variant="outline">{INPUT_MODE_LABEL[project.inputMode as InputMode]}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>01 · Nguồn hình ảnh</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <dl className="flex flex-wrap gap-6 text-sm" data-testid="source-stats">
            <div>
              <dt className="text-muted-foreground">Mẫu sản phẩm</dt>
              <dd className="text-2xl font-semibold" data-testid="stat-designs">{s.designCount}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ảnh đang dùng</dt>
              <dd className="text-2xl font-semibold" data-testid="stat-images">{s.imageCount}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Chưa phân mẫu</dt>
              <dd className="text-2xl font-semibold" data-testid="stat-ungrouped">{s.ungroupedCount}</dd>
            </div>
          </dl>
          <SourceUploader projectId={project.id} designs={options} readOnly={readOnly} />
          {!readOnly && (project.inputMode === "ARTWORK" || masters.length > 0) ? (
            <div className="rounded-md border p-3">
              <p className="mb-2 text-sm font-medium">Master Artwork (tùy chọn)</p>
              <MasterArtworkPicker projectId={project.id} masters={masters.map((m) => ({ id: m.id, code: m.code, title: m.title }))} designs={options} />
            </div>
          ) : null}
          <DesignBoard projectId={project.id} designs={designs} ungrouped={grouping.ungrouped.map(item)} readOnly={readOnly} />
          {history.length ? (
            <details className="rounded-md border p-3 text-sm" data-testid="source-history">
              <summary className="cursor-pointer font-medium">Lịch sử ảnh ({history.length}) — ảnh đã thay hoặc đã gỡ, vẫn được lưu</summary>
              <ul className="mt-2 grid gap-1 text-muted-foreground">
                {history.map((h) => (
                  <li key={h.id}>
                    {h.originalFilename ?? "Ảnh"} · {SOURCE_TYPE_LABEL[h.sourceType as SourceType]} · {h.supersededAt ? "đã được thay" : "đã gỡ khỏi dự án"}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>02 · Thông tin sản phẩm</CardTitle>
        </CardHeader>
        <CardContent>
          {readOnly ? (
            <p className="text-sm text-muted-foreground">Bạn có quyền chỉ xem.</p>
          ) : (
            <ProjectInfoForm
              action={updateCommercialProjectAction}
              submitLabel="Lưu thông tin"
              values={{
                id: project.id,
                revision: project.revision,
                collectionName: project.collectionName,
                inputMode: project.inputMode,
                theme: project.theme,
                materialCodes: project.materialCodes,
                productShape: project.productShape,
                widthCm: project.widthCm,
                heightCm: project.heightCm,
                sizeNote: project.sizeNote,
                status: project.status,
              }}
            />
          )}
          <p className="mt-3 text-xs text-muted-foreground">Phong cách thương mại đã duyệt sẽ chọn được khi có Thư viện phong cách (bước ST-F).</p>
        </CardContent>
      </Card>

      <PlannedStep
        step="ST-B → ST-E"
        title="03 · Đồng bộ hình ảnh · 04 · Bộ ảnh thương mại · 05 · QC & Xuất ZIP"
        scope={[
          "ST-B: Theme Sync (preset, màu, Manual AI JSON) — không đổi điểm ảnh sản phẩm.",
          "ST-C: 9 ảnh thư viện + 6 ảnh mô tả, M08 ghép mẫu từ các mẫu đã nhóm ở trên.",
          "ST-E: kiểm tra chất lượng, duyệt và xuất ZIP theo chất liệu.",
        ]}
      />
    </div>
  );
}
