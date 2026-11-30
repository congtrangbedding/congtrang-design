import { ContextForm, type ContextRefItem } from "@/components/creative/context-form";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { previewStorage } from "@/lib/storage/supabase";
import type { HomiesClient } from "@/lib/supabase/types";
import { buildContext, resolveSelection, type ProjectRow } from "@/modules/creative/context";
import type { CandidateReference } from "@/modules/creative/retrieval";
import { saveContextAction } from "../actions";

function founderInfo(r: CandidateReference) {
  const f = [...r.evaluations].filter((e) => e.evaluatorType === "FOUNDER").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return {
    founderComment: f?.comment ?? null,
    founderScores: f ? `${f.aestheticScore ?? "—"} thẩm mỹ / ${f.commercialScore ?? "—"} thương mại · ${f.confidence ?? ""}` : null,
  };
}

export async function StepContext({ client, project }: { client: HomiesClient; project: ProjectRow }) {
  const { references, rules, curated, suggestion } = await resolveSelection(client, project);
  const { payload } = await buildContext(client, project, { withImages: false, forPreview: true });
  const suggestedIds = new Set([...suggestion.golden, ...suggestion.positive, ...suggestion.negative].map((r) => r.id));
  const shown = new Map<string, CandidateReference & { reasons: string[] }>();
  for (const r of [...suggestion.golden, ...suggestion.positive, ...suggestion.negative]) shown.set(r.id, r);
  for (const r of references) shown.set(r.id, r);
  const selectedIds = new Set(references.map((r) => r.id));
  const lineName = (code: string) => code;

  const keys = [...shown.values()].map((r) => r.previewKey).filter((k): k is string => Boolean(k));
  const thumbs = keys.length ? await previewStorage(client).signedUrls(keys.map((k) => k.replace("-preview.webp", "-thumb.webp")), 1800) : {};

  const refItems: ContextRefItem[] = [...shown.values()].map((r) => ({
    id: r.id,
    title: r.title,
    classification: r.classification,
    goldenCode: r.goldenCode,
    productLineName: lineName(r.productLineCode),
    thumbUrl: r.previewKey ? (thumbs[r.previewKey.replace("-preview.webp", "-thumb.webp")] ?? null) : null,
    imageAvailable: r.imageStatus === "UPLOADED",
    reasons: r.reasons,
    selected: selectedIds.has(r.id),
    suggested: suggestedIds.has(r.id),
    ...founderInfo(r),
  }));
  const others = suggestion.candidates
    .filter((c) => !shown.has(c.id))
    .map((c) => ({ id: c.id, title: c.title, classification: c.classification, productLineName: c.productLineCode }));
  const ruleIds = new Set(rules.map((r) => r.id));
  const ruleItems = suggestion.allRules
    .filter((r) => r.status === "CONFIRMED")
    .map((r) => ({
      id: r.id,
      ruleCode: r.ruleCode,
      statement: r.statement,
      reasons: suggestion.rules.find((x) => x.id === r.id)?.reasons ?? ["Không thuộc gợi ý tự động"],
      selected: ruleIds.has(r.id),
    }));
  const locked = project.status === "BRIEF_APPROVED" || project.status === "PROMPTS_READY";
  const pl = payload.productLine;

  return (
    <div className="grid gap-6 xl:grid-cols-[3fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Kinh nghiệm và ảnh tham chiếu</CardTitle>
          <CardDescription>
            {curated ? "Đang dùng lựa chọn của bạn." : "Đang dùng gợi ý tự động."} Bỏ chọn tham chiếu không liên quan hoặc thêm tham chiếu khác trước
            khi tạo ý tưởng. Ngữ cảnh cuối cùng được ghi lại cho mỗi lần tạo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ContextForm action={saveContextAction.bind(null, project.id)} refs={refItems} others={others} rules={ruleItems} disabled={locked} />
        </CardContent>
      </Card>
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Dòng {pl.nameVi}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {[
              ["Phong cách", pl.styleCharacteristics],
              ["Khách hàng", pl.targetCustomer],
              ["Định vị", pl.commercialPositioning],
              ["Hạn chế", pl.designRestrictions],
            ].map(([k, v]) => (
              <p key={k}>
                <span className="text-muted-foreground">{k}: </span>
                {v ?? <span className="text-muted-foreground">chưa nhập (Cài đặt → Hồ sơ dòng sản phẩm)</span>}
              </p>
            ))}
            {payload.rubric ? (
              <p className="text-xs text-muted-foreground">
                Rubric {payload.rubric.version} ({payload.rubric.status}) chỉ áp dụng cho dòng này.
              </p>
            ) : null}
            {suggestion.excludedProposedRules ? (
              <p className="text-xs text-muted-foreground">{suggestion.excludedProposedRules} quy tắc “Đề xuất” chưa được xác nhận nên không được dùng.</p>
            ) : null}
          </CardContent>
        </Card>
        {payload.limitations.length ? (
          <Alert variant="warning" data-testid="context-limitations">
            <ul className="list-disc space-y-1 pl-4">
              {payload.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
      </div>
    </div>
  );
}
