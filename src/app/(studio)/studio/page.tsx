import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { monthlyBudget } from "@/modules/artwork/engine";
import { getStudioLimits } from "@/modules/artwork/image-settings";
import { getStorageUsage, mb, phase03Available } from "@/modules/artwork/storage";
import { PRODUCT_TYPE_LABEL } from "@/modules/creative/constants";
import { assertOk } from "@/modules/knowledge/errors";

export const metadata = { title: "Artwork Studio" };
export const dynamic = "force-dynamic";

/** Step 1: choose a project whose Master Design Brief is approved. */
export default async function StudioPage() {
  const { supabase } = await requireMember();
  if (!(await phase03Available(supabase))) {
    return (
      <>
        <PageHeader title="Artwork Studio" />
        <Alert variant="warning" data-testid="phase03-missing">
          Artwork Studio cần migration Giai đoạn 03, nhưng Supabase đang kết nối chưa có. Xem docs/SUPABASE_DEPLOYMENT.md §2a (áp dụng sau khi tắt đăng ký công khai và sao lưu).
        </Alert>
      </>
    );
  }
  const [briefs, candidates, limits, budget] = await Promise.all([
    supabase
      .from("DesignBrief")
      .select("id, version, approvedAt, project:DesignProject!DesignBrief_projectId_fkey(id, code, name, productType, artworkCount, status, productLine:ProductLine(nameVi))")
      .eq("status", "APPROVED")
      .eq("isCurrent", true)
      .order("approvedAt", { ascending: false }),
    supabase.from("ArtworkCandidate").select("projectId, artworkPlanId, status"),
    getStudioLimits(supabase),
    monthlyBudget(supabase),
  ]);
  const storage = await getStorageUsage(supabase, limits.warningPercents);
  const rows = assertOk(briefs);
  const cands = assertOk(candidates);

  return (
    <>
      <PageHeader title="Artwork Studio" description="Biến Master Design Brief đã duyệt thành các phương án artwork thật. Kiểm duyệt chất lượng và phê duyệt Master Artwork ở bước 6." />
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ngân sách AI tháng này (dùng chung)</CardTitle>
          </CardHeader>
          <CardContent className="text-sm" data-testid="studio-budget">
            Đã dùng / giữ chỗ {budget.spentVnd.toLocaleString("vi-VN")} / {budget.budgetVnd.toLocaleString("vi-VN")} VND · còn {budget.remainingVnd.toLocaleString("vi-VN")} VND
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lưu trữ</CardTitle>
          </CardHeader>
          <CardContent className="text-sm" data-testid="studio-storage">
            {mb(storage.usedBytes)} / {mb(storage.quotaBytes)} ({storage.percent.toFixed(1)}%)
            {storage.level !== "OK" ? <Alert variant={storage.level === "FULL" || storage.level === "CRITICAL" ? "destructive" : "warning"} className="mt-2">Dung lượng lưu trữ đã vượt ngưỡng cảnh báo.</Alert> : null}
          </CardContent>
        </Card>
      </div>
      <h2 className="mb-3 text-lg font-semibold">Bước 1 — Chọn brief đã duyệt</h2>
      {rows.length === 0 ? (
        <Alert>Chưa có dự án nào có Master Design Brief đã duyệt. Hãy hoàn tất ở <Link href="/y-tuong" className="underline">Phát triển ý tưởng</Link>.</Alert>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((b) => {
            const p = b.project as unknown as { id: string; code: string; name: string; productType: string; artworkCount: number; productLine: { nameVi: string } };
            const mine = cands.filter((c) => c.projectId === p.id);
            const withCandidates = new Set(mine.map((c) => c.artworkPlanId)).size;
            const inReview = mine.filter((c) => c.status === "SELECTED_FOR_REVIEW").length;
            return (
              <Link key={b.id} href={`/studio/${p.id}?buoc=2`} data-testid="studio-project">
                <Card className="h-full transition-colors hover:border-primary">
                  <CardHeader>
                    <CardTitle className="text-base">{p.name}</CardTitle>
                    <CardDescription>
                      {p.code} · {p.productLine.nameVi} · {PRODUCT_TYPE_LABEL[p.productType as keyof typeof PRODUCT_TYPE_LABEL]} · Brief v{b.version}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="outline">Cần {p.artworkCount} artwork</Badge>
                    <Badge variant={withCandidates === p.artworkCount ? "success" : "warning"}>Có phương án: {withCandidates}/{p.artworkCount}</Badge>
                    <Badge variant={inReview === p.artworkCount ? "success" : "outline"}>Chờ kiểm duyệt: {inReview}/{p.artworkCount}</Badge>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
