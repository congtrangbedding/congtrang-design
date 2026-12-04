import { PlannedStep } from "@/components/commercial/smart-template-tabs";

export const metadata = { title: "Master Template · Smart Template" };

export default function Page() {
  return (
    <PlannedStep
      step="ST-C"
      title="Master Template (9 ảnh thư viện + 6 ảnh mô tả)"
      scope={[
        "M01–M09 (800 × 800 px) và D01–D06 (900 × 1200 px), cùng một engine cho Commercial Mode và Artwork Mode.",
        "Render xác định (không AI): chữ tiếng Việt với font Be Vietnam Pro, logo HOMIES, bố cục, ghép ảnh.",
      ]}
    />
  );
}
