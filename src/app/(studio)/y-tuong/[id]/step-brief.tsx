import { BriefEditForm } from "@/components/creative/brief-edit-form";
import { ManualPanel } from "@/components/creative/manual-panel";
import { ProviderRunForm } from "@/components/creative/provider-run-form";
import { SimpleActionForm } from "@/components/creative/simple-action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HomiesClient } from "@/lib/supabase/types";
import { formatDateTime } from "@/lib/utils";
import type { AiSettings } from "@/modules/creative/ai-settings";
import type { ProjectRow } from "@/modules/creative/context";
import { manualBriefPackage } from "@/modules/creative/engine";
import type { getWorkspace } from "@/modules/creative/projects";
import type { StoredBrief } from "@/modules/creative/validate";
import { approveBriefAction, editBriefAction, importBriefAction, runBriefAction } from "../actions";
import { providerOptions } from "./provider-options";
import { SOURCE_BADGE } from "./step-concepts";

type Ws = Awaited<ReturnType<typeof getWorkspace>>;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <div className="text-sm">{children}</div>
    </div>
  );
}

export async function StepBrief({ client, project, ws, settings, requestKey }: { client: HomiesClient; project: ProjectRow; ws: Ws; settings: AiSettings; requestKey: string }) {
  const current = ws.briefs.find((b) => b.isCurrent);
  const locked = project.status === "BRIEF_APPROVED" || project.status === "PROMPTS_READY";
  if (!project.selectedConceptId) {
    return <Alert>Hãy chọn một ý tưởng ở bước 3 trước khi tạo Master Design Brief.</Alert>;
  }
  const selected = ws.concepts.find((c) => c.id === project.selectedConceptId);
  const [options, pkg] = await Promise.all([providerOptions(client, settings, project.id), current ? null : manualBriefPackage(client, project.id)]);
  const b = current?.content as StoredBrief | undefined;
  const plans = current ? ws.plans.filter((p) => p.briefId === current.id) : [];
  const failed = ws.runs.filter((r) => r.kind === "BRIEF" && r.status === "FAILED");

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm">
        Ý tưởng đã chọn: <strong>{selected?.title}</strong> {project.selectionReason ? <span className="text-muted-foreground">— {project.selectionReason}</span> : null}
      </p>

      {!current && !locked ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Tạo Master Design Brief</CardTitle>
            </CardHeader>
            <CardContent>
              <ProviderRunForm action={runBriefAction.bind(null, project.id)} options={options} requestKey={requestKey} submitLabel="Tạo brief" />
            </CardContent>
          </Card>
          {pkg ? (
            <Card>
              <CardHeader>
                <CardTitle>Thủ công (ChatGPT / Gemini)</CardTitle>
              </CardHeader>
              <CardContent>
                <ManualPanel pkg={pkg} importAction={importBriefAction.bind(null, project.id)} requestKey={requestKey} />
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {failed.length ? (
        <Alert variant="destructive">
          {failed.slice(0, 3).map((r) => (
            <p key={r.id}>
              {formatDateTime(r.createdAt)} · {r.provider}: {r.errorMessage}
            </p>
          ))}
        </Alert>
      ) : null}

      {current && b ? (
        <div className="grid gap-6 xl:grid-cols-[3fr_1fr]">
          <Card data-testid="brief">
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Phiên bản {current.version}</Badge>
                <Badge variant={(SOURCE_BADGE[current.source] ?? SOURCE_BADGE.MANUAL!).variant}>{(SOURCE_BADGE[current.source] ?? SOURCE_BADGE.MANUAL!).label}</Badge>
                <Badge variant={current.status === "APPROVED" ? "success" : "warning"} data-testid="brief-status">
                  {current.status === "APPROVED" ? "Đã duyệt" : "Bản nháp — chờ duyệt"}
                </Badge>
              </div>
              <CardTitle className="mt-2">Master Design Brief · {b.conceptTitle}</CardTitle>
              <CardDescription>
                {b.projectCode} · {b.productLine} · {b.collection ?? "—"} · {b.dimensions.widthCm} × {b.dimensions.heightCm} cm · tỉ lệ {b.dimensions.aspectRatio} · artwork phẳng, không mockup
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <Section title="Câu chuyện thiết kế">{b.designStory}</Section>
              <Section title="Khách hàng mục tiêu">{b.targetCustomer}</Section>
              <Section title="Mục tiêu thương mại">{b.commercialObjective}</Section>
              <Section title="Bảng màu">
                <div className="flex flex-wrap gap-2">
                  {b.colorPalette.map((c) => (
                    <span key={c.hex + c.name} className="inline-flex items-center gap-1.5 rounded border border-border px-2 py-1 text-xs">
                      <span className="size-4 rounded" style={{ backgroundColor: c.hex }} /> {c.hex} {c.name} — {c.role}
                    </span>
                  ))}
                </div>
              </Section>
              <Section title="Bố cục">
                {b.composition.layout} · Điểm nhấn: {b.composition.focalPoint} · Khoảng trống: {b.composition.negativeSpace} · Lề an toàn: {b.composition.safeMarginCm} cm
              </Section>
              <Section title="Chủ thể chính">{b.mainSubject}</Section>
              <Section title="Yếu tố phụ">{b.supportingElements.join("; ")}</Section>
              <Section title="Typography">
                {b.typography.style} · {b.typography.placement} · {b.typography.hierarchy}
              </Section>
              <Section title="Chữ ký thương hiệu">
                “HOMIES” — {b.brandSignature.placement} · {b.brandSignature.sizeNote}
              </Section>
              {b.collectionIdentity ? (
                <Section title="Nhận diện bộ sưu tập">
                  {b.collectionIdentity.sharedVisualLanguage} · Màu: {b.collectionIdentity.sharedPalette} · Nhân vật: {b.collectionIdentity.characterConsistency} · Chữ:{" "}
                  {b.collectionIdentity.typographyConsistency} · Trang trí: {b.collectionIdentity.decorativeConsistency}
                </Section>
              ) : null}
              <Section title={`Kế hoạch artwork (${plans.length}/${project.artworkCount})`}>
                <ul className="flex flex-col gap-2" data-testid="artwork-plans">
                  {plans.map((p) => {
                    const plan = p.plan as { title: string; layout: string; uniqueMessage: string; individualVariation: string };
                    return (
                      <li key={p.id} className="rounded border border-border p-2">
                        <Badge variant="outline">{p.designCode}</Badge> <strong className="text-base">“{p.exactText}”</strong>
                        <p className="text-xs">
                          {plan.title} · {plan.layout} · {plan.uniqueMessage}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </Section>
              <Section title="Yêu cầu loại trừ">{b.negativeRequirements.join("; ")}</Section>
              <Section title="Quy tắc founder đã áp dụng">{b.founderRulesApplied.join(", ") || "—"}</Section>
              <Section title="Tham chiếu">{(b.referenceLabels ?? []).map((r) => `${r.title}${r.goldenCode ? ` (${r.goldenCode})` : ""}${r.imageAvailable ? "" : " — chưa có ảnh"}`).join("; ") || b.referenceIds.join(", ") || "—"}</Section>
              <Section title="Checklist chất lượng">
                <ul className="list-disc pl-5">
                  {b.qualityChecklist.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ul>
              </Section>
              {current.status === "DRAFT" ? (
                <SimpleActionForm
                  action={approveBriefAction.bind(null, project.id, current.id)}
                  label="Duyệt brief này"
                  confirmText="Duyệt phiên bản brief này? Brief đã duyệt sẽ là căn cứ cho tạo ảnh ở Giai đoạn 03."
                  testId="approve-brief"
                />
              ) : null}
            </CardContent>
          </Card>
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Lịch sử phiên bản</CardTitle>
              </CardHeader>
              <CardContent>
                <ol className="flex flex-col gap-2 text-sm" data-testid="brief-versions">
                  {ws.briefs.map((v) => (
                    <li key={v.id} className="border-l-2 border-border pl-3">
                      v{v.version} · {v.status === "APPROVED" ? "Đã duyệt" : "Nháp"} {v.isCurrent ? "· hiện tại" : ""}
                      <span className="block text-xs text-muted-foreground">
                        {formatDateTime(v.createdAt)} · {v.changeNote}
                      </span>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
            {!locked || current.status === "APPROVED" ? (
              <details className="rounded-[var(--radius-card)] border border-border bg-card p-4">
                <summary className="cursor-pointer text-sm font-semibold">Chỉnh sửa (tạo phiên bản mới)</summary>
                <div className="mt-3">
                  {current.status === "APPROVED" ? <Alert className="mb-3">Sửa brief đã duyệt sẽ tạo bản nháp mới cần duyệt lại.</Alert> : null}
                  <BriefEditForm
                    action={editBriefAction.bind(null, project.id)}
                    values={{
                      designStory: b.designStory,
                      commercialObjective: b.commercialObjective,
                      mainSubject: b.mainSubject,
                      compositionLayout: b.composition.layout,
                      typographyStyle: b.typography.style,
                      colorPalette: b.colorPalette.map((c) => `${c.hex} | ${c.name} | ${c.role}`).join("\n"),
                      negativeRequirements: b.negativeRequirements.join("\n"),
                      qualityChecklist: b.qualityChecklist.join("\n"),
                      artworks: plans.map((p) => {
                        const plan = p.plan as { layout: string; uniqueMessage: string };
                        return { position: p.position, exactText: p.exactText, layout: plan.layout, uniqueMessage: plan.uniqueMessage };
                      }),
                    }}
                  />
                </div>
              </details>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
