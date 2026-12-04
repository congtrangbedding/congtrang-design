"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Internal navigation of the Smart Template module (one sidebar item; six tabs). */
export const SMART_TEMPLATE_TABS = [
  { href: "/smart-template", label: "Sản xuất bộ ảnh", match: (p: string) => p === "/smart-template" || p.startsWith("/smart-template/du-an") },
  { href: "/smart-template/bo-suu-tap", label: "Bộ sưu tập" },
  { href: "/smart-template/chat-lieu", label: "Thư viện chất liệu" },
  { href: "/smart-template/hoc-phong-cach", label: "Học phong cách" },
  { href: "/smart-template/master-template", label: "Master Template" },
  { href: "/smart-template/kho-anh", label: "Kho ảnh thương mại" },
] as const;

export function SmartTemplateTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Smart Template" className="mb-6 flex flex-wrap gap-1 border-b border-border" data-testid="smart-template-tabs">
      {SMART_TEMPLATE_TABS.map((t) => {
        const active = "match" in t ? t.match(pathname) : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px rounded-t-[var(--radius-control)] border border-transparent px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground",
              active && "border-border border-b-background bg-background text-foreground",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Honest placeholder for a tab whose step is not built yet (never simulated functionality). */
export function PlannedStep({ step, title, scope }: { step: string; title: string; scope: string[] }) {
  return (
    <section className="rounded-lg border border-dashed bg-card p-6" data-testid="planned-step">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Chưa triển khai — thuộc bước <strong>{step}</strong> của Phase 06. Không có chức năng nào trên trang này đang hoạt động.
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {scope.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </section>
  );
}
