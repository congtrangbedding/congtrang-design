"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import { confirmAndProcessRegionAction, confirmRegionAction, detectRegionAction, estimateRegionDetectionAction } from "@/app/(studio)/bo-nho/normalize-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import type { ProviderStatus } from "@/modules/dna/view";
import type { RegionDetection } from "@/modules/normalize/detect";
import { METHOD_LABEL, applyRegion, defaultRegion, estimateQuadAspect, geometryProblem, orderCorners, type Pt, type Region, type RegionMethod } from "@/modules/normalize/geometry";
import type { RegionProfile } from "@/modules/normalize/normalize";
import { PRODUCT_SHAPES, SHAPE_LABEL, type ImageType, type ProductShape } from "@/modules/normalize/shape-detect";

const METHODS: RegionMethod[] = ["PERSPECTIVE_QUAD", "RECT_CROP", "ELLIPSE_MASK", "POLYGON_MASK", "FLAT_COPY"];
/** Common product ratios (width / height). The photo frame never decides the product ratio. */
export const RATIO_PRESETS: { label: string; value: number }[] = [
  { label: "3:2", value: 1.5 },
  { label: "1:1", value: 1 },
  { label: "3:1", value: 3 },
  { label: "2:3", value: 0.67 },
];
type ImageLoad = "LOADING" | "LOADED" | "ERROR";
const CHECKER = { backgroundImage: "repeating-conic-gradient(#e5e5e5 0% 25%, #ffffff 0% 50%)", backgroundSize: "16px 16px" };
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/**
 * `vector-effect` is NOT inherited: it must be set on each shape. Set on the parent <g> only, a 2-unit stroke in the
 * 0–1 viewBox is twice the image size and covers the whole photo with an opaque colour (the "green stage" bug).
 */
const NS = { vectorEffect: "non-scaling-stroke" } as const;
type Handle = { key: string; p: Pt };
type Product = RegionDetection["products"][number];

/** Default method for a confirmed product shape (the user can still choose another method). */
export const methodForShape = (s: ProductShape): RegionMethod => (s === "ROUND" || s === "OVAL" ? "ELLIPSE_MASK" : s === "IRREGULAR" ? "POLYGON_MASK" : "PERSPECTIVE_QUAD");

/** Turns an AI suggestion into an editable region (never applied without the user's review and confirmation). */
export function regionFromSuggestion(p: Product, imageAspect: number): Region {
  const rect = { x: p.bbox.x, y: p.bbox.y, w: Math.min(p.bbox.w, 1 - p.bbox.x), h: Math.min(p.bbox.h, 1 - p.bbox.y) };
  if (p.shape === "RECTANGLE" && p.corners) return { method: "PERSPECTIVE_QUAD", corners: p.corners, outputAspect: Math.round(estimateQuadAspect(orderCorners(p.corners.map((c) => ({ x: c.x * imageAspect, y: c.y })))) * 100) / 100 };
  if (p.shape === "ROUND" || p.shape === "OVAL") return { method: "ELLIPSE_MASK", rect, fitCircle: false };
  if (p.polygon.length >= 3) return { method: "POLYGON_MASK", points: p.polygon };
  return { method: "RECT_CROP", rect };
}

/**
 * Product region editor. Coordinates are normalized (0–1) against the DISPLAYED image, whose real size is read from the
 * loaded image (EXIF-oriented, like the server's sharp().rotate()), so selections never drift with zoom, container
 * size, browser zoom or device pixel ratio. Geometry is validated before anything can be confirmed.
 */
export function RegionEditor({
  referenceId,
  imageUrl,
  imageWidth,
  imageHeight,
  providers,
  canWrite,
  onConfirmLocal,
  initialRegion,
  initialShape,
  imageType,
  detection,
  onProcessed,
}: {
  /** Saved reference. Omitted for an unsaved upload (local mode). */
  referenceId?: string;
  imageUrl: string | null;
  /** Fallback size until the image is loaded (the loaded size wins). */
  imageWidth: number;
  imageHeight: number;
  providers: ProviderStatus[];
  canWrite: boolean;
  /**
   * Local mode (reference creation): the confirmed region and profile are handed back instead of being stored. They are
   * stored with the reference only when the user saves it; the server re-renders from the original with the same code.
   */
  onConfirmLocal?: (region: Region, profile: RegionProfile) => void;
  initialRegion?: Region | null;
  initialShape?: ProductShape | null;
  imageType?: ImageType | null;
  /** Local detection that produced initialRegion (stored for audit when confirmed). */
  detection?: { source: "LOCAL" | "AI"; confidence: number } | null;
  /** Called after a normalized image was saved (the detail page moves to the DNA tab; nothing is executed there). */
  onProcessed?: () => void;
}) {
  const router = useRouter();
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const iw = natural?.w ?? imageWidth;
  const ih = natural?.h ?? imageHeight;
  const aspect = iw / ih;
  const [region, setRegion] = useState<Region>(initialRegion ?? defaultRegion(initialShape ? methodForShape(initialShape) : "PERSPECTIVE_QUAD", aspect));
  const [history, setHistory] = useState<Region[]>([]);
  const [shape, setShape] = useState<ProductShape>(initialShape ?? "UNKNOWN");
  const [incomplete, setIncomplete] = useState(false);
  const [circle, setCircle] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(false);
  const [addPoints, setAddPoints] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [provider, setProvider] = useState(providers.find((p) => p.ready)?.id ?? "");
  const [estimate, setEstimate] = useState<string | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [aiDetection, setAiDetection] = useState<{ id: string; result: RegionDetection | null; label: string } | null>(null);
  // Image lifecycle: the region can only be edited / confirmed on a fully displayed image (never on an empty stage).
  const [load, setLoad] = useState<ImageLoad>("LOADING");
  const [attempt, setAttempt] = useState(0);
  // Product ratio (four-corner flattening): unknown until the user confirms it. The photo ratio is never used.
  const [aspectChosen, setAspectChosen] = useState(false);
  const [customW, setCustomW] = useState("");
  const [customH, setCustomH] = useState("");
  const [previewing, setPreviewing] = useState(false);
  // A new signed URL (page refresh / retry) is a new image: wait for it again before allowing edits.
  const [seenUrl, setSeenUrl] = useState(imageUrl);
  if (seenUrl !== imageUrl) {
    setSeenUrl(imageUrl);
    setLoad("LOADING");
  }
  const stage = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const panFrom = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const paid = providers.find((p) => p.id === provider)?.isPaid ?? false;
  const loaded = load === "LOADED";
  const needsAspect = region.method === "PERSPECTIVE_QUAD" && !aspectChosen;
  const problem = geometryProblem(region) ?? (needsAspect ? "Chưa xác nhận tỷ lệ thật của sản phẩm: chọn 3:2, 1:1, 3:1, 2:3, tỷ lệ ước tính hoặc nhập tỷ lệ tùy chỉnh (tỷ lệ ảnh chụp không phải tỷ lệ sản phẩm)." : null);
  const blocked = Boolean(problem) || !loaded;
  const local = Boolean(onConfirmLocal) || !referenceId;

  const undo = () => {
    setHistory((h) => {
      if (!h.length) return h;
      setRegion(h[h.length - 1]!);
      setPreview(null);
      setConfirmed(false);
      return h.slice(0, -1);
    });
  };

  // Ctrl/Cmd+Z undoes the last change of the region (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!imageUrl) return <p className="text-sm text-muted-foreground">Chưa có ảnh gốc: hãy tải ảnh gốc thật trước.</p>;

  const toNorm = (e: { clientX: number; clientY: number }): Pt => {
    const r = stage.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const change = (r: Region, record = true) => {
    if (record) setHistory((h) => [...h.slice(-29), region]);
    if (r.method !== region.method) setAspectChosen(false);
    setRegion(r);
    setPreview(null);
    setConfirmed(false);
  };
  /** Circle mode: equal radius in PIXELS (the stage is not square), centred on the current ellipse. */
  const toCircle = (r: Region): Region => {
    if (r.method !== "ELLIPSE_MASK") return r;
    const cx = r.rect.x + r.rect.w / 2;
    const cy = r.rect.y + r.rect.h / 2;
    let d = Math.min(r.rect.w * iw, r.rect.h * ih);
    d = Math.min(d, 2 * Math.min(cx, 1 - cx) * iw, 2 * Math.min(cy, 1 - cy) * ih);
    return { ...r, rect: { x: cx - d / iw / 2, y: cy - d / ih / 2, w: d / iw, h: d / ih } };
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
    if (region.method === "PERSPECTIVE_QUAD") change({ ...region, corners: region.corners.map((c, i) => (`c${i}` === key ? p : c)) }, false);
    else if (region.method === "POLYGON_MASK") change({ ...region, points: region.points.map((c, i) => (`p${i}` === key ? p : c)) }, false);
    else if (region.method === "RECT_CROP" || region.method === "ELLIPSE_MASK") {
      const { x, y, w, h } = region.rect;
      let x0 = x, y0 = y, x1 = x + w, y1 = y + h;
      if (key.includes("l")) x0 = p.x;
      if (key.includes("r")) x1 = p.x;
      if (key.includes("t")) y0 = p.y;
      if (key.includes("b")) y1 = p.y;
      const rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(0.01, Math.abs(x1 - x0)), h: Math.max(0.01, Math.abs(y1 - y0)) };
      const next: Region = { ...region, rect: { ...rect, w: Math.min(rect.w, 1 - rect.x), h: Math.min(rect.h, 1 - rect.y) } };
      change(circle ? toCircle(next) : next, false);
    }
  };

  const estimatedAspect = region.method === "PERSPECTIVE_QUAD" ? estimateQuadAspect(orderCorners(region.corners.map((c) => ({ x: c.x * iw, y: c.y * ih })))) : null;
  const profile = (): RegionProfile => ({ productShape: shape, imageType: imageType ?? null, detectionSource: detection ? detection.source : "USER", detectionConfidence: detection?.confidence ?? null, incomplete });

  const chooseAspect = (a: number) => {
    if (region.method !== "PERSPECTIVE_QUAD" || !Number.isFinite(a) || a <= 0) return;
    // Not an undo step: undo restores corners only, never an unconfirmed ratio.
    change({ ...region, outputAspect: Math.min(10, Math.max(0.1, Math.round(a * 100) / 100)) }, false);
    setAspectChosen(true);
  };

  const makePreview = async () => {
    setMessage(null);
    if (problem) return setMessage({ ok: false, text: problem });
    setPreviewing(true);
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
    } finally {
      setPreviewing(false);
    }
  };

  const submit = (processNow: boolean) =>
    start(async () => {
      if (!referenceId) return;
      const args = { referenceId, region, detectionId: aiDetection?.id ?? null, confirmed, profile: profile() };
      const r = processNow ? await confirmAndProcessRegionAction(args) : await confirmRegionAction(args);
      setMessage({ ok: r.ok, text: r.ok ? (r.message ?? "Đã lưu.") : r.message });
      if (r.ok) {
        setConfirmed(false);
        router.refresh();
        if (processNow) onProcessed?.();
      }
    });

  const shapeSvg = () => {
    switch (region.method) {
      case "PERSPECTIVE_QUAD":
        return <polygon {...NS} points={orderCorners(region.corners).map((p) => `${p.x},${p.y}`).join(" ")} />;
      case "RECT_CROP":
        return <rect {...NS} x={region.rect.x} y={region.rect.y} width={region.rect.w} height={region.rect.h} />;
      case "ELLIPSE_MASK":
        return <ellipse {...NS} cx={region.rect.x + region.rect.w / 2} cy={region.rect.y + region.rect.h / 2} rx={region.rect.w / 2} ry={region.rect.h / 2} />;
      case "POLYGON_MASK":
        return <polygon {...NS} points={region.points.map((p) => `${p.x},${p.y}`).join(" ")} />;
      case "FLAT_COPY":
        return <rect {...NS} x={0} y={0} width={1} height={1} />;
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="region-editor">
      <div className="flex flex-wrap items-center gap-2">
        {METHODS.map((m) => (
          <Button key={m} type="button" size="sm" variant={region.method === m ? "default" : "outline"} onClick={() => { setCircle(false); change(defaultRegion(m, aspect)); }} data-testid={`method-${m}`}>
            {METHOD_LABEL[m]}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-2">
          Hình dạng sản phẩm (bạn quyết định)
          <Select value={shape} onChange={(e) => { setShape(e.target.value as ProductShape); setConfirmed(false); }} className="h-8 w-40" data-testid="shape-override">
            {PRODUCT_SHAPES.map((s) => (
              <option key={s} value={s}>
                {SHAPE_LABEL[s]}
              </option>
            ))}
          </Select>
        </label>
        <Button type="button" size="sm" variant="ghost" onClick={() => { setCircle(false); change(defaultRegion(methodForShape(shape), aspect)); }} disabled={shape === "UNKNOWN"}>
          Dùng phương pháp phù hợp hình dạng
        </Button>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={incomplete} onChange={(e) => setIncomplete(e.target.checked)} data-testid="region-incomplete" /> Sản phẩm bị che một phần (không phục dựng)
        </label>
        <span className="text-muted-foreground">Khung ảnh chụp không quyết định hình dạng: ảnh vuông vẫn có thể chứa thảm chữ nhật.</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span>Zoom</span>
            <input type="range" min={1} max={4} step={0.25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" />
            <span>{Math.round(zoom * 100)}%</span>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={pan} onChange={(e) => setPan(e.target.checked)} data-testid="pan-toggle" /> Kéo để di chuyển ảnh
            </label>
            <Button type="button" size="sm" variant="ghost" onClick={undo} disabled={!history.length} data-testid="region-undo" title="Ctrl+Z">
              Hoàn tác
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setCircle(false); change(initialRegion ?? defaultRegion(region.method, aspect)); }} data-testid="region-reset">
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
          {load === "ERROR" ? (
            <Alert variant="destructive" data-testid="region-image-error">
              <div className="flex flex-col gap-2">
                <span>Không tải được ảnh để chọn vùng (đường dẫn ký tên có thể đã hết hạn hoặc mạng bị gián đoạn). Không thể xác nhận vùng chọn khi chưa thấy ảnh.</span>
                <div>
                  <Button type="button" size="sm" variant="outline" onClick={() => { setLoad("LOADING"); setAttempt((a) => a + 1); router.refresh(); }} data-testid="region-image-retry">
                    Tải lại ảnh
                  </Button>
                </div>
              </div>
            </Alert>
          ) : null}
          {load === "LOADING" ? <InlineLoader label="Đang tải ảnh gốc…" className="text-xs" /> : null}
          <div ref={scroller} className={`max-h-[70vh] overflow-auto rounded-[var(--radius-control)] border border-border bg-muted ${load === "ERROR" ? "hidden" : ""}`}>
            <div
              ref={stage}
              className={`relative touch-none select-none ${pan ? "cursor-grab" : ""}`}
              style={{ width: `${zoom * 100}%` }}
              onPointerDown={(e) => {
                if (!pan || !scroller.current) return;
                panFrom.current = { x: e.clientX, y: e.clientY, left: scroller.current.scrollLeft, top: scroller.current.scrollTop };
              }}
              onPointerMove={(e: ReactPointerEvent) => {
                if (pan && panFrom.current && scroller.current) {
                  scroller.current.scrollLeft = panFrom.current.left - (e.clientX - panFrom.current.x);
                  scroller.current.scrollTop = panFrom.current.top - (e.clientY - panFrom.current.y);
                  return;
                }
                if (drag) moveHandle(drag, toNorm(e));
              }}
              onPointerUp={() => {
                panFrom.current = null;
                setDrag(null);
              }}
              onPointerLeave={() => {
                panFrom.current = null;
                setDrag(null);
              }}
              onClick={(e) => {
                if (!pan && region.method === "POLYGON_MASK" && addPoints && !drag && region.points.length < 64) change({ ...region, points: [...region.points, toNorm(e)] });
              }}
              data-testid="region-stage"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL / local object URL */}
              <img
                key={`${imageUrl}#${attempt}`}
                src={imageUrl}
                alt="Ảnh gốc"
                className="block h-auto w-full max-w-none"
                style={{ minHeight: loaded ? undefined : 240 }}
                draggable={false}
                referrerPolicy="no-referrer"
                decoding="async"
                onLoad={(e) => {
                  const el = e.currentTarget;
                  if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                    setNatural({ w: el.naturalWidth, h: el.naturalHeight });
                    setLoad("LOADED");
                  } else setLoad("ERROR");
                }}
                onError={() => setLoad("ERROR")}
                // An image that settled before hydration never fires onLoad / onError again: read its state once attached.
                ref={(el) => {
                  if (!el || !el.complete || load !== "LOADING") return;
                  if (el.naturalWidth > 0) {
                    if (!natural) setNatural({ w: el.naturalWidth, h: el.naturalHeight });
                    setLoad("LOADED");
                  } else if (el.currentSrc) setLoad("ERROR");
                }}
                data-testid="region-image"
                data-state={load}
              />
              {loaded ? (
              <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
                <g fill={problem ? "rgba(179,54,44,0.12)" : "rgba(42,95,70,0.12)"} stroke={problem ? "#b3362c" : "#2a5f46"} strokeWidth={2}>
                  {shapeSvg()}
                </g>
              </svg>
              ) : null}
              {(loaded ? handles() : []).map((h) => (
                <button
                  key={h.key}
                  type="button"
                  aria-label={`Điểm ${h.key}`}
                  className="absolute size-4 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-[#2a5f46] shadow"
                  style={{ left: `${h.p.x * 100}%`, top: `${h.p.y * 100}%` }}
                  onPointerDown={(e) => {
                    if (pan) return;
                    e.stopPropagation();
                    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                    setHistory((hh) => [...hh.slice(-29), region]);
                    setDrag(h.key);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  data-testid={`handle-${h.key}`}
                />
              ))}
            </div>
          </div>
          {problem ? (
            <Alert variant="warning" data-testid="geometry-problem">
              {problem}
            </Alert>
          ) : null}
          {region.method === "PERSPECTIVE_QUAD" ? (
            <div className="flex flex-wrap items-end gap-2 text-xs">
              <span className="w-full font-medium">
                Tỷ lệ thật của sản phẩm (rộng / cao){" "}
                {aspectChosen ? <Badge variant="success" data-testid="aspect-chosen">Đã xác nhận {region.outputAspect.toFixed(2)}</Badge> : <Badge variant="warning" data-testid="aspect-needed">Cần xác nhận</Badge>}
              </span>
              <span className="w-full text-muted-foreground">
                Ảnh nguồn {iw}×{ih}px (tỷ lệ {aspect.toFixed(2)}) chỉ là khung ảnh chụp: thảm bên trong có thể có tỷ lệ khác. Hãy chọn tỷ lệ thật của sản phẩm.
              </span>
              {RATIO_PRESETS.map((r) => (
                <Button key={r.label} type="button" size="sm" variant={aspectChosen && Math.abs(region.outputAspect - r.value) < 0.005 ? "default" : "outline"} onClick={() => chooseAspect(r.value)} data-testid={`aspect-${r.label.replace(":", "-")}`}>
                  {r.label}
                </Button>
              ))}
              <Button type="button" size="sm" variant="ghost" onClick={() => chooseAspect(estimatedAspect!)} data-testid="aspect-estimated">
                Tỷ lệ ước tính từ 4 góc ({estimatedAspect!.toFixed(2)})
              </Button>
              <span className="flex items-end gap-1">
                <label className="flex flex-col gap-1">
                  Tùy chỉnh: rộng
                  <Input type="number" min={1} step="any" value={customW} onChange={(e) => setCustomW(e.target.value)} className="h-8 w-20" data-testid="aspect-custom-w" />
                </label>
                <span className="pb-2">×</span>
                <label className="flex flex-col gap-1">
                  cao
                  <Input type="number" min={1} step="any" value={customH} onChange={(e) => setCustomH(e.target.value)} className="h-8 w-20" data-testid="aspect-custom-h" />
                </label>
                <Button type="button" size="sm" variant="outline" disabled={!(Number(customW) > 0 && Number(customH) > 0)} onClick={() => chooseAspect(Number(customW) / Number(customH))} data-testid="aspect-custom-apply">
                  Dùng tỷ lệ này
                </Button>
              </span>
              <label className="flex flex-col gap-1">
                Tỷ lệ (số)
                <Input type="number" step="0.01" min={0.1} max={10} value={region.outputAspect} onChange={(e) => chooseAspect(Number(e.target.value) || 1)} className="h-8 w-24" data-testid="output-aspect" />
              </label>
              {aspectChosen && Math.abs(region.outputAspect - estimatedAspect!) / estimatedAspect! > 0.25 ? (
                <span className="text-warning">Tỷ lệ chọn khác nhiều so với ước tính: ảnh có thể bị kéo giãn, hãy chắc chắn đây là tỷ lệ thật.</span>
              ) : null}
              <span className="text-muted-foreground">Ứng dụng không suy ra kích thước cm từ ảnh.</span>
            </div>
          ) : null}
          {region.method === "ELLIPSE_MASK" ? (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={circle} onChange={(e) => { setCircle(e.target.checked); if (e.target.checked) change(toCircle(region)); }} data-testid="method-CIRCLE" /> Thảm tròn: khóa hình tròn (bán kính đều theo điểm ảnh)
            </label>
          ) : null}
          {region.method === "ELLIPSE_MASK" ? (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={region.fitCircle} onChange={(e) => change({ ...region, fitCircle: e.target.checked })} /> Thảm tròn chụp nghiêng: hiệu chỉnh về hình tròn (xấp xỉ, chỉ khi bạn chắc chắn sản phẩm là hình tròn)
            </label>
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          <div className="rounded-[var(--radius-control)] border border-dashed border-primary/40 p-3 text-xs">
            <div className="mb-2 font-medium">AI đề xuất vùng sản phẩm (tuỳ chọn, có phí)</div>
            {local ? (
              <p className="text-muted-foreground">Ảnh chưa được lưu: dùng nhận diện cục bộ (miễn phí) hoặc chọn vùng thủ công. AI đề xuất vùng có trên trang chi tiết sau khi lưu tham chiếu.</p>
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
                <LoadingButton
                  type="button"
                  size="sm"
                  pending={pending}
                  pendingLabel="Đang nhận diện…"
                  disabled={!canWrite || (paid && !confirmPaid)}
                  data-testid="detect-run"
                  onClick={() =>
                    start(async () => {
                      if (!referenceId) return;
                      const r = await detectRegionAction({ referenceId, provider, requestKey: `region-${crypto.randomUUID()}`, confirmPaid, force: false });
                      setConfirmPaid(false);
                      if (!r.ok) return setMessage({ ok: false, text: r.message });
                      setAiDetection({ id: r.data.id, result: r.data.result, label: `${r.data.provider}${r.data.model ? ` · ${r.data.model}` : ""}${r.data.cached ? " · dùng lại" : ""}` });
                      setMessage(r.data.result ? { ok: true, text: "AI đã đề xuất vùng. Hãy kiểm tra và chỉnh lại trước khi lưu." } : { ok: false, text: r.data.incompleteReason ?? "Không có đề xuất." });
                    })
                  }
                >
                  AI đề xuất vùng sản phẩm
                </LoadingButton>
              </div>
            ) : (
              <p className="text-muted-foreground">Chưa có nhà cung cấp AI sẵn sàng: dùng nhận diện cục bộ hoặc chọn vùng thủ công.</p>
            )}
            {aiDetection?.result ? (
              <div className="mt-2 flex flex-col gap-2" data-testid="detection-result">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={aiDetection.label.startsWith("MOCK") ? "warning" : "outline"}>{aiDetection.label}</Badge>
                  <span>Loại ảnh: {aiDetection.result.imageType}</span>
                  {aiDetection.result.multipleProducts ? <Badge variant="warning">Nhiều sản phẩm: chọn đúng một</Badge> : null}
                </div>
                {aiDetection.result.products.map((p, i) => (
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
                {aiDetection.result.limitations.map((l, i) => (
                  <span key={i} className="text-muted-foreground">• {l}</span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <LoadingButton type="button" variant="outline" size="sm" onClick={makePreview} data-testid="region-preview" disabled={blocked} pending={previewing} pendingLabel="Đang tạo bản xem trước…">
              Xem trước kết quả (trước / sau)
            </LoadingButton>
            {preview ? (
              <div className="grid grid-cols-2 gap-2" data-testid="region-before-after">
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed / object URL */}
                  <img src={imageUrl} alt="Trước" className="max-h-60 w-full rounded border border-border object-contain" />
                  <figcaption className="text-center text-[11px] text-muted-foreground">Trước (ảnh gốc)</figcaption>
                </figure>
                <figure>
                  <div className="rounded border border-border p-1" style={CHECKER}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- local data URL */}
                    <img src={preview} alt="Xem trước artwork chuẩn hóa" className="mx-auto max-h-60 object-contain" data-testid="region-preview-image" />
                  </div>
                  <figcaption className="text-center text-[11px] text-muted-foreground">Sau (artwork chuẩn hóa)</figcaption>
                </figure>
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Chỉ lấy lại điểm ảnh có sẵn: không vẽ lại nhân vật, không sửa chữ, không đổi màu, không thêm HOMIES, không phục dựng vùng bị che, không xoá viền thuộc thiết kế. Ảnh gốc giữ
              nguyên; kết quả là tham chiếu chuẩn hóa, không phải Master Artwork.
            </p>
          </div>

          {canWrite && local ? (
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="region-confirm" disabled={blocked} /> Tôi đã kiểm tra vùng chọn, hình dạng và tỷ lệ
              </label>
              <Button
                type="button"
                disabled={!confirmed || blocked}
                onClick={() => {
                  onConfirmLocal?.(region, profile());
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
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="region-confirm" disabled={blocked} /> Tôi đã kiểm tra vùng chọn, hình dạng và tỷ lệ
              </label>
              <div className="flex flex-wrap gap-2">
                <LoadingButton type="button" pending={pending} pendingLabel="Đang tách vùng, làm phẳng và lưu ảnh chuẩn hóa…" disabled={!confirmed || blocked} onClick={() => submit(true)} data-testid="region-process">
                  Lưu vùng chọn và tạo ảnh chuẩn hóa
                </LoadingButton>
                <Button type="button" variant="outline" disabled={pending || !confirmed || blocked} onClick={() => submit(false)} data-testid="region-save-only">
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
