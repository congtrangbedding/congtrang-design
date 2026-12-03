import { ActionForm } from "@/components/artwork/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import type { HomiesClient } from "@/lib/supabase/types";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";
import { RUBRIC_STATUS_LABEL, listRubrics, parseCriteria } from "@/modules/quality/rubric";
import { getQualitySettings } from "@/modules/quality/settings";
import { createRubricAction, rubricStatusAction, saveQualitySettingsAction } from "./actions";

const row = "grid grid-cols-[1fr_150px] items-center gap-2 text-sm";

/** Cài đặt → Kiểm duyệt: quality settings and versioned product-line rubrics. API keys are never shown. */
export async function QualitySettingsSection({ client }: { client: HomiesClient }) {
  const [s, rubrics] = await Promise.all([getQualitySettings(client), listRubrics(client)]);
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2" data-testid="quality-settings">
      <Card>
        <CardHeader>
          <CardTitle>Kiểm duyệt chất lượng</CardTitle>
          <CardDescription>
            Mục tiêu chất lượng của nhà sáng lập là “Điểm chất lượng mục tiêu” ở mục Ngân sách & giới hạn. Ngân sách AI tháng dùng chung, không có hạn mức riêng. Mặc định
            không chọn nhà cung cấp có phí.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={saveQualitySettingsAction} submitLabel="Lưu cấu hình kiểm duyệt" testId="quality-settings-form">
            <label className={row}>
              Nhà cung cấp đánh giá ưu tiên
              <Select name="evaluationProvider" defaultValue={s.evaluationProvider}>
                <option value="MANUAL">Thủ công</option>
                <option value="MOCK">MOCK (thử)</option>
                <option value="OPENAI">OpenAI</option>
                <option value="GEMINI">Gemini</option>
              </Select>
            </label>
            <label className={row}>
              Chế độ đánh giá mặc định
              <Select name="evaluationMode" defaultValue={s.evaluationMode}>
                <option value="STANDARD">Tiêu chuẩn</option>
                <option value="PREMIUM">Kiểm tra chéo</option>
              </Select>
            </label>
            <label className={row}>
              Ngưỡng bất đồng (điểm)
              <Input name="disagreementThreshold" type="number" defaultValue={s.disagreementThreshold} />
            </label>
            <label className={row}>
              Trần chi phí mỗi dự án (VND, trống = không giới hạn)
              <Input name="maxCostPerProjectVnd" defaultValue={s.maxCostPerProjectVnd ?? ""} />
            </label>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" name="autoRefinementEnabled" defaultChecked={s.autoRefinementEnabled} /> Cho phép vòng lặp chỉnh sửa tự động (mặc định TẮT)
            </label>
            <label className={row}>
              Số vòng tối đa (1–2)
              <Input name="maxRefinementCycles" type="number" min={1} max={2} defaultValue={s.maxRefinementCycles} />
            </label>
            <label className={row}>
              Trần chi phí vòng lặp (VND)
              <Input name="autoLoopCostCeilingVnd" defaultValue={s.autoLoopCostCeilingVnd ?? ""} />
            </label>
            <label className={row}>
              Cải thiện tối thiểu để tiếp tục (điểm)
              <Input name="minImprovementPoints" type="number" defaultValue={s.minImprovementPoints} />
            </label>
            <p className="mt-2 text-sm font-medium">Gợi ý Golden Reference (không tự động nâng cấp)</p>
            <label className={row}>
              Thẩm mỹ ≥
              <Input name="goldenAesthetic" type="number" defaultValue={s.goldenSuggestion.aesthetic} />
            </label>
            <label className={row}>
              Thương mại ≥
              <Input name="goldenCommercial" type="number" defaultValue={s.goldenSuggestion.commercial} />
            </label>
            <label className={row}>
              Độ tự tin tối thiểu
              <Select name="goldenConfidence" defaultValue={s.goldenSuggestion.minConfidence}>
                {["LOW", "MEDIUM", "HIGH", "VERY_HIGH"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </label>
            <p className="mt-2 text-sm font-medium">Yêu cầu kỹ thuật</p>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" name="requireSignature" defaultChecked={s.qc.requireSignature} /> Bắt buộc chữ ký HOMIES
            </label>
            <label className={row}>
              Cạnh ngắn tối thiểu (px)
              <Input name="minShortSidePx" type="number" defaultValue={s.qc.minShortSidePx} />
            </label>
            <label className={row}>
              Sai lệch tỉ lệ cho phép (%)
              <Input name="ratioTolerancePct" defaultValue={s.qc.ratioTolerancePct} />
            </label>
            <label className={row}>
              Dung lượng tối đa (MB)
              <Input name="maxFileMb" defaultValue={s.qc.maxFileMb} />
            </label>
            {/* Phase 05.3: print DPI is the factory's responsibility; the stored value is kept unchanged (not used). */}
            <input type="hidden" name="minDpi" value={s.qc.minDpi ?? ""} />
            <label className={row}>
              Kích thước ảnh thu nhỏ (px)
              <Input name="thumbnailSizes" defaultValue={s.thumbnailSizes.join(", ")} />
            </label>
            <label className={row}>
              Số mẫu tối thiểu để tính độ khớp AI
              <Input name="minAlignmentSamples" type="number" defaultValue={s.minAlignmentSamples} />
            </label>
          </ActionForm>
        </CardContent>
      </Card>
      <Card data-testid="rubrics">
        <CardHeader>
          <CardTitle>Rubric theo dòng sản phẩm</CardTitle>
          <CardDescription>
            Trọng số do chuyên gia đề xuất, không phải trọng số huấn luyện thống kê. Phiên bản mới luôn là DRAFT đến khi nhà sáng lập duyệt; phiên bản cũ được giữ. Dòng sản
            phẩm chưa có rubric sẽ không chấm điểm theo tiêu chí.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <ul className="flex flex-col gap-2">
            {rubrics.map((r) => {
              const line = r.productLine as unknown as { code: string; nameVi: string };
              return (
                <li key={r.id} className="rounded border p-2" data-testid="rubric-row">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{line.nameVi}</strong> {r.version}
                    <Badge variant={r.status === "ACTIVE" ? "success" : r.status === "PROPOSED" ? "warning" : "outline"}>{RUBRIC_STATUS_LABEL[r.status]}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{parseCriteria(r.criteria).map((c) => `${c.label} ${c.weight}`).join(" · ")}</p>
                  {r.status !== "RETIRED" ? (
                    <div className="mt-1 flex gap-2">
                      {r.status === "PROPOSED" ? <ActionForm action={rubricStatusAction.bind(null, r.id, "ACTIVE")} submitLabel="Duyệt (áp dụng)" variant="outline" className="flex" /> : null}
                      <ActionForm action={rubricStatusAction.bind(null, r.id, "RETIRED")} submitLabel="Ngừng dùng" variant="outline" className="flex" confirmText="Ngừng dùng phiên bản rubric này?" />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <ActionForm action={createRubricAction} submitLabel="Tạo phiên bản DRAFT" testId="rubric-form">
            <Select name="productLineCode" defaultValue="SEASONAL" aria-label="Dòng sản phẩm">
              {PRODUCT_LINE_CODES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
            <Input name="version" placeholder="Phiên bản (ví dụ v0.2)" aria-label="Phiên bản" />
            <Textarea name="criteria" rows={5} placeholder={"Mỗi dòng: mã | tên | trọng số (tổng = 100)\nfirstImpression | Ấn tượng đầu tiên | 20"} aria-label="Tiêu chí" />
            <Input name="notes" placeholder="Ghi chú" aria-label="Ghi chú rubric" />
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  );
}
