import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { hasRole, requireMember } from "@/lib/auth";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { getDnaSettings } from "@/modules/dna/settings";
import { providerStatuses } from "@/modules/dna/view";
import { assertOk } from "@/modules/knowledge/errors";
import { BatchRunner } from "./batch-runner";
import { NormalizeBatch, type PendingRegion } from "@/components/normalize/normalize-batch";
import type { RegionMethod } from "@/modules/normalize/geometry";

export const dynamic = "force-dynamic";
// Server actions on this page may wait for one AI provider call (≤ 240 s, see PROVIDER_TIMEOUT_CAP_SECONDS).
// Vercel Hobby with Fluid Compute allows up to 300 s; the literal is required by Next.js segment config.
export const maxDuration = 300;
export const metadata = { title: "Phân tích DNA nhiều ảnh" };

export default async function DnaBatchPage() {
  const member = await requireMember();
  const { supabase } = member;
  const [refs, ai, dna, pendingRows] = await Promise.all([
    supabase.from("ReferenceArtwork").select("id, title, goldenCode, analyses:ReferenceArtworkAnalysis!ReferenceArtworkAnalysis_referenceArtworkId_fkey(count)").eq("imageStatus", "UPLOADED").order("createdAt", { ascending: false }).limit(200),
    getAiSettings(supabase),
    getDnaSettings(supabase),
    supabase.from("ReferenceNormalization").select("id, referenceArtworkId, method, createdAt, reference:ReferenceArtwork!ReferenceNormalization_referenceArtworkId_fkey(title)").eq("status", "REGION_CONFIRMED").neq("method", "MANUAL_UPLOAD").order("createdAt").limit(200),
  ]);
  const pending: PendingRegion[] = assertOk(pendingRows).map((n) => ({ id: n.id, referenceId: n.referenceArtworkId, method: n.method as RegionMethod, createdAt: n.createdAt, title: (n.reference as unknown as { title: string } | null)?.title ?? "—" }));
  const items = assertOk(refs).map((r) => ({ id: r.id, title: r.title, code: r.goldenCode, analyses: (r.analyses as unknown as { count: number }[])[0]?.count ?? 0 }));
  return (
    <>
      <Link href="/bo-nho" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Thư viện tham chiếu
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>Phân tích DNA nhiều ảnh đã lưu</CardTitle>
          <CardDescription>
            Chọn các tham chiếu đã có ảnh gốc, xem tổng chi phí ước tính rồi chạy. Mỗi ảnh được phân tích độc lập; ảnh đã có kết quả cùng cấu hình được dùng lại. Không có thay đổi nào được ghi vào
            tham chiếu cho đến khi bạn xác nhận trên trang chi tiết.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!hasRole(member, ["FOUNDER", "EDITOR"]) ? (
            <Alert variant="warning">Tài khoản chỉ xem không chạy phân tích.</Alert>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có tham chiếu nào có ảnh gốc.</p>
          ) : (
            <BatchRunner items={items} providers={providerStatuses(ai)} maxBatch={dna.maxBatchSize} defaultAnalysisMode={dna.defaultAnalysisMode} maxBatchBudgetVnd={dna.maxBatchBudgetVnd} />
          )}
        </CardContent>
      </Card>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Chuẩn hóa ảnh hàng loạt (vùng sản phẩm đã xác nhận)</CardTitle>
          <CardDescription>
            Mỗi ảnh có vùng chọn và trạng thái riêng. Chỉ xử lý các vùng đã được xác nhận trên trang chi tiết; không gọi AI tạo ảnh, không tính phí. Phân tích DNA sau khi chuẩn hóa sẽ đo
            màu chỉ trong vùng sản phẩm.
          </CardDescription>
        </CardHeader>
        <CardContent>{hasRole(member, ["FOUNDER", "EDITOR"]) ? <NormalizeBatch items={pending} /> : <Alert variant="warning">Tài khoản chỉ xem không chuẩn hóa ảnh.</Alert>}</CardContent>
      </Card>
    </>
  );
}
