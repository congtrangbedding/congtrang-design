"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import { confirmAndProcessRegionAction, confirmRegionAction, detectRegionAction, estimateRegionDetectionAction } from "@/app/(studio)/bo-nho/normalize-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import type { ProviderStatus } from "@/modules/dna/view";
import type { RegionDetection } from "@/modules/normalize/detect";
import { METHOD_LABEL, applyRegion, defaultRegion, estimateQuadAspect, orderCorners, type Pt, type Region, type RegionMethod } from "@/modules/normalize/geometry";

const METHODS: RegionMethod[] = ["PERSPECTIVE_QUAD", "RECT_CROP", "ELLIPSE_MASK", "POLYGON_MASK", "FLAT_COPY"];
const CHECKER = { backgroundImage: "repeating-conic-gradient(#e5e5e5 0% 25%, #ffffff 0% 50%)", backgroundSize: "16px 16px" };
const clamp = (v: number) => Math.min(1, Math.max(0, v));
type Handle = { key: string; p: Pt };
type Product = RegionDetection["products"][number];

/** Turns an AI suggestion into an editable region (never applied without the user's review and confirmation). */
export function regionFromSuggestion(p: Product, imageAspect: number): Region {
  const rect = { x: p.bbox.x, y: p.bbox.y, w: Math.min(p.bbox.w, 1 - p.bbox.x), h: Math.min(p.bbox.h, 1 - p.bbox.y) };
  if (p.shape === "RECTANGLE" && p.corners) return { method: "PERSPECTIVE_QUAD", corners: p.corners, outputAspect: Math.round(estimateQuadAspect(orderCorners(p.corners.map((c) => ({ x: c.x * imageAspect, y: c.y })))) * 100) / 100 };
  if (p.shape === "ROUND" || p.shape === "OVAL") return { method: "ELLIPSE_MASK", rect, fitCircle: false };
  if (p.polygon.length >= 3) return { method: "POLYGON_MASK", points: p.polygon };
  return { method: "RECT_CROP", rect };
}

export function RegionEditor({
  referenceId,
  imageUrl,
  imageWidth,
  imageHeight,
  providers,
  canWrite,
  onConfirmLocal,
}: {
  /** Saved reference. Omitted for an unsaved upload (local mode). */
  referenceId?: string;
  imageUrl: string | null;
  imageWidth: number;
  imageHeight: number;
  providers: ProviderStatus[];
  canWrite: boolean;
  /**
   * Local mode (reference creation): the confirmed region is handed back instead of being stored. It is stored with
   * the reference only when the user saves it; the server re-renders it from the original with the same code.
   */
  onConfirmLocal?: (region: Region) => void;
}) {
  const router = useRouter();
  const aspect = imageWidth / imageHeight;
  const [region, setRegion] = useState<Region>(defaultRegion("PERSPECTIVE_QUAD", aspect));
  const [zoom, setZoom] = useState(1);
  const [addPoints, setAddPoints] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [provider, setProvider] = useState(providers.find((p) => p.ready)?.id ?? "");
  const [estimate, setEstimate] = useState<string | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [detection, setDetection] = useState<{ id: string; result: RegionDetection | null; label: string } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const paid = providers.find((p) => p.id === provider)?.isPaid ?? false;

  if (!imageUrl) return <p className="text-sm text-muted-foreground">Chưa có ảnh gốc: hãy tải ảnh gốc thật trước.</p>;

  const toNorm = (e: { clientX: number; clientY: number }): Pt => {
    const r = stage.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const change = (r: Region) => {
    setRegion(r);
    setPreview(null);
    setConfirmed(false);
  };

  const handles = (): Handle[] => {
    switch (region.method) {
      case "PERSPECTIVE_QUAD":
        return region.corners.map((p, i) => ({ key: `c${i}`, p }));
      case "RECT_CROP":
      case "ELLIPSE_MASK": {
        const { x, y, w, h } = region.rect;
        return [
          { key: "tl", p: { x, y } },
          { key: "tr", p: { x: x + w, y } },
          { key: "br", p: { x: x + w, y: y + h } },
          { key: "bl", p: { x, y: y + h } },
        ];
      }
      case "POLYGON_MASK":
        return region.points.map((p, i) => ({ key: `p${i}`, p }));
      case "FLAT_COPY":
        return [];
    }
  };

  const moveHandle = (key: string, p: Pt) => {
    if (region.method === "PERSPECTIVE_QUAD") change({ ...region, corners: region.corners.map((c, i) => (`c${i}` === key ? p : c)) });
    else if (region.method === "POLYGON_MASK") change({ ...region, points: region.points.map((c, i) => (`p${i}` === key ? p : c)) });
    else if (region.method === "RECT_CROP" || region.method === "ELLIPSE_MASK") {
      const { x, y, w, h } = region.rect;
      let x0 = x, y0 = y, x1 = x + w, y1 = y + h;
      if (key.includes("l")) x0 = p.x;
      if (key.includes("r")) x1 = p.x;
      if (key.includes("t")) y0 = p.y;
      if (key.includes("b")) y1 = p.y;
      const rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(0.01, Math.abs(x1 - x0)), h: Math.max(0.01, Math.abs(y1 - y0)) };
      change({ ...region, rect: { ...rect, w: Math.min(rect.w, 1 - rect.x), h: Math.min(rect.h, 1 - rect.y) } });
    }
  };

  const estimatedAspect = region.method === "PERSPECTIVE_QUAD" ? estimateQuadAspect(orderCorners(region.corners.map((c) => ({ x: c.x * imageWidth, y: c.y * imageHeight })))) : null;

  const makePreview = async () => {
    setMessage(null);
    try {
      const blob = await (await fetch(imageUrl)).blob();
      const bmp = await createImageBitmap(blob);
      const s = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * s);
      c.height = Math.round(bmp.height * s);
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const src = ctx.getImageData(0, 0, c.width, c.height);
      const out = applyRegion({ data: src.data, width: src.width, height: src.height }, region, 900);
      const oc = document.createElement("canvas");
      oc.width = out.width;
      oc.height = out.height;
      oc.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
      setPreview(oc.toDataURL("image/png"));
    } catch (e) {
      setMessage({ ok: false, text: `Không tạo được bản xem trước trong trình duyệt (${e instanceof Error ? e.message : "lỗi"}). Bạn vẫn có thể lưu: máy chủ xử lý từ ảnh gốc.` });
    }
  };

  const local = Boolean(onConfirmLocal) || !referenceId;
  const submit = (processNow: boolean) =>
    start(async () => {
      if (!referenceId) return;
      const args = { referenceId, region, detectionId: detection?.id ?? null, confirmed };
      const r = processNow ? await confirmAndProcessRegionAction(args) : await confirmRegionAction(args);
      setMessage({ ok: r.ok, text: r.ok ? (r.message ?? "Đã lưu.") : r.message });
      if (r.ok) {
        setConfirmed(false);
        router.refresh();
      }
    });

  const shape = () => {
    switch (region.method) {
      case "PERSPECTIVE_QUAD":
        return <polygon points={orderCorners(region.corners).map((p) => `${p.x},${p.y}`).join(" ")} />;
      case "RECT_CROP":
        return <rect x={region.rect.x} y={region.rect.y} width={region.rect.w} height={region.rect.h} />;
      case "ELLIPSE_MASK":
        return <ellipse cx={region.rect.x + region.rect.w / 2} cy={region.rect.y + region.rect.h / 2} rx={region.rect.w / 2} ry={region.rect.h / 2} />;
      case "POLYGON_MASK":
        return <polygon points={region.points.map((p) => `${p.x},${p.y}`).join(" ")} />;
      case "FLAT_COPY":
        return <rect x={0} y={0} width={1} height={1} />;
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="region-editor">
      <div className="flex flex-wrap gap-2">
        {METHODS.map((m) => (
          <Button key={m} type="button" size="sm" variant={region.method === m ? "default" : "outline"} onClick={() => change(defaultRegion(m, aspect))} data-testid={`method-${m}`}>
            {METHOD_LABEL[m]}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span>Zoom</span>
            <input type="range" min={1} max={4} step={0.25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" />
            <span>{Math.round(zoom * 100)}%</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => change(defaultRegion(region.method, aspect))} data-testid="region-reset">
              Đặt lại vùng chọn
            </Button>
            {region.method === "POLYGON_MASK" ? (
              <>
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={addPoints} onChange={(e) => setAddPoints(e.target.checked)} /> Bấm vào ảnh để thêm điểm
                </label>
                <Button type="button" size="sm" variant="ghost" disabled={region.points.length <= 3} onClick={() => change({ ...region, points: region.points.slice(0, -1) })}>
                  Xóa điểm cuối
                </Button>
              </>
            ) : null}
          </div>
          <div className="max-h-[70vh] overflow-auto rounded-[var(--radius-control)] border border-border bg-muted">
            <div
              ref={stage}
              className="relative touch-none select-none"
              style={{ width: `${zoom * 100}%` }}
              onPointerMove={(e: ReactPointerEvent) => drag && moveHandle(drag, toNorm(e))}
              onPointerUp={() => setDrag(null)}
              onPointerLeave={() => setDrag(null)}
              onClick={(e) => {
                if (region.method === "POLYGON_MASK" && addPoints && !drag && region.points.length < 64) change({ ...region, points: [...region.points, toNorm(e)] });
              }}
              data-testid="region-stage"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private image */}
              <img src={imageUrl} alt="Ảnh gốc" className="block w-full" draggable={false} />
              <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
                <g fill="rgba(42,95,70,0.18)" stroke="#2a5f46" strokeWidth={2} vectorEffect="non-scaling-stroke">
                  {shape()}
                </g>
              </svg>
              {handles().map((h) => (
                <button
                  key={h.key}
                  type="button"
                  aria-label={`Điểm ${h.key}`}
                  className="absolute size-4 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-[#2a5f46] shadow"
                  style={{ left: `${h.p.x * 100}%`, top: `${h.p.y * 100}%` }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                    setDrag(h.key);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  data-testid={`handle-${h.key}`}
                />
              ))}
            </div>
          </div>
          {region.method === "PERSPECTIVE_QUAD" ? (
            <div className="flex flex-wrap items-end gap-2 text-xs">
              <label className="flex flex-col gap-1">
                Tỷ lệ đầu ra (rộng / cao), do bạn xác nhận
                <Input type="number" step="0.01" min={0.1} max={10} value={region.outputAspect} onChange={(e) => change({ ...region, outputAspect: Math.min(10, Math.max(0.1, Number(e.target.value) || 1)) })} className="w-28" data-testid="output-aspect" />
              </label>
              <Button type="button" size="sm" variant="outline" onClick={() => change({ ...region, outputAspect: Math.round(estimatedAspect! * 100) / 100 })}>
                Dùng tỷ lệ ước tính ({estimatedAspect!.toFixed(2)})
              </Button>
              {[1.5, 1, 3, 0.67].map((a) => (
                <Button key={a} type="button" size="sm" variant="ghost" onClick={() => change({ ...region, outputAspect: a })}>
                  {a === 1.5 ? "3:2" : a === 1 ? "1:1" : a === 3 ? "3:1" : "2:3"}
                </Button>
              ))}
              <span className="text-muted-foreground">Ứng dụng không suy ra kích thước cm từ ảnh.</span>
            </div>
          ) : null}
          {region.method === "ELLIPSE_MASK" ? (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={region.fitCircle} onChange={(e) => change({ ...region, fitCircle: e.target.checked })} /> Thảm tròn: hiệu chỉnh về hình tròn (xấp xỉ, chỉ khi bạn chắc chắn sản phẩm là hình tròn)
            </label>
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          <div className="rounded-[var(--radius-control)] border border-dashed border-primary/40 p-3 text-xs">
            <div className="mb-2 font-medium">AI đề xuất vùng sản phẩm (tuỳ chọn)</div>
            {local ? (
              <p className="text-muted-foreground">Ảnh chưa được lưu: hãy chọn vùng thủ công. AI đề xuất vùng có trên trang chi tiết sau khi lưu tham chiếu.</p>
            ) : providers.some((p) => p.ready) ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={provider} onChange={(e) => { setProvider(e.target.value); setEstimate(null); setConfirmPaid(false); }} className="w-56" data-testid="detect-provider">
                    {providers.filter((p) => p.ready).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                  <Button type="button" size="sm" variant="outline" disabled={pending || !canWrite} onClick={() => start(async () => {
                    const r = await estimateRegionDetectionAction(provider);
                    setEstimate(r.ok ? (r.data.isPaid ? `Ước tính ~${r.data.costVnd?.toLocaleString("vi-VN") ?? "?"} VND (ESTIMATED)${r.data.note ? ` · ${r.data.note}` : ""}` : "MOCK: không tính phí, không phải AI thật.") : r.message);
                  })}>
                    Ước tính chi phí
                  </Button>
                </div>
                {estimate ? <span>{estimate}</span> : null}
                {paid ? (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={confirmPaid} onChange={(e) => setConfirmPaid(e.target.checked)} /> Tôi đồng ý chi phí ước tính
                  </label>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  disabled={pending || !canWrite || (paid && !confirmPaid)}
                  data-testid="detect-run"
                  onClick={() =>
                    start(async () => {
                      if (!referenceId) return;
                      const r = await detectRegionAction({ referenceId, provider, requestKey: `region-${crypto.randomUUID()}`, confirmPaid, force: false });
                      setConfirmPaid(false);
                      if (!r.ok) return setMessage({ ok: false, text: r.message });
                      setDetection({ id: r.data.id, result: r.data.result, label: `${r.data.provider}${r.data.model ? ` · ${r.data.model}` : ""}${r.data.cached ? " · dùng lại" : ""}` });
                      setMessage(r.data.result ? { ok: true, text: "AI đã đề xuất vùng. Hãy kiểm tra và chỉnh lại trước khi lưu." } : { ok: false, text: r.data.incompleteReason ?? "Không có đề xuất." });
                    })
                  }
                >
                  AI đề xuất vùng sản phẩm
                </Button>
              </div>
            ) : (
              <p className="text-muted-foreground">Chưa có nhà cung cấp AI sẵn sàng: chọn vùng thủ công.</p>
            )}
            {detection?.result ? (
              <div className="mt-2 flex flex-col gap-2" data-testid="detection-result">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={detection.label.startsWith("MOCK") ? "warning" : "outline"}>{detection.label}</Badge>
                  <span>Loại ảnh: {detection.result.imageType}</span>
                  {detection.result.multipleProducts ? <Badge variant="warning">Nhiều sản phẩm: chọn đúng một</Badge> : null}
                </div>
                {detection.result.products.map((p, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2 rounded border border-border p-2">
                    <span className="font-medium">{p.label || `Sản phẩm ${i + 1}`}</span>
                    <span>{p.shape} · tin cậy {p.confidence}</span>
                    {p.occluded ? <Badge variant="warning">Bị che một phần: không phục dựng</Badge> : null}
                    <Button type="button" size="sm" variant="secondary" onClick={() => change(regionFromSuggestion(p, aspect))} data-testid={`use-suggestion-${i}`}>
                      Dùng đề xuất này
                    </Button>
                    {p.notes ? <span className="w-full text-muted-foreground">{p.notes}</span> : null}
                  </div>
                ))}
                {detection.result.limitations.map((l, i) => (
                  <span key={i} className="text-muted-foreground">• {l}</span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Button type="button" variant="outline" size="sm" onClick={makePreview} data-testid="region-preview">
              Xem trước kết quả
            </Button>
            {preview ? (
              <div className="rounded-[var(--radius-control)] border border-border p-2" style={CHECKER}>
                {/* eslint-disable-next-line @next/next/no-img-element -- local data URL */}
                <img src={preview} alt="Xem trước artwork chuẩn hóa" className="mx-auto max-h-80" data-testid="region-preview-image" />
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Chỉ lấy lại điểm ảnh có sẵn: không vẽ lại nhân vật, không sửa chữ, không đổi màu, không thêm HOMIES, không phục dựng vùng bị che. Ảnh gốc giữ nguyên; kết quả là
              tham chiếu chuẩn hóa, không phải Master Artwork.
            </p>
          </div>

          {canWrite && local ? (
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="region-confirm" /> Tôi đã kiểm tra vùng chọn và tỷ lệ
              </label>
              <Button
                type="button"
                disabled={!confirmed}
                onClick={() => {
                  onConfirmLocal?.(region);
                  setMessage({ ok: true, text: "Đã xác nhận vùng sản phẩm. Vùng này được dùng để phân tích và được lưu cùng tham chiếu khi bạn bấm “Lưu tham chiếu”." });
                }}
                data-testid="region-use-local"
              >
                Dùng vùng sản phẩm này
              </Button>
            </div>
          ) : canWrite ? (
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="region-confirm" /> Tôi đã kiểm tra vùng chọn và tỷ lệ
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={pending || !confirmed} onClick={() => submit(true)} data-testid="region-process">
                  {pending ? "Đang xử lý…" : "Lưu vùng chọn và tạo ảnh chuẩn hóa"}
                </Button>
                <Button type="button" variant="outline" disabled={pending || !confirmed} onClick={() => submit(false)} data-testid="region-save-only">
                  Chỉ lưu vùng chọn (xử lý hàng loạt sau)
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Tài khoản chỉ xem: không chuẩn hóa ảnh.</p>
          )}
          {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}
        </div>
      </div>
    </div>
  );
}
