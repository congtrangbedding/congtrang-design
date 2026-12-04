"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { uploadManualVariantAction } from "@/app/(studio)/bo-nho/normalize-actions";
import { useReferenceTabs } from "@/components/reference-tabs";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/form-controls";
import { LoadingButton } from "@/components/ui/loading";
import type { ProviderStatus } from "@/modules/dna/view";
import { IMAGE_TYPE_LABEL, SHAPE_LABEL, type ImageType, type ProductShape } from "@/modules/normalize/shape-detect";
import { RegionEditor } from "./region-editor";

export type ImageProfile = { imageType: ImageType | null; productShape: ProductShape | null; source: string | null; confidence: number | null };

/**
 * Tab "Chuẩn hóa ảnh" (Smart Artwork Extractor V2.0): the editor does local detection, shape, region, live preview, QC
 * and ONE confirmation (type + shape + method + region + transform + output). A flat replacement image (occluded
 * product) lives under the advanced options. Reference id, title, evaluations, Smart Scores, originals and DNA history
 * are never touched.
 */
export function NormalizeWorkbench({
  referenceId,
  imageUrl,
  imageWidth,
  imageHeight,
  providers,
  canWrite,
  profile,
  onProcessed,
}: {
  referenceId: string;
  imageUrl: string | null;
  imageWidth: number;
  imageHeight: number;
  providers: ProviderStatus[];
  canWrite: boolean;
  profile: ImageProfile;
  onProcessed?: () => boolean | void;
}) {
  const router = useRouter();
  const tabs = useReferenceTabs();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);

  return (
    <div className="flex flex-col gap-3" data-testid="normalize-workbench">
      {profile.imageType || profile.productShape ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid="image-profile">
          Đã xác nhận trước đó:
          {profile.imageType ? <Badge variant="outline">{IMAGE_TYPE_LABEL[profile.imageType]}</Badge> : null}
          {profile.productShape ? <Badge variant="outline">{SHAPE_LABEL[profile.productShape]}</Badge> : null}
        </div>
      ) : null}
      <RegionEditor
        referenceId={referenceId}
        imageUrl={imageUrl}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        providers={providers}
        canWrite={canWrite}
        initialShape={profile.productShape ?? null}
        imageType={profile.imageType ?? null}
        // After a saved normalized image: move to the DNA tab (nothing is run there; analysis stays a user action).
        onProcessed={onProcessed ?? (() => tabs?.advance("dna") ?? false)}
        advancedExtra={
          canWrite ? (
            <div className="flex flex-wrap items-end gap-2 rounded-[var(--radius-control)] border border-dashed border-border p-3" data-testid="manual-variant">
              <span className="w-full font-medium">Sản phẩm bị che hoặc không tách được? Tải artwork phẳng thay thế (phiên bản mới, ảnh gốc giữ nguyên)</span>
              <Input type="file" accept="image/png,image/jpeg,image/webp" className="h-auto w-72 py-1" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Ảnh phẳng thay thế" />
              <LoadingButton
                type="button"
                size="sm"
                variant="outline"
                pending={pending}
                pendingLabel="Đang lưu…"
                disabled={!file}
                onClick={() =>
                  start(async () => {
                    const fd = new FormData();
                    fd.set("referenceId", referenceId);
                    fd.set("file", file!);
                    fd.set("productShape", profile.productShape ?? "UNKNOWN");
                    const r = await uploadManualVariantAction(fd);
                    setMessage({ ok: r.ok, text: r.ok ? (r.message ?? "Đã lưu.") : r.message });
                    if (r.ok) {
                      setFile(null);
                      if (!tabs?.advance("dna")) router.refresh();
                    }
                  })
                }
                data-testid="manual-variant-upload"
              >
                Lưu ảnh phẳng thay thế
              </LoadingButton>
              {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}
            </div>
          ) : null
        }
      />
    </div>
  );
}
