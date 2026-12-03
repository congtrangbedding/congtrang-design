import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { hasRole, requireMember } from "@/lib/auth";
import { listCatalog } from "@/modules/creative/catalog";
import { listProductLines } from "@/modules/knowledge/references";
import { CatalogManager } from "./catalog-manager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Danh mục sáng tạo" };

/** Smart Option Catalog management (inside Bộ nhớ HOMIES, no new sidebar menu). */
export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ nhom?: string }> }) {
  const member = await requireMember();
  const [options, lines, { nhom }] = await Promise.all([listCatalog(member.supabase, { includeInactive: true }), listProductLines(member.supabase), searchParams]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Danh mục sáng tạo (Smart Creative Brief)</CardTitle>
        <CardDescription>
          Lựa chọn cho “Bước 1 — Yêu cầu thiết kế”. Lựa chọn khởi tạo là gợi ý sáng tạo, không phải xu hướng thị trường đã xác minh; quy cách là ứng viên chưa xác minh với SKU sản xuất. Lựa
          chọn chỉ được lưu trữ, không bị xoá (dự án cũ giữ nguyên bản sao tên đã chọn).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <CatalogManager options={options} productLines={lines.map((l) => ({ code: l.code, nameVi: l.nameVi }))} canWrite={hasRole(member, ["FOUNDER", "EDITOR"])} initialCategory={nhom ?? "DESIGN_THEME"} />
      </CardContent>
    </Card>
  );
}
