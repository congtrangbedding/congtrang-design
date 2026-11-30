import { Plus } from "lucide-react";
import Link from "next/link";
import { RuleStatusBadge } from "@/components/knowledge-badges";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { RULE_STATUSES, RULE_STATUS_LABEL, type RuleStatusCode } from "@/modules/knowledge/constants";
import { listCurrentRules } from "@/modules/knowledge/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Quy tắc chuyên gia" };

export default async function RulesPage({ searchParams }: { searchParams: Promise<{ trangthai?: string }> }) {
  const { trangthai } = await searchParams;
  const status = RULE_STATUSES.includes(trangthai as RuleStatusCode) ? (trangthai as RuleStatusCode) : undefined;
  const { supabase } = await requireMember();
  const rules = await listCurrentRules(supabase, { status });

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <nav className="flex gap-2" aria-label="Lọc theo trạng thái">
          {[undefined, ...RULE_STATUSES].map((s) => (
            <Link
              key={s ?? "all"}
              href={s ? `/bo-nho/quy-tac?trangthai=${s}` : "/bo-nho/quy-tac"}
              className={cn(buttonVariants({ variant: s === status ? "default" : "outline", size: "sm" }))}
            >
              {s ? RULE_STATUS_LABEL[s] : "Tất cả"}
            </Link>
          ))}
        </nav>
        <div className="flex gap-2">
          <Link href="/bo-nho/quy-tac/de-xuat" className={buttonVariants({ variant: "outline" })}>
            Đề xuất quy tắc bằng AI
          </Link>
          <Link href="/bo-nho/quy-tac/moi" className={buttonVariants()}>
            <Plus className="size-4" aria-hidden /> Tạo quy tắc
          </Link>
        </div>
      </div>

      {rules.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            Chưa có quy tắc nào. Quy tắc được tạo thủ công bởi nhà sáng lập; trích xuất quy tắc bằng AI thuộc Giai đoạn 02.
          </CardContent>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="rule-list">
          {rules.map((r) => (
            <li key={r.id}>
              <Link href={`/bo-nho/quy-tac/${r.ruleCode}`} className="block">
                <Card className="transition-shadow hover:shadow-md">
                  <CardContent className="flex flex-col gap-2 p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{r.ruleCode}</Badge>
                      <RuleStatusBadge value={r.status} />
                      <span className="text-xs text-muted-foreground">phiên bản {r.version}</span>
                      {r.productLines.map((p) => (
                        <Badge key={p.id}>{p.nameVi}</Badge>
                      ))}
                    </div>
                    <p className="text-sm">{r.statement}</p>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
