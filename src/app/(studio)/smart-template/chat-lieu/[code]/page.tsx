import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ImagePacksPanel, type PackImageView, type PackWorkspaceView } from "@/components/commercial/image-packs-panel";
import { MaterialClaims, MaterialImages, MaterialProfileForm } from "@/components/commercial/material-editor";
import { MaterialSectionsGrid, SpecificationPanel } from "@/components/commercial/material-sections-grid";
import { MaterialTabs } from "@/components/commercial/material-tabs";
import { isMaterialTab } from "@/lib/material-tabs";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { MATERIAL_IMAGE_CATEGORY_LABEL, type MaterialImageCategory, type MaterialSize } from "@/modules/commercial/constants";
import type { AutoQcCheck, ManualQc } from "@/modules/commercial/image-packs";
import { getImagePackWorkspace, listImagePacks, resolverPacks } from "@/modules/commercial/image-pack-service";
import { getMaterial, isMaterialCode } from "@/modules/commercial/materials";
import { DomainError } from "@/modules/knowledge/errors";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chất liệu · Smart Template" };

type Search = { tab?: string; pack?: string; ver?: string };

export default async function MaterialPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Search> }) {
  const { code } = await params;
  const sp = await searchParams;
  if (!isMaterialCode(code)) notFound();
  const { supabase, role } = await requireMember();
  const [m, packs, resolver] = await Promise.all([getMaterial(supabase, code), listImagePacks(supabase, code), resolverPacks(supabase, code)]);
  const readOnly = role === "VIEWER";
  const canApprove = role === "FOUNDER";
  const tab = isMaterialTab(sp.tab) ? sp.tab : sp.pack ? "bo-anh" : "noi-dung";

  // Selected pack (only one of this material: a pack id of another material is ignored).
  const selected = packs.find((p) => p.id === sp.pack) ?? packs.find((p) => p.status === "ACTIVE") ?? null;
  let workspace: PackWorkspaceView | null = null;
  if (selected) {
    try {
      const ws = await getImagePackWorkspace(supabase, selected.id, sp.ver ?? null);
      const compat = (ws.pack.compatibility ?? {}) as { shapes?: string[]; note?: string | null };
      workspace = {
        pack: {
          id: ws.pack.id,
          name: ws.pack.name,
          themeCode: ws.pack.themeCode,
          customTheme: ws.pack.customTheme,
          isDefault: ws.pack.isDefault,
          status: ws.pack.status,
          revision: ws.pack.revision,
          coverImageId: ws.pack.coverImageId,
          shapes: compat.shapes ?? [],
          compatibilityNote: compat.note ?? null,
        },
        versions: ws.versions.map((v) => ({ id: v.id, versionNumber: v.versionNumber, status: v.status, approvedAt: v.approvedAt })),
        version: { id: ws.version.id, versionNumber: ws.version.versionNumber, status: ws.version.status },
        slots: ws.slots.map((s) => ({ id: s.id, slotCode: s.slotCode, imageId: s.imageId, copyOverride: (s.copyOverride as Record<string, string> | null) ?? null, copyApproval: s.copyApproval })),
        images: ws.images.map(
          (i): PackImageView => ({
            id: i.id,
            originalFilename: i.originalFilename,
            width: i.width,
            height: i.height,
            mimeType: i.mimeType,
            fileSizeBytes: i.fileSizeBytes,
            thumbUrl: i.thumbUrl,
            previewUrl: i.previewUrl,
            standardUrl: i.standardUrl,
            originalUrl: i.originalUrl,
            autoQc: (i.autoQc as unknown as AutoQcCheck[]) ?? [],
            manualQc: (i.manualQc as ManualQc) ?? {},
            approvalStatus: i.approvalStatus,
            reviewNote: i.reviewNote,
          }),
        ),
        sections: ws.sections,
      };
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
    }
  }

  return (
    <div className="grid gap-5" data-testid="material-detail">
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
      <MaterialTabs
        initial={tab}
        panels={{
          "noi-dung": (
            <div className="grid gap-5">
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
            </div>
          ),
          "anh-thuc-te": (
            <Card>
              <CardHeader>
                <CardTitle>Ảnh chất liệu thực tế (tham chiếu, dùng để xác minh)</CardTitle>
              </CardHeader>
              <CardContent>
                <MaterialImages code={code} images={m.images} canApprove={canApprove} readOnly={readOnly} />
              </CardContent>
            </Card>
          ),
          "bo-anh": <ImagePacksPanel code={code} isFounder={canApprove} readOnly={readOnly} resolverPacks={resolver} workspace={workspace} packs={packs.map((p) => ({ id: p.id, name: p.name, themeCode: p.themeCode, customTheme: p.customTheme, isDefault: p.isDefault, status: p.status, coverUrl: p.coverUrl, currentVersion: p.currentVersion ? { versionNumber: p.currentVersion.versionNumber, status: p.currentVersion.status } : null, approvedVersionNumber: p.approvedVersion?.versionNumber ?? null, filled: p.filled, approvedImages: p.approvedImages }))} />,
          "ho-so": (
            <div className="grid gap-5">
              <Card>
                <CardHeader>
                  <CardTitle>Hồ sơ chất liệu (tên, kích thước, hình dạng)</CardTitle>
                </CardHeader>
                <CardContent>
                  {readOnly ? (
                    <p className="text-sm text-muted-foreground">Bạn có quyền chỉ xem.</p>
                  ) : (
                    <MaterialProfileForm canApprove={canApprove} profile={{ ...m.profile, availableSizes: (Array.isArray(m.profile.availableSizes) ? m.profile.availableSizes : []) as unknown as MaterialSize[] }} />
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Nội dung bán hàng &amp; khẩu hiệu</CardTitle>
                </CardHeader>
                <CardContent>
                  <MaterialClaims code={code} claims={m.claims} canApprove={canApprove} readOnly={readOnly} />
                </CardContent>
              </Card>
            </div>
          ),
        }}
      />
    </div>
  );
}
