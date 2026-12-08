import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectInfoForm } from "@/components/commercial/project-info-form";
import { DesignBoard, InputModeSwitch, LibraryPicker, MasterArtworkPicker, SourceUploader, type AssetItem } from "@/components/commercial/source-workspace";
import { PlannedStep } from "@/components/commercial/smart-template-tabs";
import { ProjectImagePacks, type ProjectPackRow } from "@/components/commercial/project-image-packs";
import { resolveImagePack, themeCodeOf } from "@/modules/commercial/image-packs";
import { listImagePacks, listProjectImagePacks, resolverPacks } from "@/modules/commercial/image-pack-service";
import type { MaterialCode } from "@/modules/commercial/constants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { SOURCE_TYPE_LABEL, projectSizeSchema, type ProjectSize, type SourceType } from "@/modules/commercial/constants";
import { approvedMaterialSizes, getCommercialWorkspace, listLibraryAssets, listLinkableMasterArtworks, type AssetView } from "@/modules/commercial/projects";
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

/** Stored sizes (ST-A.1); a project saved before ST-A.1 shows its single width × height as one custom size. */
function initialSizes(p: { sizes: unknown; widthCm: number | null; heightCm: number | null; productShape: string | null }): ProjectSize[] {
  const stored = Array.isArray(p.sizes) ? p.sizes.map((s) => projectSizeSchema.safeParse(s)).filter((r) => r.success).map((r) => r.data!) : [];
  if (stored.length || !p.widthCm || !p.heightCm) return stored;
  const legacy =
    p.productShape === "ROUND"
      ? projectSizeSchema.safeParse({ shape: "ROUND", diameterCm: p.widthCm, source: "CUSTOM" })
      : projectSizeSchema.safeParse({ shape: p.widthCm === p.heightCm ? "SQUARE" : "RECTANGLE", widthCm: p.widthCm, heightCm: p.heightCm, source: "CUSTOM" });
  return legacy.success ? [legacy.data] : [];
}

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
  const [masters, library, sizeLibrary] = await Promise.all([
    listLinkableMasterArtworks(supabase),
    readOnly ? Promise.resolve([]) : listLibraryAssets(supabase, project.id),
    approvedMaterialSizes(supabase, project.materialCodes),
  ]);
  // ST-A.3: Smart Image Pack Resolver per material of the project (user confirms; never another material).
  const confirmedPacks = await listProjectImagePacks(supabase, project.id);
  const packRows: ProjectPackRow[] = await Promise.all(
    project.materialCodes.map(async (mc): Promise<ProjectPackRow> => {
      const [rp, cards] = await Promise.all([resolverPacks(supabase, mc), listImagePacks(supabase, mc, false)]);
      const r = resolveImagePack(rp, { materialCode: mc, themeCode: themeCodeOf(project.theme), customTheme: project.theme, productShape: project.productShape });
      const shapeOk = (shapes: string[] | undefined) => !project.productShape || !shapes?.length || shapes.includes(project.productShape);
      const candidates = cards
        .filter((c) => c.status === "ACTIVE" && c.approvedVersion && shapeOk(((c.compatibility ?? {}) as { shapes?: string[] }).shapes))
        .map((c) => ({ packId: c.id, packName: c.name, versionId: c.approvedVersion!.id, versionNumber: c.approvedVersion!.versionNumber }));
      const conf = confirmedPacks.find((c) => c.materialCode === mc);
      return {
        materialCode: mc as MaterialCode,
        suggestion:
          r.kind === "SUGGESTED"
            ? { kind: "SUGGESTED", rank: r.rank, packId: r.pack.id, packName: r.pack.name, versionId: r.pack.approvedVersion!.id, versionNumber: r.pack.approvedVersion!.versionNumber, reason: r.reason }
            : { kind: r.kind, reason: r.reason },
        candidates,
        confirmed: conf ? { packName: conf.pack.name, versionNumber: conf.version.versionNumber, versionStatus: conf.version.status, productionMode: conf.productionMode, patternSyncStatus: conf.patternSyncStatus } : null,
      };
    }),
  );
  const designs = grouping.groups.map((g) => ({
    id: g.design.id,
    sampleName: g.design.sampleName,
    sampleCode: g.design.sampleCode,
    representativeId: g.representative?.id ?? null,
    images: g.images.map(item),
  }));
  const options = designs.map((d) => ({ id: d.id, label: `${d.sampleCode ? `${d.sampleCode} · ` : ""}${d.sampleName}` }));
  const s = grouping.stats;
  const artworkMode = project.inputMode === "ARTWORK";
  const masterPicker = <MasterArtworkPicker projectId={project.id} masters={masters.map((m) => ({ id: m.id, code: m.code, title: m.title }))} designs={options} />;

  return (
    <div className="grid gap-5" data-testid="commercial-workspace">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href="/smart-template" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Danh sách dự án
        </Link>
        <h2 className="text-xl font-semibold" data-testid="project-title">
          {project.collectionName}
        </h2>
        <div className="ml-auto">
          <InputModeSwitch projectId={project.id} mode={project.inputMode} readOnly={readOnly} />
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]" data-testid="workspace-columns">
        <Card data-testid="column-sources">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <CardTitle>01 · Nguồn hình ảnh &amp; mẫu sản phẩm</CardTitle>
            <dl className="flex gap-5 text-sm" data-testid="source-stats">
              <div className="flex items-baseline gap-1.5">
                <dd className="text-lg font-semibold" data-testid="stat-designs">{s.designCount}</dd>
                <dt className="text-muted-foreground">mẫu</dt>
              </div>
              <div className="flex items-baseline gap-1.5">
                <dd className="text-lg font-semibold" data-testid="stat-images">{s.imageCount}</dd>
                <dt className="text-muted-foreground">ảnh</dt>
              </div>
              <div className="flex items-baseline gap-1.5">
                <dd className="text-lg font-semibold" data-testid="stat-ungrouped">{s.ungroupedCount}</dd>
                <dt className="text-muted-foreground">chưa phân mẫu</dt>
              </div>
            </dl>
          </CardHeader>
          <CardContent className="grid gap-4">
            <SourceUploader projectId={project.id} designs={options} readOnly={readOnly} />
            {!readOnly ? <LibraryPicker projectId={project.id} items={library} /> : null}
            {!readOnly ? (
              artworkMode ? (
                <div className="rounded-md border p-3" data-testid="master-block">
                  <p className="mb-2 text-sm font-medium">Master Artwork</p>
                  {masterPicker}
                </div>
              ) : (
                <details className="rounded-md border px-3 py-2 text-sm" data-testid="master-optional">
                  <summary className="cursor-pointer text-muted-foreground">Chọn Master Artwork (tùy chọn — Commercial Mode không cần)</summary>
                  <div className="mt-2">{masterPicker}</div>
                </details>
              )
            ) : null}
            <DesignBoard projectId={project.id} designs={designs} ungrouped={grouping.ungrouped.map(item)} readOnly={readOnly} />
            {history.length ? (
              <details className="rounded-md border p-3 text-sm" data-testid="source-history">
                <summary className="cursor-pointer font-medium">Lịch sử ảnh ({history.length}) — đã thay hoặc đã gỡ liên kết, ảnh gốc vẫn được lưu</summary>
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

        <Card className="lg:sticky lg:top-4" data-testid="column-info">
          <CardHeader>
            <CardTitle>02 · Thông tin sản phẩm</CardTitle>
          </CardHeader>
          <CardContent>
            {readOnly ? (
              <p className="text-sm text-muted-foreground">Bạn có quyền chỉ xem.</p>
            ) : (
              <ProjectInfoForm
                action={updateCommercialProjectAction}
                variant="sidebar"
                submitLabel="Lưu thông tin"
                sizeLibrary={sizeLibrary}
                values={{
                  id: project.id,
                  revision: project.revision,
                  collectionName: project.collectionName,
                  inputMode: project.inputMode,
                  theme: project.theme,
                  materialCodes: project.materialCodes,
                  productShape: project.productShape,
                  sizes: initialSizes(project),
                  sizeNote: project.sizeNote,
                  status: project.status,
                }}
              />
            )}
            <p className="mt-3 text-xs text-muted-foreground">Phong cách thương mại đã duyệt sẽ chọn được ở bước ST-F.</p>
          </CardContent>
        </Card>
      </div>

      <Card data-testid="project-packs-card">
        <CardHeader>
          <CardTitle>03 · Bộ ảnh thương mại (đề xuất theo chất liệu và chủ đề)</CardTitle>
        </CardHeader>
        <CardContent>
          <ProjectImagePacks projectId={project.id} rows={packRows} readOnly={readOnly} />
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
