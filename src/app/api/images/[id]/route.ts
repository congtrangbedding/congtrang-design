import sharp from "sharp";
import { getDb } from "@/lib/db";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const VARIANT_WIDTH = { preview: 900, large: 2000 } as const;

/**
 * Serves private reference images. Files live outside /public and are only reachable
 * through this route, by database id (never by path). Original bytes are returned
 * unchanged for variant=original; previews are resized copies generated on the fly.
 * NOTE: no user authentication yet (Phase 05). The app must run on localhost only.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const variant = new URL(request.url).searchParams.get("variant") ?? "preview";
  if (variant !== "preview" && variant !== "large" && variant !== "original") {
    return new Response("Biến thể không hợp lệ", { status: 400 });
  }

  const ref = await getDb().referenceArtwork.findUnique({
    where: { id },
    select: { storageKey: true, mimeType: true, imageStatus: true, originalFilename: true },
  });
  if (!ref || ref.imageStatus !== "UPLOADED" || !ref.storageKey || !ref.mimeType) {
    return new Response("Không tìm thấy ảnh", { status: 404 });
  }

  const original = await getStorage().get(ref.storageKey);
  const headers = new Headers({
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
  });

  if (variant === "original") {
    headers.set("Content-Type", ref.mimeType);
    const ascii = (ref.originalFilename ?? "original").replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
    headers.set(
      "Content-Disposition",
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(ref.originalFilename ?? "original")}`,
    );
    return new Response(new Uint8Array(original), { headers });
  }

  const resized = await sharp(original)
    .rotate()
    .resize({ width: VARIANT_WIDTH[variant], withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer();
  headers.set("Content-Type", "image/webp");
  return new Response(new Uint8Array(resized), { headers });
}
