import { AlertTriangle, Check, Circle, Inbox, Loader2 } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/**
 * HOMIES loading system (V1.1). Lean Premium tokens only, no extra library. Skeletons mirror the final layout to avoid
 * layout shift; animations are disabled under prefers-reduced-motion. Nothing here shows an invented percentage:
 * progress is either indeterminate or computed from actual counts.
 */

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div aria-hidden className={cn("rounded-[var(--radius-control)] bg-muted motion-safe:animate-pulse", className)} {...props} />;
}

export function InlineLoader({ label = "Đang tải…", className }: { label?: string; className?: string }) {
  return (
    <span role="status" aria-live="polite" className={cn("inline-flex items-center gap-2 text-sm text-muted-foreground", className)}>
      <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
      {label}
    </span>
  );
}

/** Button with a pending state: disabled while pending (no duplicate submission), aria-busy, Vietnamese pending label. */
export function LoadingButton({ pending, pendingLabel = "Đang xử lý…", children, disabled, ...props }: ComponentProps<typeof Button> & { pending: boolean; pendingLabel?: string }) {
  return (
    <Button {...props} disabled={disabled || pending} aria-busy={pending || undefined} aria-disabled={disabled || pending || undefined}>
      {pending ? (
        <>
          <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

export function ImageSkeleton({ className, aspect = "aspect-[3/2]" }: { className?: string; aspect?: string }) {
  return <Skeleton className={cn("w-full rounded-lg", aspect, className)} />;
}

export function CardSkeleton({ withImage = true }: { withImage?: boolean }) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-card" aria-hidden>
      {withImage ? (
        <div className="p-3">
          <ImageSkeleton />
        </div>
      ) : null}
      <div className="flex flex-col gap-2 p-5 pt-1">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} className="h-6" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Route-level skeleton: title + toolbar + content (grid of cards, table or form). */
export function PageSkeleton({ variant = "cards", label = "Đang tải trang…" }: { variant?: "cards" | "table" | "form" | "detail"; label?: string }) {
  return (
    <div aria-busy="true" data-testid="page-skeleton">
      <span className="sr-only" role="status" aria-live="polite">
        {label}
      </span>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex gap-3">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-10 w-44" />
        </div>
        <Skeleton className="h-10 w-40" />
      </div>
      {variant === "cards" ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : variant === "table" ? (
        <div className="rounded-[var(--radius-card)] border border-border bg-card p-5">
          <TableSkeleton />
        </div>
      ) : variant === "detail" ? (
        <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
          <ImageSkeleton aspect="aspect-[4/3]" />
          <div className="flex flex-col gap-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ) : (
        <div className="flex max-w-3xl flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-card p-6">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-border bg-card p-10 text-center" data-testid="empty-state">
      <span className="text-muted-foreground">{icon ?? <Inbox className="size-6" aria-hidden />}</span>
      <p className="font-medium">{title}</p>
      {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ title = "Không tải được nội dung", description, onRetry, retryLabel = "Thử lại", action }: { title?: string; description?: ReactNode; onRetry?: () => void; retryLabel?: string; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-destructive/30 bg-destructive-soft p-8 text-center" data-testid="error-state">
      <AlertTriangle className="size-6 text-destructive" aria-hidden />
      <p className="font-medium">{title}</p>
      {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
      <div className="flex flex-wrap justify-center gap-2">
        {onRetry ? (
          <Button type="button" variant="outline" onClick={onRetry}>
            {retryLabel}
          </Button>
        ) : null}
        {action}
      </div>
    </div>
  );
}

export type StageState = "PENDING" | "ACTIVE" | "DONE" | "ERROR" | "SKIPPED";

/**
 * Actual processing stages. The active stage is indeterminate (no fake percentage). A stage is DONE only when the
 * code has really finished it (e.g. "Kiểm tra JSON" only after validation succeeded).
 */
export function ProcessingStatus({ stages, title = "Tiến trình xử lý" }: { stages: { label: string; state: StageState; detail?: string }[]; title?: string }) {
  const active = stages.find((s) => s.state === "ACTIVE");
  return (
    <div className="rounded-[var(--radius-control)] border border-border bg-card p-3 text-xs" aria-live="polite" aria-busy={Boolean(active)} data-testid="processing-status">
      <p className="mb-2 font-medium">{title}</p>
      <ol className="flex flex-col gap-1.5">
        {stages.map((s, i) => (
          <li key={i} className={cn("flex items-center gap-2", s.state === "PENDING" && "text-muted-foreground", s.state === "ERROR" && "text-destructive")} data-state={s.state}>
            {s.state === "DONE" ? (
              <Check className="size-3.5 text-success" aria-hidden />
            ) : s.state === "ACTIVE" ? (
              <Loader2 className="size-3.5 text-primary motion-safe:animate-spin" aria-hidden />
            ) : s.state === "ERROR" ? (
              <AlertTriangle className="size-3.5" aria-hidden />
            ) : (
              <Circle className="size-3.5" aria-hidden />
            )}
            <span>
              {i + 1}. {s.label}
              {s.state === "SKIPPED" ? " (bỏ qua)" : ""}
            </span>
            {s.detail ? <span className="text-muted-foreground">· {s.detail}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Batch progress from ACTUAL item counts (never a timer). */
export function BatchProgress({ total, completed, failed, cancelled = 0, needsReview = 0, current, costLabel }: { total: number; completed: number; failed: number; cancelled?: number; needsReview?: number; current?: string | null; costLabel?: string | null }) {
  const done = completed + failed + cancelled;
  const remaining = Math.max(0, total - done);
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex flex-col gap-2 text-xs" data-testid="batch-progress" aria-live="polite">
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Tiến độ lô"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${done}/${total} ảnh đã xử lý`}
      >
        <div className="h-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <span>Tổng: {total}</span>
        <span data-testid="batch-completed">Hoàn tất: {completed}</span>
        {needsReview ? <span>Cần xem lại: {needsReview}</span> : null}
        <span data-testid="batch-failed">Lỗi: {failed}</span>
        {cancelled ? <span>Đã huỷ: {cancelled}</span> : null}
        <span data-testid="batch-remaining">Còn lại: {remaining}</span>
        {current ? <span>Đang xử lý: {current}</span> : null}
        {costLabel ? <span>{costLabel}</span> : null}
      </div>
    </div>
  );
}
