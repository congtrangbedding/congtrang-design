import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { formatBytes, formatVnd } from "@/lib/utils";
import { FREE_STORAGE_QUOTA_BYTES, getDashboardData } from "@/modules/dashboard/dashboard";
import { NOT_ENOUGH_DATA } from "@/modules/quality/constants";
import { getQualityMetrics } from "@/modules/quality/metrics";
import { phase04Available } from "@/modules/quality/review";
import { releaseMetrics } from "@/modules/library/library";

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
  const q = (await phase04Available(supabase)) ? await getQualityMetrics(supabase) : null;
  const { data: health } = await supabase.rpc("app_health");
  const r = (health as { phase05?: boolean } | null)?.phase05 ? await releaseMetrics(supabase) : null;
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
            label="Master Artwork đã phê duyệt"
            value={r ? r.approvedMasters : <span className="text-base font-normal text-muted-foreground">Chưa có dữ liệu</span>}
            note={r ? `Trong Kho Artwork · ${r.completeCollections}/${r.collections} bộ sưu tập đầy đủ` : "Cần migration Giai đoạn 05 trên Supabase đang kết nối."}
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

      {r ? (
        <section aria-labelledby="release" className="mb-10" data-testid="release-metrics">
          <h2 id="release" className="mb-4 text-lg font-semibold">
            Quy trình &amp; kho (số liệu thực tế)
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Dự án thiết kế" value={r.activeProjects} />
            <Stat label="Phương án artwork" value={r.candidates} note={`${r.awaitingReview} đang chờ kiểm duyệt`} />
            <Stat
              label="Tỉ lệ phê duyệt"
              value={r.approvalRate.rate === null ? "—" : `${r.approvalRate.rate}%`}
              note={`Master Artwork đang phê duyệt / tổng phương án đã tạo: ${r.approvalRate.approved}/${r.approvalRate.candidates}`}
            />
            <Stat
              label="Chi phí AI TB / artwork đã duyệt"
              value={r.costPerApproved === null ? "—" : formatVnd(r.costPerApproved)}
              note={`Chi phí AI đã ghi nhận (mọi thời điểm) ${formatVnd(r.recordedAiCostVnd)} / ${r.approvedMasters} artwork · đang giữ chỗ ${formatVnd(r.reservedVnd)}`}
            />
          </div>
          <p className="mt-3 text-xs text-muted-foreground" data-testid="storage-breakdown">
            Lưu trữ: tham chiếu {formatBytes(r.storage.referencesBytes)} · xem trước {formatBytes(r.storage.previewsBytes)} · phương án {formatBytes(r.storage.candidatesBytes)} (trong đó bản gốc đã duyệt{" "}
            {formatBytes(r.storage.approvedBytes)}) · hạn mức cấu hình {formatBytes(r.storage.quotaBytes)}
          </p>
        </section>
      ) : null}

      {q ? (
        <section aria-labelledby="quality" className="mb-10" data-testid="quality-metrics">
          <h2 id="quality" className="mb-4 text-lg font-semibold">
            Chất lượng artwork (số liệu thực tế)
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Artwork đã kiểm duyệt" value={q.reviewed} note="Phiên bản có báo cáo kiểm tra kỹ thuật hoặc đánh giá của nhà sáng lập" />
            <Stat label="Cần chỉnh sửa" value={q.needsRefinement} note="Phiên bản có quyết định gần nhất của nhà sáng lập là “Cần chỉnh sửa”" />
            <Stat label="Không đạt kỹ thuật" value={`${q.qcFailures}/${q.qcChecked}`} note="Báo cáo gần nhất mỗi phiên bản: FAIL / số phiên bản đã kiểm tra" />
            <Stat
              label="Điểm TB nhà sáng lập"
              value={q.founderAvgAesthetic === null ? "—" : `${q.founderAvgAesthetic}/${q.founderAvgCommercial}`}
              note={`Thẩm mỹ / thương mại · ${q.founderEvaluations} đánh giá`}
            />
            <Stat label="Lỗi lần đầu" value={q.firstPass.rate === null ? "—" : `${q.firstPass.rate}%`} note={`v1 không đạt: ${q.firstPass.failed}/${q.firstPass.checked}. Loại phương án không có nghĩa là hệ thống lỗi.`} />
            <Stat label="Lỗi sau chỉnh sửa" value={q.afterRefinement.rate === null ? "—" : `${q.afterRefinement.rate}%`} note={`Phiên bản ≥ v2 không đạt: ${q.afterRefinement.failed}/${q.afterRefinement.checked}`} />
            <Stat label="Lỗi đã biết trong artwork đã duyệt" value={q.knownDefectsInApproved} note={`Trên ${q.approved} phê duyệt đang hiệu lực`} />
            <Stat
              label="Chi phí TB mỗi lần AI đánh giá"
              value={q.avgEvaluationCostVnd === null ? "—" : formatVnd(q.avgEvaluationCostVnd)}
              note={`${q.paidEvaluations} lần đánh giá (có thể tính phí)`}
            />
          </div>
          <Card className="mt-4">
            <CardContent className="flex flex-col gap-1 p-5 text-sm">
              <span>
                Độ khớp AI ↔ nhà sáng lập:{" "}
                {q.alignment.enoughData ? `MAE thẩm mỹ ${q.alignment.overall.maeAesthetic}, thương mại ${q.alignment.overall.maeCommercial} (n=${q.alignment.overall.n})` : `${NOT_ENOUGH_DATA} (n=${q.alignment.overall.n})`}
              </span>
              <span className="text-muted-foreground">Lỗi thường gặp: {q.commonIssues.length ? q.commonIssues.map(([k, n]) => `${k} (${n})`).join(" · ") : "chưa có"}</span>
            </CardContent>
          </Card>
        </section>
      ) : null}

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
