import { requireMember } from "@/lib/auth";
import { exportJson, exportMarkdown } from "@/modules/creative/export";
import { getProject, getWorkspace } from "@/modules/creative/projects";

export const dynamic = "force-dynamic";

/** Downloads the creative package as Markdown or JSON (members only; RLS applies). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireMember();
  const project = await getProject(supabase, id);
  if (!project) return new Response("Không tìm thấy dự án", { status: 404 });
  const ws = await getWorkspace(supabase, id);
  const format = new URL(request.url).searchParams.get("dinhdang") === "json" ? "json" : "md";
  const body = format === "json" ? JSON.stringify(exportJson(project, ws), null, 2) : exportMarkdown(project, ws);
  return new Response(body, {
    headers: {
      "Content-Type": format === "json" ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${project.code}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
