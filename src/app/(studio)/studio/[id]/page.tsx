import { randomUUID } from "node:crypto";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { requireMember } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { STUDIO_STEPS } from "@/modules/artwork/constants";
import { loadApprovedContext, monthlyBudget } from "@/modules/artwork/engine";
import { getImageSettings, getStudioLimits } from "@/modules/artwork/image-settings";
import { getStorageUsage, phase03Available } from "@/modules/artwork/storage";
import { getStudioWorkspace, signedVersionUrls } from "@/modules/artwork/versions";
import { DomainError } from "@/modules/knowledge/errors";
import { StepCompare, type QualitySummary } from "./step-compare";
import { getQualityWorkspace, phase04Available } from "@/modules/quality/review";
import { StepConfirm } from "./step-confirm";
import { StepMode } from "./step-mode";
import { StepQuality } from "./step-quality";
import { StepRun } from "./step-run";

export const dynamic = "force-dynamic";
// Server actions on this page may wait for one AI provider call (≤ 240 s, see PROVIDER_TIMEOUT_CAP_SECONDS).
// Vercel Hobby with Fluid Compute allows up to 300 s; the literal is required by Next.js segment config.
export const maxDuration = 300;
export const metadata = { title: "Artwork Studio" };

type Search = { buoc?: string; tp?: string; job?: string; chay?: string; c?: string; an?: string; ss?: string; loc?: string; mode?: string; openai?: string; gemini?: string; provider?: string; count?: string; vs?: string; qv?: string; doclap?: string; hienai?: string; cap?: string; golden?: string; thucong?: string };

export default async function StudioProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireMember();
  if (!(await phase03Available(supabase))) {
    return <Alert variant="warning">Artwork Studio cần migration Giai đoạn 03, nhưng Supabase đang kết nối chưa có. Xem docs/SUPABASE_DEPLOYMENT.md §2a (áp dụng sau khi tắt đăng ký công khai và sao lưu).</Alert>;
  }
  let ctx;
  try {
    ctx = await loadApprovedContext(supabase, id);
  } catch (e) {
    if (e instanceof DomainError) {
      return (
        <>
          <Link href="/studio" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden /> Artwork Studio
          </Link>
          <Alert variant="warning">{e.message}</Alert>
        </>
      );
    }
    notFound();
  }
  const [ws, settings, limits, budget] = await Promise.all([getStudioWorkspace(supabase, id), getImageSettings(supabase), getStudioLimits(supabase), monthlyBudget(supabase)]);
  const storage = await getStorageUsage(supabase, limits.warningPercents);
  const plan = ctx.plans.find((p) => p.id === sp.tp) ?? ctx.plans[0]!;
  const step = Math.min(6, Math.max(2, Number(sp.buoc) || 2));
  const requestKey = randomUUID();
  const planVersions = ws.versions.filter((v) => v.artworkPlanId === plan.id);
  const otherVersions = ws.versions.filter((v) => v.artworkPlanId !== plan.id);
  const urls = await signedVersionUrls(supabase, [...planVersions, ...otherVersions].map((v) => v.previewKey));

  let quality: QualitySummary = {};
  if (step === 5 && (await phase04Available(supabase))) {
    const q = await getQualityWorkspace(supabase, id);
    quality = Object.fromEntries(
      planVersions.map((v) => {
        const ai = q.ai.find((e) => e.versionId === v.id && e.status === "COMPLETED");
        const f = q.founder.find((x) => x.versionId === v.id);
        return [v.id, { qc: q.reports.find((r) => r.versionId === v.id)?.status ?? null, ai: ai ? { a: ai.aestheticScore!, c: ai.commercialScore!, conf: ai.confidence, provider: ai.provider } : null, founder: f ? { a: f.aestheticScore, c: f.commercialScore } : null, approved: q.approvals.some((x) => x.versionId === v.id && x.status === "ACTIVE") }];
      }),
    );
  }
  const covered = new Set(ws.candidates.filter((c) => !["REJECTED", "ARCHIVED"].includes(c.status)).map((c) => c.artworkPlanId));
  const inReview = new Set(ws.candidates.filter((c) => c.status === "SELECTED_FOR_REVIEW").map((c) => c.artworkPlanId));
  const imageCost = ws.usage
    .filter((u) => u.operation.startsWith("IMAGE") && (u.status === "PENDING" || u.status === "SUCCEEDED" || (u.status === "FAILED" && u.chargeAssumed)))
    .reduce((s, u) => s + (u.actualCostVnd ?? u.estimatedCostVnd), 0);
  const href = (q: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ tp: plan.id, buoc: step, ...q })) if (v !== undefined && v !== "") params.set(k, String(v));
    return `/studio/${id}?${params.toString()}`;
  };

  return (
    <>
      <Link href="/studio" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Artwork Studio
      </Link>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight" data-testid="studio-title">
          {ctx.project.name}
        </h1>
        <Badge variant="outline">{ctx.project.code}</Badge>
        <Badge>{ctx.project.productLine.nameVi}</Badge>
        <Badge variant="success">Brief v{ctx.brief.version} đã duyệt</Badge>
      </div>
      <div className="mb-6 grid gap-2 rounded-lg border bg-card p-3 text-xs sm:grid-cols-2 lg:grid-cols-5" data-testid="studio-status">
        <span>
          Artwork cần: <strong>{ctx.plans.length}</strong>
        </span>
        <span>
          Đã có phương án: <strong data-testid="covered-count">{covered.size}/{ctx.plans.length}</strong>
        </span>
        <span>
          Chờ kiểm duyệt: <strong>{inReview.size}/{ctx.plans.length}</strong>
        </span>
        <span>
          Chi phí ảnh dự án: <strong>{imageCost.toLocaleString("vi-VN")} VND</strong>
        </span>
        <span>
          Ngân sách tháng còn: <strong>{budget.remainingVnd.toLocaleString("vi-VN")} / {budget.budgetVnd.toLocaleString("vi-VN")} VND</strong>
        </span>
      </div>
      {ctx.plans.length > 1 ? (
        <nav aria-label="Artwork trong bộ" className="mb-4 flex flex-wrap gap-2" data-testid="plan-tabs">
          {ctx.plans.map((p) => (
            <Link
              key={p.id}
              href={`/studio/${id}?tp=${p.id}&buoc=${step}`}
              aria-current={p.id === plan.id ? "page" : undefined}
              className={cn("rounded-lg border px-3 py-2 text-xs", p.id === plan.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}
            >
              <span className="block font-semibold">{p.designCode}</span>
              <span className="block">{p.exactText}</span>
              <span className="block opacity-80">{inReview.has(p.id) ? "Chờ kiểm duyệt" : covered.has(p.id) ? "Có phương án" : "Chưa có phương án"}</span>
            </Link>
          ))}
        </nav>
      ) : null}
      {ctx.plans.some((p) => !covered.has(p.id)) ? (
        <Alert variant="warning" className="mb-4" data-testid="missing-artworks">
          Chưa có phương án cho: {ctx.plans.filter((p) => !covered.has(p.id)).map((p) => p.designCode).join(", ")}
        </Alert>
      ) : null}

      <nav aria-label="Các bước" className="mb-6 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {STUDIO_STEPS.map((s) => (
          <Link
            key={s.step}
            href={s.step === 1 ? "/studio" : `/studio/${id}?tp=${plan.id}&buoc=${s.step}`}
            aria-current={s.step === step ? "step" : undefined}
            className={cn("rounded-lg border px-3 py-2 text-sm transition-colors", s.step === step ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}
          >
            <span className="block text-xs opacity-75">Bước {s.step}</span>
            <span className="font-medium">{s.label}</span>
          </Link>
        ))}
      </nav>

      {step === 2 ? <StepConfirm client={supabase} ctx={ctx} plan={plan} ws={ws} urls={urls} /> : null}
      {step === 3 ? <StepMode client={supabase} ctx={ctx} plan={plan} ws={ws} settings={settings} search={sp} requestKey={requestKey} storage={storage} /> : null}
      {step === 4 ? <StepRun ctx={ctx} plan={plan} ws={ws} search={sp} requestKey={requestKey} href={href} /> : null}
      {step === 6 && !(await phase04Available(supabase)) ? <Alert variant="warning">Kiểm duyệt cần migration Giai đoạn 04, nhưng Supabase đang kết nối chưa có. Xem docs/SUPABASE_DEPLOYMENT.md.</Alert> : null}
      {step === 6 && (await phase04Available(supabase)) ? <StepQuality client={supabase} ctx={ctx} plan={plan} ws={ws} urls={urls} search={sp} requestKey={requestKey} href={href} /> : null}
      {step === 5 ? <StepCompare ctx={ctx} plan={plan} ws={ws} urls={urls} search={sp} requestKey={requestKey} settings={settings} href={href} quality={quality} /> : null}
    </>
  );
}
