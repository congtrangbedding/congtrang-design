import { SimpleActionForm } from "@/components/creative/simple-action-form";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { formatDateTime, formatVnd } from "@/lib/utils";
import { getImageSettings, getStudioLimits } from "@/modules/artwork/image-settings";
import { imageProviderStatuses } from "@/modules/artwork/providers/registry";
import { getStorageUsage, mb } from "@/modules/artwork/storage";
import { getAiSettings, getRetrievalLimits } from "@/modules/creative/ai-settings";
import { providerStatuses } from "@/modules/creative/providers/registry";
import { listProductLines } from "@/modules/knowledge/references";
import { getSettings } from "@/modules/settings/settings";
import { saveProductLineProfileAction } from "./actions";
import { AiSettingsForm, RetrievalLimitsForm } from "./ai-settings-form";
import { ImageSettingsForm, StudioLimitsForm } from "./image-settings-form";
import { OperationsSection } from "./operations";
import { QualitySettingsSection } from "./quality-settings";
import { DnaSettingsSection } from "./dna-settings";
import { UsageReconciliationSection } from "./usage-reconciliation";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cài đặt" };

type MonthUsage = { spentVnd: number; reservedVnd: number; actualVnd: number; succeeded: number; failed: number; blocked: number; paidRequests: number };

export default async function SettingsPage() {
  const { supabase, role } = await requireMember();
  const [settings, ai, limits, lines, month, recent] = await Promise.all([
    getSettings(supabase),
    getAiSettings(supabase),
    getRetrievalLimits(supabase),
    listProductLines(supabase),
    supabase.rpc("ai_usage_month"),
    supabase.from("AiUsageLog").select("*").order("createdAt", { ascending: false }).limit(15),
  ]);
  const usage = (month.data ?? { spentVnd: 0, reservedVnd: 0, actualVnd: 0, succeeded: 0, failed: 0, blocked: 0, paidRequests: 0 }) as unknown as MonthUsage;
  const statuses = providerStatuses(ai);
  const [imageSettings, studioLimits, health] = await Promise.all([getImageSettings(supabase), getStudioLimits(supabase), supabase.rpc("app_health")]);
  const storage = await getStorageUsage(supabase, studioLimits.warningPercents).catch(() => null);
  const imageStatuses = imageProviderStatuses(imageSettings);
  const buckets = ((health.data as unknown as { buckets?: { id: string; public: boolean }[] } | null)?.buckets ?? []);

  return (
    <>
      <PageHeader title="Cài đặt" description="Ngân sách, nhà cung cấp AI, truy xuất kiến thức và hồ sơ dòng sản phẩm." />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Ngân sách & giới hạn</CardTitle>
            <CardDescription>Ngân sách AI tháng dùng chung cho Phát triển ý tưởng và tạo ảnh (Giai đoạn 03). Được kiểm tra phía máy chủ trước mỗi yêu cầu có phí.</CardDescription>
          </CardHeader>
          <CardContent>
            <SettingsForm values={settings} />
          </CardContent>
        </Card>
        <Card data-testid="ai-usage">
          <CardHeader>
            <CardTitle>Chi phí AI tháng này</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm">
            <p className="text-2xl font-semibold">
              {formatVnd(usage.spentVnd)} <span className="text-sm font-normal text-muted-foreground">/ {formatVnd(settings.monthlyAiBudgetVnd)}</span>
            </p>
            <p className="text-xs text-muted-foreground">Gồm chi phí thực tế (token thật × giá cấu hình) và ước tính của yêu cầu đang chạy.</p>
            <p>Đang giữ chỗ (chưa hoàn tất): {formatVnd(usage.reservedVnd ?? 0)}</p>
            <p>Còn lại: {formatVnd(Math.max(0, settings.monthlyAiBudgetVnd - usage.spentVnd))}</p>
            <p>Thành công: {usage.succeeded} · Lỗi: {usage.failed} · Bị chặn: {usage.blocked} · Có phí: {usage.paidRequests}</p>
            <p className="text-xs text-muted-foreground">
              Giới hạn: {settings.maxImageOperationsPerProject} lượt tạo/chỉnh ảnh mỗi dự án · {studioLimits.concurrency} yêu cầu ảnh đồng thời. Lỗi có thể đã bị tính phí vẫn được tính vào ngân sách.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Nhà cung cấp AI</CardTitle>
            <CardDescription>
              API key chỉ đặt trong .env.local trên máy chủ (OPENAI_API_KEY, GEMINI_API_KEY) và không bao giờ gửi tới trình duyệt. Tên model và giá không được
              gán cứng: bạn nhập theo bảng giá hiện tại của nhà cung cấp. Thiếu giá → yêu cầu có phí bị từ chối.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AiSettingsForm values={ai} />
          </CardContent>
        </Card>
        <div className="flex flex-col gap-6">
          <Card data-testid="provider-status">
            <CardHeader>
              <CardTitle>Trạng thái</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2 text-sm">
                {statuses.map((s) => (
                  <li key={s.id} className="flex flex-col">
                    <span className="flex items-center gap-2">
                      <Badge variant={s.ready ? "success" : "outline"}>{s.ready ? "Sẵn sàng" : "Chưa sẵn sàng"}</Badge>
                      {s.label}
                    </span>
                    <span className="text-xs text-muted-foreground">{s.note}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Giới hạn truy xuất kiến thức</CardTitle>
              <CardDescription>Số tham chiếu và quy tắc tối đa đưa vào mỗi yêu cầu.</CardDescription>
            </CardHeader>
            <CardContent>
              <RetrievalLimitsForm values={limits} />
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Tạo ảnh (Artwork Studio)</CardTitle>
            <CardDescription>
              Key chỉ ở máy chủ (OPENAI_API_KEY, GEMINI_API_KEY). Model và giá do bạn nhập theo tài liệu và bảng giá hiện tại; không có giá trị cài sẵn. Thiếu chi phí tối đa
              mỗi ảnh → không chạy có phí. Thủ công luôn bật.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ImageSettingsForm values={imageSettings} />
          </CardContent>
        </Card>
        <div className="flex flex-col gap-6">
          <Card data-testid="image-provider-status">
            <CardHeader>
              <CardTitle>Trạng thái tạo ảnh</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-3 text-sm">
                {imageStatuses.map((s) => (
                  <li key={s.id} className="flex flex-col">
                    <span className="flex items-center gap-2">
                      <Badge variant={s.ready ? "success" : "outline"}>{s.ready ? "Sẵn sàng" : "Chưa sẵn sàng"}</Badge>
                      {s.label}
                    </span>
                    <span className="text-xs text-muted-foreground">{s.note}</span>
                    {s.isPaid ? (
                      <span className="text-xs text-muted-foreground">
                        API key: {s.keyConfigured ? "đã cấu hình" : "chưa có"} · Model: {s.model ?? "—"}
                        {s.modelStatus ? ` (${s.modelStatus})` : ""} · Chất lượng/kích thước: {s.qualities.join(", ") || "—"} · {s.sizing} · Tham chiếu tối đa: {s.maxReferenceImages}
                        {s.modelNote ? ` · ${s.modelNote}` : ""}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card data-testid="storage-status">
            <CardHeader>
              <CardTitle>Lưu trữ</CardTitle>
              {storage ? (
                <CardDescription>
                  {mb(storage.usedBytes)} / {mb(storage.quotaBytes)} ({storage.percent.toFixed(1)}%) · Cảnh báo ở {storage.warningPercents.join("%, ")}%
                </CardDescription>
              ) : (
                <CardDescription>Chưa đo được dung lượng: Supabase đang kết nối chưa có migration Giai đoạn 03.</CardDescription>
              )}
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-xs">
              {storage && storage.level !== "OK" ? <Badge variant={storage.level === "WARN" ? "warning" : "destructive"}>Vượt ngưỡng cảnh báo</Badge> : null}
              {storage ? <p>Ảnh ứng viên gốc: {mb(storage.candidateOriginalBytes)} · Xem trước: {mb(storage.candidatePreviewBytes)}</p> : null}
              <ul>
                {["homies-references", "homies-previews", "homies-candidates"].map((id) => {
                  const b = buckets.find((x) => x.id === id);
                  return (
                    <li key={id}>
                      {id}: {b ? (b.public ? "CÔNG KHAI (sai cấu hình!)" : "riêng tư") : "không có"}
                      {storage ? ` · ${mb(storage.buckets[id]?.bytes ?? 0)} · ${storage.buckets[id]?.objects ?? 0} tệp` : ""}
                    </li>
                  );
                })}
              </ul>
              <StudioLimitsForm values={studioLimits} />
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Hồ sơ dòng sản phẩm</CardTitle>
          <CardDescription>Đặc điểm riêng của từng dòng; được đưa vào ngữ cảnh AI chỉ cho dự án cùng dòng. Để trống nếu chưa xác định (không tự suy đoán).</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {lines.map((l) => (
            <details key={l.id} className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                {l.nameVi} ({l.code})
              </summary>
              <div className="mt-2">
                <SimpleActionForm
                  action={saveProductLineProfileAction.bind(null, l.id)}
                  label="Lưu hồ sơ"
                  variant="secondary"
                  fields={[
                    { name: "styleCharacteristics", label: "Đặc điểm phong cách", multiline: true, defaultValue: l.styleCharacteristics ?? "" },
                    { name: "targetCustomer", label: "Khách hàng mục tiêu", multiline: true, defaultValue: l.targetCustomer ?? "" },
                    { name: "commercialPositioning", label: "Định vị thương mại", multiline: true, defaultValue: l.commercialPositioning ?? "" },
                    { name: "designRestrictions", label: "Hạn chế thiết kế", multiline: true, defaultValue: l.designRestrictions ?? "" },
                  ]}
                />
              </div>
            </details>
          ))}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Nhật ký sử dụng AI gần đây</CardTitle>
        </CardHeader>
        <CardContent>
          {(recent.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có yêu cầu AI nào.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1">Thời gian</th>
                  <th>Nhà cung cấp</th>
                  <th>Model</th>
                  <th>Thao tác</th>
                  <th>Trạng thái</th>
                  <th>Token vào/ra</th>
                  <th>Ước tính</th>
                  <th>Thực tế</th>
                </tr>
              </thead>
              <tbody>
                {recent.data!.map((u) => (
                  <tr key={u.id} className="border-t border-border">
                    <td className="py-1">{formatDateTime(u.createdAt)}</td>
                    <td>{u.provider}</td>
                    <td>{u.model || "—"}</td>
                    <td>{u.operation}</td>
                    <td title={u.errorMessage ?? ""}>{u.status}</td>
                    <td>
                      {u.inputTokens ?? "—"}/{u.outputTokens ?? "—"}
                    </td>
                    <td>{u.estimatedCostVnd ? formatVnd(u.estimatedCostVnd) : "—"}</td>
                    <td>{u.actualCostVnd !== null ? formatVnd(u.actualCostVnd) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
      <UsageReconciliationSection client={supabase} role={role} />
      <QualitySettingsSection client={supabase} />
      <DnaSettingsSection client={supabase} role={role} />
      <OperationsSection client={supabase} role={role} />
    </>
  );
}
