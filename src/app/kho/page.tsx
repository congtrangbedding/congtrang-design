import { NotImplemented } from "@/components/not-implemented";

export const metadata = { title: "Kho Artwork" };

export default function Page() {
  return (
    <NotImplemented
      title="Kho Artwork"
      phase="05"
      phaseName="Master Artwork Library & Release"
      scope={[
        "Lưu trữ Master Artwork đã phê duyệt (bất biến)",
        "Lọc theo dòng sản phẩm, tìm kiếm, quản lý phiên bản",
        "Xuất file gốc và manifest bàn giao cho Combo Image Factory",
      ]}
    />
  );
}
