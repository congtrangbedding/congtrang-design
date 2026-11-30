"use client";

import { BookOpen, Images, LayoutDashboard, Lightbulb, Palette, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Exactly six primary navigation items (docs/UI_STANDARD.md). Do not add more without approval. */
export const NAV_ITEMS = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard, phase: 1 },
  { href: "/bo-nho", label: "Bộ nhớ HOMIES", icon: BookOpen, phase: 1 },
  { href: "/y-tuong", label: "Phát triển ý tưởng", icon: Lightbulb, phase: 2 },
  { href: "/studio", label: "Artwork Studio", icon: Palette, phase: 3 },
  { href: "/kho", label: "Kho Artwork", icon: Images, phase: 5 },
  { href: "/cai-dat", label: "Cài đặt", icon: Settings, phase: 1 },
] as const;

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="flex w-full shrink-0 flex-col bg-sidebar text-sidebar-foreground md:fixed md:inset-y-0 md:left-0 md:w-64">
      <div className="px-6 pb-4 pt-6">
        <div className="text-xl font-bold tracking-[0.2em]">HOMIES</div>
        <div className="mt-1 text-xs text-sidebar-muted">AI Design Studio · Lean Premium</div>
      </div>
      <nav aria-label="Điều hướng chính" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible">
        {NAV_ITEMS.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                active ? "bg-sidebar-accent font-semibold text-white" : "text-sidebar-foreground/85 hover:bg-sidebar-accent/60",
              )}
            >
              <Icon className="size-4" aria-hidden />
              <span>{item.label}</span>
              {item.phase > 1 ? (
                <span className="ml-auto hidden rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-sidebar-muted md:inline">
                  GĐ {item.phase.toString().padStart(2, "0")}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto hidden px-6 py-5 text-xs text-sidebar-muted md:block">
        Phiên bản 1.0 · Giai đoạn 01
        <br />
        Chỉ chạy nội bộ (localhost)
      </div>
    </aside>
  );
}
