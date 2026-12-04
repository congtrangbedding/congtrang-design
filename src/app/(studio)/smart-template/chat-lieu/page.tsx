import Link from "next/link";
import { MaterialImportPanel } from "@/components/commercial/material-import-panel";
import { Badge } from "@/components/ui/badge";
import { requireMember } from "@/lib/auth";
import { listMaterials } from "@/modules/commercial/materials";

export const dynamic = "force-dynamic";
export const metadata = { title: "Thư viện chất liệu · Smart Template" };

export default async function MaterialsPage() {
  const { supabase, role } = await requireMember();
  const materials = await listMaterials(supabase);
  return (
    <>
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Ba thư viện chất liệu độc lập. Chỉ dùng ảnh chụp thực tế và nội dung đã được nhà sáng lập phê duyệt; thông số chưa biết để trống, không tự
        suy đoán. Một chất liệu không bao giờ dùng nội dung của chất liệu khác.
      </p>
      {role !== "VIEWER" ? <MaterialImportPanel isFounder={role === "FOUNDER"} /> : null}
      <ul className="grid gap-4 md:grid-cols-3" data-testid="materials">
        {materials.map(({ profile, imageCount, approvedImageCount, missing, sectionCount, contentApproved, technicalVerified }) => (
          <li key={profile.code}>
            <Link href={`/smart-template/chat-lieu/${profile.code}`} className="block h-full rounded-lg border bg-card p-4 hover:border-primary/60" data-testid={`material-card-${profile.code}`}>
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold">{profile.displayName}</span>
                <Badge variant="outline">{profile.code}</Badge>
                <Badge variant={profile.approvalStatus === "APPROVED" ? "success" : "warning"} className="ml-auto">
                  {profile.approvalStatus === "APPROVED" ? "Đã duyệt" : "Nháp"}
                </Badge>
              </div>
              <p className="mt-2 text-sm text-muted-foreground" data-testid="material-counts">
                Câu chữ đã duyệt {contentApproved}/{sectionCount} · Thông số đã xác minh {technicalVerified}/{sectionCount} · Ảnh {approvedImageCount}/{imageCount} đã duyệt
              </p>
              {missing.length ? (
                <p className="mt-2 text-xs text-warning" data-testid="material-missing">
                  Còn thiếu {missing.length} mục: {missing.slice(0, 3).join(", ")}
                  {missing.length > 3 ? "…" : ""}
                </p>
              ) : (
                <p className="mt-2 text-xs text-success">Đủ dữ liệu cơ bản.</p>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
