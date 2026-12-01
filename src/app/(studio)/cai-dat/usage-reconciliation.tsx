import { ActionForm } from "@/components/artwork/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form-controls";
import type { HomiesClient } from "@/lib/supabase/types";
import { formatDateTime } from "@/lib/utils";
import { STALE_PENDING_MINUTES, listUnresolvedUsage } from "@/modules/creative/usage";
import { reconcileUsageAction } from "./actions";

/**
 * Cài đặt → Đối soát chi phí AI: paid text / vision requests whose billing outcome is unknown (provider timeout,
 * network error, or cut off by the hosting time limit). Their estimate keeps counting in the monthly budget until a
 * founder records what the provider dashboard shows. Nothing is ever resent automatically.
 */
export async function UsageReconciliationSection({ client, role }: { client: HomiesClient; role: string }) {
  const rows = await listUnresolvedUsage(client);
  return (
    <Card className="mt-6" data-testid="usage-reconciliation">
      <CardHeader>
        <CardTitle>Đối soát chi phí AI ({rows.length})</CardTitle>
        <CardDescription>
          Yêu cầu có tính phí mà kết quả chưa rõ (hết thời gian chờ, lỗi mạng, hoặc bị máy chủ dừng sau {STALE_PENDING_MINUTES} phút). Khoản ước tính vẫn được giữ trong ngân sách
          tháng. Hãy đối chiếu với bảng Usage của nhà cung cấp (theo thời điểm / request ID) rồi ghi nhận. Hệ thống không tự gửi lại.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">Không có yêu cầu nào cần đối soát.</p> : null}
        {rows.map((r) => (
          <div key={r.id} className="rounded-[var(--radius-control)] border border-border p-3 text-sm" data-testid="usage-unresolved">
            <div className="flex flex-wrap items-center gap-2">
              <span>{formatDateTime(r.createdAt)}</span>
              <Badge variant="outline">{r.provider}</Badge>
              <span className="text-muted-foreground">
                {r.model ?? "—"} · {r.operation} · ước tính {r.estimatedCostVnd.toLocaleString("vi-VN")} VND
              </span>
              <Badge variant="warning">{r.reason === "UNKNOWN_OUTCOME" ? "Kết quả chưa rõ" : "Có thể bị máy chủ dừng giữa chừng"}</Badge>
            </div>
            {r.errorMessage ? <p className="mt-1 text-xs text-muted-foreground">{r.errorMessage}</p> : null}
            {role === "FOUNDER" ? (
              <ActionForm action={reconcileUsageAction.bind(null, r.id)} submitLabel="Ghi nhận đối soát" className="mt-2 flex flex-wrap items-end gap-2" variant="secondary">
                <label className="flex flex-col gap-1 text-xs">
                  Nhà cung cấp đã tính phí?
                  <Select name="charged" defaultValue="" className="w-48">
                    <option value="" disabled>
                      Chọn…
                    </option>
                    <option value="yes">Có, đã tính phí</option>
                    <option value="no">Không tính phí</option>
                  </Select>
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  Chi phí thực tế (VND, nếu biết)
                  <Input name="actualCostVnd" inputMode="numeric" className="w-40" />
                </label>
                <label className="flex flex-1 flex-col gap-1 text-xs">
                  Nguồn đối soát
                  <Input name="note" placeholder="VD: OpenAI Usage 01/12 17:38, request req_…" />
                </label>
              </ActionForm>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">Chỉ nhà sáng lập được ghi nhận đối soát.</p>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
