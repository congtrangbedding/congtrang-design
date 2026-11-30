import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** Artwork preview at its true aspect ratio, served from the private image route. */
export function ArtworkPreview({
  id,
  title,
  imageStatus,
  width,
  height,
  className,
  size = "card",
}: {
  id: string;
  title: string;
  imageStatus: "AWAITING_UPLOAD" | "UPLOADED";
  width: number | null;
  height: number | null;
  className?: string;
  size?: "card" | "large";
}) {
  if (imageStatus !== "UPLOADED" || !width || !height) {
    return (
      <div
        className={cn(
          "flex aspect-[3/2] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted text-muted-foreground",
          className,
        )}
      >
        <ImageOff className="size-6" aria-hidden />
        <span className="text-xs">Chờ tải ảnh gốc</span>
      </div>
    );
  }
  return (
    <div className={cn("overflow-hidden rounded-lg bg-muted", size === "card" && "aspect-[3/2]", className)}>
      {/* Private route, dynamic content: next/image optimisation is intentionally not used. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/images/${id}?variant=${size === "large" ? "large" : "preview"}`}
        alt={title}
        width={width}
        height={height}
        loading="lazy"
        className={cn("h-full w-full", size === "card" ? "object-contain" : "h-auto")}
      />
    </div>
  );
}
