import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MaterialClaims, MaterialImages, MaterialProfileForm } from "@/components/commercial/material-editor";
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
          <CardTitle>Hồ sơ chất liệu</CardTitle>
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
