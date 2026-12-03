"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { detectShapeLocalAction, setImageProfileAction, uploadManualVariantAction } from "@/app/(studio)/bo-nho/normalize-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { LoadingButton } from "@/components/ui/loading";
import type { ProviderStatus } from "@/modules/dna/view";
import { IMAGE_TYPES, IMAGE_TYPE_LABEL, PRODUCT_SHAPES, SHAPE_CONFIDENCE_OK, SHAPE_LABEL, type ImageType, type ProductShape, type ShapeDetection } from "@/modules/normalize/shape-detect";
import { useReferenceTabs } from "@/components/reference-tabs";
import { RegionEditor } from "./region-editor";

export type ImageProfile = { imageType: ImageType | null; productShape: ProductShape | null; source: string | null; confidence: number | null };

/**
 * Existing reference repair (V1.2): confirmed image type + product shape, free local Smart Shape Detection (applied
 * to the editor as an editable suggestion), the region editor, and a manual flat-image upload as a new version.
 * Reference id, title, collection, tags, evaluations, Smart Scores, Golden code, originals and DNA history are kept.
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
  onProcessed?: () => void;
}) {
  const router = useRouter();
  const tabs = useReferenceTabs();
  const [pending, start] = useTransition();
  const [detection, setDetection] = useState<ShapeDetection | null>(null);
  const [applied, setApplied] = useState(0);
  const [type, setType] = useState<ImageType>(profile.imageType ?? "UNKNOWN");
  const [shape, setShape] = useState<ProductShape>(profile.productShape ?? "UNKNOWN");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);

  const detect = () =>
    start(async () => {
      setMessage(null);
      const r = await detectShapeLocalAction(referenceId);
      if (!r.ok) return setMessage({ ok: false, text: r.message });
      setDetection(r.data);
      setType(r.data.imageType);
      setShape(r.data.shape);
    });

  const saveProfile = (source: "USER" | "LOCAL") =>
    start(async () => {
      const r = await setImageProfileAction({ referenceId, imageType: type, productShape: shape, source, confidence: source === "LOCAL" ? (detection?.confidence ?? null) : null });
      setMessage({ ok: r.ok, text: r.ok ? (r.message ?? "Đã lưu.") : r.message });
      if (r.ok) router.refresh();
    });

  return (
    <div className="flex flex-col gap-5" data-testid="normalize-workbench">
      <div className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-border p-3 text-xs" data-testid="image-profile">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Loại ảnh và hình dạng sản phẩm:</span>
          {profile.imageType ? <Badge variant="outline">{IMAGE_TYPE_LABEL[profile.imageType]}</Badge> : <Badge variant="warning">Cần xác nhận</Badge>}
          {profile.productShape ? <Badge variant="outline">{SHAPE_LABEL[profile.productShape]}</Badge> : null}
          {profile.source ? <span className="text-muted-foreground">nguồn: {profile.source === "USER" ? "bạn xác nhận" : profile.source === "LOCAL" ? "nhận diện cục bộ" : profile.source}</span> : null}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <LoadingButton type="button" size="sm" variant="outline" pending={pending && !file} pendingLabel="Đang nhận diện…" onClick={detect} data-testid="detect-local">
            Nhận diện hình dạng tự động (miễn phí, không dùng AI)
          </LoadingButton>
          <label className="flex flex-col gap-1">
            Loại ảnh
            <Select value={type} onChange={(e) => setType(e.target.value as ImageType)} className="h-8 w-48" disabled={!canWrite} data-testid="profile-type">
              {IMAGE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {IMAGE_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1">
            Hình dạng sản phẩm
            <Select value={shape} onChange={(e) => setShape(e.target.value as ProductShape)} className="h-8 w-40" disabled={!canWrite} data-testid="profile-shape">
              {PRODUCT_SHAPES.map((s) => (
                <option key={s} value={s}>
                  {SHAPE_LABEL[s]}
                </option>
              ))}
            </Select>
          </label>
          {canWrite ? (
            <Button type="button" size="sm" disabled={pending} onClick={() => saveProfile(detection && detection.imageType === type && detection.shape === shape ? "LOCAL" : "USER")} data-testid="profile-save">
              Lưu loại ảnh / hình dạng
            </Button>
          ) : null}
        </div>
        {detection ? (
          <div className="flex flex-col gap-1" data-testid="local-detection">
            <span>
              Nhận diện cục bộ: {IMAGE_TYPE_LABEL[detection.imageType]} · {SHAPE_LABEL[detection.shape]} · độ tin cậy {Math.round(detection.confidence * 100)}%
              {detection.confidence < SHAPE_CONFIDENCE_OK ? " (thấp: cần bạn xem lại)" : ""}
            </span>
            {detection.notes.map((n, i) => (
              <span key={i} className="text-muted-foreground">• {n}</span>
            ))}
            {detection.region.method !== "FLAT_COPY" ? (
              <div>
                <Button type="button" size="sm" variant="secondary" onClick={() => setApplied((v) => v + 1)} data-testid="apply-local-detection">
                  Đưa vùng gợi ý vào trình chọn vùng
                </Button>
              </div>
            ) : (
              <span>Ảnh có vẻ là artwork phẳng: dùng ảnh gốc làm tham chiếu (không cần cắt). Bạn vẫn có thể chọn vùng nếu muốn.</span>
            )}
          </div>
        ) : null}
        {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}
      </div>

      <RegionEditor
        key={applied}
        referenceId={referenceId}
        imageUrl={imageUrl}
        imageWidth={imageWidth}
        imageHeight={imageHeight}
        providers={providers}
        canWrite={canWrite}
        initialRegion={applied && detection ? detection.region : null}
        initialShape={applied && detection ? detection.shape : (profile.productShape ?? null)}
        imageType={type}
        detection={applied && detection ? { source: "LOCAL", confidence: detection.confidence } : null}
        // After a saved normalized image: move to the DNA tab (nothing is run there; analysis stays a user action).
        onProcessed={onProcessed ?? (() => tabs?.advance("dna"))}
      />

      {canWrite ? (
        <div className="flex flex-wrap items-end gap-2 rounded-[var(--radius-control)] border border-dashed border-border p-3 text-xs" data-testid="manual-variant">
          <span className="w-full font-medium">Sản phẩm bị che hoặc không tách được? Tải ảnh phẳng thay thế (phiên bản mới, ảnh gốc giữ nguyên)</span>
          <Input type="file" accept="image/png,image/jpeg,image/webp" className="h-auto w-72 py-1" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Ảnh phẳng thay thế" />
          <LoadingButton
            type="button"
            size="sm"
            variant="outline"
            pending={pending && Boolean(file)}
            pendingLabel="Đang lưu…"
            disabled={!file}
            onClick={() =>
              start(async () => {
                const fd = new FormData();
                fd.set("referenceId", referenceId);
                fd.set("file", file!);
                fd.set("productShape", shape);
                const r = await uploadManualVariantAction(fd);
                setMessage({ ok: r.ok, text: r.ok ? (r.message ?? "Đã lưu.") : r.message });
                if (r.ok) {
                  setFile(null);
                  router.refresh();
                  tabs?.advance("dna");
                }
              })
            }
            data-testid="manual-variant-upload"
          >
            Lưu ảnh phẳng thay thế
          </LoadingButton>
        </div>
      ) : null}
    </div>
  );
}
