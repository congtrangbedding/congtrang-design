import { ProjectForm } from "@/components/creative/project-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { ARTWORK_DEFAULTS } from "@/modules/creative/constants";
import { listProductLines } from "@/modules/knowledge/references";
import { getSettings } from "@/modules/settings/settings";
import { SmartBriefForm } from "@/components/creative/smart-brief-form";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { listCatalog } from "@/modules/creative/catalog";
import { existingCollectionNames } from "@/modules/dna/analyze";
import { providerStatuses } from "@/modules/dna/view";
import { createGuidedProjectAction, createProjectAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dự án thiết kế mới" };

/**
 * Bước 1 — one unified interface (Phase 05.3). The detailed manual form (Phase 02 business function) is no longer a
 * button on this page; it stays available at ?bieu-mau=thu-cong for compatibility.
 */
export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ "bieu-mau"?: string }> }) {
  const manualMode = (await searchParams)["bieu-mau"] === "thu-cong";
  const { supabase } = await requireMember();
  const [lines, settings, catalog, collections, ai] = await Promise.all([listProductLines(supabase), getSettings(supabase), listCatalog(supabase), existingCollectionNames(supabase), getAiSettings(supabase)]);
  const manual = (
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
  );
  return (
    <Card className="max-w-5xl">
      <CardHeader>
        <CardTitle>{manualMode ? "Bước 1 — Yêu cầu thiết kế (biểu mẫu chi tiết)" : "Bước 1 — Yêu cầu thiết kế"}</CardTitle>
      </CardHeader>
      <CardContent>
        {manualMode ? manual : <SmartBriefForm action={createGuidedProjectAction} catalog={catalog} productLines={lines} collections={collections} providers={providerStatuses(ai)} />}
      </CardContent>
    </Card>
  );
}
