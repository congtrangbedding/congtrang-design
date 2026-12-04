"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { confirmAndProcessRegionAction, confirmRegionAction, detectRegionAction, estimateRegionDetectionAction } from "@/app/(studio)/bo-nho/normalize-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import type { ProviderStatus } from "@/modules/dna/view";
import type { RegionDetection } from "@/modules/normalize/detect";
import { ROUND_MODES, ROUND_MODE_CODE, ROUND_MODE_LABEL, axisRatio, ellipseFromRect, fitEllipsePoints, fromPx, toPx, type Ellipse, type RoundMode } from "@/modules/normalize/ellipse";
import { METHOD_LABEL, applyRegion, defaultRegion, estimateQuadAspect, geometryProblem, orderCorners, planEllipseFor, type Pt, type Raster, type Region, type RegionMethod } from "@/modules/normalize/geometry";
import type { RegionProfile } from "@/modules/normalize/normalize";
import { QC_STATUS_LABEL, qualityControl, type QcReport, type QcStatus } from "@/modules/normalize/qc";
import { IMAGE_TYPES, IMAGE_TYPE_LABEL, SHAPE_CONFIDENCE_OK, SHAPE_LABEL, detectShape, type ImageType, type ProductShape, type ShapeDetection } from "@/modules/normalize/shape-detect";

const CHECKER = { backgroundImage: "repeating-conic-gradient(#e5e5e5 0% 25%, #ffffff 0% 50%)", backgroundSize: "16px 16px" };
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/**
 * `vector-effect` is NOT inherited: it must be set on each shape. Set on the parent <g> only, a 2-unit stroke in the
 * 0–1 viewBox is twice the image size and covers the whole photo with an opaque colour (the "green stage" bug).
 */
const NS = { vectorEffect: "non-scaling-stroke" } as const;
/** Common product ratios (width / height). The photo frame never decides the product ratio. */
export const RATIO_PRESETS: { label: string; value: number }[] = [
  { label: "3:2", value: 1.5 },
  { label: "1:1", value: 1 },
  { label: "3:1", value: 3 },
  { label: "2:3", value: 0.67 },
];
type ImageLoad = "LOADING" | "LOADED" | "ERROR";
type Handle = { key: string; p: Pt; kind?: "centre" | "axis" };
type Product = RegionDetection["products"][number];
/** Section A choices. FLAT = the image already is the flat artwork. */
type ShapeChoice = "RECTANGLE" | "SQUARE" | "ROUND" | "OVAL" | "IRREGULAR" | "FLAT";
const SHAPE_CHOICES: { id: ShapeChoice; label: string }[] = [
  { id: "RECTANGLE", label: "Chữ nhật" },
  { id: "SQUARE", label: "Vuông" },
  { id: "ROUND", label: "Tròn" },
  { id: "OVAL", label: "Oval" },
  { id: "IRREGULAR", label: "Hình đặc biệt" },
  { id: "FLAT", label: "Artwork phẳng" },
];
const PREVIEW_SIDE = 640;
const SOURCE_SIDE = 1100;
const DEBOUNCE_MS = 220;

/** Default method for a confirmed product shape (the user can still choose another method). */
export const methodForShape = (s: ProductShape): RegionMethod =>
  s === "ROUND" || s === "OVAL" ? "ELLIPSE_RECTIFY" : s === "IRREGULAR" ? "POLYGON_MASK" : "PERSPECTIVE_QUAD";

/** Turns an AI suggestion into an editable region (never applied without the user's review and confirmation). */
export function regionFromSuggestion(p: Product, imageAspect: number): Region {
  const rect = { x: p.bbox.x, y: p.bbox.y, w: Math.min(p.bbox.w, 1 - p.bbox.x), h: Math.min(p.bbox.h, 1 - p.bbox.y) };
  if (p.shape === "RECTANGLE" && p.corners) return { method: "PERSPECTIVE_QUAD", corners: p.corners, outputAspect: Math.round(estimateQuadAspect(orderCorners(p.corners.map((c) => ({ x: c.x * imageAspect, y: c.y })))) * 100) / 100 };
  if (p.shape === "ROUND" || p.shape === "OVAL") return { method: "ELLIPSE_RECTIFY", shape: p.shape, mode: "CROP_ONLY", outer: ellipseFromRect(rect, imageAspect), inner: null, rotation: 0, inset: 0 };
  if (p.polygon.length >= 3) return { method: "POLYGON_MASK", points: p.polygon };
  return { method: "RECT_CROP", rect };
}

const choiceOf = (r: Region, _imageType?: ImageType | null): ShapeChoice | null => {
  if (r.method === "FLAT_COPY") return "FLAT";
  if (r.method === "ELLIPSE_RECTIFY") return r.shape;
  if (r.method === "ELLIPSE_MASK") return "ROUND";
  if (r.method === "POLYGON_MASK") return "IRREGULAR";
  if (r.method === "PERSPECTIVE_QUAD" && Math.abs(r.outputAspect - 1) < 0.005) return "SQUARE";
  return "RECTANGLE";
};
const shapeOfChoice = (c: ShapeChoice): ProductShape => (c === "FLAT" ? "UNKNOWN" : c);
const suggestRoundMode = (e: Ellipse, aspect: number): RoundMode => (axisRatio(toPx(e, aspect, 1)) >= 0.97 ? "CROP_ONLY" : "AFFINE");

async function loadRaster(url: string, maxSide: number): Promise<Raster> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * s));
  c.height = Math.max(1, Math.round(bmp.height * s));
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  return { data: d.data, width: d.width, height: d.height };
}
function downscale(r: Raster, maxSide: number): Raster {
  const s = Math.min(1, maxSide / Math.max(r.width, r.height));
  if (s >= 1) return r;
  const w = Math.max(1, Math.round(r.width * s));
  const h = Math.max(1, Math.round(r.height * s));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(r.height - 1, Math.floor((y + 0.5) / s));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(r.width - 1, Math.floor((x + 0.5) / s));
      const si = (sy * r.width + sx) * 4;
      const di = (y * w + x) * 4;
      out[di] = r.data[si]!;
      out[di + 1] = r.data[si + 1]!;
      out[di + 2] = r.data[si + 2]!;
      out[di + 3] = r.data[si + 3]!;
    }
  }
  return { data: out, width: w, height: h };
}
function toDataUrl(r: Raster): string {
  const c = document.createElement("canvas");
  c.width = r.width;
  c.height = r.height;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height), 0, 0);
  return c.toDataURL("image/png");
}

type Preview = { url: string; width: number; height: number; qc: QcReport; guide: { cx: number; cy: number; r: number; inner: { cx: number; cy: number; a: number; b: number; angle: number } | null } | null };

/**
 * Smart Artwork Extractor V2.0 editor (tab "Chuẩn hóa ảnh"). A: product shape (local detection proposes a DRAFT, the
 * user decides). B: source + selection (fit to viewport, zoom / pan without coordinate drift) next to the REAL processed
 * result (same code as the saved output, debounced, stale runs dropped). C: quality review (status, method, ratio,
 * warnings, API cost). D: sticky action bar — one confirmation saves type, shape, method, region, ratio, transform and
 * output together. Advanced options are collapsed. Nothing here calls a paid API; AI region suggestion stays optional.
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
  imageType: initialImageType,
  detection,
  onProcessed,
  advancedExtra,
}: {
  /** Saved reference. Omitted for an unsaved upload (local mode). */
  referenceId?: string;
  imageUrl: string | null;
  /** Fallback size until the image is loaded (the loaded size wins). */
  imageWidth: number;
  imageHeight: number;
  providers: ProviderStatus[];
  canWrite: boolean;
  /** Local mode (reference creation): the confirmed region and profile are handed back and stored with the reference. */
  onConfirmLocal?: (region: Region, profile: RegionProfile) => void;
  initialRegion?: Region | null;
  initialShape?: ProductShape | null;
  imageType?: ImageType | null;
  /** Detection that produced initialRegion (stored for audit when confirmed). */
  detection?: { source: "LOCAL" | "AI"; confidence: number } | null;
  /** Called after a normalized image was saved (the detail page moves to the DNA tab; nothing is executed there). */
  onProcessed?: () => boolean | void;
  /** Extra advanced content (e.g. the flat-image upload of the detail page). */
  advancedExtra?: ReactNode;
}) {
  const router = useRouter();
  const local = Boolean(onConfirmLocal) || !referenceId;
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const iw = natural?.w ?? imageWidth;
  const ih = natural?.h ?? imageHeight;
  const aspect = iw / ih;
  const startShape: ProductShape | null = initialShape && initialShape !== "UNKNOWN" ? initialShape : null;
  const [region, setRegion] = useState<Region>(() => initialRegion ?? (startShape ? defaultRegion(methodForShape(startShape), aspect) : defaultRegion("PERSPECTIVE_QUAD", aspect)));
  const [choice, setChoice] = useState<ShapeChoice | null>(() => (initialRegion ? choiceOf(initialRegion, initialImageType) : startShape ? (startShape as ShapeChoice) : null));
  const [imageType, setImageType] = useState<ImageType>(initialImageType ?? "COMMERCIAL_PHOTO");
  const [history, setHistory] = useState<Region[]>([]);
  const [touched, setTouched] = useState(Boolean(initialRegion));
  const [source, setSource] = useState<"USER" | "LOCAL" | "AI">(detection?.source ?? "USER");
  const [sourceConfidence, setSourceConfidence] = useState<number | null>(detection?.confidence ?? null);
  const [incomplete, setIncomplete] = useState(false);
  const [aspectChosen, setAspectChosen] = useState(false);
  const [cmW, setCmW] = useState("");
  const [cmH, setCmH] = useState("");
  const [fit, setFit] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(false);
  const [pointsMode, setPointsMode] = useState<"NONE" | "POLYGON" | "BOUNDARY">("NONE");
  const [boundary, setBoundary] = useState<Pt[]>([]);
  const [drag, setDrag] = useState<string | null>(null);
  const [load, setLoad] = useState<ImageLoad>("LOADING");
  const [attempt, setAttempt] = useState(0);
  const [seenUrl, setSeenUrl] = useState(imageUrl);
  if (seenUrl !== imageUrl) {
    setSeenUrl(imageUrl);
    setLoad("LOADING");
  }
  const [src, setSrc] = useState<Raster | null>(null);
  const [srcError, setSrcError] = useState<string | null>(null);
  const [auto, setAuto] = useState<ShapeDetection | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [guides, setGuides] = useState(true);
  const [concentric, setConcentric] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [provider, setProvider] = useState(providers.find((p) => p.ready)?.id ?? "");
  const [estimate, setEstimate] = useState<string | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [aiDetection, setAiDetection] = useState<{ id: string; result: RegionDetection | null; label: string } | null>(null);
  const [boxW, setBoxW] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const panFrom = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const previewSeq = useRef(0);
  const paid = providers.find((p) => p.id === provider)?.isPaid ?? false;
  const loaded = load === "LOADED";
  const needsAspect = region.method === "PERSPECTIVE_QUAD" && !aspectChosen;
  const needsShape = choice === null;
  const problem =
    geometryProblem(region) ??
    (needsShape ? "Chưa chọn hình dạng sản phẩm: hãy chọn ở mục A (không suy ra từ khung ảnh chụp)." : null) ??
    (needsAspect ? "Chưa xác nhận tỷ lệ thật của sản phẩm: nhập rộng × cao hoặc chọn 3:2, 1:1, 3:1, 2:3 (tỷ lệ ảnh chụp không phải tỷ lệ sản phẩm)." : null);
  const qcStatus: QcStatus | null = preview?.qc.status ?? null;
  const invalid = qcStatus === "INVALID";
  const blocked = Boolean(problem) || !loaded || invalid;

  // ---------------------------------------------------------------------------------------------------------------
  // Region edits (history for undo; a manual edit marks the region as the user's, so detection never overwrites it).
  const change = useCallback(
    (r: Region, record = true, manual = true) => {
      setRegion((cur) => {
        if (record) setHistory((h) => [...h.slice(-29), cur]);
        if (r.method !== cur.method) setAspectChosen(false);
        return r;
      });
      setConfirmed(false);
      if (manual) {
        setTouched(true);
        setSource("USER");
        setSourceConfidence(null);
      }
    },
    [],
  );
  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      setRegion(h[h.length - 1]!);
      setConfirmed(false);
      return h.slice(0, -1);
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  // Fit to viewport: the stage width follows the available box (and the viewport height), so the full photo and all
  // handles are visible without inner scrolling. Zoom is relative to the natural pixel size (100 % = 1 image pixel).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const maxH = typeof window === "undefined" ? 600 : Math.max(280, window.innerHeight * 0.62);
  // −2: the viewport border (fit mode must never overflow by a pixel).
  const fitW = Math.max(120, Math.min((boxW || 600) - 2, maxH * aspect));
  const displayW = fit ? fitW : iw * zoom;
  const fitPercent = Math.round((fitW / iw) * 100);

  // The analysed / previewed pixels (fetched once, no API cost). A CORS / network failure only disables the preview.
  useEffect(() => {
    if (!loaded || !imageUrl) return;
    let alive = true;
    loadRaster(imageUrl, SOURCE_SIDE)
      .then((r) => alive && (setSrc(r), setSrcError(null)))
      .catch((e) => alive && setSrcError(e instanceof Error ? e.message : "lỗi"));
    return () => {
      alive = false;
    };
  }, [loaded, imageUrl, attempt]);

  // Smart detection after load (local, free): applied as a DRAFT only while the user has not edited the region.
  useEffect(() => {
    if (!src || auto) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the real "detecting" state of local work
    setDetecting(true);
    const id = window.setTimeout(() => {
      const d = detectShape(downscale(src, 256));
      if (!alive) return;
      setAuto(d);
      setDetecting(false);
      if (touched || d.shape === "UNKNOWN" && d.imageType !== "FLAT_ARTWORK") return;
      const confirmedShape = startShape;
      const proposed: ShapeChoice | null = d.imageType === "FLAT_ARTWORK" ? "FLAT" : d.shape === "UNKNOWN" ? null : (d.shape as ShapeChoice);
      const use = confirmedShape ? (confirmedShape as ShapeChoice) : proposed;
      if (!use) return;
      const ellipseFamily = (use === "ROUND" || use === "OVAL") && d.region.method === "ELLIPSE_RECTIFY";
      const compatible = (proposed && use === proposed) || ellipseFamily;
      const draft: Region =
        d.imageType === "FLAT_ARTWORK" && use === "FLAT"
          ? { method: "FLAT_COPY" }
          : ellipseFamily && d.region.method === "ELLIPSE_RECTIFY"
            ? { ...d.region, shape: use as "ROUND" | "OVAL", mode: use === "OVAL" ? "CROP_ONLY" : suggestRoundMode(d.region.outer, aspect) }
            : compatible
              ? d.region
              : defaultRegion(methodForShape(shapeOfChoice(use)), aspect);
      setRegion(draft);
      setChoice(use);
      if (d.imageType !== "UNKNOWN" && !initialImageType) setImageType(d.imageType);
      if (compatible) {
        setSource("LOCAL");
        setSourceConfidence(d.confidence);
      }
    }, 30);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [src, auto, touched, startShape, aspect, initialImageType]);

  // Live preview: the REAL algorithm on the preview raster, debounced; an older run never overwrites a newer one.
  // No preview while the shape or the product ratio is unconfirmed: a placeholder ratio would show a misleading result.
  const previewBlocked = needsShape || needsAspect;
  useEffect(() => {
    if (!src || geometryProblem(region) || previewBlocked) {
      previewSeq.current++;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears a preview that no longer matches the inputs
      setPreview(null);
      return;
    }
    const seq = ++previewSeq.current;
    setPreviewing(true);
    const id = window.setTimeout(() => {
      if (seq !== previewSeq.current) return;
      try {
        const out = applyRegion(src, region, PREVIEW_SIDE);
        const qc = qualityControl({ region, output: out, source: src, productShape: choice ? shapeOfChoice(choice) : null, incomplete });
        let guide: Preview["guide"] = null;
        if (region.method === "ELLIPSE_RECTIFY") {
          const plan = planEllipseFor(region, src.width, src.height, PREVIEW_SIDE);
          const k = out.width / plan.outW;
          guide = {
            cx: plan.maskEllipse.cx * k,
            cy: plan.maskEllipse.cy * k,
            r: Math.max(plan.maskEllipse.a, plan.maskEllipse.b) * k,
            inner: plan.innerOut ? { ...plan.innerOut, cx: plan.innerOut.cx * k, cy: plan.innerOut.cy * k, a: plan.innerOut.a * k, b: plan.innerOut.b * k } : null,
          };
        }
        if (seq === previewSeq.current) setPreview({ url: toDataUrl(out), width: out.width, height: out.height, qc, guide });
      } catch (e) {
        if (seq === previewSeq.current) setMessage({ ok: false, text: `Không tạo được preview (${e instanceof Error ? e.message : "lỗi"}). Vùng chọn được giữ nguyên.` });
      } finally {
        if (seq === previewSeq.current) setPreviewing(false);
      }
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [src, region, choice, incomplete, previewBlocked]);

  if (!imageUrl) return <p className="text-sm text-muted-foreground">Chưa có ảnh gốc: hãy tải ảnh gốc thật trước.</p>;

  // ---------------------------------------------------------------------------------------------------------------
  const toNorm = (e: { clientX: number; clientY: number }): Pt => {
    const r = stage.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const chooseAspect = (a: number) => {
    if (region.method !== "PERSPECTIVE_QUAD" || !Number.isFinite(a) || a <= 0) return;
    change({ ...region, outputAspect: Math.min(10, Math.max(0.1, Math.round(a * 1000) / 1000)) }, false);
    setAspectChosen(true);
  };
  const setCm = (w: string, h: string) => {
    setCmW(w);
    setCmH(h);
    const a = Number(w) / Number(h);
    if (Number(w) > 0 && Number(h) > 0) chooseAspect(a); // ratio updates automatically (no extra button)
  };

  const pickShape = (c: ShapeChoice) => {
    setChoice(c);
    setConfirmed(false);
    setTouched(true);
    if (c === "FLAT") {
      setImageType("FLAT_ARTWORK");
      change({ method: "FLAT_COPY" });
      return;
    }
    if (imageType === "FLAT_ARTWORK") setImageType("COMMERCIAL_PHOTO");
    if (c === "ROUND" || c === "OVAL") {
      // Keep the fitted boundary when switching between round and oval (only the processing changes).
      const outer = region.method === "ELLIPSE_RECTIFY" ? region.outer : region.method === "ELLIPSE_MASK" ? ellipseFromRect(region.rect, aspect) : auto?.region.method === "ELLIPSE_RECTIFY" ? auto.region.outer : ellipseFromRect({ x: 0.15, y: 0.15, w: 0.7, h: 0.7 }, aspect);
      const inner = region.method === "ELLIPSE_RECTIFY" ? region.inner : null;
      change({ method: "ELLIPSE_RECTIFY", shape: c, mode: c === "OVAL" ? "CROP_ONLY" : suggestRoundMode(outer, aspect), outer, inner, rotation: region.method === "ELLIPSE_RECTIFY" ? region.rotation : 0, inset: region.method === "ELLIPSE_RECTIFY" ? region.inset : 0 });
      return;
    }
    if (c === "IRREGULAR") {
      change(auto?.region.method === "POLYGON_MASK" ? auto.region : defaultRegion("POLYGON_MASK", aspect));
      return;
    }
    const quad = region.method === "PERSPECTIVE_QUAD" ? region : auto?.region.method === "PERSPECTIVE_QUAD" ? auto.region : (defaultRegion("PERSPECTIVE_QUAD", aspect) as Extract<Region, { method: "PERSPECTIVE_QUAD" }>);
    change(c === "SQUARE" ? { ...quad, outputAspect: 1 } : quad);
    setAspectChosen(c === "SQUARE");
  };

  const setRound = (patch: Partial<Extract<Region, { method: "ELLIPSE_RECTIFY" }>>, record = true) => {
    if (region.method !== "ELLIPSE_RECTIFY") return;
    const next = { ...region, ...patch };
    if (patch.mode === "PERSPECTIVE" && !next.inner) next.inner = { ...next.outer, rx: next.outer.rx * 0.6, ry: next.outer.ry * 0.6 };
    change(next, record);
  };

  // Handles (normalized display coordinates). Ellipse radii are in image widths: vertical offsets scale by W / H.
  const ellHandles = (e: Ellipse, prefix: string): Handle[] => [
    { key: `${prefix}-c`, p: { x: e.cx, y: e.cy }, kind: "centre" },
    { key: `${prefix}-a`, p: { x: e.cx + e.rx * Math.cos(e.angle), y: e.cy + e.rx * Math.sin(e.angle) * aspect }, kind: "axis" },
    { key: `${prefix}-b`, p: { x: e.cx - e.ry * Math.sin(e.angle), y: e.cy + e.ry * Math.cos(e.angle) * aspect }, kind: "axis" },
  ];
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
      case "ELLIPSE_RECTIFY":
        return [...ellHandles(region.outer, "e"), ...(region.inner ? ellHandles(region.inner, "i") : [])];
      case "FLAT_COPY":
        return [];
    }
  };
  const moveEllipse = (e: Ellipse, part: string, p: Pt): Ellipse => {
    if (part === "c") return { ...e, cx: p.x, cy: p.y };
    const dx = p.x - e.cx;
    const dy = (p.y - e.cy) / aspect;
    if (part === "a") return { ...e, rx: Math.max(0.01, Math.hypot(dx, dy)), angle: Math.atan2(dy, dx) };
    return { ...e, ry: Math.max(0.01, Math.abs(-dx * Math.sin(e.angle) + dy * Math.cos(e.angle))) };
  };
  const moveHandle = (key: string, p: Pt) => {
    if (region.method === "PERSPECTIVE_QUAD") change({ ...region, corners: region.corners.map((c, i) => (`c${i}` === key ? p : c)) }, false);
    else if (region.method === "POLYGON_MASK") change({ ...region, points: region.points.map((c, i) => (`p${i}` === key ? p : c)) }, false);
    else if (region.method === "ELLIPSE_RECTIFY") {
      const [ring, part] = key.split("-") as [string, string];
      if (ring === "e") {
        const outer = moveEllipse(region.outer, part, p);
        // Moving the outer centre carries the inner ring with it.
        const inner = region.inner && part === "c" ? { ...region.inner, cx: clamp(region.inner.cx + outer.cx - region.outer.cx), cy: clamp(region.inner.cy + outer.cy - region.outer.cy) } : region.inner;
        change({ ...region, outer, inner }, false);
      } else if (region.inner) change({ ...region, inner: moveEllipse(region.inner, part, p) }, false);
    } else if (region.method === "RECT_CROP" || region.method === "ELLIPSE_MASK") {
      const { x, y, w, h } = region.rect;
      let x0 = x, y0 = y, x1 = x + w, y1 = y + h;
      if (key.includes("l")) x0 = p.x;
      if (key.includes("r")) x1 = p.x;
      if (key.includes("t")) y0 = p.y;
      if (key.includes("b")) y1 = p.y;
      const rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(0.01, Math.abs(x1 - x0)), h: Math.max(0.01, Math.abs(y1 - y0)) };
      change({ ...region, rect: { ...rect, w: Math.min(rect.w, 1 - rect.x), h: Math.min(rect.h, 1 - rect.y) } }, false);
    }
  };
  const addBoundaryPoint = (p: Pt) => {
    const pts = [...boundary, p];
    setBoundary(pts);
    if (pts.length >= 5 && region.method === "ELLIPSE_RECTIFY") {
      const f = fitEllipsePoints(pts.map((q) => ({ x: q.x * iw, y: q.y * ih })));
      if (f) change({ ...region, outer: fromPx(f.ellipse, iw, ih) });
    }
  };

  const estimatedAspect = region.method === "PERSPECTIVE_QUAD" ? estimateQuadAspect(orderCorners(region.corners.map((c) => ({ x: c.x * iw, y: c.y * ih })))) : null;
  const profile = (): RegionProfile => ({
    productShape: choice ? shapeOfChoice(choice) : "UNKNOWN",
    imageType,
    detectionSource: source,
    detectionConfidence: sourceConfidence,
    incomplete,
    acceptLimitations: qcStatus !== null && qcStatus !== "PASS",
  });

  const submit = (processNow: boolean) =>
    start(async () => {
      if (!referenceId) return;
      setMessage(null);
      const p = profile();
      const args = { referenceId, region, detectionId: aiDetection?.id ?? null, confirmed, profile: p, acceptLimitations: p.acceptLimitations };
      const r = processNow ? await confirmAndProcessRegionAction(args) : await confirmRegionAction(args);
      // On error the selection is kept as it is (nothing is retried automatically).
      setMessage({ ok: r.ok, text: r.ok ? (r.message ?? "Đã lưu.") : r.message });
      if (r.ok) {
        setConfirmed(false);
        // The next tab navigates (and reloads the saved data); otherwise refresh in place.
        const moved = processNow ? onProcessed?.() : false;
        if (!moved) router.refresh();
      }
    });

  // Overlay drawn in image-pixel units (the stage keeps the image aspect: no distortion).
  const shapeSvg = () => {
    const P = (p: Pt) => `${p.x * iw},${p.y * ih}`;
    switch (region.method) {
      case "PERSPECTIVE_QUAD":
        return <polygon {...NS} points={orderCorners(region.corners).map(P).join(" ")} />;
      case "RECT_CROP":
        return <rect {...NS} x={region.rect.x * iw} y={region.rect.y * ih} width={region.rect.w * iw} height={region.rect.h * ih} />;
      case "ELLIPSE_MASK":
        return <ellipse {...NS} cx={(region.rect.x + region.rect.w / 2) * iw} cy={(region.rect.y + region.rect.h / 2) * ih} rx={(region.rect.w / 2) * iw} ry={(region.rect.h / 2) * ih} />;
      case "POLYGON_MASK":
        return <polygon {...NS} points={region.points.map(P).join(" ")} />;
      case "ELLIPSE_RECTIFY": {
        const el = (e: Ellipse, dash?: string) => {
          const px = toPx(e, iw, ih);
          return <ellipse {...NS} strokeDasharray={dash} cx={px.cx} cy={px.cy} rx={px.a} ry={px.b} transform={`rotate(${(px.angle * 180) / Math.PI} ${px.cx} ${px.cy})`} />;
        };
        return (
          <>
            {el(region.outer)}
            {region.inner ? el(region.inner, "6 4") : null}
          </>
        );
      }
      case "FLAT_COPY":
        return <rect {...NS} x={0} y={0} width={iw} height={ih} />;
    }
  };

  const methodText =
    region.method === "ELLIPSE_RECTIFY"
      ? `${region.shape === "OVAL" ? "OVAL · giữ tỷ lệ oval" : ROUND_MODE_CODE[preview?.qc.processing?.modeUsed as RoundMode] ?? ROUND_MODE_CODE[region.mode]}${preview?.qc.processing?.modeUsed && preview.qc.processing.modeUsed !== region.mode ? ` (đã lùi từ ${ROUND_MODE_CODE[region.mode]})` : ""}`
      : METHOD_LABEL[region.method];
  const warnings = preview ? [...preview.qc.checks.filter((c) => c.status !== "PASS").map((c) => `${c.label}${c.detail ? `: ${c.detail}` : ""}`), ...(preview.qc.limitations ?? [])] : [];
  const statusVariant = (s: QcStatus | null) => (s === "PASS" ? "success" : s === "INVALID" ? "destructive" : "warning");
  const busyLabel = load === "LOADING" ? "Đang tải ảnh…" : detecting ? "Đang nhận diện hình dạng…" : previewing ? "Đang chuẩn hóa, tạo preview và kiểm tra kết quả…" : pending ? "Đang lưu…" : null;

  return (
    <div className="flex flex-col gap-4" data-testid="region-editor">
      {/* A — PRODUCT SHAPE */}
      <section className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border p-3 text-xs" data-testid="section-shape">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">A. Hình dạng sản phẩm</span>
          {auto && auto.shape !== "UNKNOWN" ? (
            <Badge variant={auto.confidence >= SHAPE_CONFIDENCE_OK ? "outline" : "warning"} data-testid="auto-detection">
              Gợi ý cục bộ: {SHAPE_LABEL[auto.shape]} · {Math.round(auto.confidence * 100)}%{auto.metrics.axisRatio ? ` · tỉ lệ trục ${auto.metrics.axisRatio.toFixed(2)}` : ""}
            </Badge>
          ) : auto ? (
            <Badge variant="warning" data-testid="auto-detection">Chưa nhận diện được: hãy chọn hình dạng</Badge>
          ) : null}
          {source === "LOCAL" && !touched ? <span className="text-muted-foreground">Vùng gợi ý đã đưa vào editor dưới dạng bản nháp.</span> : null}
          {touched && auto && auto.shape !== "UNKNOWN" ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => { setChoice(auto.shape as ShapeChoice); change(auto.region, true, false); setSource("LOCAL"); setSourceConfidence(auto.confidence); setTouched(false); }} data-testid="apply-auto">
              Dùng lại gợi ý
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Hình dạng sản phẩm">
          {SHAPE_CHOICES.map((c) => (
            <Button key={c.id} type="button" size="sm" role="radio" aria-checked={choice === c.id} variant={choice === c.id ? "default" : "outline"} onClick={() => pickShape(c.id)} data-testid={`shape-${c.id}`}>
              {c.label}
            </Button>
          ))}
          <label className="ml-auto flex items-center gap-1">
            Loại ảnh
            <Select value={imageType} onChange={(e) => setImageType(e.target.value as ImageType)} className="h-8 w-44" data-testid="profile-type">
              {IMAGE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {IMAGE_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </label>
        </div>
        {region.method === "ELLIPSE_RECTIFY" && region.shape === "ROUND" ? (
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Phương pháp thảm tròn">
            {ROUND_MODES.map((m) => (
              <Button key={m} type="button" size="sm" role="radio" aria-checked={region.mode === m} variant={region.mode === m ? "secondary" : "ghost"} onClick={() => setRound({ mode: m })} data-testid={`round-mode-${m}`}>
                {ROUND_MODE_LABEL[m]}
              </Button>
            ))}
            {region.mode === "PERSPECTIVE" ? <span className="w-full text-muted-foreground">Kéo vòng nét đứt khớp với một vòng họa tiết THẬT SỰ đồng tâm trong thiết kế. Một ellipse đơn lẻ không đủ để hiệu chỉnh phối cảnh; nếu hai vòng không nhất quán, hệ thống tự lùi về affine và cảnh báo.</span> : null}
          </div>
        ) : null}
        {region.method === "ELLIPSE_RECTIFY" && region.shape === "OVAL" ? <span className="text-muted-foreground">Oval được giữ đúng tỷ lệ như ảnh chụp, không ép thành hình tròn.</span> : null}
        {region.method === "PERSPECTIVE_QUAD" ? (
          <div className="flex flex-wrap items-end gap-2" data-testid="aspect-section">
            <span className="flex items-center gap-1">
              Tỷ lệ thật{" "}
              {aspectChosen ? <Badge variant="success" data-testid="aspect-chosen">{region.outputAspect.toFixed(2)}</Badge> : <Badge variant="warning" data-testid="aspect-needed">Cần xác nhận</Badge>}
            </span>
            <label className="flex flex-col gap-1">
              Rộng
              <Input type="number" min={1} step="any" value={cmW} onChange={(e) => setCm(e.target.value, cmH)} className="h-8 w-20" data-testid="aspect-custom-w" />
            </label>
            <span className="pb-2">×</span>
            <label className="flex flex-col gap-1">
              Cao
              <Input type="number" min={1} step="any" value={cmH} onChange={(e) => setCm(cmW, e.target.value)} className="h-8 w-20" data-testid="aspect-custom-h" />
            </label>
            {RATIO_PRESETS.map((r) => (
              <Button key={r.label} type="button" size="sm" variant={aspectChosen && Math.abs(region.outputAspect - r.value) < 0.005 ? "default" : "outline"} onClick={() => chooseAspect(r.value)} data-testid={`aspect-${r.label.replace(":", "-")}`}>
                {r.label}
              </Button>
            ))}
            <Button type="button" size="sm" variant="ghost" onClick={() => chooseAspect(estimatedAspect!)} data-testid="aspect-estimated">
              Ước tính từ 4 góc ({estimatedAspect!.toFixed(2)})
            </Button>
            <span className="w-full text-muted-foreground">Ảnh nguồn {iw}×{ih}px chỉ là khung ảnh chụp. Ứng dụng không suy ra kích thước cm từ ảnh.</span>
          </div>
        ) : null}
      </section>

      {/* B — IMAGE COMPARISON */}
      <section className="grid gap-4 lg:grid-cols-2" data-testid="section-compare">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1 text-xs">
            <span className="font-semibold">Ảnh nguồn và vùng chọn</span>
            <span className="ml-auto" />
            <Button type="button" size="sm" variant={fit ? "default" : "outline"} onClick={() => setFit(true)} data-testid="zoom-fit">
              Vừa khung ({fitPercent}%)
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => { setZoom(Math.max(0.1, Math.round(((fit ? fitW / iw : zoom) / 1.25) * 100) / 100)); setFit(false); }} aria-label="Thu nhỏ" data-testid="zoom-out">
              −
            </Button>
            <Button type="button" size="sm" variant={!fit && zoom === 1 ? "default" : "outline"} onClick={() => { setZoom(1); setFit(false); }} data-testid="zoom-100">
              100%
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => { setZoom(Math.min(4, Math.round(((fit ? fitW / iw : zoom) * 1.25) * 100) / 100)); setFit(false); }} aria-label="Phóng to" data-testid="zoom-in">
              +
            </Button>
            {!fit ? <span data-testid="zoom-level">{Math.round(zoom * 100)}%</span> : null}
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={pan} onChange={(e) => setPan(e.target.checked)} data-testid="pan-toggle" /> Di chuyển ảnh
            </label>
            <Button type="button" size="sm" variant="ghost" onClick={undo} disabled={!history.length} data-testid="region-undo" title="Ctrl+Z">
              Hoàn tác
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => change(initialRegion ?? (auto && auto.shape !== "UNKNOWN" ? auto.region : defaultRegion(region.method, aspect)))} data-testid="region-reset">
              Đặt lại
            </Button>
          </div>
          {load === "ERROR" ? (
            <Alert variant="destructive" data-testid="region-image-error">
              <div className="flex flex-col gap-2">
                <span>Không tải được ảnh để chọn vùng (đường dẫn ký tên có thể đã hết hạn hoặc mạng bị gián đoạn). Không thể xác nhận khi chưa thấy ảnh.</span>
                <div>
                  <Button type="button" size="sm" variant="outline" onClick={() => { setLoad("LOADING"); setAttempt((a) => a + 1); router.refresh(); }} data-testid="region-image-retry">
                    Tải lại ảnh
                  </Button>
                </div>
              </div>
            </Alert>
          ) : null}
          <div ref={box} className="w-full min-w-0">
            <div
              ref={scroller}
              className={`rounded-[var(--radius-control)] border border-border bg-muted ${fit ? "overflow-hidden" : "max-h-[70vh] overflow-auto"} ${load === "ERROR" ? "hidden" : ""}`}
              data-testid="region-viewport"
              data-fit={fit}
            >
              <div
                ref={stage}
                className={`relative mx-auto touch-none select-none ${pan ? "cursor-grab" : pointsMode !== "NONE" ? "cursor-crosshair" : ""}`}
                style={{ width: displayW }}
                onPointerDown={(e) => {
                  if (!pan || !scroller.current) return;
                  panFrom.current = { x: e.clientX, y: e.clientY, left: scroller.current.scrollLeft, top: scroller.current.scrollTop };
                }}
                onPointerMove={(e) => {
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
                  if (pan || drag || !loaded) return;
                  if (pointsMode === "POLYGON" && region.method === "POLYGON_MASK" && region.points.length < 64) change({ ...region, points: [...region.points, toNorm(e)] });
                  if (pointsMode === "BOUNDARY" && region.method === "ELLIPSE_RECTIFY") addBoundaryPoint(toNorm(e));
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
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${iw} ${ih}`} preserveAspectRatio="none">
                    <g fill={problem || invalid ? "rgba(179,54,44,0.12)" : "rgba(42,95,70,0.12)"} stroke={problem || invalid ? "#b3362c" : "#2a5f46"} strokeWidth={2}>
                      {shapeSvg()}
                    </g>
                    {boundary.map((b, i) => (
                      <circle key={i} {...NS} cx={b.x * iw} cy={b.y * ih} r={Math.max(iw, ih) / 200} fill="#d97706" />
                    ))}
                  </svg>
                ) : null}
                {(loaded ? handles() : []).map((h) => (
                  <button
                    key={h.key}
                    type="button"
                    aria-label={`Điểm ${h.key}`}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white shadow ${h.kind === "centre" ? "size-3.5 bg-[#d97706]" : "size-4 bg-[#2a5f46]"}`}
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
          </div>
          {busyLabel ? <InlineLoader label={busyLabel} className="text-xs" /> : null}
          {problem ? (
            <Alert variant="warning" data-testid="geometry-problem">
              {problem}
            </Alert>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold">Kết quả artwork chuẩn hóa (pixel thật)</span>
            <span className="ml-auto" />
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} data-testid="overlay-toggle" /> Lưới kiểm tra
            </label>
            <Select value={String(previewZoom)} onChange={(e) => setPreviewZoom(Number(e.target.value))} className="h-8 w-24" aria-label="Phóng to kết quả" data-testid="preview-zoom">
              {[1, 2, 3, 4].map((z) => (
                <option key={z} value={z}>
                  {z === 1 ? "Vừa khung" : `${z}×`}
                </option>
              ))}
            </Select>
          </div>
          <div className={`rounded-[var(--radius-control)] border border-border ${previewZoom > 1 ? "max-h-[70vh] overflow-auto" : "overflow-hidden"}`} style={CHECKER} data-testid="preview-box">
            {preview ? (
              <div className="relative mx-auto" style={{ width: previewZoom > 1 ? preview.width * previewZoom * (Math.min(fitW, 600) / Math.max(preview.width, preview.height)) : "100%", maxWidth: previewZoom > 1 ? undefined : Math.min(fitW, ((fitW / aspect) * preview.width) / preview.height) }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- local data URL of the processed pixels */}
                <img src={preview.url} alt="Kết quả chuẩn hóa" className="block h-auto w-full" data-testid="region-preview-image" />
                {guides ? (
                  // Review overlay only: never part of the saved image.
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${preview.width} ${preview.height}`} data-testid="qc-overlay">
                    <g stroke="#0ea5e9" strokeWidth={1} fill="none">
                      <line {...NS} x1={preview.width / 2} y1={0} x2={preview.width / 2} y2={preview.height} />
                      <line {...NS} x1={0} y1={preview.height / 2} x2={preview.width} y2={preview.height / 2} />
                      <circle {...NS} cx={preview.width / 2} cy={preview.height / 2} r={Math.max(2, preview.width / 150)} fill="#0ea5e9" />
                      {preview.guide ? (
                        <>
                          <circle {...NS} cx={preview.guide.cx} cy={preview.guide.cy} r={preview.guide.r} strokeDasharray="5 4" data-testid="circle-guide" />
                          <line {...NS} x1={preview.guide.cx - preview.guide.r} y1={preview.guide.cy} x2={preview.guide.cx + preview.guide.r} y2={preview.guide.cy} stroke="#f97316" />
                          <line {...NS} x1={preview.guide.cx} y1={preview.guide.cy - preview.guide.r} x2={preview.guide.cx} y2={preview.guide.cy + preview.guide.r} stroke="#f97316" />
                          {concentric
                            ? [0.33, 0.66].map((k) => <circle key={k} {...NS} cx={preview.guide!.cx} cy={preview.guide!.cy} r={preview.guide!.r * k} strokeDasharray="2 4" />)
                            : null}
                          {preview.guide.inner ? (
                            <ellipse {...NS} cx={preview.guide.inner.cx} cy={preview.guide.inner.cy} rx={preview.guide.inner.a} ry={preview.guide.inner.b} transform={`rotate(${(preview.guide.inner.angle * 180) / Math.PI} ${preview.guide.inner.cx} ${preview.guide.inner.cy})`} stroke="#a855f7" />
                          ) : null}
                        </>
                      ) : null}
                    </g>
                  </svg>
                ) : null}
              </div>
            ) : (
              <div className="flex min-h-60 items-center justify-center p-4 text-xs text-muted-foreground" data-testid="preview-empty">
                {srcError ? `Không tạo được preview trong trình duyệt (${srcError}). Bạn vẫn có thể lưu: máy chủ xử lý từ ảnh gốc.` : problem ? "Preview xuất hiện khi vùng chọn hợp lệ." : "Đang chuẩn bị preview…"}
              </div>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Preview dùng đúng thuật toán của bản lưu, ở độ phân giải thấp hơn; khi lưu, máy chủ xử lý lại từ ảnh gốc với cùng thông số. Chỉ lấy lại điểm ảnh có sẵn: không vẽ lại, không sửa chữ,
            không phục dựng vùng bị che, không thêm HOMIES. Lưới kiểm tra không được ghi vào ảnh.
          </p>
        </div>
      </section>

      {/* C — QUALITY REVIEW */}
      <section className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border p-3 text-xs" data-testid="section-quality">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-sm font-semibold">C. Kiểm tra chất lượng</span>
          <span>
            Phương pháp: <span className="font-medium" data-testid="qc-method">{methodText}</span>
          </span>
          <span>
            Trạng thái:{" "}
            {qcStatus ? (
              <Badge variant={statusVariant(qcStatus)} data-testid="qc-status" data-status={qcStatus}>
                {QC_STATUS_LABEL[qcStatus]}
              </Badge>
            ) : (
              <span data-testid="qc-status" data-status="NONE">—</span>
            )}
          </span>
          <span>
            Tỷ lệ đầu ra: <span data-testid="qc-ratio">{preview ? `${(preview.width / preview.height).toFixed(2)} (${preview.width}×${preview.height}px preview)` : "—"}</span>
          </span>
          <span data-testid="qc-cost">Chi phí API: 0 đ — xử lý cục bộ, không gọi AI</span>
        </div>
        {warnings.length ? (
          <ul className="flex flex-col gap-0.5 text-warning" data-testid="qc-warnings">
            {warnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        ) : preview ? (
          <span className="text-muted-foreground">Không có cảnh báo hình học.</span>
        ) : null}
        {invalid ? <Alert variant="destructive">Kết quả không hợp lệ: không thể lưu làm ảnh chuẩn hóa. Hãy chỉnh lại vùng chọn, giữ ảnh gốc, hoặc tải artwork phẳng thay thế (Tùy chọn nâng cao).</Alert> : null}
      </section>

      {/* Advanced (collapsed) */}
      <details className="rounded-[var(--radius-control)] border border-dashed border-border p-3 text-xs" data-testid="advanced">
        <summary className="cursor-pointer font-semibold">Tùy chọn nâng cao</summary>
        <div className="mt-3 flex flex-col gap-4">
          {region.method === "ELLIPSE_RECTIFY" ? (
            <div className="flex flex-col gap-2" data-testid="advanced-ellipse">
              <span className="font-medium">Tinh chỉnh ellipse biên (tọa độ chuẩn hóa theo ảnh nguồn)</span>
              <div className="flex flex-wrap gap-2">
                {(["cx", "cy", "rx", "ry"] as const).map((k) => (
                  <label key={k} className="flex flex-col gap-1">
                    {k === "cx" ? "Tâm X" : k === "cy" ? "Tâm Y" : k === "rx" ? "Trục 1" : "Trục 2"}
                    <Input type="number" step="0.001" value={region.outer[k].toFixed(3)} onChange={(e) => setRound({ outer: { ...region.outer, [k]: Number(e.target.value) || region.outer[k] } })} className="h-8 w-24" data-testid={`ellipse-${k}`} />
                  </label>
                ))}
                <label className="flex flex-col gap-1">
                  Góc xoay (°)
                  <Input type="number" step="0.5" value={((region.outer.angle * 180) / Math.PI).toFixed(1)} onChange={(e) => setRound({ outer: { ...region.outer, angle: ((Number(e.target.value) || 0) * Math.PI) / 180 } })} className="h-8 w-24" data-testid="ellipse-angle" />
                </label>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={pointsMode === "BOUNDARY"} onChange={(e) => { setPointsMode(e.target.checked ? "BOUNDARY" : "NONE"); setBoundary([]); }} data-testid="boundary-mode" /> Bấm ≥ 5 điểm trên mép thảm để khớp ellipse (khớp lại sau mỗi điểm)
              </label>
              {boundary.length ? (
                <span>
                  {boundary.length} điểm biên{" "}
                  <Button type="button" size="sm" variant="ghost" onClick={() => setBoundary([])}>
                    Xóa điểm
                  </Button>
                </span>
              ) : null}
              <span className="font-medium">Ràng buộc phối cảnh</span>
              <div className="flex flex-wrap items-center gap-2">
                {region.inner ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => setRound({ inner: null, mode: region.mode === "PERSPECTIVE" ? "AFFINE" : region.mode })} data-testid="inner-remove">
                    Bỏ vòng họa tiết đồng tâm
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => setRound({ inner: { ...region.outer, rx: region.outer.rx * 0.6, ry: region.outer.ry * 0.6 } })} data-testid="inner-add">
                    Thêm vòng họa tiết đồng tâm (để hiệu chỉnh / kiểm chứng)
                  </Button>
                )}
                <span className="text-muted-foreground">Chỉ dùng khi thiết kế thật có một vòng tròn đồng tâm với mép thảm.</span>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1">
                  Thu mép mask ({Math.round(region.inset * 1000) / 10}% bán kính)
                  <input type="range" min={0} max={0.08} step={0.005} value={region.inset} onChange={(e) => setRound({ inset: Number(e.target.value) }, false)} aria-label="Thu mép mask" data-testid="mask-inset" />
                </label>
                <label className="flex flex-col gap-1">
                  Hướng đầu ra (°)
                  <Input type="number" step="1" value={region.rotation} onChange={(e) => setRound({ rotation: Math.max(-360, Math.min(360, Number(e.target.value) || 0)) })} className="h-8 w-20" data-testid="output-rotation" />
                </label>
                {[0, 90, 180, 270].map((d) => (
                  <Button key={d} type="button" size="sm" variant={region.rotation === d ? "secondary" : "ghost"} onClick={() => setRound({ rotation: d })}>
                    {d}°
                  </Button>
                ))}
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={concentric} onChange={(e) => setConcentric(e.target.checked)} data-testid="concentric-guides" /> Vòng đồng tâm tham khảo trên kết quả
                </label>
              </div>
            </div>
          ) : null}
          {region.method === "PERSPECTIVE_QUAD" || region.method === "RECT_CROP" ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={region.method === "RECT_CROP"}
                onChange={(e) =>
                  change(
                    e.target.checked
                      ? { method: "RECT_CROP", rect: (() => { const c = (region as Extract<Region, { method: "PERSPECTIVE_QUAD" }>).corners; const xs = c.map((p) => p.x); const ys = c.map((p) => p.y); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; })() }
                      : defaultRegion("PERSPECTIVE_QUAD", aspect),
                  )
                }
                data-testid="method-RECT_CROP"
              />
              Chỉ cắt khung chữ nhật (không làm phẳng phối cảnh)
            </label>
          ) : null}
          {region.method === "POLYGON_MASK" ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={pointsMode === "POLYGON"} onChange={(e) => setPointsMode(e.target.checked ? "POLYGON" : "NONE")} /> Bấm vào ảnh để thêm điểm
              </label>
              <Button type="button" size="sm" variant="ghost" disabled={region.points.length <= 3} onClick={() => change({ ...region, points: region.points.slice(0, -1) })}>
                Xóa điểm cuối
              </Button>
            </div>
          ) : null}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={incomplete} onChange={(e) => setIncomplete(e.target.checked)} data-testid="region-incomplete" /> Sản phẩm bị che một phần (không phục dựng phần bị che)
          </label>

          <div className="rounded-[var(--radius-control)] border border-dashed border-primary/40 p-3">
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
                    <span>
                      {p.shape} · tin cậy {p.confidence}
                    </span>
                    {p.occluded ? <Badge variant="warning">Bị che một phần: không phục dựng</Badge> : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const r = regionFromSuggestion(p, aspect);
                        setChoice(choiceOf(r, imageType));
                        change(r, true, false);
                        setSource("AI");
                        setSourceConfidence(null);
                        setTouched(true);
                      }}
                      data-testid={`use-suggestion-${i}`}
                    >
                      Dùng đề xuất này
                    </Button>
                    {p.notes ? <span className="w-full text-muted-foreground">{p.notes}</span> : null}
                  </div>
                ))}
                {aiDetection.result.limitations.map((l, i) => (
                  <span key={i} className="text-muted-foreground">
                    • {l}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          {canWrite && !local ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={pending || !confirmed || blocked} onClick={() => submit(false)} data-testid="region-save-only">
                Chỉ lưu vùng chọn (xử lý hàng loạt sau)
              </Button>
              <span className="text-muted-foreground">Cần tích xác nhận ở thanh bên dưới.</span>
            </div>
          ) : null}
          {advancedExtra}
        </div>
      </details>

      {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}

      {/* D — STICKY ACTION BAR */}
      {canWrite ? (
        <div className="sticky bottom-0 z-20 -mx-1 flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border border-border bg-card/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="normalize-action-bar">
          {qcStatus ? (
            <Badge variant={statusVariant(qcStatus)} data-testid="bar-qc-status">
              {QC_STATUS_LABEL[qcStatus]}
            </Badge>
          ) : null}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="region-confirm" disabled={blocked} />
            {qcStatus && qcStatus !== "PASS" ? "Tôi đã đọc cảnh báo và chấp nhận bản tham chiếu xấp xỉ" : "Tôi đã kiểm tra hình dạng, vùng chọn và kết quả"}
          </label>
          <span className="ml-auto" />
          {local ? (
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
          ) : (
            <LoadingButton type="button" pending={pending} pendingLabel="Đang lưu…" disabled={!confirmed || blocked} onClick={() => submit(true)} data-testid="region-process">
              Lưu và sang DNA & Smart Score
            </LoadingButton>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Tài khoản chỉ xem: không chuẩn hóa ảnh.</p>
      )}
    </div>
  );
}
