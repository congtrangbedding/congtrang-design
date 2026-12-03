import { ActionForm } from "@/components/artwork/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form-controls";
import { ROLE_LABEL } from "@/lib/auth";
import type { HomiesClient } from "@/lib/supabase/types";
import { getImageSettings } from "@/modules/artwork/image-settings";
import { imageProviderStatuses } from "@/modules/artwork/providers/registry";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { providerStatuses } from "@/modules/creative/providers/registry";
import { PRODUCTION_FEATURES_RETIRED, getPrintSpecs } from "@/modules/library/print-spec";
import { exportZipMaxBytes } from "@/modules/library/settings";
import pkg from "../../../../package.json";
import { addPrintSpecAction, removePrintSpecAction, saveExportLimitAction } from "./actions";

type State = "CONFIGURED" | "NOT_CONFIGURED" | "AVAILABLE" | "UNAVAILABLE" | "LIVE_UNVERIFIED";
const VARIANT: Record<State, "success" | "outline" | "destructive" | "warning"> = { CONFIGURED: "success", AVAILABLE: "success", NOT_CONFIGURED: "outline", UNAVAILABLE: "destructive", LIVE_UNVERIFIED: "warning" };

/** Authenticated operational status (no secrets, no connection strings) + print specs + export limit + roles. */
export async function OperationsSection({ client, role }: { client: HomiesClient; role: string }) {
  const [{ data: health }, ai, img, specs, zipMax] = await Promise.all([client.rpc("app_health"), getAiSettings(client), getImageSettings(client), getPrintSpecs(client), exportZipMaxBytes(client)]);
  const h = (health ?? {}) as Record<string, unknown> & { buckets?: { id: string; public: boolean }[] };
  const text = providerStatuses(ai).filter((p) => p.id === "OPENAI" || p.id === "GEMINI");
  const image = imageProviderStatuses(img, process.env, false).filter((p) => p.id === "OPENAI" || p.id === "GEMINI");
  const rows: { name: string; states: State[]; note?: string }[] = [
    { name: "Ứng dụng", states: ["AVAILABLE"], note: `Phiên bản ${pkg.version}` },
    { name: "Cơ sở dữ liệu Supabase", states: [h.database ? "AVAILABLE" : "UNAVAILABLE"] },
    { name: "RLS trên mọi bảng", states: [h.rlsEnabled ? "AVAILABLE" : "UNAVAILABLE"] },
    { name: "Migration Giai đoạn 02–05", states: [h.phase02 && h.phase03 && h.phase04 && h.phase05 ? "AVAILABLE" : "UNAVAILABLE"] },
    { name: "Lưu trữ riêng tư (3 bucket)", states: [(h.buckets ?? []).length === 3 && (h.buckets ?? []).every((b) => !b.public) ? "AVAILABLE" : "UNAVAILABLE"] },
    ...text.map((p) => ({ name: `${p.label} (ý tưởng / đánh giá ảnh)`, states: [p.ready ? "CONFIGURED" : "NOT_CONFIGURED", ...(p.ready ? (["LIVE_UNVERIFIED"] as State[]) : [])] as State[], note: p.note })),
    ...image.map((p) => ({ name: `${p.label} (tạo ảnh)`, states: [p.ready ? "CONFIGURED" : "NOT_CONFIGURED", ...(p.ready ? (["LIVE_UNVERIFIED"] as State[]) : [])] as State[] })),
    { name: "Thủ công (ChatGPT / Gemini)", states: ["AVAILABLE"] },
    // Phase 05.3: print specifications are the factory's responsibility (hidden, stored data kept).
    ...(PRODUCTION_FEATURES_RETIRED ? [] : [{ name: "Thông số nhà in", states: [specs.length ? "CONFIGURED" : "NOT_CONFIGURED"] as State[], note: `${specs.length} thông số` }]),
  ];
  const founder = role === "FOUNDER";
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2" data-testid="operations">
      <Card data-testid="ops-status">
        <CardHeader>
          <CardTitle>Trạng thái vận hành</CardTitle>
          <CardDescription>“LIVE_UNVERIFIED”: đã cấu hình nhưng chưa có lần gọi thật được kiểm chứng. Không hiển thị khóa hay chuỗi kết nối.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2 text-sm">
            {rows.map((r) => (
              <li key={r.name} className="flex flex-wrap items-center gap-2">
                {r.states.map((s) => (
                  <Badge key={s} variant={VARIANT[s]}>
                    {s}
                  </Badge>
                ))}
                {r.name}
                {r.note ? <span className="text-xs text-muted-foreground">· {r.note}</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm">
            Vai trò của bạn: <strong data-testid="my-role">{ROLE_LABEL[role] ?? role}</strong>. Cấp tài khoản: tạo người dùng trong Supabase Dashboard (Invite) rồi chạy{" "}
            <code>pnpm supabase:add-member &lt;email&gt; --role FOUNDER|EDITOR|VIEWER</code> trên máy quản trị. Không có đăng ký công khai, không có mật khẩu mặc định.
          </p>
        </CardContent>
      </Card>
      {PRODUCTION_FEATURES_RETIRED ? null : (
      <Card data-testid="print-specs">
        <CardHeader>
          <CardTitle>Thông số nhà in</CardTitle>
          <CardDescription>Không mặc định 300 DPI. Để trống trường nhà in không yêu cầu. Bản sản xuất chỉ thu nhỏ, không phóng to; không hỗ trợ chuyển CMYK.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <ul className="flex flex-col gap-1">
            {specs.length === 0 ? <li className="text-muted-foreground">Chưa có thông số nào.</li> : null}
            {specs.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 rounded border p-2">
                <strong>{s.name}</strong> {s.material} · {s.widthCm}×{s.heightCm} cm · {s.pixelWidth && s.pixelHeight ? `${s.pixelWidth}×${s.pixelHeight} px` : "px: không yêu cầu"} · DPI {s.targetDpi ?? "—"} · {s.fileFormat} · {s.colorProfile}
                {founder ? <ActionForm action={removePrintSpecAction.bind(null, s.id)} submitLabel="Xóa" variant="outline" className="ml-auto flex" confirmText="Xóa thông số này?" /> : null}
              </li>
            ))}
          </ul>
          {founder ? (
            <ActionForm action={addPrintSpecAction} submitLabel="Thêm thông số" testId="print-spec-form">
              <div className="grid grid-cols-2 gap-2">
                <Input name="name" placeholder="Tên (nhà in, chất liệu)" aria-label="Tên thông số" />
                <Select name="material" defaultValue="ANY" aria-label="Chất liệu">
                  <option value="ANY">Mọi chất liệu</option>
                  <option value="BALI">BALI (nỉ)</option>
                  <option value="CUU">CUU (lông)</option>
                  <option value="SILICON">SILICON (cao su)</option>
                </Select>
                <Input name="widthCm" defaultValue="60" aria-label="Rộng (cm)" />
                <Input name="heightCm" defaultValue="40" aria-label="Cao (cm)" />
                <Input name="pixelWidth" placeholder="Rộng px" aria-label="Rộng (px)" />
                <Input name="pixelHeight" placeholder="Cao px" aria-label="Cao (px)" />
                <Input name="targetDpi" placeholder="DPI mục tiêu" aria-label="DPI" />
                <Input name="maxFileMb" placeholder="Dung lượng tối đa (MB)" aria-label="Dung lượng tối đa" />
                <Input name="safeMarginMm" placeholder="Lề an toàn (mm)" aria-label="Lề an toàn" />
                <Input name="bleedMm" placeholder="Tràn lề (mm)" aria-label="Tràn lề" />
                <Select name="fileFormat" defaultValue="ORIGINAL" aria-label="Định dạng">
                  <option value="ORIGINAL">Giữ định dạng gốc</option>
                  <option>PNG</option>
                  <option>JPEG</option>
                  <option>TIFF</option>
                </Select>
                <Select name="colorProfile" defaultValue="NONE" aria-label="Hệ màu">
                  <option value="NONE">Không yêu cầu</option>
                  <option value="sRGB">sRGB</option>
                  <option value="CMYK">CMYK (ứng dụng không chuyển)</option>
                </Select>
              </div>
              <Input name="notes" placeholder="Ghi chú nhà in" aria-label="Ghi chú nhà in" />
            </ActionForm>
          ) : null}
          {founder ? (
            <ActionForm action={saveExportLimitAction} submitLabel="Lưu giới hạn ZIP" variant="outline">
              <label className="grid grid-cols-[1fr_120px] items-center gap-2">
                Giới hạn tải ZIP (MB) — trên máy chủ serverless giới hạn phản hồi khoảng 4,5 MB
                <Input name="zipMaxMb" defaultValue={String(zipMax / 1048576)} aria-label="Giới hạn ZIP (MB)" />
              </label>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>
      )}
    </div>
  );
}
