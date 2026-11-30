import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SHAPE_LABEL } from "@/modules/creative/constants";
import type { ProjectRow } from "@/modules/creative/context";

export function StepRequest({ project: p }: { project: ProjectRow }) {
  const locked = p.status === "BRIEF_APPROVED" || p.status === "PROMPTS_READY";
  const rows: [string, string | number | null][] = [
    ["Bộ sưu tập", p.collectionName],
    ["Chủ đề", p.theme],
    ["Khách hàng mục tiêu", p.targetCustomer],
    ["Kích thước", `${Number(p.widthCm)} × ${Number(p.heightCm)} cm · tỉ lệ ${p.aspectRatio} · ${SHAPE_LABEL[p.shape]}`],
    ["Phong cách", p.preferredStyle],
    ["Màu sắc ưu tiên", p.colorPreferences],
    ["Cá nhân hóa", p.personalization],
    ["Mục tiêu thương mại", p.commercialObjectives],
    ["Yêu cầu bổ sung", p.additionalRequirements],
    ["Mục tiêu chất lượng", `${p.qualityTarget}/100`],
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
      <Card>
        <CardHeader>
          <CardTitle>Chữ tiếng Việt chính xác</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-3" data-testid="exact-texts">
            {p.exactTexts.map((t, i) => (
              <li key={i} className="rounded-lg border border-border bg-muted px-4 py-3">
                <span className="text-xs text-muted-foreground">Artwork {i + 1}</span>
                <p className="text-xl font-semibold">{t || <span className="text-sm text-muted-foreground">(không có chữ)</span>}</p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Yêu cầu thiết kế</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd>{v ?? "—"}</dd>
              </div>
            ))}
          </dl>
          {locked ? (
            <p className="text-xs text-muted-foreground">Brief đã được duyệt nên yêu cầu được khóa.</p>
          ) : (
            <div>
              <Link href={`/y-tuong/${p.id}/sua`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Sửa yêu cầu
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
