import type { ReactNode } from "react";
import { SmartTemplateTabs } from "@/components/commercial/smart-template-tabs";
import { PageHeader } from "@/components/page-header";

/** Phase 06 — Smart Template V1.3 FINAL: commercial image sets; Master Artwork optional. */
export default function SmartTemplateLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        title="Smart Template"
        description="Sản xuất bộ ảnh thương mại từ ảnh sản phẩm có sẵn. Master Artwork không bắt buộc. Không gọi AI trả phí."
      />
      <SmartTemplateTabs />
      {children}
    </>
  );
}
