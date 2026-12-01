import { NextResponse, type NextRequest } from "next/server";
import { requireMember } from "@/lib/auth";
import { signedOriginalDownload } from "@/modules/artwork/versions";
import { DomainError } from "@/modules/knowledge/errors";

export const dynamic = "force-dynamic";

/** Original (uncompressed) download for members: redirects to a 5-minute signed URL of the private object. */
export async function GET(request: NextRequest) {
  const { supabase } = await requireMember();
  const versionId = request.nextUrl.searchParams.get("v") ?? "";
  try {
    const url = await signedOriginalDownload(supabase, versionId);
    if (!url) return NextResponse.json({ error: "Không tìm thấy tệp." }, { status: 404 });
    return NextResponse.redirect(url);
  } catch (e) {
    if (e instanceof DomainError) return NextResponse.json({ error: e.message }, { status: 404 });
    throw e;
  }
}
