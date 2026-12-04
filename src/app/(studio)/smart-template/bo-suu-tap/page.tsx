import { PlannedStep } from "@/components/commercial/smart-template-tabs";

export const metadata = { title: "Bộ sưu tập · Smart Template" };

export default function Page() {
  return (
    <PlannedStep
      step="ST-C"
      title="Bộ sưu tập (M08 — ghép nhiều mẫu)"
      scope={[
        "Ghép mẫu theo GRID / HERO / STAGGERED / LIFESTYLE_GRID, gợi ý bố cục theo số mẫu (1–9, phân trang khi > 9).",
        "Dùng ảnh đại diện của từng mẫu đã nhóm ở “Sản xuất bộ ảnh” (một mục cho mỗi mẫu, không phải mỗi ảnh).",
        "Giữ tỷ lệ, không kéo giãn, thảm tròn giữ tròn; không dùng AI vẽ lại mẫu.",
      ]}
    />
  );
}
