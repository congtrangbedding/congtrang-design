import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RuleStatusBadge } from "@/components/knowledge-badges";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { listProductLines } from "@/modules/knowledge/references";
import { formatDateTime } from "@/lib/utils";
import { listFounderEvaluationOptions } from "@/modules/knowledge/evaluations";
import { getRuleHistory } from "@/modules/knowledge/rules";
import { approveRuleAction, archiveRuleAction, reviseRuleAction } from "../actions";
import { RuleForm, RuleTransitionButton } from "../rule-form";

export const dynamic = "force-dynamic";

export default async function RuleDetailPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { supabase } = await requireMember();
  const [history, productLines, evaluations] = await Promise.all([
    getRuleHistory(supabase, decodeURIComponent(code)),
    listProductLines(supabase),
    listFounderEvaluationOptions(supabase),
  ]);
  const current = history.find((r) => r.isCurrent);
  if (!current) notFound();
  const { data: proposal } = await supabase.from("RuleProposal").select("*").eq("ruleCode", current.ruleCode).maybeSingle();

  return (
    <>
      <Link href="/bo-nho/quy-tac" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Quy tắc chuyên gia
      </Link>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{current.ruleCode}</Badge>
                <span data-testid="rule-status">
                  <RuleStatusBadge value={current.status} />
                </span>
                <span className="text-xs text-muted-foreground" data-testid="rule-version">
                  phiên bản {current.version}
                </span>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {proposal ? (
                <div className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm" data-testid="rule-proposal">
                  <p className="font-medium">Đề xuất bởi AI: {proposal.title}</p>
                  <p className="text-xs">Độ tin cậy: {proposal.confidence} · {proposal.uncertainty}</p>
                  <p className="text-xs">Lý do: {proposal.reasoning}</p>
                  {proposal.supportingComments.map((c) => (
                    <blockquote key={c} className="mt-1 border-l-2 border-warning pl-2 text-xs italic">“{c}”</blockquote>
                  ))}
                </div>
              ) : null}
              <p className="text-base" data-testid="rule-statement">
                {current.statement}
              </p>
              {current.rationale ? <p className="text-sm text-muted-foreground">{current.rationale}</p> : null}
              <div className="flex flex-wrap gap-1.5">
                {current.productLines.map((p) => (
                  <Badge key={p.id}>{p.nameVi}</Badge>
                ))}
              </div>
              {current.sourceEvaluations.length ? (
                <div className="text-sm">
                  <span className="text-muted-foreground">Đánh giá nguồn: </span>
                  {current.sourceEvaluations.map((e, i) => (
                    <span key={e.id}>
                      {i > 0 ? ", " : ""}
                      <Link href={`/bo-nho/${e.referenceArtwork.id}`} className="text-primary hover:underline">
                        {e.code} · {e.referenceArtwork.title}
                      </Link>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-3 pt-2">
                {current.status === "PROPOSED" ? (
                  <RuleTransitionButton
                    action={approveRuleAction.bind(null, current.ruleCode)}
                    label="Phê duyệt quy tắc"
                    variant="default"
                    confirmText="Xác nhận quy tắc này là tri thức kinh doanh chính thức của HOMIES?"
                  />
                ) : null}
                {current.status !== "ARCHIVED" ? (
                  <RuleTransitionButton
                    action={archiveRuleAction.bind(null, current.ruleCode)}
                    label="Lưu trữ"
                    variant="outline"
                    confirmText="Lưu trữ quy tắc này? Lịch sử phiên bản vẫn được giữ nguyên."
                  />
                ) : null}
              </div>
            </CardContent>
          </Card>

          {current.status !== "ARCHIVED" ? (
            <Card>
              <CardHeader>
                <CardTitle>Chỉnh sửa (tạo phiên bản mới)</CardTitle>
              </CardHeader>
              <CardContent>
                <RuleForm
                  key={current.id}
                  action={reviseRuleAction.bind(null, current.ruleCode)}
                  mode="revise"
                  productLines={productLines}
                  evaluations={evaluations}
                  values={{
                    statement: current.statement,
                    rationale: current.rationale ?? "",
                    productLineCodes: current.productLines.map((p) => p.code),
                    sourceEvaluationIds: current.sourceEvaluations.map((e) => e.id),
                  }}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Lịch sử phiên bản</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-4" data-testid="rule-history">
              {history.map((v) => (
                <li key={v.id} className="border-l-2 border-border pl-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">v{v.version}</span>
                    <RuleStatusBadge value={v.status} />
                    {v.isCurrent ? <Badge variant="outline">hiện tại</Badge> : null}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {formatDateTime(v.createdAt)} · {v.changeNote}
                  </div>
                  <p className="mt-1 text-sm">{v.statement}</p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
