"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnalysisControls, type AnalysisConfig, type AnalysisMode, type AnalysisPhase } from "@/components/dna/analysis-controls";
import { DnaDetails, TechnicalFacts } from "@/components/dna/dna-details";
import { LeanDetails, SmartScoreCard } from "@/components/dna/smart-score-card";
import { TagPicker } from "@/components/dna/tag-picker";
import { RegionEditor } from "@/components/normalize/region-editor";
import { useActionForm } from "@/components/use-action-form";
import { useAutoAdvanceStep } from "@/components/use-auto-advance";
import { useWorkflowPrefs } from "@/components/workflow-prefs";
import { Alert } from "@/components/ui/alert";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { LoadingButton } from "@/components/ui/loading";
import { STEP_STATUS_LABEL, type StepDef, type StepRuntime, type StepStatus } from "@/lib/auto-advance";
import { cn } from "@/lib/utils";
import type { DnaView, ProviderStatus } from "@/modules/dna/view";
import type { VocabularyEntry } from "@/modules/dna/tags";
import { CLASSIFICATIONS, CLASSIFICATION_LABEL } from "@/modules/knowledge/constants";
import type { ActionState } from "@/modules/knowledge/errors";
import type { Region } from "@/modules/normalize/geometry";
import type { RegionProfile } from "@/modules/normalize/normalize";
import { IMAGE_TYPE_LABEL, SHAPE_CONFIDENCE_OK, SHAPE_LABEL, detectShape, type ImageType, type ProductShape, type ShapeDetection } from "@/modules/normalize/shape-detect";

type Line = { code: string; nameVi: string };
type Text = "title" | "productLineCode" | "style" | "collection" | "notes" | "mainSubject";
type Lists = "tags" | "secondaryStyles" | "decorativeMotifs";
type StepId = "image" | "normalize" | "mode" | "cost" | "analysis" | "save";

const asList = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);

/** Reference workflow: each step auto-advances only after its proven completion; pauses at region, cost, review, save. */
const STEPS: StepDef<StepId>[] = [
  { stepId: "image", label: "Ảnh tham chiếu", nextStepId: "normalize" },
  { stepId: "normalize", label: "Artwork chuẩn hóa", nextStepId: "mode", requiresApproval: true },
  { stepId: "mode", label: "Chế độ phân tích", nextStepId: "cost" },
  { stepId: "cost", label: "Chi phí và xác nhận", nextStepId: "analysis", requiresCostConfirmation: true },
  { stepId: "analysis", label: "Visual DNA + Smart Score", nextStepId: "save" },
  { stepId: "save", label: "Xác nhận và lưu", nextStepId: null, requiresApproval: true, requiresPersistence: true },
];

const STATUS_STYLE: Record<StepStatus, string> = {
  PENDING: "border-border text-muted-foreground",
  PROCESSING: "border-primary text-primary",
  SUCCESS: "border-success bg-success-soft text-success",
  NEEDS_CONFIRMATION: "border-warning bg-warning-soft text-warning",
  ERROR: "border-destructive bg-destructive-soft text-destructive",
  STALE: "border-warning text-warning",
};

/**
 * Thêm tham chiếu (V1.1): 1 Ảnh → 2 Artwork chuẩn hóa → 3 Chế độ (LEAN / DEEP) → 4 Chi phí → 5 Visual DNA + Smart Score
 * → 6 Xác nhận và lưu. One form on one page: going back never loses the file, the region, the analysis or typed values,
 * and opening a previous step never re-runs a paid request. Manual entry still works without any analysis.
 */
export function CreateReferenceWithDna({
  action,
  productLines,
  maxUploadMb,
  providers,
  defaultProvider,
  defaultAnalysisMode,
  vocabulary,
  collections,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  productLines: Line[];
  maxUploadMb: number;
  providers: ProviderStatus[];
  defaultProvider: string;
  defaultAnalysisMode: AnalysisMode;
  vocabulary: VocabularyEntry[];
  collections: string[];
}) {
  const { state, pending, onSubmit, fieldErrors: err } = useActionForm(action);
  const { autoAdvance, setAutoAdvance } = useWorkflowPrefs();
  const fileRef = useRef<HTMLInputElement>(null);
  const sectionRefs = useRef<Partial<Record<StepId, HTMLElement | null>>>({});
  const [text, setText] = useState<Record<Text, string>>({ title: "", productLineCode: "", style: "", collection: "", notes: "", mainSubject: "" });
  const [classification, setClassification] = useState("GENERAL_REFERENCE");
  const [lists, setLists] = useState<Record<Lists, string[]>>({ tags: [], secondaryStyles: [], decorativeMotifs: [] });
  const [usePalette, setUsePalette] = useState(true);
  const [views, setViews] = useState<DnaView[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = views.find((v) => v.id === activeId) ?? views[0] ?? null;

  // Step state
  const [image, setImage] = useState<{ status: StepStatus; message?: string; url?: string; width?: number; height?: number; key?: string }>({ status: "PENDING" });
  const [normChoice, setNormChoice] = useState<"FLAT" | "REGION" | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [regionProfile, setRegionProfile] = useState<RegionProfile | null>(null);
  const [detected, setDetected] = useState<ShapeDetection | null>(null);
  /** The confirmed image profile saved with the reference (user's choice; local detection only proposes). */
  const [profile, setProfile] = useState<{ imageType: ImageType; productShape: ProductShape; source: "USER" | "LOCAL"; confidence: number | null } | null>(null);
  const [analysis, setAnalysis] = useState<{ phase: AnalysisPhase; config: (AnalysisConfig & { costConfirmed: boolean; paid: boolean }) | null; resultConfig: AnalysisConfig | null; resultRegion: string | null }>({
    phase: "IDLE",
    config: null,
    resultConfig: null,
    resultRegion: null,
  });

  const regionKey = region ? JSON.stringify(region) : null;
  const completed = active?.status === "COMPLETED" ? active : null;
  const staleReasons = useMemo(() => {
    if (!completed || !analysis.resultConfig) return [] as string[];
    const out: string[] = [];
    if (analysis.resultRegion !== regionKey) out.push("vùng sản phẩm đã thay đổi sau khi phân tích");
    if (analysis.config && (analysis.config.analysisMode !== analysis.resultConfig.analysisMode || analysis.config.provider !== analysis.resultConfig.provider)) {
      out.push(`cấu hình đã đổi (kết quả hiện tại: ${analysis.resultConfig.analysisMode} · ${analysis.resultConfig.provider})`);
    }
    return out;
  }, [completed, analysis, regionKey]);

  const runtimes = useMemo<Partial<Record<StepId, StepRuntime>>>(() => {
    const c = analysis.config;
    const manual = c?.provider === "MANUAL";
    return {
      image: { status: image.status, validated: image.status === "SUCCESS", completionKey: image.key ?? null },
      normalize:
        normChoice === "FLAT"
          ? { status: "SUCCESS", validated: true, approved: true, completionKey: `flat:${image.key}` }
          : normChoice === "REGION"
            ? region
              ? { status: "SUCCESS", validated: true, approved: true, completionKey: `region:${regionKey}` }
              : { status: "NEEDS_CONFIRMATION" }
            : image.status === "SUCCESS"
              ? { status: "NEEDS_CONFIRMATION" }
              : { status: "PENDING" },
      mode: c && (analysis.phase !== "IDLE" || manual) ? { status: "SUCCESS", validated: true, completionKey: `${c.analysisMode}:${c.provider}` } : { status: "PENDING" },
      cost: !c
        ? { status: "PENDING" }
        : manual || !c.paid || c.costConfirmed
          ? { status: "SUCCESS", validated: true, costConfirmed: true, completionKey: `${c.analysisMode}:${c.provider}:${manual ? "manual" : c.paid ? "confirmed" : "free"}` }
          : { status: "NEEDS_CONFIRMATION" },
      analysis:
        analysis.phase === "RUNNING"
          ? { status: "PROCESSING" }
          : analysis.phase === "ERROR"
            ? { status: "ERROR" }
            : completed
              ? { status: staleReasons.length ? "STALE" : "SUCCESS", validated: true, completionKey: completed.id }
              : { status: "PENDING" },
      save: state.ok ? { status: "SUCCESS", persisted: true, approved: true, validated: true } : state.message ? { status: "ERROR" } : completed ? { status: "NEEDS_CONFIRMATION" } : { status: "PENDING" },
    };
  }, [image, normChoice, region, regionKey, analysis, completed, staleReasons, state]);

  const { current, goTo } = useAutoAdvanceStep(STEPS, runtimes, "image");

  // Moving to a step only brings it into view; it never runs it.
  useEffect(() => {
    const el = sectionRefs.current[current === "cost" ? "mode" : current];
    if (!el || current === "image") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [current]);

  useEffect(() => () => {
    if (image.url) URL.revokeObjectURL(image.url);
  }, [image.url]);

  const fill = (v: DnaView) => {
    const p = v.proposed;
    setText((cur) => {
      const next = { ...cur };
      for (const k of Object.keys(cur) as Text[]) if (!cur[k].trim() && typeof p[k] === "string") next[k] = p[k] as string;
      return next;
    });
    setLists((cur) => ({
      tags: cur.tags.length ? cur.tags : asList(p.tags),
      secondaryStyles: cur.secondaryStyles.length ? cur.secondaryStyles : asList(p.secondaryStyles),
      decorativeMotifs: cur.decorativeMotifs.length ? cur.decorativeMotifs : asList(p.decorativeMotifs),
    }));
  };

  /** Client-side input check (type, size, readable pixels, short side). The server validates again on save. */
  const imageRun = useRef(0);
  const checkImage = async () => {
    const run = ++imageRun.current;
    const f = fileRef.current?.files?.[0];
    setViews([]);
    setActiveId(null);
    setRegion(null);
    setRegionProfile(null);
    setNormChoice(null);
    setDetected(null);
    setProfile(null);
    setAnalysis({ phase: "IDLE", config: null, resultConfig: null, resultRegion: null });
    if (!f) return setImage({ status: "PENDING" });
    setImage({ status: "PROCESSING" });
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) return setImage({ status: "ERROR", message: "Chỉ nhận PNG, JPEG hoặc WebP." });
    if (f.size > maxUploadMb * 1048576) return setImage({ status: "ERROR", message: `Tệp quá lớn. Tối đa ${maxUploadMb} MB.` });
    try {
      // One decode: dimensions + a small raster for the (free, local) Smart Shape Detection.
      const bmp = await createImageBitmap(f);
      const { width, height } = bmp;
      let px: ImageData | null = null;
      try {
        const sc = Math.min(1, 256 / Math.max(width, height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(width * sc));
        c.height = Math.max(1, Math.round(height * sc));
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        px = ctx.getImageData(0, 0, c.width, c.height);
      } catch {
        px = null;
      }
      bmp.close();
      if (run !== imageRun.current) return;
      if (Math.min(width, height) < 300) return setImage({ status: "ERROR", message: `Ảnh quá nhỏ (${width}×${height}px): cạnh ngắn cần ≥ 300px.` });
      // The image step is complete first; detection only adds a suggestion afterwards (never blocks step 1).
      setImage({ status: "SUCCESS", url: URL.createObjectURL(f), width, height, key: `${f.name}:${f.size}:${f.lastModified}` });
      let d: ShapeDetection | null = null;
      try {
        d = px ? detectShape({ data: px.data, width: px.width, height: px.height }) : null;
      } catch {
        d = null;
      }
      setDetected(d);
      if (d && d.imageType === "FLAT_ARTWORK" && d.confidence >= SHAPE_CONFIDENCE_OK) {
        setNormChoice("FLAT");
        setProfile({ imageType: "FLAT_ARTWORK", productShape: "UNKNOWN", source: "LOCAL", confidence: d.confidence });
      } else if (d && d.imageType === "COMMERCIAL_PHOTO") {
        // Suggestion only: the editor opens pre-filled and the workflow waits for the user's confirmation.
        setNormChoice((cur) => cur ?? "REGION");
      }
    } catch {
      setImage({ status: "ERROR", message: "Không đọc được nội dung ảnh trong trình duyệt. Máy chủ sẽ kiểm tra lại khi lưu." });
    }
  };

  const suggestion = (k: Text) => {
    const s = active?.proposed[k];
    if (typeof s !== "string" || s === text[k]) return null;
    return (
      <span className="text-xs text-muted-foreground">
        Gợi ý AI: “{s}”{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => setText((c) => ({ ...c, [k]: s }))}>
          Dùng gợi ý
        </button>
      </span>
    );
  };

  const dnaFields = completed
    ? (Object.keys(completed.proposed) as string[]).filter((f) => (f === "colorPalette" ? usePalette : f in text ? text[f as Text].trim() !== "" : lists[f as Lists]?.length > 0))
    : [];

  const section = (id: StepId, n: number, title: string, children: React.ReactNode, hint?: React.ReactNode) => (
    <section
      ref={(el) => {
        sectionRefs.current[id] = el;
      }}
      className={cn("md:col-span-2 flex scroll-mt-6 flex-col gap-3 rounded-[var(--radius-card)] border p-4 transition-colors", current === id || (id === "mode" && current === "cost") ? "border-primary/60 bg-card shadow-sm" : "border-border")}
      aria-labelledby={`step-${id}`}
      data-testid={`ref-step-${id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`step-${id}`} className="text-sm font-semibold">
          {n}. {title}
        </h2>
        {hint}
      </div>
      {children}
    </section>
  );

  return (
    <form onSubmit={onSubmit} className="grid gap-5 md:grid-cols-2" noValidate data-testid="reference-create-form">
      <nav aria-label="Các bước thêm tham chiếu" className="md:col-span-2 flex flex-col gap-2" data-testid="workflow-stepper">
        <ol className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {STEPS.map((s, i) => {
            const st = runtimes[s.stepId]?.status ?? "PENDING";
            return (
              <li key={s.stepId}>
                <button
                  type="button"
                  onClick={() => goTo(s.stepId)}
                  aria-current={current === s.stepId ? "step" : undefined}
                  className={cn("w-full rounded-[var(--radius-control)] border px-2 py-1.5 text-left text-xs", STATUS_STYLE[st], current === s.stepId && "ring-2 ring-primary/50")}
                  data-testid={`stepper-${s.stepId}`}
                  data-status={st}
                >
                  <span className="block font-medium">
                    {i + 1}. {s.label}
                  </span>
                  <span>{STEP_STATUS_LABEL[st]}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={autoAdvance} onChange={(e) => setAutoAdvance(e.target.checked)} data-testid="auto-advance-toggle" /> Tự chuyển bước khi bước trước hoàn tất (không bao giờ tự chạy bước có tính phí, tự rà soát hay tự lưu)
        </label>
      </nav>

      {section(
        "image",
        1,
        "Ảnh tham chiếu",
        <>
          <Field label="Ảnh gốc" htmlFor="file" error={err.file} hint={`PNG, JPEG hoặc WebP · tối đa ${maxUploadMb} MB · cạnh ngắn ≥ 300px. Có thể bỏ trống và tải lên sau. Ảnh gốc được lưu nguyên vẹn, riêng tư.`}>
            <Input ref={fileRef} id="file" name="file" type="file" accept="image/png,image/jpeg,image/webp" className="h-auto py-2" aria-invalid={!!err.file} onChange={() => void checkImage()} />
          </Field>
          {image.status === "ERROR" ? <Alert variant="warning">{image.message}</Alert> : null}
          {image.status === "SUCCESS" ? (
            <p className="text-xs text-muted-foreground" data-testid="image-check">
              Ảnh hợp lệ: {image.width}×{image.height}px (đo trong trình duyệt; máy chủ đo lại kích thước, định dạng, SHA-256 và kiểm tra trùng khi phân tích / lưu).
            </p>
          ) : null}
        </>,
      )}

      {section(
        "normalize",
        2,
        "Artwork chuẩn hóa",
        image.status !== "SUCCESS" ? (
          <p className="text-xs text-muted-foreground">Chọn ảnh hợp lệ ở bước 1 trước.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <LoadingButton type="button" pending={false} size="sm" variant={normChoice === "FLAT" ? "default" : "outline"} onClick={() => { setNormChoice("FLAT"); setRegion(null); setRegionProfile(null); setProfile({ imageType: "FLAT_ARTWORK", productShape: "UNKNOWN", source: "USER", confidence: null }); }} data-testid="norm-flat">
                Ảnh đã là artwork phẳng — dùng nguyên ảnh
              </LoadingButton>
              <LoadingButton type="button" pending={false} size="sm" variant={normChoice === "REGION" ? "default" : "outline"} onClick={() => setNormChoice("REGION")} data-testid="norm-region">
                Ảnh chụp sản phẩm — chọn vùng sản phẩm
              </LoadingButton>
            </div>
            {detected ? (
              <p className="text-xs" data-testid="create-detection">
                Nhận diện cục bộ (miễn phí): {IMAGE_TYPE_LABEL[detected.imageType]}
                {detected.shape !== "UNKNOWN" ? ` · ${SHAPE_LABEL[detected.shape]}` : ""} · độ tin cậy {Math.round(detected.confidence * 100)}%
                {detected.confidence < SHAPE_CONFIDENCE_OK ? " — chưa chắc chắn: hãy chọn bên dưới." : normChoice === "FLAT" ? " — dùng nguyên ảnh (bạn có thể đổi)." : " — hãy kiểm tra vùng gợi ý rồi xác nhận."}
              </p>
            ) : null}
            {normChoice === "REGION" && image.url && image.width && image.height ? (
              <RegionEditor
                imageUrl={image.url}
                imageWidth={image.width}
                imageHeight={image.height}
                providers={[]}
                canWrite
                initialRegion={detected && detected.imageType === "COMMERCIAL_PHOTO" ? detected.region : null}
                initialShape={detected && detected.imageType === "COMMERCIAL_PHOTO" ? detected.shape : null}
                imageType={detected?.imageType === "FLAT_ARTWORK" ? "COMMERCIAL_PHOTO" : (detected?.imageType ?? "COMMERCIAL_PHOTO")}
                detection={detected && detected.imageType === "COMMERCIAL_PHOTO" ? { source: "LOCAL", confidence: detected.confidence } : null}
                onConfirmLocal={(r, p) => {
                  setRegion(r);
                  setRegionProfile(p);
                  setProfile({ imageType: (p.imageType as ImageType) ?? "COMMERCIAL_PHOTO", productShape: (p.productShape as ProductShape) ?? "UNKNOWN", source: "USER", confidence: p.detectionConfidence ?? null });
                }}
              />
            ) : null}
            <p className="text-xs text-muted-foreground">
              {region
                ? "Vùng sản phẩm đã xác nhận: phân tích LEAN và bảng màu chỉ dùng vùng này. Khi lưu, ảnh chuẩn hóa được tạo từ ảnh gốc (ảnh gốc giữ nguyên)."
                : "Với ảnh chụp có nền, sàn, banner hoặc logo, hãy chọn vùng sản phẩm để điểm và màu không bị ảnh hưởng."}
            </p>
          </>
        ),
      )}

      <section
        ref={(el) => {
          sectionRefs.current.mode = el;
        }}
        className={cn("md:col-span-2 scroll-mt-6", (current === "mode" || current === "cost") && "rounded-[var(--radius-card)] ring-2 ring-primary/40")}
        data-testid="ref-step-mode"
      >
        <AnalysisControls
          numbered
          providers={providers}
          defaultProvider={defaultProvider}
          defaultAnalysisMode={defaultAnalysisMode}
          hasPrevious={false}
          buildSource={() => {
            const f = fileRef.current?.files?.[0];
            if (!f) return null;
            const fd = new FormData();
            fd.set("file", f);
            if (region) fd.set("region", JSON.stringify(region));
            return fd;
          }}
          onPhase={(phase, config) => setAnalysis((a) => ({ ...a, phase, config }))}
          onResult={(v, _m, config) => {
            setViews(v);
            setActiveId(v[0]?.id ?? null);
            setAnalysis((a) => ({ ...a, resultConfig: config ?? null, resultRegion: regionKey }));
            const first = v.find((x) => x.status === "COMPLETED");
            if (first) fill(first);
          }}
        />
      </section>

      {section(
        "analysis",
        5,
        "Visual DNA + Smart Score",
        active ? (
          <div className="grid gap-4 lg:grid-cols-[1fr_2fr]" data-testid="dna-result">
            <div className="flex flex-col gap-3">
              {views.length > 1 ? (
                <Select value={active.id} onChange={(e) => setActiveId(e.target.value)} aria-label="Chọn kết quả kiểm tra chéo">
                  {views.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.provider} {v.model ?? ""} {v.status === "COMPLETED" ? "" : "(chưa hoàn tất)"}
                    </option>
                  ))}
                </Select>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {active.analysisMode} · {active.provider}
                {active.model ? ` · ${active.model}` : ""} · {active.promptVersion}
                {active.cached ? " · dùng lại kết quả đã có" : ""}
              </p>
              {active.technical ? <TechnicalFacts technical={active.technical} palette={active.palette} /> : null}
              {active.palette.length ? (
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={usePalette} onChange={(e) => setUsePalette(e.target.checked)} /> Lưu bảng màu đo được vào tham chiếu
                </label>
              ) : null}
              {active.palette.length && !region && (normChoice === "REGION" || detected?.imageType === "COMMERCIAL_PHOTO") ? (
                <p className="text-xs text-warning" data-testid="palette-uncertain">
                  Chưa xác nhận vùng sản phẩm: bảng màu này có thể lẫn màu sàn, nội thất hoặc banner. Hãy chọn vùng sản phẩm ở bước 2, hoặc bỏ tích nếu không chắc.
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-4">
              {staleReasons.length ? (
                <Alert variant="warning" data-testid="analysis-stale">
                  Kết quả cần làm mới: {staleReasons.join("; ")}. Kết quả cũ vẫn được giữ; phân tích lại cần bạn xác nhận chi phí.
                </Alert>
              ) : null}
              {active.lean ? (
                <>
                  <SmartScoreCard result={active.lean} provider={active.provider} model={active.model} />
                  <LeanDetails result={active.lean} />
                </>
              ) : (
                <DnaDetails view={active} />
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Chưa có kết quả. Phân tích là tuỳ chọn: bạn vẫn có thể nhập tay và lưu ở bước 6.</p>
        ),
      )}

      {section(
        "save",
        6,
        "Xác nhận và lưu tham chiếu",
        <div className="grid gap-5 md:grid-cols-2">
          <Field className="md:col-span-2" label="Tên tham chiếu" htmlFor="title" required error={err.title} hint={suggestion("title")}>
            <Input id="title" name="title" value={text.title} onChange={(e) => setText((c) => ({ ...c, title: e.target.value }))} aria-invalid={!!err.title} />
          </Field>
          <Field label="Dòng sản phẩm" htmlFor="productLineCode" required error={err.productLineCode} hint={suggestion("productLineCode") ?? "Bạn luôn có thể chọn khác gợi ý của AI."}>
            <Select id="productLineCode" name="productLineCode" value={text.productLineCode} onChange={(e) => setText((c) => ({ ...c, productLineCode: e.target.value }))} aria-invalid={!!err.productLineCode}>
              <option value="">Chọn dòng sản phẩm…</option>
              {productLines.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nameVi} ({l.code})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Phân loại" htmlFor="classification" required error={err.classification} hint="Do bạn chọn; AI không đề xuất phân loại, điểm thấp không tự loại bỏ. Golden Reference được cấp mã HM-GOLDEN-<DÒNG>-NNN.">
            <Select id="classification" name="classification" value={classification} onChange={(e) => setClassification(e.target.value)}>
              {CLASSIFICATIONS.map((c) => (
                <option key={c} value={c}>
                  {CLASSIFICATION_LABEL[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Phong cách chính" htmlFor="style" error={err.style} hint={suggestion("style")}>
            <Input id="style" name="style" value={text.style} onChange={(e) => setText((c) => ({ ...c, style: e.target.value }))} placeholder="VD: kawaii, tối giản…" />
          </Field>
          <Field
            label="Bộ sưu tập"
            htmlFor="collection"
            error={err.collection}
            hint={
              completed?.result?.collection ? (
                <span className="text-xs text-muted-foreground">
                  {completed.result.collection.existing ? "Trùng tên bộ sưu tập đã có." : "Tên mới do AI gợi ý (chưa có trong hệ thống, không cấp mã)."} {suggestion("collection")}
                </span>
              ) : (
                "Chọn tên có sẵn hoặc nhập tên mới. Không tự cấp mã bộ."
              )
            }
          >
            <Input id="collection" name="collection" list="dna-collections" value={text.collection} onChange={(e) => setText((c) => ({ ...c, collection: e.target.value }))} placeholder="VD: Tết Đinh Mùi 2027" />
            <datalist id="dna-collections">
              {collections.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field className="md:col-span-2" label="Thẻ" htmlFor="tags" error={err.tags} hint="Chuẩn hoá: chữ thường, Unicode NFC, bỏ trùng. Thẻ “mới” ngoài từ vựng chỉ được lưu khi bạn chọn.">
            <TagPicker name="tags" inputId="tags" value={lists.tags} onChange={(t) => setLists((c) => ({ ...c, tags: t }))} suggestions={completed?.result?.tags ?? completed?.lean?.tags ?? []} vocabulary={vocabulary} testId="tag-picker" />
          </Field>
          {completed ? (
            <>
              <Field label="Chủ thể chính" htmlFor="mainSubject" hint={suggestion("mainSubject")}>
                <Input id="mainSubject" value={text.mainSubject} onChange={(e) => setText((c) => ({ ...c, mainSubject: e.target.value }))} />
              </Field>
              <Field label="Phong cách phụ" htmlFor="secondaryStyles" hint="Phân tách bằng dấu phẩy.">
                <Input id="secondaryStyles" value={lists.secondaryStyles.join(", ")} onChange={(e) => setLists((c) => ({ ...c, secondaryStyles: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))} />
              </Field>
              <Field className="md:col-span-2" label="Hoạ tiết trang trí" htmlFor="decorativeMotifs" hint="Phân tách bằng dấu phẩy.">
                <Input id="decorativeMotifs" value={lists.decorativeMotifs.join(", ")} onChange={(e) => setLists((c) => ({ ...c, decorativeMotifs: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))} />
              </Field>
              <input type="hidden" name="dnaAnalysisId" value={completed.id} />
              <input type="hidden" name="dnaFields" value={dnaFields.join(",")} />
              <input type="hidden" name="mainSubject" value={text.mainSubject} />
              <input type="hidden" name="secondaryStyles" value={lists.secondaryStyles.join(",")} />
              <input type="hidden" name="decorativeMotifs" value={lists.decorativeMotifs.join(",")} />
            </>
          ) : null}
          {region ? <input type="hidden" name="region" value={JSON.stringify(region)} /> : null}
          {region && regionProfile ? <input type="hidden" name="regionProfile" value={JSON.stringify(regionProfile)} /> : null}
          {profile ? <input type="hidden" name="imageProfile" value={JSON.stringify(profile)} /> : null}
          <input type="hidden" name="autoAdvance" value={autoAdvance ? "on" : "off"} />
          <Field className="md:col-span-2" label="Ghi chú" htmlFor="notes" error={err.notes} hint={suggestion("notes")}>
            <Textarea id="notes" name="notes" value={text.notes} onChange={(e) => setText((c) => ({ ...c, notes: e.target.value }))} />
          </Field>
          {state.message ? (
            <Alert className="md:col-span-2" variant={state.ok ? "success" : "destructive"}>
              {state.message}
              {!state.ok && completed ? " Kết quả phân tích vẫn được giữ: bấm lưu lại, không cần phân tích lại." : ""}
            </Alert>
          ) : null}
          <div className="md:col-span-2 flex flex-wrap items-center gap-3">
            <LoadingButton type="submit" pending={pending} pendingLabel="Đang lưu…">
              Lưu tham chiếu
            </LoadingButton>
            <span className="text-xs text-muted-foreground">
              Không có gì được lưu tự động. {completed ? "Khi lưu, các trường bạn giữ lại được ghi nhận là đã xác nhận cho lần phân tích này. " : ""}
              {autoAdvance ? "Sau khi lưu thành công: quay về thư viện và làm nổi bật tham chiếu mới." : "Sau khi lưu thành công: mở trang chi tiết."}
            </span>
          </div>
        </div>,
      )}
    </form>
  );
}
