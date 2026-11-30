import { ProjectForm } from "@/components/creative/project-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { ARTWORK_DEFAULTS } from "@/modules/creative/constants";
import { listProductLines } from "@/modules/knowledge/references";
import { getSettings } from "@/modules/settings/settings";
import { createProjectAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dự án thiết kế mới" };

export default async function NewProjectPage() {
  const { supabase } = await requireMember();
  const [lines, settings] = await Promise.all([listProductLines(supabase), getSettings(supabase)]);
  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Bước 1 · Yêu cầu thiết kế</CardTitle>
      </CardHeader>
      <CardContent>
        <ProjectForm
          action={createProjectAction}
          productLines={lines}
          submitLabel="Tạo dự án"
          values={{
            name: "",
            productLineCode: "",
            collectionName: "",
            theme: "",
            targetCustomer: "",
            productType: "SINGLE_MAT",
            artworkCount: 1,
            exactTexts: [],
            shape: ARTWORK_DEFAULTS.shape,
            widthCm: ARTWORK_DEFAULTS.widthCm,
            heightCm: ARTWORK_DEFAULTS.heightCm,
            aspectRatio: ARTWORK_DEFAULTS.aspectRatio,
            preferredStyle: "",
            colorPreferences: "",
            personalization: "",
            commercialObjectives: "",
            additionalRequirements: "",
            qualityTarget: settings.qualityTargetScore,
          }}
        />
      </CardContent>
    </Card>
  );
}
