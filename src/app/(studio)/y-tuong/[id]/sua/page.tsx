import { notFound } from "next/navigation";
import { ProjectForm } from "@/components/creative/project-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { getProject } from "@/modules/creative/projects";
import { listProductLines } from "@/modules/knowledge/references";
import { updateProjectAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireMember();
  const [p, lines] = await Promise.all([getProject(supabase, id), listProductLines(supabase)]);
  if (!p) notFound();
  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Sửa yêu cầu · {p.code}</CardTitle>
      </CardHeader>
      <CardContent>
        <ProjectForm
          action={updateProjectAction.bind(null, id)}
          productLines={lines}
          submitLabel="Lưu yêu cầu"
          values={{
            name: p.name,
            productLineCode: p.productLine.code,
            collectionName: p.collectionName ?? "",
            theme: p.theme,
            targetCustomer: p.targetCustomer ?? "",
            productType: p.productType,
            artworkCount: p.artworkCount,
            exactTexts: p.exactTexts,
            shape: p.shape,
            widthCm: Number(p.widthCm),
            heightCm: Number(p.heightCm),
            aspectRatio: p.aspectRatio,
            preferredStyle: p.preferredStyle ?? "",
            colorPreferences: p.colorPreferences ?? "",
            personalization: p.personalization ?? "",
            commercialObjectives: p.commercialObjectives ?? "",
            additionalRequirements: p.additionalRequirements ?? "",
            qualityTarget: p.qualityTarget,
          }}
        />
      </CardContent>
    </Card>
  );
}
