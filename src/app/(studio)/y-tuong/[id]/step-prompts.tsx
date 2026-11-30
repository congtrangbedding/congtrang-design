import { Download } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { SimpleActionForm } from "@/components/creative/simple-action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PROMPT_TARGETS, PROMPT_TARGET_LABEL } from "@/modules/creative/constants";
import type { ProjectRow } from "@/modules/creative/context";
import type { getWorkspace } from "@/modules/creative/projects";
import { generatePromptsAction } from "../actions";

type Ws = Awaited<ReturnType<typeof getWorkspace>>;

export function StepPrompts({ project, ws }: { project: ProjectRow; ws: Ws }) {
  const brief = ws.briefs.find((b) => b.isCurrent);
  if (!brief || brief.status !== "APPROVED") {
    return <Alert>Prompt chỉ được tạo từ Master Design Brief đã duyệt (bước 4).</Alert>;
  }
  const plans = ws.plans.filter((p) => p.briefId === brief.id);
  const prompts = ws.prompts.filter((p) => p.briefId === brief.id);
  const all = plans
    .flatMap((plan) => PROMPT_TARGETS.map((t) => prompts.find((p) => p.artworkPlanId === plan.id && p.target === t)).filter(Boolean).map((p) => `## ${plan.designCode} · ${PROMPT_TARGET_LABEL[p!.target]}\n\n${p!.prompt}`))
    .join("\n\n---\n\n");

  return (
    <div className="flex flex-col gap-6">
      <Alert>Giai đoạn 02 chỉ tạo prompt. Không gọi API tạo ảnh và không hiển thị artwork giả.</Alert>
      {prompts.length === 0 ? (
        <SimpleActionForm action={generatePromptsAction.bind(null, project.id)} label="Tạo prompt cho từng artwork" testId="generate-prompts" />
      ) : (
        <div className="flex flex-wrap gap-2">
          <CopyButton text={all} label="Sao chép tất cả prompt của bộ sưu tập" size="default" />
          <a className={buttonVariants({ variant: "outline" })} href={`/y-tuong/${project.id}/xuat?dinhdang=md`}>
            <Download className="size-4" aria-hidden /> Markdown
          </a>
          <a className={buttonVariants({ variant: "outline" })} href={`/y-tuong/${project.id}/xuat?dinhdang=json`}>
            <Download className="size-4" aria-hidden /> JSON
          </a>
        </div>
      )}
      {prompts.length
        ? plans.map((plan) => (
            <Card key={plan.id} data-testid="artwork-prompts">
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{plan.designCode}</Badge>
                  <CardTitle className="text-xl">“{plan.exactText}”</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 lg:grid-cols-2">
                {PROMPT_TARGETS.map((t) => {
                  const p = prompts.find((x) => x.artworkPlanId === plan.id && x.target === t);
                  if (!p) return null;
                  return (
                    <div key={t} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{PROMPT_TARGET_LABEL[t]}</span>
                        <CopyButton text={p.prompt} />
                      </div>
                      <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">{p.prompt}</pre>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))
        : null}
    </div>
  );
}
