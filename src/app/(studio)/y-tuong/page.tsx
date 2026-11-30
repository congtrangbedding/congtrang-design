import { Plus } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { formatDateTime } from "@/lib/utils";
import { PRODUCT_TYPE_LABEL, PROJECT_STATUS_LABEL } from "@/modules/creative/constants";
import { listProjects } from "@/modules/creative/projects";

export const dynamic = "force-dynamic";
export const metadata = { title: "Phát triển ý tưởng" };

export default async function CreativeProjectsPage() {
  const { supabase } = await requireMember();
  const projects = await listProjects(supabase);
  return (
    <>
      <PageHeader
        title="Phát triển ý tưởng"
        description="AI Creative Director: từ yêu cầu ngắn → 3 ý tưởng → Master Design Brief → prompt tạo artwork. Không tạo ảnh ở giai đoạn này."
        actions={
          <Link href="/y-tuong/moi" className={buttonVariants()}>
            <Plus className="size-4" aria-hidden /> Dự án mới
          </Link>
        }
      />
      {projects.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">Chưa có dự án thiết kế nào.</CardContent>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="project-list">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/y-tuong/${p.id}`} className="block">
                <Card className="transition-shadow hover:shadow-md">
                  <CardContent className="flex flex-wrap items-center gap-3 p-5">
                    <Badge variant="outline">{p.code}</Badge>
                    <span className="font-semibold">{p.name}</span>
                    <Badge>{p.productLine?.nameVi}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {PRODUCT_TYPE_LABEL[p.productType]} · {p.artworkCount} artwork
                    </span>
                    <Badge variant={p.status === "PROMPTS_READY" || p.status === "BRIEF_APPROVED" ? "success" : "warning"}>
                      {PROJECT_STATUS_LABEL[p.status]}
                    </Badge>
                    <span className="ml-auto text-xs text-muted-foreground">{formatDateTime(p.createdAt)}</span>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
