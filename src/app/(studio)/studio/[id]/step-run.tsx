import Link from "next/link";
import { ActionForm } from "@/components/artwork/action-form";
import { GenerationRunner } from "@/components/artwork/generation-runner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form-controls";
import type { Tables } from "@/lib/supabase/types";
import { ATTEMPT_STATUS_LABEL, JOB_STATUS_LABEL } from "@/modules/artwork/constants";
import type { ApprovedContext } from "@/modules/artwork/engine";
import { IMAGE_PROVIDER_LABEL } from "@/modules/artwork/providers/registry";
import type { StudioWorkspace } from "@/modules/artwork/versions";
import { cancelJobAction, reconcileAction, recoverAction, retryFailedAction, runStepAction } from "../actions";

const variant = (s: string) => (s === "SUCCEEDED" ? "success" : s === "FAILED" || s === "UNKNOWN_PROVIDER_STATUS" ? "destructive" : s === "RECOVERY_PENDING" || s === "PARTIALLY_SUCCEEDED" ? "warning" : "outline");

export function StepRun({
  ctx,
  plan,
  ws,
  search,
  href,
}: {
  ctx: ApprovedContext;
  plan: Tables<"ArtworkPlan">;
  ws: StudioWorkspace;
  search: { job?: string; chay?: string };
  requestKey: string;
  href: (q: Record<string, string | number | undefined>) => string;
}) {
  const jobs = ws.jobs.filter((j) => j.artworkPlanId === plan.id);
  if (jobs.length === 0) {
    return (
      <Alert>
        Chưa có lệnh tạo ảnh cho {plan.designCode}. Chọn chế độ và nhà cung cấp ở <Link className="underline" href={href({ buoc: 3 })}>bước 3</Link>, hoặc tải ảnh thủ công.
      </Alert>
    );
  }
  const active = jobs.find((j) => j.id === search.job) ?? jobs[0]!;
  return (
    <div className="grid gap-6 xl:grid-cols-[280px_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lệnh tạo ảnh — {plan.designCode}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {jobs.map((j) => (
            <Link key={j.id} href={href({ job: j.id })} className={`rounded-md border px-3 py-2 text-xs ${j.id === active.id ? "border-primary bg-primary/5" : "hover:bg-muted"}`}>
              <span className="block font-medium">
                {j.mode === "REFINEMENT" ? "Chỉnh sửa" : j.mode === "PREMIUM" ? "Premium" : "Một nhà cung cấp"} · {j.requestedCount} ảnh
              </span>
              <span className="block text-muted-foreground">{new Date(j.createdAt).toLocaleString("vi-VN")}</span>
              <Badge variant={variant(j.status)}>{JOB_STATUS_LABEL[j.status]}</Badge>
            </Link>
          ))}
        </CardContent>
      </Card>
      <JobDetail projectId={ctx.project.id} planId={plan.id} job={active} ws={ws} autoStart={search.chay === "1" && search.job === active.id} href={href} />
    </div>
  );
}

function JobDetail({
  projectId,
  planId,
  job,
  ws,
  autoStart,
  href,
}: {
  projectId: string;
  planId: string;
  job: Tables<"ArtworkGenerationJob">;
  ws: StudioWorkspace;
  autoStart: boolean;
  href: (q: Record<string, string | number | undefined>) => string;
}) {
  const attempts = ws.attempts.filter((a) => a.jobId === job.id);
  const pending = attempts.filter((a) => a.status === "PENDING").length;
  const failedRetryable = attempts.filter((a) => a.status === "FAILED" && !attempts.some((x) => x.retryOfAttemptId === a.id));
  const usage = (id: string | null) => ws.usage.find((u) => u.id === id);
  return (
    <Card data-testid="job-detail">
      <CardHeader>
        <CardTitle className="text-base">
          {JOB_STATUS_LABEL[job.status]} · tối đa {job.estimatedCostVnd.toLocaleString("vi-VN")} VND
        </CardTitle>
        <CardDescription>Tạo theo từng lượt (tối đa 2 yêu cầu cùng lúc). Không chạy nền khi đóng trang. Mỗi ảnh là một phương án độc lập.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <GenerationRunner runStep={runStepAction.bind(null, projectId, job.id)} cancel={cancelJobAction.bind(null, projectId, job.id)} pending={pending} autoStart={autoStart} nextHref={href({ buoc: 5 })} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs" data-testid="attempts-table">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-1">#</th>
                <th>Nhà cung cấp / model</th>
                <th>Trạng thái</th>
                <th>Chi phí</th>
                <th>Thời gian</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((a) => {
                const u = usage(a.usageLogId);
                const params = a.params as Record<string, unknown>;
                return (
                  <tr key={a.id} className="border-b align-top">
                    <td className="py-1">
                      {a.slot}
                      {a.retryOfAttemptId ? <span className="block text-muted-foreground">thử lại</span> : null}
                    </td>
                    <td>
                      {IMAGE_PROVIDER_LABEL[a.provider as "OPENAI"]}
                      <span className="block text-muted-foreground">{a.model ?? "—"}</span>
                      <span className="block text-muted-foreground">
                        {String(params.size ?? "")} · {String(params.quality ?? "")}
                      </span>
                    </td>
                    <td>
                      <Badge variant={variant(a.status)}>{ATTEMPT_STATUS_LABEL[a.status]}</Badge>
                      {a.errorMessage ? <span className="mt-1 block max-w-xs text-destructive">{a.errorMessage}</span> : null}
                      {a.resultVersionId ? (
                        <Link className="mt-1 block underline" href={href({ buoc: 5, c: ws.versions.find((v) => v.id === a.resultVersionId)?.candidateId })}>
                          Xem phương án
                        </Link>
                      ) : null}
                    </td>
                    <td>
                      {u ? (
                        <>
                          {(u.actualCostVnd ?? u.estimatedCostVnd).toLocaleString("vi-VN")} VND
                          <span className="block text-muted-foreground">{u.costStatus === "ACTUAL" ? "thực tế" : u.costStatus === "ESTIMATED" ? "ước tính" : "không tính phí"}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{a.durationMs ? `${(a.durationMs / 1000).toFixed(1)} giây` : "—"}</td>
                    <td className="max-w-xs">
                      {a.providerRequestId ? <span className="block text-muted-foreground">Request: {a.providerRequestId}</span> : null}
                      {a.status === "UNKNOWN_PROVIDER_STATUS" ? (
                        <ActionForm action={reconcileAction.bind(null, projectId, a.id)} submitLabel="Ghi nhận đối soát" testId="reconcile-form">
                          <Select name="charged" defaultValue="yes" aria-label="Kết quả đối soát">
                            <option value="yes">Nhà cung cấp có tính phí (không có ảnh)</option>
                            <option value="no">Đã kiểm tra: không bị tính phí</option>
                          </Select>
                          <Input name="actualCostVnd" type="number" min={0} placeholder="Chi phí thực tế (VND, nếu biết)" aria-label="Chi phí thực tế" />
                          <Input name="note" placeholder="Ghi chú đối soát (bắt buộc)" aria-label="Ghi chú đối soát" />
                        </ActionForm>
                      ) : null}
                      {a.status === "RECOVERY_PENDING" && !a.resultVersionId ? (
                        <ActionForm action={recoverAction.bind(null, projectId, a.id)} submitLabel="Khôi phục (không gọi API)" testId="recover-form" />
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {failedRetryable.length ? (
          <ActionForm action={retryFailedAction.bind(null, projectId, job.id, planId)} submitLabel={`Thử lại ${failedRetryable.length} lượt lỗi`} variant="outline" testId="retry-form">
            {failedRetryable.some((a) => a.provider !== "MOCK") ? (
              <label className="flex gap-2 text-sm">
                <input type="checkbox" name="confirmPaid" /> Tôi đồng ý chi tối đa {failedRetryable.reduce((s, a) => s + a.estimatedCostVnd, 0).toLocaleString("vi-VN")} VND để thử lại.
              </label>
            ) : null}
            <p className="text-xs text-muted-foreground">Chỉ thử lại lượt lỗi. Lượt thành công được giữ; lượt chưa rõ kết quả phải đối soát trước.</p>
          </ActionForm>
        ) : null}
      </CardContent>
    </Card>
  );
}
