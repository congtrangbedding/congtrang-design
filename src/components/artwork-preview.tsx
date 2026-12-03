"use client";

import { ImageOff } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Artwork preview at its true aspect ratio. `src` is a short-lived signed URL for a
 * WebP preview from the private "homies-previews" bucket (never the original file).
 */
export function ArtworkPreview({
  src,
  title,
  imageStatus,
  width,
  height,
  className,
  size = "card",
}: {
  src: string | undefined;
  title: string;
  imageStatus: "AWAITING_UPLOAD" | "UPLOADED";
  width: number | null;
  height: number | null;
  className?: string;
  size?: "card" | "large";
}) {
  // A signed URL can expire or fail: show an explicit fallback instead of a broken image (V1.1 loading system).
  const [failed, setFailed] = useState<string | null>(null);
  if (imageStatus !== "UPLOADED" || !width || !height || !src || failed === src) {
    return (
      <div
        className={cn(
          "flex aspect-[3/2] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted text-muted-foreground",
          className,
        )}
      >
        <ImageOff className="size-6" aria-hidden />
        <span className="text-xs" data-testid={imageStatus === "UPLOADED" ? "image-fallback" : undefined}>
          {imageStatus === "UPLOADED" ? "Không tải được bản xem trước" : "Chờ tải ảnh gốc"}
        </span>
      </div>
    );
  }
  return (
    <div className={cn("overflow-hidden rounded-lg bg-muted", size === "card" && "aspect-[3/2]", className)}>
      {/* Signed private URL: next/image optimisation is intentionally not used. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={title}
        width={width}
        height={height}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(src)}
        // An image that already failed before hydration never fires onError again: detect it once attached.
        ref={(el) => {
          if (el && el.complete && el.naturalWidth === 0 && el.currentSrc) setFailed(src);
        }}
        className={cn("h-full w-full", size === "card" ? "object-contain" : "h-auto")}
      />
    </div>
  );
}
