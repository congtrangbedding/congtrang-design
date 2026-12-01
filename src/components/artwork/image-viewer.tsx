"use client";

import { Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Large preview with a full-screen view and zoom. Uses short-lived signed URLs of the WebP preview. */
export function ImageViewer({ src, alt, testId }: { src: string | null; alt: string; testId?: string }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  if (!src) return <div className="flex aspect-[3/2] items-center justify-center rounded-md border bg-muted text-xs text-muted-foreground">Không có ảnh xem trước</div>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="group relative block w-full overflow-hidden rounded-md border bg-muted" data-testid={testId}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="w-full object-contain" />
        <span className="absolute right-2 top-2 rounded bg-black/50 p-1 text-white opacity-0 transition group-hover:opacity-100">
          <Maximize2 className="size-4" aria-hidden />
          <span className="sr-only">Xem toàn màn hình</span>
        </span>
      </button>
      {open ? (
        <div role="dialog" aria-modal="true" aria-label={alt} className="fixed inset-0 z-50 flex flex-col bg-black/90" data-testid="image-lightbox">
          <div className="flex items-center justify-end gap-2 p-3">
            <Button type="button" size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} aria-label="Thu nhỏ">
              <ZoomOut className="size-4" aria-hidden />
            </Button>
            <span className="text-xs text-white">{Math.round(zoom * 100)}%</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label="Phóng to">
              <ZoomIn className="size-4" aria-hidden />
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => { setOpen(false); setZoom(1); }} aria-label="Đóng">
              <X className="size-4" aria-hidden />
            </Button>
          </div>
          <div className="flex-1 overflow-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={alt} style={{ width: `${zoom * 100}%`, maxWidth: "none" }} className="mx-auto" />
          </div>
        </div>
      ) : null}
    </>
  );
}
