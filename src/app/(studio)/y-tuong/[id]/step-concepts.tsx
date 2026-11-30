import { ManualPanel } from "@/components/creative/manual-panel";
import { ProviderRunForm } from "@/components/creative/provider-run-form";
import { SimpleActionForm } from "@/components/creative/simple-action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { formatDateTime } from "@/lib/utils";
import type { AiSettings } from "@/modules/creative/ai-settings";
import type { ProjectRow } from "@/modules/creative/context";
import { manualConceptsPackage } from "@/modules/creative/engine";
import type { getWorkspace } from "@/modules/creative/projects";
import type { ConceptAi } from "@/modules/creative/schemas";
import { editConceptAction, importConceptsAction, rejectConceptsAction, runConceptsAction, selectConceptAction } from "../actions";
import { providerOptions } from "./provider-options";

type Ws = Awaited<ReturnType<typeof getWorkspace>>;
type StoredConcept = ConceptAi & {
  exactTexts: string[];
  critique: { weaknesses: string[]; similarityToReferences: string; improvement: string } | null;
  isRecommended: boolean;
  recommendationReason: string | null;
  warnings: string[];
  estimateLabel: string;
};

export const SOURCE_BADGE: Record<string, { label: string; variant: "warning" | "outline" | "success" | "gold" }> = {
  MOCK: { label: "Mock — không phải AI thật", variant: "warning" },
  MANUAL: { label: "Nhập thủ công", variant: "outline" },
  OPENAI: { label: "OpenAI", variant: "success" },
  GEMINI: { label: "Gemini", variant: "success" },
  FOUNDER_EDIT: { label: "Founder chỉnh sửa", variant: "gold" },
};

function ConceptCard({ row, projectId, locked }: { row: Tables<"CreativeConcept">; projectId: string; locked: boolean }) {
  const c = row.content as StoredConcept;
  const badge = SOURCE_BADGE[row.source] ?? SOURCE_BADGE.MANUAL!;
  return (
    <Card className={row.status === "SELECTED" ? "ring-2 ring-primary" : row.status === "REJECTED" ? "opacity-60" : ""} data-testid="concept-card">
      <CardHeader>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={badge.variant}>{badge.label}</Badge>
          {c.isRecommended ? <Badge variant="gold">AI đề xuất</Badge> : null}
          {row.status === "SELECTED" ? <Badge variant="success">Đã chọn</Badge> : null}
          {row.status === "REJECTED" ? <Badge variant="destructive">Đã từ chối</Badge> : null}
        </div>
        <CardTitle className="mt-2">{row.title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <div className="rounded-lg bg-muted px-3 py-2">
          {c.exactTexts.map((t, i) => (
            <p key={i} className="text-lg font-semibold" data-testid="concept-exact-text">
              {t}
            </p>
          ))}
        </div>
        <div className="flex gap-1" aria-label="Bảng màu">
          {c.colorPalette.map((p) => (
            <span key={p.hex + p.name} title={`${p.hex} ${p.name}: ${p.role}`} className="h-6 flex-1 rounded" style={{ backgroundColor: p.hex }} />
          ))}
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">{c.colorPalette.map((p) => `${p.hex} ${p.name}`).join(" · ")}</p>
        {[
          ["Câu chuyện", c.designStory],
          ["Khách hàng", c.targetCustomer],
          ["Lý do thương mại", c.commercialRationale],
          ["Chủ thể chính", c.mainSubject],
          ["Bố cục", c.layoutDescription],
          ["Typography", c.typographyDirection],
          ["Khác biệt", c.differentiationStrategy],
        ].map(([k, v]) => (
          <p key={k}>
            <span className="font-medium">{k}: </span>
            {v}
          </p>
        ))}
        <p>
          <span className="font-medium">Yếu tố phụ: </span>
          {c.supportingElements.join("; ")}
        </p>
        <div>
          <span className="font-medium">Rủi ro / điểm yếu: </span>
          {[...c.risks, ...(c.critique?.weaknesses ?? [])].join("; ")}
        </div>
        {c.critique ? <p className="text-xs text-muted-foreground">Phản biện: {c.critique.improvement}</p> : null}
        {c.relevantFounderKnowledge.length ? <p className="text-xs text-muted-foreground">Kinh nghiệm founder: {c.relevantFounderKnowledge.join(" · ")}</p> : null}
        <p className="rounded border border-dashed border-border px-2 py-1 text-xs">
          {c.estimateLabel}: thu hút thương mại {c.conceptEstimate.commercialAppeal}, ấn tượng đầu {c.conceptEstimate.firstImpression}. {c.conceptEstimate.rationale}
        </p>
        {c.recommendationReason ? <p className="text-xs">Lý do đề xuất: {c.recommendationReason}</p> : null}
        {row.decisionNote ? <p className="text-xs">Ghi chú quyết định: {row.decisionNote}</p> : null}
        {!locked && row.status !== "SELECTED" ? (
          <SimpleActionForm action={selectConceptAction.bind(null, projectId, row.id)} label="Chọn ý tưởng này" fields={[{ name: "reason", label: "Lý do chọn" }]} testId="select-concept" />
        ) : null}
        {!locked ? (
          <details>
            <summary className="cursor-pointer text-xs font-medium text-primary">Chỉnh sửa (tạo bản mới)</summary>
            <div className="mt-2">
              <SimpleActionForm
                action={editConceptAction.bind(null, projectId, row.id)}
                label="Lưu bản chỉnh sửa"
                variant="outline"
                fields={[
                  { name: "title", label: "Tiêu đề", defaultValue: row.title },
                  { name: "designStory", label: "Câu chuyện", multiline: true, defaultValue: c.designStory },
                  { name: "mainSubject", label: "Chủ thể chính", multiline: true, defaultValue: c.mainSubject },
                  { name: "layoutDescription", label: "Bố cục", multiline: true, defaultValue: c.layoutDescription },
                  { name: "typographyDirection", label: "Typography", multiline: true, defaultValue: c.typographyDirection },
                ]}
              />
            </div>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}

export async function StepConcepts({ client, project, ws, settings, requestKey }: { client: HomiesClient; project: ProjectRow; ws: Ws; settings: AiSettings; requestKey: string }) {
  const locked = project.status === "BRIEF_APPROVED" || project.status === "PROMPTS_READY";
  const [options, pkg] = await Promise.all([providerOptions(client, settings, project.id), manualConceptsPackage(client, project.id)]);
  const active = ws.concepts.filter((c) => c.status !== "REJECTED");
  const rejected = ws.concepts.filter((c) => c.status === "REJECTED");
  const failed = ws.runs.filter((r) => r.kind === "CONCEPTS" && r.status === "FAILED");
  const warnings = Array.from(new Set(active.flatMap((c) => (c.content as StoredConcept).warnings ?? [])));

  return (
    <div className="flex flex-col gap-6">
      {!locked ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Tạo 3 ý tưởng</CardTitle>
              <CardDescription>Dùng ngữ cảnh ở bước 2. Không có đánh giá chất lượng ảnh vì chưa có ảnh.</CardDescription>
            </CardHeader>
            <CardContent>
              <ProviderRunForm action={runConceptsAction.bind(null, project.id)} options={options} requestKey={requestKey} submitLabel={ws.concepts.length ? "Tạo ý tưởng mới" : "Tạo 3 ý tưởng"} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Thủ công (ChatGPT / Gemini)</CardTitle>
            </CardHeader>
            <CardContent>
              <ManualPanel pkg={pkg} importAction={importConceptsAction.bind(null, project.id)} requestKey={requestKey} />
            </CardContent>
          </Card>
        </div>
      ) : (
        <Alert>Brief đã được duyệt: ý tưởng được khóa.</Alert>
      )}

      {warnings.length ? (
        <Alert variant="warning">
          {warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </Alert>
      ) : null}

      {active.length ? (
        <section aria-labelledby="concepts">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <h2 id="concepts" className="text-lg font-semibold">
              So sánh ý tưởng
            </h2>
            {!locked && active.some((c) => c.status === "CANDIDATE") ? (
              <div className="w-full max-w-md">
                <SimpleActionForm
                  action={rejectConceptsAction.bind(null, project.id)}
                  label="Từ chối tất cả ý tưởng chưa chọn"
                  variant="outline"
                  fields={[{ name: "reason", label: "Lý do từ chối" }]}
                  confirmText="Từ chối tất cả ý tưởng chưa được chọn?"
                />
              </div>
            ) : null}
          </div>
          <div className="grid gap-4 lg:grid-cols-3" data-testid="concept-grid">
            {active.map((c) => (
              <ConceptCard key={c.id} row={c} projectId={project.id} locked={locked} />
            ))}
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Chưa có ý tưởng nào.</p>
      )}

      {rejected.length || failed.length ? (
        <details className="rounded-[var(--radius-card)] border border-border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Lịch sử ({rejected.length} ý tưởng bị từ chối, {failed.length} lần tạo lỗi)</summary>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {failed.map((r) => (
              <li key={r.id} className="text-destructive">
                {formatDateTime(r.createdAt)} · {r.provider} · lỗi: {r.errorMessage}
              </li>
            ))}
            {rejected.map((c) => (
              <li key={c.id}>
                {c.title} — {c.decisionNote}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
