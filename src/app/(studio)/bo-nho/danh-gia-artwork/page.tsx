import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ActionForm } from "@/components/artwork/action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/form-controls";
import { requireMember } from "@/lib/auth";
import { assertOk } from "@/modules/knowledge/errors";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { providerStatuses } from "@/modules/creative/providers/registry";
import { FOUNDER_DECISION_LABEL, NOT_ENOUGH_DATA, POSITIVE_SIGNAL_LABEL } from "@/modules/quality/constants";
import { loadAlignment } from "@/modules/quality/metrics";
import { phase03Available } from "@/modules/artwork/storage";
import type { AlignmentGroup } from "@/modules/quality/analysis";
import { proposeArtworkRulesAction } from "./actions";

export const dynamic = "force-dynamic";
// Server actions on this page may wait for one AI provider call (≤ 240 s, see PROVIDER_TIMEOUT_CAP_SECONDS).
// Vercel Hobby with Fluid Compute allows up to 300 s; the literal is required by Next.js segment config.
export const maxDuration = 300;
export const metadata = { title: "Đánh giá artwork" };

const fmt = (g: AlignmentGroup) => (g.n ? `MAE thẩm mỹ ${g.maeAesthetic} · MAE thương mại ${g.maeCommercial} · lệch TB ${g.meanDiffAesthetic}/${g.meanDiffCommercial} · n=${g.n}` : "n=0");

/** Founder artwork evaluations → AI ↔ founder alignment and proposed expert rules (feedback loop). */
export default async function ArtworkEvaluationsPage() {
  const { supabase } = await requireMember();
  if (!(await phase03Available(supabase))) return <Alert variant="warning">Cần migration Giai đoạn 03–04 trên Supabase đang kết nối.</Alert>;
  const { data: health } = await supabase.rpc("app_health");
  if (!(health as { phase04?: boolean } | null)?.phase04) return <Alert variant="warning">Cần migration Giai đoạn 04 trên Supabase đang kết nối (xem docs/SUPABASE_DEPLOYMENT.md).</Alert>;
  const [evals, proposals, alignment, ai] = await Promise.all([
    supabase
      .from("FounderArtworkEvaluation")
      .select("*, plan:ArtworkPlan!FounderArtworkEvaluation_artworkPlanId_fkey(designCode, exactText), project:DesignProject!FounderArtworkEvaluation_projectId_fkey(id, name)")
      .order("createdAt", { ascending: false })
      .limit(100),
    supabase.from("RuleProposal").select("*").order("createdAt", { ascending: false }).limit(100),
    loadAlignment(supabase),
    getAiSettings(supabase),
  ]);
  const rows = assertOk(evals);
  const props = assertOk(proposals).filter((p) => p.sourceArtworkEvaluationIds.length > 0).slice(0, 30);
  const providers = providerStatuses(ai).filter((p) => p.id === "OPENAI" || p.id === "GEMINI");

  return (
    <div className="flex flex-col gap-6" data-testid="artwork-evaluations">
      <Card data-testid="alignment">
        <CardHeader>
          <CardTitle>Độ khớp AI ↔ nhà sáng lập</CardTitle>
          <CardDescription>
            Chỉ so đánh giá AI độc lập (thật, không MOCK) được tạo TRƯỚC đánh giá của nhà sáng lập trên cùng phiên bản. Điểm AI gốc không bị chỉnh. Mục tiêu tương lai: MAE ≤ 5,
            đồng thuận cặp ≥ 85% — không phải yêu cầu của giai đoạn này.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          {!alignment.enoughData ? (
            <Alert data-testid="alignment-insufficient">
              {NOT_ENOUGH_DATA} (cần ≥ {alignment.minSamples} cặp, hiện có {alignment.overall.n}; so sánh cặp: {alignment.pairwise.comparable})
            </Alert>
          ) : (
            <>
              <p>Tổng: {fmt(alignment.overall)}</p>
              {Object.entries(alignment.byProvider).map(([k, g]) => (
                <p key={k}>
                  {k}: {fmt(g)}
                </p>
              ))}
              {Object.entries(alignment.byProductLine).map(([k, g]) => (
                <p key={k}>
                  {k}: {fmt(g)}
                </p>
              ))}
              <p>
                Đồng thuận so sánh cặp: {alignment.pairwise.rate === null ? "—" : `${alignment.pairwise.rate}%`} ({alignment.pairwise.agreed}/{alignment.pairwise.comparable}; {alignment.pairwise.bothOrNeither} lựa chọn “cả hai / không cái nào”)
              </p>
              <p>Độ tự tin của AI: {Object.entries(alignment.confidence).map(([k, n]) => `${k} ${n}`).join(" · ")}</p>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Đánh giá artwork của nhà sáng lập</CardTitle>
          <CardDescription>Chọn đánh giá để AI đề xuất quy tắc mới. Quy tắc luôn ở trạng thái PROPOSED cho đến khi nhà sáng lập duyệt; không tự gộp quy tắc mâu thuẫn.</CardDescription>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có đánh giá artwork nào. Đánh giá ở Artwork Studio → bước 6.</p>
          ) : (
            <ActionForm action={proposeArtworkRulesAction} submitLabel="AI đề xuất quy tắc" testId="artwork-rules-form">
              <input type="hidden" name="requestKey" value={randomUUID()} />
              <ul className="flex flex-col gap-2 text-sm">
                {rows.map((r) => {
                  const plan = r.plan as unknown as { designCode: string; exactText: string };
                  const project = r.project as unknown as { id: string; name: string };
                  return (
                    <li key={r.id} className="flex gap-3 rounded border p-2">
                      <input type="checkbox" name="evaluationIds" value={r.id} aria-label={`Chọn ${plan.designCode}`} />
                      <div className="flex flex-col">
                        <span>
                          <Link className="underline" href={`/studio/${project.id}?buoc=6&qv=${r.versionId}`}>
                            {plan.designCode}
                          </Link>{" "}
                          · {project.name} · <strong>{r.aestheticScore}/{r.commercialScore}</strong> · {r.confidence} · {FOUNDER_DECISION_LABEL[r.decision as keyof typeof FOUNDER_DECISION_LABEL]}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {[r.firstImpression, r.commercialRationale, r.comments].filter(Boolean).join(" · ")}
                          {r.positiveSignals.length ? ` · ${r.positiveSignals.map((s) => POSITIVE_SIGNAL_LABEL[s] ?? s).join(", ")}` : ""}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <Select name="provider" defaultValue="MOCK" aria-label="Nhà cung cấp">
                <option value="MOCK">MOCK (thử, không phải AI thật)</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.ready}>
                    {p.label}
                    {!p.ready ? ` (${p.note})` : ""}
                  </option>
                ))}
              </Select>
              <label className="flex gap-2 text-xs">
                <input type="checkbox" name="confirmPaid" /> Tôi đồng ý chi phí (chỉ với OpenAI / Gemini).
              </label>
            </ActionForm>
          )}
        </CardContent>
      </Card>

      {props.length ? (
        <Card data-testid="artwork-rule-proposals">
          <CardHeader>
            <CardTitle>Quy tắc đề xuất từ đánh giá artwork</CardTitle>
            <CardDescription>
              Duyệt hoặc lưu trữ ở <Link className="underline" href="/bo-nho/quy-tac">Quy tắc chuyên gia</Link>.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {props.map((p) => {
              const d = (p.details ?? {}) as { styles?: string[]; scopeLimitations?: string; potentialConflicts?: string[]; possibleDuplicates?: { ruleCode: string; similarity: number }[]; positiveExamples?: string[]; negativeExamples?: string[] };
              return (
                <div key={p.id} className="rounded border p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="warning">PROPOSED</Badge>
                    <Link className="font-medium underline" href={`/bo-nho/quy-tac/${p.ruleCode}`}>
                      {p.ruleCode}
                    </Link>
                    {p.title} · tự tin {p.confidence}
                  </div>
                  <p className="text-xs text-muted-foreground">{p.reasoning}</p>
                  {p.supportingComments.length ? <p className="text-xs">Trích dẫn: “{p.supportingComments.join("” · “")}”</p> : null}
                  {d.scopeLimitations ? <p className="text-xs">Phạm vi: {d.scopeLimitations}</p> : null}
                  {d.potentialConflicts?.length ? <p className="text-xs text-warning">Có thể mâu thuẫn: {d.potentialConflicts.join("; ")}</p> : null}
                  {d.possibleDuplicates?.length ? <p className="text-xs text-warning">Có thể trùng: {d.possibleDuplicates.map((x) => `${x.ruleCode} (${Math.round(x.similarity * 100)}%)`).join(", ")} — không tự gộp.</p> : null}
                  {p.uncertainty ? <p className="text-xs text-muted-foreground">Chưa chắc chắn: {p.uncertainty}</p> : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
