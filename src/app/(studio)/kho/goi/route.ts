import { NextResponse, type NextRequest } from "next/server";
import { requireMember } from "@/lib/auth";
import { buildPackage, packageZip, recordExport } from "@/modules/library/library";
import { exportZipMaxBytes } from "@/modules/library/settings";
import { DomainError } from "@/modules/knowledge/errors";

export const dynamic = "force-dynamic";

/**
 * Package export (founder only): ?bo=<collection code> or ?a=<artwork code>, ho=EXTERNAL|INTERNAL,
 * dang=zip (whole package, size-limited) | manifest (manifest.json only; files then downloaded one by one).
 */
export async function GET(request: NextRequest) {
  const { supabase, role } = await requireMember();
  if (role !== "FOUNDER") return NextResponse.json({ error: "Chỉ nhà sáng lập được xuất gói bàn giao." }, { status: 403 });
  const sp = request.nextUrl.searchParams;
  const args = { collectionCode: sp.get("bo") ?? undefined, masterCode: sp.get("a") ?? undefined, profile: sp.get("ho") === "INTERNAL" ? ("INTERNAL" as const) : ("EXTERNAL" as const), kind: "HANDOVER" as const };
  try {
    if (sp.get("dang") === "manifest") {
      const pkg = await buildPackage(supabase, args);
      await recordExport(supabase, { kind: "HANDOVER", profile: args.profile, ...pkg.target, files: pkg.files.map((f) => ({ path: `${pkg.name}/${f.path}`, sha256: f.sha256, bytes: f.data.length })), manifest: pkg.manifest, status: "COMPLETED" });
      return new NextResponse(JSON.stringify(pkg.manifest, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${pkg.name}-manifest.json"`, "Cache-Control": "no-store" } });
    }
    const { zip, name } = await packageZip(supabase, args, await exportZipMaxBytes(supabase));
    return new NextResponse(new Uint8Array(zip), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}.zip"`, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof DomainError) return NextResponse.json({ error: e.message }, { status: 422 });
    throw e;
  }
}
