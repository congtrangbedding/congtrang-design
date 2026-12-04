import { PlannedStep } from "@/components/commercial/smart-template-tabs";

export const metadata = { title: "Kho ảnh thương mại · Smart Template" };

export default function Page() {
  return (
    <PlannedStep
      step="ST-E"
      title="Kho ảnh thương mại"
      scope={[
        "Ảnh thương mại đã duyệt theo dự án và chất liệu; kiểm tra chất lượng và phê duyệt.",
        "Xuất PNG / JPG / ZIP theo chất liệu, kèm manifest.json (không chứa URL ký tạm hay khóa bí mật).",
      ]}
    />
  );
}
