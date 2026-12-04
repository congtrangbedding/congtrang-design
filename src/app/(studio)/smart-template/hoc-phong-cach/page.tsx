import { PlannedStep } from "@/components/commercial/smart-template-tabs";

export const metadata = { title: "Học phong cách · Smart Template" };

export default function Page() {
  return (
    <PlannedStep
      step="ST-F"
      title="Học phong cách (Style DNA)"
      scope={[
        "Nạp ảnh tham chiếu thương mại, chọn thuộc tính cần học (typography, bố cục, màu…).",
        "Manual AI: tạo prompt → dán JSON Style DNA → kiểm tra → duyệt; không cần API key.",
        "Phiên bản DRAFT / APPROVED / ARCHIVED; không sao chép logo hay tài sản riêng của thương hiệu khác.",
      ]}
    />
  );
}
