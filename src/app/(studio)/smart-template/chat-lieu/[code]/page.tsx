import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MaterialClaims, MaterialImages, MaterialProfileForm } from "@/components/commercial/material-editor";
import { MaterialSectionsGrid, SpecificationPanel } from "@/components/commercial/material-sections-grid";
import { MATERIAL_IMAGE_CATEGORY_LABEL, type MaterialImageCategory } from "@/modules/commercial/constants";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import type { MaterialSize } from "@/modules/commercial/constants";
import { getMaterial, isMaterialCode } from "@/modules/commercial/materials";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chất liệu · Smart Template" };

export default async function MaterialPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isMaterialCode(code)) notFound();
  const { supabase, role } = await requireMember();
  const m = await getMaterial(supabase, code);
  const readOnly = role === "VIEWER";
  const canApprove = role === "FOUNDER";
  return (
    <div className="grid gap-6" data-testid="material-detail">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/smart-template/chat-lieu" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Thư viện chất liệu
        </Link>
        <h2 className="text-xl font-semibold">
          {m.profile.displayName} <span className="text-sm font-normal text-muted-foreground">({m.profile.code})</span>
        </h2>
      </div>
      {m.missing.length ? (
        <Alert variant="warning" data-testid="material-missing-list">
          Còn thiếu dữ liệu (sẽ không được tự bịa): {m.missing.join(" · ")}
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Nội dung thương mại (8 nhóm F01–F08)</CardTitle>
        </CardHeader>
        <CardContent>
          <MaterialSectionsGrid
            code={code}
            canApprove={canApprove}
            readOnly={readOnly}
            sections={m.sections.map((s) => ({ ...s, verificationRequired: s.verificationRequired ?? [] }))}
            images={m.images.map((i, n) => ({
              id: i.id,
              label: `${n + 1}. ${MATERIAL_IMAGE_CATEGORY_LABEL[i.category as MaterialImageCategory] ?? i.category}${i.approvalStatus === "APPROVED" ? " ✓" : ""}`,
              category: i.category,
              approvalStatus: i.approvalStatus,
              archivedAt: i.archivedAt,
              thumbUrl: i.thumbUrl,
            }))}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Thông số kỹ thuật &amp; công năng</CardTitle>
        </CardHeader>
        <CardContent>
          <SpecificationPanel code={code} canApprove={canApprove} readOnly={readOnly} specs={m.specs.map((s) => ({ id: s.id, kind: s.kind, key: s.key, value: s.value, status: s.status, source: s.source, note: s.note }))} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Hồ sơ chất liệu (tên, kích thước, hình dạng)</CardTitle>
        </CardHeader>
        <CardContent>
          {readOnly ? (
            <p className="text-sm text-muted-foreground">Bạn có quyền chỉ xem.</p>
          ) : (
            <MaterialProfileForm
              canApprove={canApprove}
              profile={{ ...m.profile, availableSizes: (Array.isArray(m.profile.availableSizes) ? m.profile.availableSizes : []) as unknown as MaterialSize[] }}
            />
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Ảnh chất liệu thực tế</CardTitle>
        </CardHeader>
        <CardContent>
          <MaterialImages code={code} images={m.images} canApprove={canApprove} readOnly={readOnly} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Nội dung bán hàng &amp; thông số</CardTitle>
        </CardHeader>
        <CardContent>
          <MaterialClaims code={code} claims={m.claims} canApprove={canApprove} readOnly={readOnly} />
        </CardContent>
      </Card>
    </div>
  );
}
