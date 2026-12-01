import { randomUUID } from "node:crypto";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ManualPanel } from "@/components/creative/manual-panel";
import { ProviderRunForm } from "@/components/creative/provider-run-form";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { manualRulesPackage } from "@/modules/creative/engine";
import { providerStatuses } from "@/modules/creative/providers/registry";
import { importRuleProposalsAction, runRuleExtractionAction } from "../actions";

export const dynamic = "force-dynamic";
// Server actions on this page may wait for one AI provider call (≤ 240 s, see PROVIDER_TIMEOUT_CAP_SECONDS).
// Vercel Hobby with Fluid Compute allows up to 300 s; the literal is required by Next.js segment config.
export const maxDuration = 300;
export const metadata = { title: "Đề xuất quy tắc bằng AI" };

export default async function RuleExtractionPage() {
  const { supabase } = await requireMember();
  const [{ data: evals }, settings] = await Promise.all([
    supabase
      .from("ExpertEvaluation")
      .select("id, code, aestheticScore, commercialScore, confidence, comment, referenceArtwork:ReferenceArtwork(title, productLine:ProductLine(code))")
      .eq("evaluatorType", "FOUNDER")
      .order("createdAt", { ascending: false }),
    getAiSettings(supabase),
  ]);
  const evaluations = evals ?? [];
  const requestKey = randomUUID();
  const options = providerStatuses(settings)
    .filter((s) => s.id !== "MANUAL")
    .map((s) => ({ id: s.id as "MOCK" | "OPENAI" | "GEMINI", label: s.label, ready: s.ready, isPaid: s.isPaid, model: s.model, note: s.note, estimateVnd: null }));
  const allIds = evaluations.map((e) => e.id);
  const pkg = allIds.length ? await manualRulesPackage(supabase, allIds) : null;

  return (
    <>
      <Link href="/bo-nho/quy-tac" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Quy tắc chuyên gia
      </Link>
      <Alert className="mb-6">
        AI chỉ <strong>đề xuất</strong>. Mọi quy tắc được tạo ở trạng thái “Đề xuất” và chỉ trở thành tri thức chính thức khi bạn phê duyệt từng quy tắc. Bình
        luận gốc của nhà sáng lập được giữ nguyên; quy tắc dựa trên 1 đánh giá bị giới hạn độ tin cậy và phạm vi.
      </Alert>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Phân tích đánh giá của nhà sáng lập</CardTitle>
            <CardDescription>Chọn các đánh giá làm nguồn.</CardDescription>
          </CardHeader>
          <CardContent>
            {evaluations.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có đánh giá nào.</p>
            ) : (
              <ProviderRunForm action={runRuleExtractionAction} options={options} requestKey={requestKey} submitLabel="Đề xuất quy tắc">
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-sm font-medium">Đánh giá nguồn</legend>
                  {evaluations.map((e) => (
                    <label key={e.id} className="flex items-start gap-2 text-sm">
                      <input type="checkbox" name="evaluationId" value={e.id} defaultChecked className="mt-1 size-4 accent-[var(--color-primary)]" />
                      <span>
                        <strong>{e.code}</strong> · {e.referenceArtwork?.title} ({e.referenceArtwork?.productLine?.code}) · {e.aestheticScore}/{e.commercialScore}
                        {e.comment ? <span className="block text-xs italic text-muted-foreground">“{e.comment}”</span> : null}
                      </span>
                    </label>
                  ))}
                </fieldset>
              </ProviderRunForm>
            )}
          </CardContent>
        </Card>
        {pkg ? (
          <Card>
            <CardHeader>
              <CardTitle>Thủ công (ChatGPT / Gemini)</CardTitle>
              <CardDescription>Gói này dùng tất cả {allIds.length} đánh giá.</CardDescription>
            </CardHeader>
            <CardContent>
              <ManualPanel pkg={pkg} importAction={importRuleProposalsAction.bind(null, allIds)} requestKey={requestKey} />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
