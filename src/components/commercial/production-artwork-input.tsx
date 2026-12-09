"use client";

import { useState } from "react";
import { ArtworkUpload, type ArtworkSelection } from "@/components/commercial/artwork-upload";
import type { TemplateRef } from "@/modules/commercial/artwork-input";

/**
 * V1.4 PT-01.1 — Step 01 of the production flow: artwork input + automatic compatibility with the saved templates.
 * Steps 02–03 (template + materials, batch render) belong to PT-03 and are NOT simulated here.
 */
export function ProductionArtworkInput({ templates }: { templates: TemplateRef[] }) {
  const [sel, setSel] = useState<ArtworkSelection | null>(null);
  return (
    <div className="grid gap-3" data-testid="production-artwork">
      <ArtworkUpload templates={templates} onChange={setSel} />
      <p className="text-xs text-muted-foreground" data-testid="production-next">
        {sel
          ? "Artwork đã sẵn sàng. Bước 02 (chọn Template và chất liệu) và Bước 03 (tạo bộ ảnh hàng loạt, QC, xuất ZIP) thuộc PT-03 — chưa triển khai; chưa có ảnh nào được tạo."
          : "Bước 01 — Artwork đầu vào. Hệ thống tự đọc kích thước, nhận diện tỷ lệ và kiểm tra với các Template đã lưu; không tự cắt, kéo giãn hay thêm nền."}
      </p>
    </div>
  );
}
