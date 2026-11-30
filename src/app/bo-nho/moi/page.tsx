import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getMaxUploadBytes } from "@/lib/config";
import { getDb } from "@/lib/db";
import { createReferenceAction } from "../actions";
import { ReferenceForm } from "../reference-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Thêm tham chiếu" };

export default async function NewReferencePage() {
  const productLines = await getDb().productLine.findMany({ orderBy: { sortOrder: "asc" }, select: { code: true, nameVi: true } });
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
