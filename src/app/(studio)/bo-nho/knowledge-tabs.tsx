"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/bo-nho", label: "Thư viện tham chiếu", match: (p: string) => !p.startsWith("/bo-nho/quy-tac") && !p.startsWith("/bo-nho/danh-gia-artwork") && !p.startsWith("/bo-nho/danh-muc") },
  { href: "/bo-nho/quy-tac", label: "Quy tắc chuyên gia", match: (p: string) => p.startsWith("/bo-nho/quy-tac") },
  { href: "/bo-nho/danh-gia-artwork", label: "Đánh giá artwork", match: (p: string) => p.startsWith("/bo-nho/danh-gia-artwork") },
  { href: "/bo-nho/danh-muc", label: "Danh mục sáng tạo", match: (p: string) => p.startsWith("/bo-nho/danh-muc") },
];

export function KnowledgeTabs() {
  const pathname = usePathname();
  return (
    <div className="mb-6 flex gap-1 border-b border-border" role="tablist">
      {TABS.map((t) => {
        const active = t.match(pathname);
        return (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={active}
            className={cn(
              "-mb-px border-b-2 px-4 py-2.5 text-sm transition-colors",
              active ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
