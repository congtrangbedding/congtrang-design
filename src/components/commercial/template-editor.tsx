"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import { ArtworkUpload, type ArtworkSelection } from "@/components/commercial/artwork-upload";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton, ProcessingStatus } from "@/components/ui/loading";
import {
  FIT_MODES,
  FIT_MODE_LABEL,
  LOGO_SAFE_ZONE,
  defaultTemplate,
  frontalAspect,
  packTemplateSchema,
  surfaceOutline,
  templateWarnings,
  type FitMode,
  type PackTemplate,
} from "@/modules/commercial/pack-template";
import { checkCompatibility, type TemplateRef } from "@/modules/commercial/artwork-input";
import { physicalRatioCheck, sizesMatchingArtwork, type AutoFitPlan } from "@/modules/commercial/auto-fit";
import type { MaterialSize } from "@/modules/commercial/constants";
import type { SurfaceDetectResult } from "@/modules/commercial/pack-template-service";
import { DETECTION_GEOMETRY_KEYS, DETECT_STATUS_LABEL, SIDES, SIDE_LABEL, type SideReport } from "@/modules/commercial/surface-detect";
import type { ActionState } from "@/modules/knowledge/errors";
import { detectSurfaceAction, planAutoFitAction, previewTemplateAction, saveTemplateVersionAction, setRenderCheckAction, storeTestRenderAction } from "@/app/(studio)/smart-template/actions";

type Pt = { x: number; y: number };
export type TemplateVersionView = {
  id: string;
  versionNumber: number;
  createdAt: string;
  config: unknown;
  note: string | null;
  renderCheck: string;
  renderCheckNote: string | null;
  testRenderUrl: string | null;
  basedOnId: string | null;
};
type Props = {
  imageId: string;
  readOnly: boolean;
  image: { url: string; width: number; height: number; filename: string | null };
  versions: TemplateVersionView[];
  previous: { id: string; versionNumber: number; imageFilename: string | null; config: unknown }[];
  /** Verified sizes of the pack's material (approved profile only) — the physical ratio check. */
  materialSizes?: MaterialSize[];
  profileApproved?: boolean;
  /** Other saved templates (latest per pack image) for "Template khác tương thích". */
  otherTemplates?: (TemplateRef & { imageId: string })[];
};
type Tool = "QUAD" | "POLYGON" | "LOCK" | "PAN";
const TOOL_LABEL: Record<Tool, string> = { QUAD: "4 góc sản phẩm", POLYGON: "Vùng bề mặt tự vẽ", LOCK: "Vùng khóa (che khuất)", PAN: "Di chuyển" };
const CORNER = ["TL", "TR", "BR", "BL"];
const RENDER_LABEL: Record<string, string> = { NOT_CHECKED: "Chưa kiểm tra render", PASS: "Render Đạt", FAIL: "Render Chưa đạt" };
const SIDE_SOURCE_TEXT = (r: SideReport) =>
  r.source === "RIM"
    ? `viền tối (${r.inliers}/${r.samples} điểm khớp, sai số ${r.rmsPx ?? "—"} px)`
    : r.source === "EDGE"
      ? "không có viền tối — theo đường đổi màu, cần kiểm tra"
      : r.source === "PERSPECTIVE"
        ? "nằm ngoài khung ảnh — dựng theo phối cảnh từ 3 cạnh đo được và tỷ lệ đã xác nhận"
        : r.source === "HINT"
          ? "nằm ngoài khung ảnh — giữ góc hiện tại"
          : "không thấy trong ảnh";
const RECON_MODE_TEXT = { UNIQUE: "xác định duy nhất", KEPT: "khớp cấu hình đã thiết lập", ESTIMATE: "nhiều nghiệm — cần xác nhận" } as const;

const parse = (raw: unknown): PackTemplate | null => {
  const r = packTemplateSchema.safeParse(raw);
  return r.success ? r.data : null;
};

/** V1.4 PT-01 — Template Editor: surface + perspective metadata on an existing pack image (the file is never changed). */
export function TemplateEditor({ imageId, readOnly, image, versions, previous, materialSizes = [], profileApproved = false, otherTemplates = [] }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const latest = versions[0] ?? null;
  const [t, setT] = useState<PackTemplate>(parse(latest?.config) ?? defaultTemplate());
  const [baseId, setBaseId] = useState<string | null>(latest?.id ?? null);
  const [dirty, setDirty] = useState(!latest);
  const [tool, setTool] = useState<Tool>("QUAD");
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<{ kind: "quad" | "poly" | "lock"; i: number; j?: number } | null>(null);
  const [lockDraft, setLockDraft] = useState<Pt[]>([]);
  const [art, setArt] = useState<ArtworkSelection | null>(null);
  /** STRICT: null until the artwork matches the product ratio or a person chooses crop / padding explicitly. */
  const [fit, setFit] = useState<FitMode | null>(null);
  const [offset, setOffset] = useState({ x: 0.5, y: 0.5 });
  const [bg, setBg] = useState("#FFFFFF");
  const [result, setResult] = useState<string | null>(null);
  const [showAfter, setShowAfter] = useState(true);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<ActionState | null>(null);
  // PT-01.2 Smart Auto Surface Detection.
  const [det, setDet] = useState<SurfaceDetectResult | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [beforeDetect, setBeforeDetect] = useState<{ t: PackTemplate; dirty: boolean } | null>(null);
  const [maskView, setMaskView] = useState(false);
  /** Advanced manual tools (corners, polygon, locks, inset, radius, lighting): only when detection is not enough. */
  const [adv, setAdv] = useState(false);
  /** The current corners may serve for sides outside the photo only when they come from a saved / person-set config. */
  const [hintable, setHintable] = useState(Boolean(latest));
  const svgRef = useRef<SVGSVGElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const W = image.width;
  const H = image.height;
  // Room around the photo for corners outside the frame (cut surfaces), up to one image side.
  const pad = Math.round(Math.max(W, H) * Math.min(1, Math.max(0.15, ...t.quad.map((p) => Math.max(-p.x, p.x - 1, -p.y, p.y - 1) + 0.05))));

  const templateRefs = useMemo(() => [{ id: "current", label: "Template đang mở", productAspect: t.productAspect }], [t.productAspect]);
  const artCompat = art ? checkCompatibility(art, templateRefs)[0]! : null;
  const pickArtwork = (a: ArtworkSelection | null) => {
    setArt(a);
    setResult(null);
    setFit(null);
  };
  // Smart Auto Fit: analysis of the artwork edges for the current product ratio (server, nothing stored).
  const artKey = art ? (art.source === "LIBRARY" ? `lib:${art.masterArtworkId}` : `file:${art.url}`) : null;
  const planKey = artKey ? `${artKey}|${t.productAspect}` : null;
  const [planState, setPlanState] = useState<{ key: string; plan: AutoFitPlan | null } | null>(null);
  const [acceptedKey, setAcceptedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!art || !planKey) return;
    const timer = setTimeout(async () => {
      const fd = new FormData();
      if (art.source === "LIBRARY") fd.set("masterArtworkId", art.masterArtworkId);
      else fd.set("artwork", art.file);
      fd.set("aspects", JSON.stringify([t.productAspect]));
      const r = await planAutoFitAction(fd);
      setPlanState({ key: planKey, plan: r.ok ? (r.plans?.[0] ?? null) : null });
    }, 350);
    return () => clearTimeout(timer);
  }, [art, planKey, t.productAspect]);
  // A result / acceptance only counts for the artwork and ratio it was made for.
  const plan = planState && planState.key === planKey ? planState.plan : null;
  const planBusy = Boolean(planKey) && planState?.key !== planKey;
  const extendAccepted = acceptedKey !== null && acceptedKey === planKey;
  const setExtendAccepted = (v: boolean) => setAcceptedKey(v ? planKey : null);
  /** STRICT stays the default: automatic COVER only for a matching ratio, EXTEND only when the analysis allows it; any other handling is an explicit admin choice. */
  const effectiveFit: FitMode | null = fit ?? plan?.fit ?? (artCompat?.compatible ? "COVER" : null);
  const ratioCheck = physicalRatioCheck(t.productAspect, materialSizes, profileApproved);
  const compatibleOthers = art ? otherTemplates.filter((o) => o.imageId !== imageId && checkCompatibility(art, [o])[0]!.compatible) : [];
  const verifiedForArt = art ? sizesMatchingArtwork(art.width / art.height, materialSizes, profileApproved) : [];

  const change = (patch: Partial<PackTemplate>) => {
    // Any manual change of the geometry means the region is no longer the detected one.
    const geometry = DETECTION_GEOMETRY_KEYS.some((k) => k in patch);
    setT((x) => {
      const n = { ...x, ...patch };
      if (geometry) delete n.detection;
      return n;
    });
    if ("quad" in patch) setHintable(true);
    setDirty(true);
    setResult(null);
  };
  const activeTool: Tool = adv ? tool : "PAN";
  const valid = packTemplateSchema.safeParse(t);
  const outline = useMemo(() => {
    try {
      return surfaceOutline(t, W, H);
    } catch {
      return [];
    }
  }, [t, W, H]);
  const warnings = useMemo(() => {
    try {
      return templateWarnings(t, W, H);
    } catch {
      return ["Bốn góc không hợp lệ (thẳng hàng hoặc trùng nhau)."];
    }
  }, [t, W, H]);

  const toNorm = (e: { clientX: number; clientY: number }): Pt => {
    const svg = svgRef.current!;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const q = p.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: q.x / W, y: q.y / H };
  };
  const clamp01 = (p: Pt) => ({ x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) });
  const round = (p: Pt) => ({ x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 });

  const onMove = (e: ReactPointerEvent) => {
    if (panRef.current && scrollRef.current) {
      scrollRef.current.scrollLeft = panRef.current.sl - (e.clientX - panRef.current.x);
      scrollRef.current.scrollTop = panRef.current.st - (e.clientY - panRef.current.y);
      return;
    }
    if (!drag || readOnly) return;
    const p = round(toNorm(e));
    if (drag.kind === "quad") {
      const q = [...t.quad] as PackTemplate["quad"];
      q[drag.i] = { x: Math.max(-0.5, Math.min(1.5, p.x)), y: Math.max(-0.5, Math.min(1.5, p.y)) };
      change({ quad: q });
    } else if (drag.kind === "poly") {
      change({ polygon: t.polygon.map((x, i) => (i === drag.i ? clamp01(p) : x)) });
    } else if (drag.kind === "lock") {
      change({ locks: t.locks.map((l, li) => (li === drag.i ? l.map((x, i) => (i === drag.j ? clamp01(p) : x)) : l)) });
    }
  };
  const onBackground = (e: ReactPointerEvent) => {
    if (activeTool === "PAN" && scrollRef.current) {
      panRef.current = { x: e.clientX, y: e.clientY, sl: scrollRef.current.scrollLeft, st: scrollRef.current.scrollTop };
      return;
    }
    if (readOnly) return;
    const p = round(clamp01(toNorm(e)));
    if (activeTool === "POLYGON") change({ polygon: [...t.polygon, p], surfaceMode: "POLYGON" });
    if (activeTool === "LOCK") setLockDraft((d) => [...d, p]);
  };
  const endDrag = () => {
    setDrag(null);
    panRef.current = null;
  };

  const loadConfig = (raw: unknown, id: string | null, label: string) => {
    const c = parse(raw);
    if (!c) return setMsg({ ok: false, message: "Cấu hình này không đọc được." });
    setT(c);
    setHintable(true);
    setDet(null);
    setBeforeDetect(null);
    setBaseId(id);
    setDirty(id === null || label.startsWith("Sao chép"));
    setResult(null);
    setMsg({ ok: true, message: `${label}. Chưa có gì thay đổi trên máy chủ.` });
  };

  const formWith = () => {
    const fd = new FormData();
    fd.set("imageId", imageId);
    if (art?.source === "LIBRARY") fd.set("masterArtworkId", art.masterArtworkId);
    else if (art) fd.set("artwork", art.file);
    fd.set("placement", JSON.stringify({ fit: effectiveFit, offsetX: offset.x, offsetY: offset.y, background: bg, extendAccepted: effectiveFit === "EXTEND" && extendAccepted }));
    return fd;
  };
  const preview = () =>
    start(async () => {
      const fd = formWith();
      fd.set("config", JSON.stringify(t));
      const r = await previewTemplateAction(fd);
      setMsg(r);
      if (r.ok && r.dataUrl) {
        setResult(r.dataUrl);
        setShowAfter(true);
      }
    });
  const runDetect = () => {
    setDetecting(true);
    setMaskView(false);
    start(async () => {
      const r = await detectSurfaceAction(imageId, t, hintable);
      setDetecting(false);
      setMsg(r);
      setDet(r.result ?? null);
      const proposal = r.result?.proposal ?? null;
      if (proposal) {
        setBeforeDetect((b) => b ?? { t, dirty });
        setT(proposal);
        setDirty(true);
        setResult(null);
        setMaskView(true);
      }
    });
  };
  const undoDetect = () => {
    if (!beforeDetect) return;
    setT(beforeDetect.t);
    setDirty(beforeDetect.dirty);
    setBeforeDetect(null);
    setDet(null);
    setMaskView(false);
    setResult(null);
    setMsg({ ok: true, message: "Đã hoàn tác kết quả nhận diện; cấu hình trước đó được giữ nguyên." });
  };
  /** One-time admin choice between the perspectives consistent with a cut surface (keeps the detection label). */
  const pickPerspective = (q: PackTemplate["quad"]) => {
    setT((x) => ({ ...x, quad: q.map((p) => ({ x: Math.max(-2, Math.min(3, p.x)), y: Math.max(-2, Math.min(3, p.y)) })) as PackTemplate["quad"], detection: x.detection ? { ...x.detection, reviewed: false } : x.detection }));
    setDirty(true);
    setResult(null);
  };
  const setReviewed = (reviewed: boolean) => setT((x) => (x.detection ? { ...x, detection: { ...x.detection, reviewed } } : x));
  const save = () =>
    start(async () => {
      // Saving a detected region is the person's acceptance; a NEEDS_REVIEW region needs the explicit check first.
      const cfg: PackTemplate = t.detection && (t.detection.status === "DETECTED" || t.detection.status === "PARTIAL" || t.detection.reviewed) ? { ...t, detection: { ...t.detection, reviewed: true } } : t;
      const r = await saveTemplateVersionAction(imageId, cfg, baseId, note || null);
      setMsg(r);
      if (r.ok && r.id) {
        setT(cfg);
        setHintable(true); // a person-set configuration now exists: kept corners may guide the next detection
        setBeforeDetect(null);
        setBaseId(r.id);
        setDirty(false);
        setNote("");
        router.refresh();
      }
    });
  const storeRender = (templateId: string) =>
    start(async () => {
      const fd = formWith();
      fd.set("templateId", templateId);
      const r = await storeTestRenderAction(fd);
      setMsg(r);
      if (r.ok) router.refresh();
    });
  const check = (templateId: string, result: "PASS" | "FAIL") =>
    start(async () => {
      const r = await setRenderCheckAction(imageId, templateId, result, null);
      setMsg(r);
      if (r.ok) router.refresh();
    });

  const P = (p: Pt) => `${p.x * W},${p.y * H}`;
  const handle = Math.max(W, H) / 90;
  const savedLatest = versions[0] ?? null;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]" data-testid="template-editor">
      {/* Canvas */}
      <section className="grid content-start gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {adv ? (
            (Object.keys(TOOL_LABEL) as Tool[]).map((k) => (
              <Button key={k} type="button" size="sm" variant={tool === k ? "default" : "outline"} onClick={() => setTool(k)} disabled={readOnly && k !== "PAN"} data-testid={`tool-${k}`}>
                {TOOL_LABEL[k]}
              </Button>
            ))
          ) : (
            <span className="text-xs text-muted-foreground">Kéo để di chuyển ảnh · công cụ chỉnh tay nằm trong Thiết lập nâng cao</span>
          )}
          {outline.length ? (
            <Button type="button" size="sm" variant={maskView ? "default" : "outline"} onClick={() => setMaskView((m) => !m)} data-testid="mask-toggle">
              {maskView ? "Ẩn mask" : "Xem mask"}
            </Button>
          ) : null}
          <span className="ml-auto flex items-center gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={() => setZoom((z) => Math.max(1, z / 1.5))} aria-label="Thu nhỏ">
              <Minus className="size-3.5" aria-hidden />
            </Button>
            <span className="w-12 text-center text-xs" data-testid="zoom-level">
              {Math.round(zoom * 100)}%
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={() => setZoom((z) => Math.min(6, z * 1.5))} aria-label="Phóng to" data-testid="zoom-in">
              <Plus className="size-3.5" aria-hidden />
            </Button>
          </span>
        </div>
        <div ref={scrollRef} className="max-h-[75vh] overflow-auto rounded-md border bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:16px_16px]" data-testid="template-canvas">
          <div style={{ width: `${zoom * 100}%` }} className="relative">
            <svg
              ref={svgRef}
              viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}`}
              className={`block w-full touch-none select-none ${activeTool === "PAN" ? "cursor-grab" : "cursor-crosshair"}`}
              onPointerMove={onMove}
              onPointerUp={endDrag}
              onPointerLeave={endDrag}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget || (e.target as Element).tagName === "image") onBackground(e);
              }}
              data-testid="template-svg"
            >
              <image href={result && showAfter ? result : image.url} x={0} y={0} width={W} height={H} preserveAspectRatio="none" />
              <rect x={0} y={0} width={W} height={H} fill="none" stroke="#999" strokeDasharray="8 6" vectorEffect="non-scaling-stroke" />
              {/* Logo safe zone (80 px on 800 × 800) */}
              <rect x={0} y={0} width={W} height={H * LOGO_SAFE_ZONE} fill="rgba(59,130,246,0.08)" stroke="rgba(59,130,246,0.6)" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
              {!(result && showAfter) && maskView && outline.length ? (
                <path
                  d={`M${-pad},${-pad}H${W + pad}V${H + pad}H${-pad}Z M${outline.map(P).join(" L")}Z`}
                  fillRule="evenodd"
                  fill="rgba(15,23,42,0.62)"
                  data-testid="mask-view"
                />
              ) : null}
              {!(result && showAfter) ? (
                <>
                  {det?.detection.outer && t.detection ? (
                    <polygon points={det.detection.outer.map(P).join(" ")} fill="none" stroke="#dc2626" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" data-testid="detected-outline" />
                  ) : null}
                  <polygon points={t.quad.map(P).join(" ")} fill="none" stroke="#f59e0b" strokeWidth={2} strokeDasharray="10 6" vectorEffect="non-scaling-stroke" data-testid="quad-outline" />
                  {outline.length ? <polygon points={outline.map(P).join(" ")} fill="rgba(34,197,94,0.18)" stroke="#16a34a" strokeWidth={2} vectorEffect="non-scaling-stroke" data-testid="surface-outline" /> : null}
                  {t.locks.map((l, li) => (
                    <g key={li}>
                      <polygon points={l.map(P).join(" ")} fill="rgba(239,68,68,0.25)" stroke="#dc2626" strokeWidth={2} vectorEffect="non-scaling-stroke" data-testid="lock-outline" />
                      {!readOnly && activeTool === "LOCK"
                        ? l.map((p, i) => <circle key={i} cx={p.x * W} cy={p.y * H} r={handle * 0.6} fill="#dc2626" onPointerDown={(e) => { e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); setDrag({ kind: "lock", i: li, j: i }); }} />)
                        : null}
                    </g>
                  ))}
                  {lockDraft.length ? <polyline points={lockDraft.map(P).join(" ")} fill="none" stroke="#dc2626" strokeWidth={2} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" /> : null}
                  {t.surfaceMode === "POLYGON" && !readOnly && activeTool === "POLYGON"
                    ? t.polygon.map((p, i) => <circle key={i} cx={p.x * W} cy={p.y * H} r={handle * 0.6} fill="#16a34a" onPointerDown={(e) => { e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); setDrag({ kind: "poly", i }); }} data-testid="poly-handle" />)
                    : null}
                  {(adv ? t.quad : []).map((p, i) => (
                    <g key={i}>
                      <circle
                        cx={p.x * W}
                        cy={p.y * H}
                        r={handle}
                        fill="rgba(245,158,11,0.85)"
                        stroke="#fff"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                        className={readOnly ? "" : "cursor-move"}
                        onPointerDown={(e) => {
                          if (readOnly) return;
                          e.stopPropagation();
                          (e.target as Element).setPointerCapture?.(e.pointerId);
                          setDrag({ kind: "quad", i });
                        }}
                        data-testid={`quad-handle-${CORNER[i]}`}
                      />
                      <text x={p.x * W} y={p.y * H - handle * 1.4} textAnchor="middle" fontSize={handle * 1.3} fill="#b45309" fontWeight={700}>
                        {CORNER[i]}
                      </text>
                    </g>
                  ))}
                </>
              ) : null}
            </svg>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Bấm <strong>Tự nhận diện mặt thảm</strong>: hệ thống tìm viền, 4 góc phối cảnh, bo góc và vùng thay họa tiết. Vùng xanh = bề mặt được thay; đường đỏ nét đứt = đường bao
          thảm và viền được bảo vệ; “Xem mask” làm tối mọi phần được giữ nguyên. Chỉ khi kết quả chưa đạt mới mở Thiết lập nâng cao để chỉnh tay.
        </p>
        <p className={adv ? "text-xs text-muted-foreground" : "hidden"}>
          Kéo 4 điểm cam vào 4 góc <strong>mặt trên</strong> của thảm (với ảnh chụp nghiêng: không tính phần độ dày mép màu đen nhìn thấy ở cạnh gần); được phép kéo ra ngoài khung
          ảnh khi thảm bị cắt. Phóng to và chỉnh “Chừa viền” để viền đen được giữ nguyên. Vùng xanh = bề mặt được thay họa tiết; viền, nền, chữ và mọi thứ bên ngoài được khóa.
          Vùng đỏ = vùng khóa thêm (tay, chân, khăn…). Khung xanh dương nét đứt = vùng logo.
        </p>
        {activeTool === "LOCK" && !readOnly ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span>Bấm lên ảnh để thêm điểm vùng khóa ({lockDraft.length} điểm).</span>
            <Button type="button" size="sm" variant="outline" disabled={lockDraft.length < 3} onClick={() => { change({ locks: [...t.locks, lockDraft] }); setLockDraft([]); }} data-testid="lock-finish">
              Hoàn tất vùng khóa
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!lockDraft.length} onClick={() => setLockDraft([])}>
              Hủy
            </Button>
            {t.locks.length ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => change({ locks: t.locks.slice(0, -1) })}>
                Xóa vùng khóa cuối ({t.locks.length})
              </Button>
            ) : null}
          </div>
        ) : null}
        {activeTool === "POLYGON" && !readOnly ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span>Bấm lên ảnh để thêm điểm ({t.polygon.length}); kéo điểm để chỉnh.</span>
            <Button type="button" size="sm" variant="ghost" disabled={!t.polygon.length} onClick={() => change({ polygon: t.polygon.slice(0, -1) })}>
              Bỏ điểm cuối
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => change({ polygon: [], surfaceMode: "FROM_QUAD" })}>
              Quay lại vùng theo 4 góc
            </Button>
          </div>
        ) : null}
      </section>

      {/* Settings */}
      <aside className="grid content-start gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-2" data-testid="template-state">
          {savedLatest ? <Badge variant="outline">Đã lưu: v{savedLatest.versionNumber}</Badge> : <Badge variant="warning">Chưa có Template</Badge>}
          {dirty ? <Badge variant="warning">Có thay đổi chưa lưu</Badge> : <Badge variant="success">Đã đồng bộ</Badge>}
        </div>
        {/* PT-01.2 Smart Auto Surface Detection (primary action) */}
        <section className="grid gap-2 rounded-md border border-primary/40 bg-primary/5 p-3" data-testid="auto-detect">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold">Tự nhận diện mặt thảm</p>
            {detecting ? (
              <Badge variant="outline" data-testid="detect-status">Đang nhận diện</Badge>
            ) : det ? (
              <Badge variant={det.detection.status === "DETECTED" || det.detection.status === "PARTIAL" ? (t.detection ? "success" : "outline") : det.detection.status === "NEEDS_REVIEW" ? "warning" : "destructive"} data-testid="detect-status">
                {det.detection.status !== "FAILED" && !t.detection ? "Đã chỉnh tay sau nhận diện" : DETECT_STATUS_LABEL[det.detection.status]}
              </Badge>
            ) : t.detection ? (
              <Badge variant="outline" data-testid="detect-status">
                Cấu hình tự nhận diện · {Math.round(t.detection.confidence * 100)}%
              </Badge>
            ) : null}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Tìm viền thảm, 4 góc phối cảnh, bo góc, viền cần bảo vệ và vùng thay họa tiết ngay trên máy chủ — không gọi AI, không lưu gì cho tới khi bạn bấm Lưu.
          </p>
          {!readOnly ? (
            <div className="flex flex-wrap gap-2">
              <LoadingButton type="button" size="sm" pending={detecting} pendingLabel="Đang nhận diện…" disabled={pending} onClick={runDetect} data-testid="auto-detect-run">
                {det ? "Nhận diện lại" : "Tự nhận diện mặt thảm"}
              </LoadingButton>
              {beforeDetect ? (
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={undoDetect} data-testid="auto-detect-undo">
                  <RotateCcw className="size-3.5" aria-hidden /> Hoàn tác
                </Button>
              ) : null}
            </div>
          ) : null}
          {detecting ? (
            <ProcessingStatus
              title="Đang nhận diện"
              stages={[
                { label: "Tìm viền thảm và điểm bên trong", state: "ACTIVE" },
                { label: "Khớp 4 cạnh, 4 góc phối cảnh, bo góc", state: "PENDING" },
                { label: "Tạo mask và đánh giá độ tin cậy", state: "PENDING" },
              ]}
            />
          ) : null}
          {det && !detecting ? (
            <div className="grid gap-1.5 text-xs" data-testid="detect-details">
              {det.detection.status !== "FAILED" ? (
                <>
                  <p data-testid="detect-confidence">
                    Độ tin cậy <strong>{Math.round(det.detection.confidence * 100)}%</strong> · {det.ms} ms · hình dạng: chữ nhật bo góc
                  </p>
                  <ul className="grid gap-0.5" data-testid="detect-sides">
                    {SIDES.map((k) => (
                      <li key={k} className={det.detection.sides[k].source === "RIM" ? "" : "text-amber-700"}>
                        Cạnh {SIDE_LABEL[k]}: {SIDE_SOURCE_TEXT(det.detection.sides[k])}
                      </li>
                    ))}
                  </ul>
                  <p className="text-muted-foreground">
                    Viền bảo vệ ≈ {det.rimSourcePx ?? "—"} px · bo góc {det.detection.cornerRadius !== null ? `${(det.detection.cornerRadius * 100).toFixed(1)}%` : "giữ giá trị hiện tại"} · tỷ lệ nhìn trên ảnh{" "}
                    {det.detection.apparentAspect ?? "—"} (phối cảnh — không dùng làm tỷ lệ thật; giữ {t.productAspect} đã xác nhận)
                  </p>
                  {det.detection.reconstruction ? (
                    <div className="grid gap-1 rounded border bg-background p-2" data-testid="detect-perspective">
                      <p>
                        Bề mặt bị cắt: cạnh {SIDE_LABEL[det.detection.reconstruction.side]} ngoài khung · phối cảnh{" "}
                        <strong data-testid="detect-perspective-mode">{RECON_MODE_TEXT[det.detection.reconstruction.mode]}</strong> · phần nhìn thấy lệch ≤ {det.detection.reconstruction.ambiguityPx} px giữa các
                        tiêu cự hợp lệ ({det.detection.reconstruction.focalRange[0]}–{det.detection.reconstruction.focalRange[1]} × cạnh ảnh)
                        {det.detection.reconstruction.arcRmsPx !== null ? ` · góc bo khớp cung tròn ${det.detection.reconstruction.arcRmsPx} px` : ""}
                      </p>
                      <p className="text-muted-foreground">
                        Khung cam = hình học đầy đủ của thảm (4 góc phối cảnh, có thể nằm ngoài ảnh); vùng xanh = phần mặt in nhìn thấy (chỉ phần này được thay họa tiết, phần Artwork
                        ngoài khung bị khung ảnh che tự nhiên).
                      </p>
                      {det.detection.reconstruction.mode === "ESTIMATE" && det.detection.reconstruction.alternatives.length > 1 && t.detection && !readOnly ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>Chọn phối cảnh đúng (một lần, quản trị viên):</span>
                          {det.detection.reconstruction.alternatives.map((q, i) => (
                            <Button
                              key={i}
                              type="button"
                              size="sm"
                              variant={t.quad.every((p, j) => Math.abs(p.x - q[j]!.x) < 1e-4 && Math.abs(p.y - q[j]!.y) < 1e-4) ? "default" : "outline"}
                              onClick={() => pickPerspective(q)}
                              data-testid={`persp-option-${i}`}
                            >
                              {i === 0 ? "Tham chiếu" : `Phương án ${i + 1}`}
                            </Button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {det.comparison ? (
                    <p data-testid="detect-compare">
                      So với v{det.comparison.versionNumber} đã lưu: trùng {(det.comparison.iou * 100).toFixed(1)}% · bỏ sót {(det.comparison.missedShare * 100).toFixed(1)}% · lấn ra{" "}
                      {(det.comparison.extraShare * 100).toFixed(1)}% · góc lệch tối đa {det.comparison.maxCornerPx} px
                    </p>
                  ) : null}
                </>
              ) : null}
              {det.detection.notes.length ? (
                <ul className="list-disc pl-4 text-muted-foreground" data-testid="detect-notes">
                  {det.detection.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              ) : null}
              {det.detection.status === "FAILED" && !readOnly ? (
                <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setAdv(true)} data-testid="open-advanced">
                  Mở Thiết lập nâng cao để chỉnh tay
                </Button>
              ) : null}
            </div>
          ) : null}
          {t.detection?.status === "NEEDS_REVIEW" && !readOnly ? (
            <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs" data-testid="detect-review">
              <input type="checkbox" checked={t.detection.reviewed} onChange={(e) => setReviewed(e.target.checked)} data-testid="detect-reviewed" className="mt-0.5" />
              <span>
                Tôi đã kiểm tra vùng nhận diện và phối cảnh trên ảnh (bật “Xem mask”, phóng to các góc và mép; với bề mặt bị cắt: xem thử Artwork theo phối cảnh đã chọn). Vùng chưa
                xác định chắc chắn không được lưu nếu chưa xác nhận; sau khi lưu, nhân viên sản xuất dùng lại cấu hình này, không phải làm lại.
              </span>
            </label>
          ) : null}
        </section>

        <fieldset className="grid gap-2 rounded-md border p-3" disabled={readOnly}>
          <legend className="px-1 text-xs font-semibold">Sản phẩm</legend>
          <label className="grid gap-1 text-xs">
            <span>Tỷ lệ thật của thảm (rộng ÷ cao) — bạn xác nhận, không đo từ ảnh</span>
            <span className="flex gap-2">
              <Input type="number" step="0.001" min={0.2} max={5} value={t.productAspect} onChange={(e) => change({ productAspect: Number(e.target.value) || 1 })} className="h-8" data-testid="product-aspect" />
              <Button type="button" size="sm" variant="outline" onClick={() => change({ productAspect: frontalAspect(t.quad, W, H) })} title="Chỉ đúng với ảnh chụp chính diện" data-testid="aspect-from-quad">
                Gợi ý từ 4 góc
              </Button>
            </span>
          </label>
          <p className={ratioCheck.status === "MATCH" ? "text-[11px] text-success" : ratioCheck.status === "NO_MATCH" ? "text-[11px] text-amber-700" : "text-[11px] text-muted-foreground"} data-testid="ratio-check">
            {ratioCheck.note}
          </p>
          <p className="text-[11px] text-muted-foreground">Vùng bề mặt: {t.surfaceMode === "FROM_QUAD" ? "theo 4 góc (bo góc, chừa viền)" : `tự vẽ (${t.polygon.length} điểm)`} · {t.locks.length} vùng khóa</p>
        </fieldset>

        <details className="rounded-md border p-3" open={adv} onToggle={(e) => setAdv(e.currentTarget.open)} data-testid="advanced">
          <summary className="cursor-pointer text-xs font-semibold" data-testid="advanced-toggle">
            Thiết lập nâng cao — kéo 4 góc, vùng tự vẽ, vùng khóa, chừa viền, bo góc, ánh sáng &amp; kết cấu
          </summary>
          <div className="mt-2 grid gap-3">
            <fieldset className="grid gap-2" disabled={readOnly}>
              <p className="text-[11px] text-muted-foreground">Dùng các công cụ phía trên ảnh (4 góc sản phẩm, vùng tự vẽ, vùng khóa). Chỉnh tay sẽ bỏ nhãn “tự nhận diện” của cấu hình.</p>
              <label className="grid gap-1 text-xs">
                <span>Chừa viền (mép không in): {(t.edgeInset * 100).toFixed(1)}% cạnh ngắn</span>
                <input type="range" min={0} max={0.05} step={0.0005} value={t.edgeInset} onChange={(e) => change({ edgeInset: Number(e.target.value) })} data-testid="edge-inset" />
              </label>
              <label className="grid gap-1 text-xs">
                <span>Bo góc: {(t.cornerRadius * 100).toFixed(1)}% cạnh ngắn</span>
                <input type="range" min={0} max={0.3} step={0.001} value={t.cornerRadius} onChange={(e) => change({ cornerRadius: Number(e.target.value) })} data-testid="corner-radius" />
              </label>
            </fieldset>
            <fieldset className="grid gap-2" disabled={readOnly}>
              <legend className="text-xs font-semibold">Ánh sáng &amp; kết cấu vật liệu</legend>
              <Select value={t.shading.mode} onChange={(e) => change({ shading: { ...t.shading, mode: e.target.value as PackTemplate["shading"]["mode"] } })} className="h-8 text-xs" data-testid="shading-mode">
                <option value="FLAT_REGIONS">Giữ ánh sáng + vân vật liệu (tách khỏi họa tiết cũ)</option>
                <option value="NONE">Không (in phẳng)</option>
              </Select>
              <label className="grid gap-1 text-xs">
                <span>Số mảng màu của họa tiết cũ: {t.shading.regions}</span>
                <input type="range" min={2} max={10} step={1} value={t.shading.regions} onChange={(e) => change({ shading: { ...t.shading, regions: Number(e.target.value) } })} />
              </label>
              <label className="grid gap-1 text-xs">
                <span>Cường độ ánh sáng / vân: {Math.round(t.shading.strength * 100)}%</span>
                <input type="range" min={0} max={1} step={0.05} value={t.shading.strength} onChange={(e) => change({ shading: { ...t.shading, strength: Number(e.target.value) } })} data-testid="shading-strength" />
              </label>
            </fieldset>
          </div>
        </details>
        <fieldset className="grid gap-2 rounded-md border p-3" disabled={pending}>
          <legend className="px-1 text-xs font-semibold">Artwork thử nghiệm (không lưu)</legend>
          <ArtworkUpload templates={templateRefs} onChange={pickArtwork} disabled={pending} title="Nạp Artwork thử nghiệm" compact />
          {art ? (
            <div className="grid gap-1 rounded border p-2 text-xs" data-testid="auto-fit">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Tự khớp Artwork</span>
                {plan ? (
                  <Badge variant={plan.decision === "EXACT" ? "success" : plan.decision === "EXTEND" ? "warning" : "destructive"} data-testid="auto-fit-decision">
                    {plan.decision === "EXACT" ? "Đúng tỷ lệ" : plan.decision === "EXTEND" ? "Mở rộng nền — cần nghiệm thu" : "Không có phương án tự động"}
                  </Badge>
                ) : null}
              </div>
              {planBusy && !plan ? <InlineLoader label="Đang phân tích tỷ lệ và mép Artwork…" /> : null}
              {plan ? (
                <>
                  <p data-testid="auto-fit-summary">{plan.summary}</p>
                  {plan.reasons.length ? (
                    <ul className="list-disc pl-4 text-muted-foreground" data-testid="auto-fit-reasons">
                      {plan.reasons.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  ) : null}
                  {plan.decision !== "EXACT" ? (
                    <p data-testid="auto-fit-others">
                      {compatibleOthers.length ? (
                        <>
                          Template khác đúng tỷ lệ Artwork:{" "}
                          {compatibleOthers.slice(0, 5).map((o, i) => (
                            <span key={o.id}>
                              {i ? " · " : ""}
                              <a className="underline" href={`/smart-template/master-template/${o.imageId}`}>
                                {o.label}
                              </a>
                            </span>
                          ))}
                        </>
                      ) : (
                        `Chưa có Template đã lưu đúng tỷ lệ ${(art.width / art.height).toFixed(3)} : 1.`
                      )}
                      {verifiedForArt.length ? ` Kích thước đã xác minh đúng tỷ lệ Artwork: ${verifiedForArt.join(", ")} (cần ảnh Template cho kích thước này).` : ""}
                    </p>
                  ) : null}
                </>
              ) : null}
              {effectiveFit === "EXTEND" && !readOnly ? (
                <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2" data-testid="extend-review">
                  <input type="checkbox" className="mt-0.5" checked={extendAccepted} onChange={(e) => setExtendAccepted(e.target.checked)} data-testid="extend-accepted" />
                  <span>Tôi đã xem trước và nghiệm thu phần nền mở rộng: chữ, nhân vật, logo và khung giữ nguyên. Chưa nghiệm thu thì không lưu được ảnh render thử.</span>
                </label>
              ) : null}
            </div>
          ) : null}
          {art && artCompat && !artCompat.compatible && plan?.decision !== "EXTEND" ? (
            <p className="text-xs text-amber-700" data-testid="strict-warning">
              STRICT: artwork không đúng tỷ lệ sản phẩm nên hệ thống không tự cắt, kéo giãn hay thêm nền. Chỉ quản trị mới chọn tay cách xử lý bên dưới khi cần thử.
            </p>
          ) : null}
          {adv || fit !== null || !plan || plan.decision === "NONE" ? (
            <Select value={fit ?? ""} onChange={(e) => setFit((e.target.value || null) as FitMode | null)} className="h-8 text-xs" data-testid="fit-mode">
              <option value="">{plan?.fit ? `— Tự động: ${FIT_MODE_LABEL[plan.fit]} —` : "— Quản trị chọn tay cách xử lý khi lệch tỷ lệ —"}</option>
              {FIT_MODES.map((f) => (
                <option key={f} value={f}>
                  {FIT_MODE_LABEL[f]}
                </option>
              ))}
            </Select>
          ) : null}
          {effectiveFit === "COVER" ? (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="grid gap-1">
                Vùng hiển thị ngang
                <input type="range" min={0} max={1} step={0.05} value={offset.x} onChange={(e) => setOffset({ ...offset, x: Number(e.target.value) })} />
              </label>
              <label className="grid gap-1">
                Vùng hiển thị dọc
                <input type="range" min={0} max={1} step={0.05} value={offset.y} onChange={(e) => setOffset({ ...offset, y: Number(e.target.value) })} />
              </label>
            </div>
          ) : effectiveFit === "CONTAIN" ? (
            <label className="flex items-center gap-2 text-xs">
              Màu nền phần thiếu <input type="color" value={bg} onChange={(e) => setBg(e.target.value.toUpperCase())} />
            </label>
          ) : null}
          <LoadingButton type="button" size="sm" pending={pending} pendingLabel="Đang render…" disabled={!art || !effectiveFit || !valid.success} onClick={preview} data-testid="template-preview">
            Xem trước thay họa tiết
          </LoadingButton>
          {result ? (
            <div className="flex gap-1" role="group" aria-label="Trước / sau">
              <Button type="button" size="sm" variant={showAfter ? "outline" : "default"} onClick={() => setShowAfter(false)} data-testid="show-before">
                Trước
              </Button>
              <Button type="button" size="sm" variant={showAfter ? "default" : "outline"} onClick={() => setShowAfter(true)} data-testid="show-after">
                Sau
              </Button>
            </div>
          ) : null}
        </fieldset>

        {warnings.length ? (
          <Alert variant="warning" data-testid="template-warnings">
            <ul className="list-disc pl-4 text-xs">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {!valid.success ? <Alert variant="destructive">{valid.error.issues[0]?.message}</Alert> : null}

        {!readOnly ? (
          <div className="grid gap-2 rounded-md border p-3">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Ghi chú phiên bản (tùy chọn)" className="text-xs" />
            <LoadingButton type="button" pending={pending} disabled={!valid.success || !dirty} onClick={save} data-testid="template-save">
              {t.detection ? "Lưu cấu hình đã nghiệm thu (phiên bản mới)" : "Lưu Template (phiên bản mới)"}
            </LoadingButton>
          </div>
        ) : null}
        {msg?.message ? (
          <p className={msg.ok ? "text-xs text-success" : "text-xs text-destructive"} role="status" data-testid="template-message">
            {msg.message}
          </p>
        ) : null}

        {previous.length && !readOnly ? (
          <div className="grid gap-1 rounded-md border border-dashed p-3 text-xs" data-testid="template-previous">
            <p className="font-medium">Ảnh nguồn của vị trí này đã được thay. Cấu hình của ảnh trước:</p>
            {previous.slice(0, 3).map((p) => (
              <Button key={p.id} type="button" size="sm" variant="outline" className="w-fit" onClick={() => loadConfig(p.config, null, `Sao chép cấu hình v${p.versionNumber} của ${p.imageFilename ?? "ảnh trước"} — phải kiểm tra lại với ảnh mới`)}>
                Dùng lại v{p.versionNumber} ({p.imageFilename ?? "ảnh trước"}) · cần kiểm tra lại
              </Button>
            ))}
          </div>
        ) : null}

        <div className="grid gap-2 rounded-md border p-3 text-xs" data-testid="template-versions">
          <p className="font-semibold">Phiên bản Template ({versions.length}) — không phiên bản nào bị ghi đè</p>
          {versions.map((v) => (
            <div key={v.id} className="grid gap-1 rounded border p-2" data-testid="template-version">
              <div className="flex flex-wrap items-center gap-2">
                <strong>v{v.versionNumber}</strong>
                <span className="text-muted-foreground">{new Date(v.createdAt).toLocaleString("vi-VN")}</span>
                <Badge variant={v.renderCheck === "PASS" ? "success" : v.renderCheck === "FAIL" ? "destructive" : "outline"} data-testid="render-check">
                  {RENDER_LABEL[v.renderCheck] ?? v.renderCheck}
                </Badge>
                {v.id === baseId && !dirty ? <Badge variant="outline">đang mở</Badge> : null}
                {parse(v.config)?.detection ? (
                  <Badge variant="outline" data-testid="version-detected">
                    Tự nhận diện · {Math.round(parse(v.config)!.detection!.confidence * 100)}%
                  </Badge>
                ) : null}
                <Button type="button" size="sm" variant="ghost" onClick={() => loadConfig(v.config, v.id, `Đã mở cấu hình v${v.versionNumber}`)} data-testid="template-restore">
                  <RotateCcw className="size-3.5" aria-hidden /> Khôi phục
                </Button>
              </div>
              {v.note ? <p className="text-muted-foreground">{v.note}</p> : null}
              {v.testRenderUrl ? (
                <a href={v.testRenderUrl} target="_blank" rel="noreferrer" className="w-fit" data-testid="test-render-link">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={v.testRenderUrl} alt={`Render thử v${v.versionNumber}`} className="max-h-40 rounded border" />
                </a>
              ) : !readOnly ? (
                <LoadingButton type="button" size="sm" variant="outline" pending={pending} disabled={!art || !effectiveFit || (effectiveFit === "EXTEND" && !extendAccepted)} onClick={() => storeRender(v.id)} title={!art ? "Chọn artwork thử nghiệm trước" : !effectiveFit ? "Chọn cách xử lý tỷ lệ trước" : effectiveFit === "EXTEND" && !extendAccepted ? "Nghiệm thu phần nền mở rộng trước" : undefined} data-testid="store-test-render">
                  Lưu ảnh render thử (độ phân giải gốc)
                </LoadingButton>
              ) : null}
              {v.testRenderUrl && !readOnly ? (
                <span className="flex gap-1">
                  <Button type="button" size="sm" variant={v.renderCheck === "PASS" ? "default" : "outline"} disabled={pending} onClick={() => check(v.id, "PASS")} data-testid="render-pass">
                    Đạt
                  </Button>
                  <Button type="button" size="sm" variant={v.renderCheck === "FAIL" ? "default" : "outline"} disabled={pending} onClick={() => check(v.id, "FAIL")} data-testid="render-fail">
                    Chưa đạt
                  </Button>
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
