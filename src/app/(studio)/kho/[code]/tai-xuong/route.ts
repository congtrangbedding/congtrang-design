import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireMember } from "@/lib/auth";
import { candidateStorage } from "@/lib/storage/supabase";
import { loadLibrary, recordExport } from "@/modules/library/library";
import { PRODUCTION_FEATURES_RETIRED, getPrintSpecs, productionDerivative } from "@/modules/library/print-spec";
import { DomainError } from "@/modules/knowledge/errors";

export const dynamic = "force-dynamic";

/**
 * Founder-authorised export of ONE approved Master Artwork.
 *   loai=goc       → immutable original (redirect to a 5-minute signed URL; bytes never re-encoded)
 *   loai=xem-truoc → compressed WebP preview (signed URL)
 *   loai=san-xuat  → production derivative for a configured supplier spec (downscale only)
 * Every export is recorded; revoked / archived artwork cannot be exported officially.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { supabase, role } = await requireMember();
  if (role !== "FOUNDER") return NextResponse.json({ error: "Chỉ nhà sáng lập được xuất artwork." }, { status: 403 });
  const kind = request.nextUrl.searchParams.get("loai") ?? "goc";
  const m = (await loadLibrary(supabase)).find((x) => x.code === code);
  if (!m || !m.approval || m.status !== "ACTIVE") return NextResponse.json({ error: "Artwork không ở trạng thái đã phê duyệt." }, { status: 409 });
  const v = m.approval.version;
  const ext = v.mimeType === "image/jpeg" ? "jpg" : v.mimeType === "image/webp" ? "webp" : "png";
  const store = candidateStorage(supabase);
  try {
    if (kind === "goc" || kind === "xem-truoc") {
      const key = kind === "goc" ? v.storageKey : v.previewKey;
      const filename = kind === "goc" ? `${m.code}.${ext}` : `${m.code}-preview.webp`;
      const urls = await store.signedUrls([key], 300, { download: filename });
      if (!urls[key]) return NextResponse.json({ error: "Không tìm thấy tệp." }, { status: 404 });
      await recordExport(supabase, { kind: kind === "goc" ? "ORIGINAL" : "PREVIEW", profile: "INTERNAL", masterId: m.id, files: [{ path: filename, sha256: kind === "goc" ? m.approval.sha256 : "", bytes: kind === "goc" ? v.fileSizeBytes : 0 }], status: "COMPLETED" });
      return NextResponse.redirect(urls[key]!);
    }
    if (kind === "san-xuat") {
      // Phase 05.3: production derivatives are the factory's responsibility (retired; history kept).
      if (PRODUCTION_FEATURES_RETIRED) return NextResponse.json({ error: "Bản sản xuất đã ngừng sử dụng: thông số file in do xưởng sản xuất phụ trách." }, { status: 410 });
      const spec = (await getPrintSpecs(supabase)).find((s) => s.id === request.nextUrl.searchParams.get("spec"));
      if (!spec) return NextResponse.json({ error: "Chưa chọn thông số nhà in." }, { status: 400 });
      const original = await store.get(v.storageKey);
      if (createHash("sha256").update(original).digest("hex") !== m.approval.sha256) throw new DomainError("Tệp gốc không khớp checksum đã phê duyệt.");
      const out = await productionDerivative(original, spec);
      const filename = `${m.code}-${spec.id}.${out.ext}`;
      await recordExport(supabase, { kind: "PRODUCTION", profile: "EXTERNAL", masterId: m.id, files: [{ path: filename, sha256: createHash("sha256").update(out.data).digest("hex"), bytes: out.data.length }], manifest: { spec }, status: "COMPLETED" });
      return new NextResponse(new Uint8Array(out.data), { headers: { "Content-Type": out.mime, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ error: "Loại xuất không hợp lệ." }, { status: 400 });
  } catch (e) {
    const message = e instanceof DomainError ? e.message : "Không xuất được tệp.";
    await recordExport(supabase, { kind: kind === "san-xuat" ? "PRODUCTION" : "ORIGINAL", profile: "INTERNAL", masterId: m.id, files: [], status: "FAILED", error: message }).catch(() => undefined);
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
