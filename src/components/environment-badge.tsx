import { cn } from "@/lib/utils";
import type { SupabaseTarget } from "@/lib/supabase/env";

/** Shows which Supabase environment the app is connected to. Never shows URLs or keys. */
export function EnvironmentBadge({ env, className }: { env: { target: SupabaseTarget; label: string } | null; className?: string }) {
  if (!env) return null;
  return (
    <span
      data-testid="environment-badge"
      data-target={env.target}
      title={env.target === "CLOUD" ? "Dữ liệu thật trên Supabase Cloud" : "Supabase chạy trên máy này (dữ liệu thử)"}
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded px-2 py-0.5 text-[10px] font-semibold tracking-wider",
        env.target === "CLOUD" ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-400/20 text-amber-300",
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", env.target === "CLOUD" ? "bg-emerald-400" : "bg-amber-400")} aria-hidden />
      {env.label}
    </span>
  );
}
