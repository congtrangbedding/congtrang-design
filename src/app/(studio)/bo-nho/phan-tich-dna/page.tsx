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

export const dynamic = "force-dynamic";
// Server actions on this page may wait for one AI provider call (≤ 240 s, see PROVIDER_TIMEOUT_CAP_SECONDS).
// Vercel Hobby with Fluid Compute allows up to 300 s; the literal is required by Next.js segment config.
export const maxDuration = 300;
export const metadata = { title: "Phân tích DNA nhiều ảnh" };

export default async function DnaBatchPage() {
  const member = await requireMember();
  const { supabase } = member;
  const [refs, ai, dna] = await Promise.all([
    supabase.from("ReferenceArtwork").select("id, title, goldenCode, analyses:ReferenceArtworkAnalysis(count)").eq("imageStatus", "UPLOADED").order("createdAt", { ascending: false }).limit(200),
    getAiSettings(supabase),
    getDnaSettings(supabase),
  ]);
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
            <BatchRunner items={items} providers={providerStatuses(ai)} maxBatch={dna.maxBatchSize} />
          )}
        </CardContent>
      </Card>
    </>
  );
}
