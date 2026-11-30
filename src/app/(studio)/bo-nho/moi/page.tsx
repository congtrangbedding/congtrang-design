import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getMaxUploadBytes } from "@/lib/config";
import { requireMember } from "@/lib/auth";
import { listProductLines } from "@/modules/knowledge/references";
import { createReferenceAction } from "../actions";
import { ReferenceForm } from "../reference-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Thêm tham chiếu" };

export default async function NewReferencePage() {
  const { supabase } = await requireMember();
  const productLines = await listProductLines(supabase);
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Thêm tham chiếu mới</CardTitle>
      </CardHeader>
      <CardContent>
        <ReferenceForm
          action={createReferenceAction}
          productLines={productLines}
          withFile
          submitLabel="Lưu tham chiếu"
          maxUploadMb={Math.round(getMaxUploadBytes() / 1048576)}
        />
      </CardContent>
    </Card>
  );
}
