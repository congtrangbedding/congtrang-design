import Link from "next/link";
import { ProjectInfoForm } from "@/components/commercial/project-info-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/loading";
import { requireMember } from "@/lib/auth";
import { INPUT_MODE_LABEL, MATERIAL_LABEL, PROJECT_STATUS_LABEL, type InputMode, type MaterialCode, type ProjectStatus } from "@/modules/commercial/constants";
import { listCommercialProjects } from "@/modules/commercial/projects";
import { createCommercialProjectAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sản xuất bộ ảnh · Smart Template" };

export default async function SmartTemplatePage() {
  const { supabase, role } = await requireMember();
  const projects = await listCommercialProjects(supabase);
  const canWrite = role !== "VIEWER";
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <section aria-labelledby="projects-title">
        <h2 id="projects-title" className="mb-3 text-lg font-semibold">
          Dự án thương mại ({projects.length})
        </h2>
        {projects.length === 0 ? (
          <EmptyState title="Chưa có dự án thương mại" description="Tạo dự án mới, nạp ảnh thương mại hoặc Lifestyle có sẵn rồi nhóm ảnh theo mẫu sản phẩm." />
        ) : (
          <ul className="grid gap-3" data-testid="commercial-projects">
            {projects.map((p) => (
              <li key={p.id}>
                <Link href={`/smart-template/du-an/${p.id}`} className="block rounded-lg border bg-card p-4 transition-colors hover:border-primary/60" data-testid="commercial-project-card">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{p.collectionName}</span>
                    <Badge variant="outline">{INPUT_MODE_LABEL[p.inputMode as InputMode]}</Badge>
                    <Badge>{PROJECT_STATUS_LABEL[p.status as ProjectStatus]}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground" data-testid="project-counts">
                    {p.designCount} mẫu sản phẩm · {p.imageCount} ảnh
                    {p.theme ? ` · ${p.theme}` : ""}
                    {p.materialCodes.length ? ` · ${p.materialCodes.map((m) => MATERIAL_LABEL[m as MaterialCode]).join(", ")}` : ""}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Tạo dự án mới</CardTitle>
          </CardHeader>
          <CardContent>
            <ProjectInfoForm
              action={createCommercialProjectAction}
              compact
              submitLabel="Tạo dự án"
              values={{ collectionName: "", inputMode: "COMMERCIAL", theme: null, materialCodes: [], productShape: null, widthCm: null, heightCm: null, sizeNote: null, status: "DRAFT" }}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
