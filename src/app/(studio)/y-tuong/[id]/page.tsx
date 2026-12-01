import { randomUUID } from "node:crypto";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { requireMember } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { PRODUCT_TYPE_LABEL, PROJECT_STATUS_LABEL, WORKFLOW_STEPS } from "@/modules/creative/constants";
import { getProject, getWorkspace } from "@/modules/creative/projects";
import { StepBrief } from "./step-brief";
import { StepConcepts } from "./step-concepts";
import { StepContext } from "./step-context";
import { StepPrompts } from "./step-prompts";
import { StepRequest } from "./step-request";

export const dynamic = "force-dynamic";
// Server actions on this page may wait for one AI provider call (≤ 240 s, see PROVIDER_TIMEOUT_CAP_SECONDS).
// Vercel Hobby with Fluid Compute allows up to 300 s; the literal is required by Next.js segment config.
export const maxDuration = 300;

export default async function ProjectWorkspacePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ buoc?: string }> }) {
  const [{ id }, { buoc }] = await Promise.all([params, searchParams]);
  const { supabase } = await requireMember();
  const project = await getProject(supabase, id);
  if (!project) notFound();
  const [ws, settings] = await Promise.all([getWorkspace(supabase, id), getAiSettings(supabase)]);
  const step = Math.min(5, Math.max(1, Number(buoc) || 1));
  // A fresh key per render: a double-click re-sends the same key and is rejected server-side.
  const requestKey = randomUUID();
  const usageVnd = ws.usage.reduce((sum, u) => sum + (u.status === "SUCCEEDED" || u.status === "PENDING" ? (u.actualCostVnd ?? u.estimatedCostVnd) : 0), 0);

  return (
    <>
      <Link href="/y-tuong" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Dự án thiết kế
      </Link>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight" data-testid="project-title">
          {project.name}
        </h1>
        <Badge variant="outline">{project.code}</Badge>
        <Badge>{project.productLine.nameVi}</Badge>
        <Badge variant="outline">{PRODUCT_TYPE_LABEL[project.productType]}</Badge>
        <Badge variant={project.status === "BRIEF_APPROVED" || project.status === "PROMPTS_READY" ? "success" : "warning"} data-testid="project-status">
          {PROJECT_STATUS_LABEL[project.status]}
        </Badge>
      </div>
      <p className="mb-6 text-xs text-muted-foreground">
        Chi phí AI của dự án: {usageVnd.toLocaleString("vi-VN")} VND · {ws.usage.length} lượt gọi ({ws.usage.filter((u) => u.status === "FAILED").length} lỗi,{" "}
        {ws.usage.filter((u) => u.status === "BLOCKED").length} bị chặn)
      </p>

      <nav aria-label="Các bước" className="mb-8 grid gap-2 sm:grid-cols-5">
        {WORKFLOW_STEPS.map((s) => (
          <Link
            key={s.step}
            href={`/y-tuong/${id}?buoc=${s.step}`}
            aria-current={s.step === step ? "step" : undefined}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm transition-colors",
              s.step === step ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted",
            )}
          >
            <span className="block text-xs opacity-75">Bước {s.step}</span>
            <span className="font-medium">{s.label}</span>
          </Link>
        ))}
      </nav>

      {step === 1 ? <StepRequest project={project} /> : null}
      {step === 2 ? <StepContext client={supabase} project={project} /> : null}
      {step === 3 ? <StepConcepts client={supabase} project={project} ws={ws} settings={settings} requestKey={requestKey} /> : null}
      {step === 4 ? <StepBrief client={supabase} project={project} ws={ws} settings={settings} requestKey={requestKey} /> : null}
      {step === 5 ? <StepPrompts project={project} ws={ws} /> : null}
    </>
  );
}
