import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TemplateEditor } from "@/components/commercial/template-editor";
import { Badge } from "@/components/ui/badge";
import { requireMember } from "@/lib/auth";
import { MATERIAL_LABEL, materialSizeSchema, type MaterialCode } from "@/modules/commercial/constants";
import { PACK_SLOTS } from "@/modules/commercial/image-packs";
import { packTemplateSchema } from "@/modules/commercial/pack-template";
import { getTemplateWorkspace, listTemplateOverview } from "@/modules/commercial/pack-template-service";
import { DomainError } from "@/modules/knowledge/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const metadata = { title: "Template Editor · Smart Template" };

export default async function TemplateEditorPage({ params }: { params: Promise<{ imageId: string }> }) {
  const { imageId } = await params;
  const { supabase, role } = await requireMember();
  let ws;
  try {
    ws = await getTemplateWorkspace(supabase, imageId);
  } catch (e) {
    if (e instanceof DomainError) notFound();
    throw e;
  }
  const slotName = PACK_SLOTS.find((s) => s.code === ws.slotCode)?.name ?? "";
  // Physical ratio check: verified sizes of the pack material (approved profile only). Other templates: compatibility.
  const [{ data: profile }, overview] = await Promise.all([
    supabase.from("MaterialProfile").select("availableSizes, approvalStatus").eq("code", ws.pack.materialCode).maybeSingle(),
    listTemplateOverview(supabase),
  ]);
  const sizes = materialSizeSchema.array().safeParse(profile?.availableSizes ?? []);
  const otherTemplates = overview.flatMap(({ pack, slots }) =>
    slots.flatMap((s) => {
      const c = s.template ? packTemplateSchema.safeParse(s.template.config) : null;
      if (!c?.success || !s.template || !s.image || s.image.id === imageId) return [];
      return [{ id: s.template.id, imageId: s.image.id, label: `${pack.name} · ${s.slotCode}`, productAspect: c.data.productAspect }];
    }),
  );
  return (
    <div className="grid gap-4" data-testid="template-editor-page">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/smart-template/master-template" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Master Template
        </Link>
        <h2 className="text-xl font-semibold">
          Template Editor · {ws.pack.name} · {ws.slotCode} {slotName}
        </h2>
        <Badge variant="outline">{MATERIAL_LABEL[ws.pack.materialCode as MaterialCode]}</Badge>
        <Badge variant="outline">
          Ảnh gốc {ws.image.width} × {ws.image.height} px · {ws.image.originalFilename}
        </Badge>
      </div>
      {ws.image.originalUrl ? (
        <TemplateEditor
          imageId={ws.image.id}
          readOnly={role === "VIEWER"}
          image={{ url: ws.image.originalUrl, width: ws.image.width, height: ws.image.height, filename: ws.image.originalFilename }}
          versions={ws.versions.map((v) => ({ id: v.id, versionNumber: v.versionNumber, createdAt: v.createdAt, config: v.config, note: v.note, renderCheck: v.renderCheck, renderCheckNote: v.renderCheckNote, testRenderUrl: v.testRenderUrl, basedOnId: v.basedOnId }))}
          previous={ws.previous.map((p) => ({ id: p.id, versionNumber: p.versionNumber, imageFilename: p.imageFilename, config: p.config }))}
          materialSizes={sizes.success ? sizes.data : []}
          profileApproved={profile?.approvalStatus === "APPROVED"}
          otherTemplates={otherTemplates}
        />
      ) : (
        <p className="text-sm text-destructive">Không tải được ảnh gốc.</p>
      )}
    </div>
  );
}
