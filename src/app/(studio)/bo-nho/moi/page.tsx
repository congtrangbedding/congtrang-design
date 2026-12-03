import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMaxUploadBytes } from "@/lib/config";
import { requireMember } from "@/lib/auth";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { existingCollectionNames } from "@/modules/dna/analyze";
import { getDnaSettings, vocabularyFrom } from "@/modules/dna/settings";
import { providerStatuses } from "@/modules/dna/view";
import { listProductLines } from "@/modules/knowledge/references";
import { createReferenceAction } from "../actions";
import { CreateReferenceWithDna } from "./create-form";

export const dynamic = "force-dynamic";
// Server actions on this page may wait for one AI provider call (≤ 240 s, see PROVIDER_TIMEOUT_CAP_SECONDS).
// Vercel Hobby with Fluid Compute allows up to 300 s; the literal is required by Next.js segment config.
export const maxDuration = 300;
export const metadata = { title: "Thêm tham chiếu" };

export default async function NewReferencePage() {
  const { supabase } = await requireMember();
  const [productLines, ai, dna, collections] = await Promise.all([listProductLines(supabase), getAiSettings(supabase), getDnaSettings(supabase), existingCollectionNames(supabase)]);
  return (
    <Card className="max-w-5xl">
      <CardHeader>
        <CardTitle>Thêm tham chiếu mới</CardTitle>
        <CardDescription>
          Sáu bước: ảnh → artwork chuẩn hóa → chế độ phân tích (LEAN mặc định) → chi phí → Visual DNA + Smart Score → xác nhận và lưu. Bạn vẫn có thể nhập tay mà không phân tích. Mọi đề xuất
          đều sửa được và chỉ được lưu khi bạn bấm “Lưu tham chiếu”.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <CreateReferenceWithDna
          action={createReferenceAction}
          productLines={productLines}
          maxUploadMb={Math.round(getMaxUploadBytes() / 1048576)}
          providers={providerStatuses(ai)}
          defaultProvider={dna.defaultProvider}
          defaultAnalysisMode={dna.defaultAnalysisMode}
          vocabulary={vocabularyFrom(dna).entries}
          collections={collections}
        />
      </CardContent>
    </Card>
  );
}
