import { ActionForm } from "@/components/artwork/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import type { HomiesClient } from "@/lib/supabase/types";
import { getDnaSettings } from "@/modules/dna/settings";
import { BASE_VOCABULARY, TAG_CATEGORIES, TAG_CATEGORY_LABEL } from "@/modules/dna/tags";
import { saveDnaSettingsAction } from "./actions";

const row = "grid grid-cols-[1fr_150px] items-center gap-2 text-sm";

/** Cài đặt → Phân tích DNA (V1.0.1). Founder-only writes; API keys are never shown here. */
export async function DnaSettingsSection({ client, role }: { client: HomiesClient; role: string }) {
  const s = await getDnaSettings(client);
  const vocabText = TAG_CATEGORIES.map((c) => [c, s.extraVocabulary.filter((e) => e.category === c).map((e) => e.tag)] as const)
    .filter(([, tags]) => tags.length)
    .map(([c, tags]) => `${c}: ${tags.join(", ")}`)
    .join("\n");
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2" data-testid="dna-settings">
      <Card>
        <CardHeader>
          <CardTitle>Phân tích DNA tham chiếu</CardTitle>
          <CardDescription>
            Dùng chung ngân sách AI tháng. Trần mỗi ảnh là giới hạn vận hành do bạn đặt (gợi ý 5.000 VND cho giai đoạn thử), không phải bảng giá nhà cung cấp. Mặc định không chọn nhà cung cấp
            có phí.{role !== "FOUNDER" ? " Chỉ nhà sáng lập được thay đổi." : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={saveDnaSettingsAction} submitLabel="Lưu cấu hình phân tích DNA" testId="dna-settings-form">
            <label className={row}>
              Chế độ mặc định
              <Select name="defaultProvider" defaultValue={s.defaultProvider}>
                <option value="MANUAL">Thủ công</option>
                <option value="MOCK">MOCK (thử)</option>
                <option value="OPENAI">OpenAI</option>
                <option value="GEMINI">Gemini</option>
              </Select>
            </label>
            <label className={row}>
              Trần chi phí mỗi ảnh (VND, trống = không giới hạn)
              <Input name="maxCostPerImageVnd" defaultValue={s.maxCostPerImageVnd ?? ""} />
            </label>
            <label className={row}>
              Số ảnh tối đa mỗi lượt hàng loạt
              <Input name="maxBatchSize" type="number" min={1} max={50} defaultValue={s.maxBatchSize} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Từ vựng thẻ bổ sung (mỗi dòng: DANH_MỤC: thẻ, thẻ)
              <Textarea name="extraVocabulary" rows={4} defaultValue={vocabText} placeholder="MOTIF: hoa sen, chim én" className="font-mono text-xs" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Từ đồng nghĩa (mỗi dòng: từ gốc =&gt; thẻ chuẩn)
              <Textarea name="synonyms" rows={3} defaultValue={s.synonyms.map((x) => `${x.from} => ${x.to}`).join("\n")} placeholder="bé dê => linh vật dê" className="font-mono text-xs" />
            </label>
          </ActionForm>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Từ vựng thẻ HOMIES (gốc)</CardTitle>
          <CardDescription>Danh mục: {TAG_CATEGORIES.join(", ")}. Chi tiết: docs/HOMIES_TAG_STANDARD.md.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-xs">
          {TAG_CATEGORIES.map((c) => {
            const tags = BASE_VOCABULARY.entries.filter((e) => e.category === c).map((e) => e.tag);
            return (
              <p key={c}>
                <span className="font-medium">{TAG_CATEGORY_LABEL[c]}:</span> {tags.length ? tags.join(", ") : <span className="text-muted-foreground">(chưa có, thêm ở ô bên trái)</span>}
              </p>
            );
          })}
          <p>
            <span className="font-medium">Từ đồng nghĩa:</span> {BASE_VOCABULARY.synonyms.map((x) => `${x.from} → ${x.to}`).join("; ")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
