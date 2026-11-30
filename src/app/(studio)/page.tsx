import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { formatBytes, formatVnd } from "@/lib/utils";
import { FREE_STORAGE_QUOTA_BYTES, getDashboardData } from "@/modules/dashboard/dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tổng quan" };

function Stat({ label, value, note, testId }: { label: string; value: React.ReactNode; note?: string; testId?: string }) {
  return (
    <Card data-testid={testId}>
      <CardContent className="p-5">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="mt-2 text-3xl font-semibold tabular-nums">{value}</div>
        {note ? <div className="mt-1 text-xs text-muted-foreground">{note}</div> : null}
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage() {
  const { supabase } = await requireMember();
  const data = await getDashboardData(supabase);
  const usedBytes = data.originalBytes + data.previewBytes;
  const { settings } = data;

  return (
    <>
      <PageHeader
        title="Tổng quan"
        description="Số liệu thực tế từ cơ sở dữ liệu HOMIES. Không hiển thị số liệu giả lập."
      />

      <section aria-labelledby="kpi" className="mb-10">
        <h2 id="kpi" className="sr-only">
          Chỉ số chính
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat testId="stat-evaluations" label="Đánh giá chuyên gia" value={data.founderEvaluations} note="Đánh giá của nhà sáng lập" />
          <Stat testId="stat-golden" label="Golden Reference" value={data.goldenReferences} note={`${data.references} tham chiếu trong thư viện`} />
          <Stat
            testId="stat-approved"
            label="Artwork đã phê duyệt"
            value={<span className="text-base font-normal text-muted-foreground">Chưa triển khai</span>}
            note="Kho Master Artwork thuộc Giai đoạn 05"
          />
          <Stat
            testId="stat-budget"
            label="Ngân sách AI tháng này"
            value={<span className="text-2xl">{formatVnd(settings.monthlyAiBudgetVnd)}</span>}
            note={`Đã ghi nhận tháng này: ${formatVnd(data.recordedAiUsageVnd)} · ${data.aiRequestsThisMonth?.succeeded ?? 0} yêu cầu thành công, ${data.aiRequestsThisMonth?.failed ?? 0} lỗi, ${data.aiRequestsThisMonth?.blocked ?? 0} bị chặn.`}
          />
        </div>
      </section>

      <section aria-labelledby="lines" className="mb-10">
        <div className="mb-4 flex items-end justify-between">
          <h2 id="lines" className="text-lg font-semibold">
            Dòng sản phẩm HOMIES
          </h2>
          <span className="text-xs text-muted-foreground">Số tham chiếu theo từng dòng</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="product-lines">
          {data.productLines.map((line) => (
            <Link key={line.id} href={`/bo-nho?dong=${line.code}`} className="group">
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <Badge variant="outline">{line.code}</Badge>
                    <span className="text-2xl font-semibold tabular-nums">{line.referenceCount}</span>
                  </div>
                  <CardTitle className="mt-2">{line.nameVi}</CardTitle>
                  <CardDescription>{line.description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Quy tắc chuyên gia</CardTitle>
            <CardDescription>
              {data.confirmedRules} đã xác nhận · {data.proposedRules} đang chờ phê duyệt
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/bo-nho/quy-tac" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Mở quy tắc <ArrowRight className="size-4" aria-hidden />
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Mục tiêu chất lượng</CardTitle>
            <CardDescription>
              Điểm mục tiêu {settings.qualityTargetScore}/100 · Tối đa {settings.maxImageOperationsPerProject} thao tác ảnh / dự án
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.awaitingUpload > 0 ? (
              <Link href="/bo-nho?anh=cho" className="inline-flex items-center gap-1 text-sm font-medium text-warning hover:underline">
                {data.awaitingUpload} tham chiếu đang chờ tải ảnh gốc <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : (
              <span className="text-sm text-muted-foreground">Tất cả tham chiếu đã có ảnh gốc.</span>
            )}
            <p className="mt-3 text-xs text-muted-foreground" data-testid="storage-usage">
              Dung lượng ảnh: {formatBytes(usedBytes)} / {formatBytes(FREE_STORAGE_QUOTA_BYTES)} (gói Supabase Free) · gốc{" "}
              {formatBytes(data.originalBytes)}, xem trước {formatBytes(data.previewBytes)}
            </p>
          </CardContent>
        </Card>
      </section>
    </>
  );
}
