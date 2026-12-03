"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { autoBriefEstimateAction, autoBriefImportAction, autoBriefManualPackageAction, autoBriefRunAction, memorySuggestionsAction } from "@/app/(studio)/y-tuong/brief-actions";
import { CopyButton } from "@/components/copy-button";
import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import { cn } from "@/lib/utils";
import type { AutoBrief } from "@/modules/creative/auto-brief";
import {
  BRIEF_SELECTIONS_VERSION,
  CREATIVE_DIRECTIONS,
  CREATIVE_DIRECTION_LABEL,
  TEXT_LANGUAGES,
  incompatibleSelections,
  optionKey,
  ratioOf,
  relatedOptions,
  type BriefSelections,
  type CatalogOption,
  type OptionCategory,
} from "@/modules/creative/brief-options";
import type { MemorySuggestion } from "@/modules/creative/catalog";
import { PRODUCT_TYPE_COUNT, PRODUCT_TYPE_LABEL, PRODUCT_TYPES, SHAPE_LABEL, SHAPES, type ProductTypeCode, type ShapeCode } from "@/modules/creative/constants";
import type { ProviderStatus } from "@/modules/dna/view";
import type { ActionState } from "@/modules/knowledge/errors";

type Line = { code: string; nameVi: string };
type Art = BriefSelections["artworks"][number];
const LANG_LABEL: Record<(typeof TEXT_LANGUAGES)[number], string> = { VI: "Tiếng Việt", EN: "Tiếng Anh", BILINGUAL: "Song ngữ", NO_TEXT: "Không có chữ" };
const newArt = (w = 60, h = 40, shape: ShapeCode = "RECTANGLE"): Art => ({ textLanguage: "VI", text: "", widthCm: w, heightCm: h, shape, aspectRatio: ratioOf(w, h) });

const empty = (): Omit<BriefSelections, "productLine"> & { productLine: string } => ({
  version: BRIEF_SELECTIONS_VERSION,
  mode: "GUIDED",
  productLine: "",
  projectName: "",
  collection: null,
  theme: { key: null, name: "", seasonalYear: null },
  objective: "",
  customers: { names: [], ai: false },
  style: { primary: "", secondary: [], ai: false },
  palette: { name: "", hex: [], ai: false, fromReferenceId: null },
  characters: { names: [], ai: false },
  motifs: { names: [], ai: false },
  emotional: "",
  positioning: "",
  creativeDirection: "AI",
  productType: "SINGLE_MAT",
  artworks: [newArt()],
  personalization: { type: "Không cá nhân hóa", value: "" },
  memoryReferenceIds: [],
  restrictions: "",
  autoBriefId: null,
});

function Section({ n, title, children, hint, testId }: { n: number; title: string; children: ReactNode; hint?: ReactNode; testId?: string }) {
  return (
    <section className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border p-4" data-testid={testId}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">
          {n}. {title}
        </h2>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Chip({ on, onClick, children, testId, title }: { on: boolean; onClick: () => void; children: ReactNode; testId?: string; title?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title} className={cn("rounded-full border px-3 py-1 text-xs transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")} data-testid={testId}>
      {children}
    </button>
  );
}

const Swatches = ({ hex }: { hex: string[] }) => (
  <span className="inline-flex overflow-hidden rounded border border-border">
    {hex.map((h, i) => (
      <span key={`${h}-${i}`} className="inline-block h-4 w-5" style={{ background: h }} title={h} />
    ))}
  </span>
);

/** Multi-select chips + custom value + optional "Để AI đề xuất". Limited list with "Xem thêm" (no overcrowding). */
function ChipPicker({ options, value, onChange, ai, onAi, testId, max = 8, allowAi = true }: { options: string[]; value: string[]; onChange: (v: string[]) => void; ai?: boolean; onAi?: (v: boolean) => void; testId: string; max?: number; allowAi?: boolean }) {
  const [more, setMore] = useState(false);
  const [custom, setCustom] = useState("");
  const shown = more ? options : options.slice(0, 12);
  const toggle = (n: string) => onChange(value.includes(n) ? value.filter((x) => x !== n) : value.length >= max ? value : [...value, n]);
  const extra = value.filter((v) => !options.includes(v));
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <div className="flex flex-wrap gap-1.5">
        {[...shown, ...extra].map((n) => (
          <Chip key={n} on={value.includes(n)} onClick={() => toggle(n)} testId={`${testId}-chip`}>
            {n}
          </Chip>
        ))}
        {options.length > 12 ? (
          <button type="button" className="text-xs text-primary hover:underline" onClick={() => setMore((m) => !m)}>
            {more ? "Thu gọn" : `Xem thêm (${options.length - 12})`}
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (custom.trim()) toggle(custom.trim().normalize("NFC"));
              setCustom("");
            }
          }}
          placeholder="Thêm giá trị riêng…"
          className="h-8 w-56"
          aria-label={`Thêm giá trị riêng (${testId})`}
          data-testid={`${testId}-custom`}
        />
        <Button type="button" size="sm" variant="ghost" onClick={() => { if (custom.trim()) toggle(custom.trim().normalize("NFC")); setCustom(""); }}>
          Thêm
        </Button>
        {allowAi && onAi ? (
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={Boolean(ai)} onChange={(e) => onAi(e.target.checked)} data-testid={`${testId}-ai`} /> Để AI đề xuất
          </label>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Bước 1 — Yêu cầu thiết kế (V1.2). Chọn nhanh (default, zero AI), AI đề xuất (one optional, confirmed request) and
 * Nhập thủ công (the existing form, passed as `manualForm`). Every selection maps into the existing project fields;
 * the structured selections are stored as a snapshot. Nothing is generated until step 3.
 */
export function SmartBriefForm({
  action,
  catalog,
  productLines,
  collections,
  providers,
  manualForm,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  catalog: CatalogOption[];
  productLines: Line[];
  collections: string[];
  providers: ProviderStatus[];
  manualForm: ReactNode;
}) {
  const [mode, setMode] = useState<"GUIDED" | "AI_AUTO" | "MANUAL">("GUIDED");
  const [sel, setSel] = useState(empty);
  const [quick, setQuick] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [memory, setMemory] = useState<{ loading: boolean; positives: MemorySuggestion[]; negatives: MemorySuggestion[]; error?: string }>({ loading: false, positives: [], negatives: [] });
  const { state, pending, onSubmit } = useActionForm(action);
  const set = <K extends keyof typeof sel>(k: K, v: (typeof sel)[K]) => {
    setSel((s) => ({ ...s, [k]: v }));
    setReviewed(false);
  };

  const ctx = { productLine: sel.productLine || null, themeKey: sel.theme.key, styleKey: sel.style.primary ? optionKey(sel.style.primary) : null };
  const names = (cat: OptionCategory) => relatedOptions(catalog, cat, ctx).map((o) => o.nameVi);
  const themes = relatedOptions(catalog, "DESIGN_THEME", { productLine: sel.productLine || null });
  const styles = relatedOptions(catalog, "DESIGN_STYLE", ctx);
  const palettes = relatedOptions(catalog, "COLOR_PALETTE", ctx);
  const sizes = relatedOptions(catalog, "PRODUCT_SIZE", {});
  const messages = relatedOptions(catalog, "ARTWORK_MESSAGE", ctx);
  const themeOption = catalog.find((o) => o.category === "DESIGN_THEME" && o.key === sel.theme.key);
  const fixedCount = PRODUCT_TYPE_COUNT[sel.productType as ProductTypeCode];

  /** Changing line / theme: compatible choices are kept; incompatible ones are listed and removed only after a warning. */
  const changeContext = (next: { productLine?: string; themeKey?: string | null; themeName?: string }) => {
    const productLine = next.productLine ?? sel.productLine;
    const themeKey = next.themeKey !== undefined ? next.themeKey : sel.theme.key;
    const bad = incompatibleSelections(
      catalog,
      [
        { category: "TARGET_CUSTOMER", names: sel.customers.names },
        { category: "CHARACTER", names: sel.characters.names },
        { category: "DECORATIVE_MOTIF", names: sel.motifs.names },
        { category: "DESIGN_STYLE", names: [sel.style.primary, ...sel.style.secondary].filter(Boolean) },
      ],
      { productLine, themeKey },
    );
    if (bad.length && !window.confirm(`Các lựa chọn sau không còn phù hợp và sẽ bị bỏ:\n${bad.map((b) => `• ${b.name}`).join("\n")}\nTiếp tục?`)) return;
    const drop = new Set(bad.map((b) => b.name));
    setSel((s) => ({
      ...s,
      productLine,
      theme: next.themeName !== undefined ? { key: themeKey, name: next.themeName, seasonalYear: s.theme.seasonalYear } : next.productLine && next.productLine !== s.productLine ? { key: null, name: "", seasonalYear: null } : s.theme,
      customers: { ...s.customers, names: s.customers.names.filter((n) => !drop.has(n)) },
      characters: { ...s.characters, names: s.characters.names.filter((n) => !drop.has(n)) },
      motifs: { ...s.motifs, names: s.motifs.names.filter((n) => !drop.has(n)) },
      style: { ...s.style, primary: drop.has(s.style.primary) ? "" : s.style.primary, secondary: s.style.secondary.filter((n) => !drop.has(n)) },
    }));
    setReviewed(false);
  };

  // Approved HOMIES memory for the current line / theme / style (database retrieval, no AI). Latest request wins.
  const memSeq = useRef(0);
  useEffect(() => {
    if (!sel.productLine || !sel.theme.name) return;
    const id = ++memSeq.current;
    const t = window.setTimeout(async () => {
      setMemory((m) => ({ ...m, loading: true, error: undefined }));
      const r = await memorySuggestionsAction({ productLine: sel.productLine, theme: sel.theme.name, style: sel.style.primary || null, tags: [...sel.motifs.names, ...sel.characters.names] });
      if (id !== memSeq.current) return;
      setMemory(r.ok ? { loading: false, ...r.data } : { loading: false, positives: [], negatives: [], error: r.message });
    }, 350);
    return () => window.clearTimeout(t);
  }, [sel.productLine, sel.theme.name, sel.style.primary, sel.motifs.names, sel.characters.names]);

  const setArtCount = (type: ProductTypeCode, count?: number) => {
    const n = PRODUCT_TYPE_COUNT[type] ?? Math.max(2, Math.min(12, count ?? sel.artworks.length));
    setSel((s) => ({ ...s, productType: type, artworks: Array.from({ length: n }, (_, i) => s.artworks[i] ?? { ...s.artworks[0]!, text: "" }) }));
    setReviewed(false);
  };
  const setArt = (i: number, patch: Partial<Art>) =>
    setSel((s) => ({
      ...s,
      artworks: s.artworks.map((a, j) => {
        if (j !== i) return a;
        const next = { ...a, ...patch };
        return { ...next, aspectRatio: ratioOf(next.widthCm, next.heightCm) };
      }),
    }));

  const applyQuick = (on: boolean) => {
    setQuick(on);
    if (on) setSel((s) => ({ ...s, customers: { ...s.customers, ai: true }, style: { ...s.style, ai: true }, palette: { ...s.palette, ai: true }, characters: { ...s.characters, ai: true }, motifs: { ...s.motifs, ai: true } }));
  };

  const applyAutoBrief = (id: string, r: AutoBrief) => {
    const theme = themes.find((o) => optionKey(o.nameVi) === optionKey(r.themeName));
    const coll = r.collection ? collections.find((c) => c.trim().toLowerCase() === r.collection!.trim().toLowerCase()) : null;
    setSel((s) => ({
      ...s,
      mode: "AI_AUTO",
      autoBriefId: id,
      projectName: s.projectName || r.projectTitle,
      collection: r.collection ? { name: coll ?? r.collection, existing: Boolean(coll) } : s.collection,
      theme: { key: theme?.key ?? null, name: theme?.nameVi ?? r.themeName, seasonalYear: s.theme.seasonalYear },
      customers: { names: r.targetCustomers, ai: false },
      style: { primary: r.primaryStyle, secondary: r.secondaryStyles, ai: false },
      palette: { name: r.palette.name, hex: r.palette.hex, ai: false, fromReferenceId: null },
      characters: { names: r.characters, ai: false },
      motifs: { names: r.motifs, ai: false },
      emotional: r.emotionalDirection,
      positioning: r.positioning,
      artworks: s.artworks.map((a, i) => (a.text || !r.messages[i] ? a : { ...a, text: r.messages[i]!.text, textLanguage: r.messages[i]!.language })),
    }));
    setReviewed(false);
  };

  const requiredMissing = [!sel.productLine && "dòng sản phẩm", !sel.theme.name.trim() && !sel.objective.trim() && "chủ đề hoặc mục tiêu", !sel.projectName.trim() && "tên dự án"].filter(Boolean) as string[];

  return (
    <div className="flex flex-col gap-5" data-testid="smart-brief">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Cách nhập yêu cầu">
        {(["GUIDED", "AI_AUTO", "MANUAL"] as const).map((m) => (
          <Button key={m} type="button" role="tab" aria-selected={mode === m} variant={mode === m ? "default" : "outline"} onClick={() => setMode(m)} data-testid={`brief-mode-${m}`}>
            {m === "GUIDED" ? "Chọn nhanh" : m === "AI_AUTO" ? "AI đề xuất" : "Nhập thủ công"}
          </Button>
        ))}
      </div>

      {mode === "MANUAL" ? (
        manualForm
      ) : (
        <form
          onSubmit={(e) => {
            if (requiredMissing.length || !reviewed) {
              e.preventDefault();
              return;
            }
            onSubmit(e);
          }}
          className="flex flex-col gap-4"
          noValidate
        >
          <input type="hidden" name="selections" value={JSON.stringify({ ...sel, mode: mode === "AI_AUTO" || sel.autoBriefId ? "AI_AUTO" : "GUIDED", artworks: sel.artworks.map((a) => ({ ...a, text: a.textLanguage === "NO_TEXT" ? "" : a.text })) })} />

          {mode === "AI_AUTO" ? <AutoBriefPanel productLines={productLines} productLine={sel.productLine} providers={providers} onLine={(l) => changeContext({ productLine: l })} onResult={applyAutoBrief} /> : null}

          {mode === "GUIDED" ? (
            <label className="flex items-center gap-2 rounded-[var(--radius-control)] bg-muted p-3 text-sm" data-testid="quick-start">
              <input type="checkbox" checked={quick} onChange={(e) => applyQuick(e.target.checked)} /> <span className="font-medium">Bắt đầu nhanh:</span> chỉ chọn dòng sản phẩm, chủ đề / mục tiêu, loại sản phẩm và quy cách; phần còn lại để AI đề
              xuất ngay trong bước tạo ý tưởng (không thêm yêu cầu AI nào).
            </label>
          ) : null}

          <Section n={1} title="Dòng sản phẩm" testId="brief-line">
            <div className="flex flex-wrap gap-2">
              {productLines.map((l) => (
                <Chip key={l.code} on={sel.productLine === l.code} onClick={() => changeContext({ productLine: l.code })} testId={`line-${l.code}`}>
                  {l.nameVi}
                </Chip>
              ))}
            </div>
          </Section>

          <Section n={2} title="Bộ sưu tập" hint="Chọn bộ có sẵn hoặc tạo tên mới (không tự cấp mã)">
            <Input
              list="brief-collections"
              value={sel.collection?.name ?? ""}
              onChange={(e) => {
                const v = e.target.value;
                const match = collections.find((c) => c.trim().toLowerCase() === v.trim().toLowerCase());
                set("collection", v.trim() ? { name: match ?? v, existing: Boolean(match) } : null);
              }}
              placeholder="Tìm hoặc nhập tên bộ sưu tập…"
              aria-label="Bộ sưu tập"
              className="w-80"
            />
            <datalist id="brief-collections">
              {collections.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {sel.collection ? <span className="text-xs text-muted-foreground">{sel.collection.existing ? "Bộ sưu tập đã có (dùng lại, không tạo trùng)." : "Bộ sưu tập mới."}</span> : null}
          </Section>

          <Section n={3} title="Chủ đề thiết kế và mục tiêu" testId="brief-theme" hint="Chủ đề khởi tạo, không phải xu hướng đã xác minh">
            {!sel.productLine ? <p className="text-xs text-muted-foreground">Chọn dòng sản phẩm trước.</p> : null}
            <div className="flex flex-wrap gap-1.5">
              {themes.map((t) => (
                <Chip key={t.id} on={sel.theme.key === t.key} onClick={() => changeContext({ themeKey: t.key, themeName: t.nameVi })} testId={`theme-${t.key}`}>
                  {t.nameVi}
                </Chip>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-2 text-xs">
              <label className="flex flex-col gap-1">
                Hoặc chủ đề riêng
                <Input value={sel.theme.key ? "" : sel.theme.name} onChange={(e) => set("theme", { key: null, name: e.target.value, seasonalYear: sel.theme.seasonalYear })} placeholder="VD: Mùa đông ấm áp" className="w-64" aria-label="Chủ đề riêng" />
              </label>
              {themeOption?.attributes.seasonal || sel.productLine === "SEASONAL" ? (
                <label className="flex flex-col gap-1">
                  Năm mùa vụ (tách khỏi chủ đề)
                  <Input type="number" min={2024} max={2100} value={sel.theme.seasonalYear ?? ""} onChange={(e) => set("theme", { ...sel.theme, seasonalYear: e.target.value ? Number(e.target.value) : null })} className="w-28" aria-label="Năm mùa vụ" data-testid="theme-year" />
                </label>
              ) : null}
            </div>
            <Textarea value={sel.objective} onChange={(e) => set("objective", e.target.value)} rows={2} placeholder="Mục tiêu kinh doanh ngắn gọn (VD: Phát triển thảm Giáng sinh 2027 cho gia đình trẻ)" aria-label="Mục tiêu kinh doanh" />
          </Section>

          <details open={!quick} className="flex flex-col gap-4">
            <summary className="cursor-pointer text-sm font-medium">{quick ? "Tuỳ chỉnh phần AI sẽ đề xuất (không bắt buộc)" : "Lựa chọn sáng tạo"}</summary>
            <div className="mt-3 flex flex-col gap-4">
              <Section n={4} title="Khách hàng mục tiêu" hint="Gợi ý theo dòng sản phẩm và chủ đề (giả thuyết, chưa có dữ liệu thị trường)">
                <ChipPicker testId="customers" options={names("TARGET_CUSTOMER")} value={sel.customers.names} onChange={(v) => set("customers", { ...sel.customers, names: v })} ai={sel.customers.ai} onAi={(v) => set("customers", { ...sel.customers, ai: v })} />
              </Section>

              <Section n={5} title="Phong cách" hint="Một phong cách chính, tối đa 3 phong cách phụ">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="style-cards">
                  {styles.slice(0, 9).map((o) => {
                    const ref = memory.positives.find((m) => m.style && optionKey(m.style) === o.key && m.thumbUrl);
                    const primary = sel.style.primary === o.nameVi;
                    const secondary = sel.style.secondary.includes(o.nameVi);
                    return (
                      <div key={o.id} className={cn("flex flex-col gap-1.5 rounded-[var(--radius-control)] border p-2 text-xs", primary ? "border-primary ring-2 ring-primary/40" : secondary ? "border-primary/60" : "border-border")} data-testid="style-card">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{o.nameVi}</span>
                          {o.attributes.hex ? <Swatches hex={o.attributes.hex} /> : null}
                        </div>
                        {ref ? (
                          // eslint-disable-next-line @next/next/no-img-element -- signed URL of an approved reference
                          <img src={ref.thumbUrl!} alt={ref.title} className="h-20 w-full rounded bg-muted object-contain" />
                        ) : null}
                        <span className="text-muted-foreground">{o.description}</span>
                        <div className="flex gap-1">
                          <Button type="button" size="sm" variant={primary ? "default" : "outline"} onClick={() => set("style", { ...sel.style, primary: primary ? "" : o.nameVi, secondary: sel.style.secondary.filter((x) => x !== o.nameVi) })} data-testid={`style-primary-${o.key}`}>
                            {primary ? "Phong cách chính" : "Chọn làm chính"}
                          </Button>
                          {!primary ? (
                            <Button type="button" size="sm" variant={secondary ? "secondary" : "ghost"} onClick={() => set("style", { ...sel.style, secondary: secondary ? sel.style.secondary.filter((x) => x !== o.nameVi) : sel.style.secondary.length >= 3 ? sel.style.secondary : [...sel.style.secondary, o.nameVi] })}>
                              {secondary ? "Bỏ phụ" : "+ Phụ"}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Input value={styles.some((o) => o.nameVi === sel.style.primary) ? "" : sel.style.primary} onChange={(e) => set("style", { ...sel.style, primary: e.target.value })} placeholder="Phong cách riêng…" className="h-8 w-56" aria-label="Phong cách riêng" />
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={sel.style.ai} onChange={(e) => set("style", { ...sel.style, ai: e.target.checked })} data-testid="style-ai" /> Để AI đề xuất
                  </label>
                </div>
              </Section>

              <Section n={6} title="Bảng màu" hint="Màu từ tham chiếu chỉ lấy bảng màu sản phẩm đã xác nhận">
                <div className="flex flex-wrap gap-2" data-testid="palette-cards">
                  {palettes.slice(0, 8).map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => set("palette", { name: o.nameVi, hex: o.attributes.hex ?? [], ai: false, fromReferenceId: null })}
                      className={cn("flex flex-col gap-1 rounded-[var(--radius-control)] border p-2 text-left text-xs", sel.palette.name === o.nameVi ? "border-primary ring-2 ring-primary/40" : "border-border")}
                      data-testid={`palette-${o.key}`}
                    >
                      <span className="font-medium">{o.nameVi}</span>
                      <Swatches hex={o.attributes.hex ?? []} />
                    </button>
                  ))}
                  {memory.positives
                    .filter((m) => m.palette.length >= 3)
                    .slice(0, 3)
                    .map((m) => (
                      <button key={m.id} type="button" onClick={() => set("palette", { name: `Từ tham chiếu: ${m.title}`, hex: m.palette, ai: false, fromReferenceId: m.id })} className={cn("flex flex-col gap-1 rounded-[var(--radius-control)] border p-2 text-left text-xs", sel.palette.fromReferenceId === m.id ? "border-primary ring-2 ring-primary/40" : "border-dashed border-border")}>
                        <span className="font-medium">Từ “{m.title}”</span>
                        <Swatches hex={m.palette} />
                      </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="palette-edit">
                  {sel.palette.hex.map((h, i) => (
                    <span key={i} className="flex items-center gap-1">
                      <input type="color" value={h} onChange={(e) => set("palette", { ...sel.palette, hex: sel.palette.hex.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)) })} aria-label={`Màu ${i + 1}`} />
                      <button type="button" className="text-muted-foreground hover:text-destructive" onClick={() => set("palette", { ...sel.palette, hex: sel.palette.hex.filter((_, j) => j !== i) })} aria-label={`Xoá màu ${i + 1}`}>
                        ×
                      </button>
                    </span>
                  ))}
                  {sel.palette.hex.length < 8 ? (
                    <Button type="button" size="sm" variant="ghost" onClick={() => set("palette", { ...sel.palette, name: sel.palette.name || "Bảng màu riêng", hex: [...sel.palette.hex, "#FFFFFF"] })}>
                      + Thêm màu
                    </Button>
                  ) : null}
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={sel.palette.ai} onChange={(e) => set("palette", { ...sel.palette, ai: e.target.checked })} data-testid="palette-ai" /> Để AI đề xuất
                  </label>
                </div>
              </Section>

              <Section n={7} title="Nhân vật và họa tiết">
                <span className="text-xs font-medium">Nhân vật</span>
                <ChipPicker testId="characters" options={names("CHARACTER")} value={sel.characters.names} onChange={(v) => set("characters", { ...sel.characters, names: v })} ai={sel.characters.ai} onAi={(v) => set("characters", { ...sel.characters, ai: v })} />
                <span className="text-xs font-medium">Họa tiết</span>
                <ChipPicker testId="motifs" options={names("DECORATIVE_MOTIF")} value={sel.motifs.names} onChange={(v) => set("motifs", { ...sel.motifs, names: v })} ai={sel.motifs.ai} onAi={(v) => set("motifs", { ...sel.motifs, ai: v })} max={10} />
              </Section>
            </div>
          </details>

          <Section n={8} title="Nội dung chữ chính xác trên artwork" testId="brief-text" hint="Giữ nguyên tuyệt đối (Unicode NFC); không tự sửa, dịch hay viết lại">
            {sel.artworks.map((a, i) => (
              <div key={i} className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border/70 p-2" data-testid={`artwork-text-${i}`}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium">Artwork {i + 1}</span>
                  <Select value={a.textLanguage} onChange={(e) => setArt(i, { textLanguage: e.target.value as Art["textLanguage"] })} className="h-8 w-40" aria-label={`Ngôn ngữ artwork ${i + 1}`} data-testid={`text-lang-${i}`}>
                    {TEXT_LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {LANG_LABEL[l]}
                      </option>
                    ))}
                  </Select>
                </div>
                {a.textLanguage === "NO_TEXT" ? (
                  <p className="text-xs text-muted-foreground">Artwork không có chữ (chỉ chữ ký HOMIES nhỏ). Không chèn câu “Không sử dụng chữ” vào thiết kế.</p>
                ) : (
                  <>
                    <Input value={a.text} onChange={(e) => setArt(i, { text: e.target.value })} placeholder="Gõ chính xác nội dung chữ…" className="text-base font-medium" aria-label={`Nội dung chữ artwork ${i + 1}`} data-testid={`text-${i}`} />
                    <div className="flex flex-wrap gap-1.5">
                      {messages
                        .filter((m) => a.textLanguage === "BILINGUAL" || !m.attributes.language || m.attributes.language === a.textLanguage)
                        .slice(0, 8)
                        .map((m) => (
                          <Chip key={m.id} on={a.text === m.nameVi} onClick={() => setArt(i, { text: m.nameVi })} testId={`message-${i}`}>
                            {m.nameVi}
                          </Chip>
                        ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </Section>

          <Section n={9} title="Quy cách sản phẩm" testId="brief-spec" hint="Ứng viên quy cách chưa xác minh với SKU sản xuất">
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="flex flex-col gap-1">
                Loại sản phẩm
                <Select value={sel.productType} onChange={(e) => setArtCount(e.target.value as ProductTypeCode)} className="w-52" aria-label="Loại sản phẩm" data-testid="product-type">
                  {PRODUCT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {PRODUCT_TYPE_LABEL[t]}
                    </option>
                  ))}
                </Select>
              </label>
              {fixedCount === null ? (
                <label className="flex flex-col gap-1">
                  Số artwork
                  <Input type="number" min={2} max={12} value={sel.artworks.length} onChange={(e) => setArtCount(sel.productType as ProductTypeCode, Number(e.target.value))} className="w-24" />
                </label>
              ) : null}
            </div>
            {sel.artworks.map((a, i) => (
              <div key={i} className="flex flex-wrap items-end gap-2 text-xs" data-testid={`artwork-size-${i}`}>
                <span className="w-20 font-medium">Artwork {i + 1}</span>
                {sizes.map((o) => (
                  <Chip key={o.id} on={a.widthCm === o.attributes.widthCm && a.heightCm === o.attributes.heightCm && a.shape === (o.attributes.shape === "ROUND" ? "ROUND" : a.shape)} onClick={() => setArt(i, { widthCm: o.attributes.widthCm!, heightCm: o.attributes.heightCm!, shape: (o.attributes.shape as ShapeCode) ?? "RECTANGLE" })} testId={`size-${i}-${o.key}`}>
                    {o.nameVi}
                  </Chip>
                ))}
                <Input type="number" min={1} max={1000} value={a.widthCm} onChange={(e) => setArt(i, { widthCm: Number(e.target.value) || 1 })} className="h-8 w-20" aria-label={`Rộng artwork ${i + 1}`} />
                ×
                <Input type="number" min={1} max={1000} value={a.heightCm} onChange={(e) => setArt(i, { heightCm: Number(e.target.value) || 1 })} className="h-8 w-20" aria-label={`Cao artwork ${i + 1}`} />
                cm
                <Select value={a.shape} onChange={(e) => setArt(i, { shape: e.target.value as ShapeCode })} className="h-8 w-28" aria-label={`Hình dạng artwork ${i + 1}`}>
                  {SHAPES.map((s) => (
                    <option key={s} value={s}>
                      {SHAPE_LABEL[s]}
                    </option>
                  ))}
                </Select>
                <span className="text-muted-foreground">tỉ lệ {a.aspectRatio}</span>
              </div>
            ))}
          </Section>

          <Section n={10} title="Cá nhân hóa">
            <div className="flex flex-wrap gap-1.5">
              {names("PERSONALIZATION").map((n) => (
                <Chip key={n} on={sel.personalization.type === n} onClick={() => set("personalization", { type: n, value: n === "Không cá nhân hóa" ? "" : sel.personalization.value })} testId="personalization">
                  {n}
                </Chip>
              ))}
            </div>
            {sel.personalization.type && sel.personalization.type !== "Không cá nhân hóa" ? (
              <Input value={sel.personalization.value} onChange={(e) => set("personalization", { ...sel.personalization, value: e.target.value })} placeholder={`${sel.personalization.type} (tuỳ chọn)`} className="w-80" aria-label="Nội dung cá nhân hóa" />
            ) : null}
          </Section>

          <Section n={11} title="Tóm tắt yêu cầu và bộ nhớ HOMIES" testId="brief-summary">
            <details className="text-xs">
              <summary className="cursor-pointer font-medium">Tuỳ chọn nâng cao (cảm xúc, định vị, hướng sáng tạo, giới hạn)</summary>
              <div className="mt-2 flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1">
                  Cảm xúc
                  <Select value={sel.emotional} onChange={(e) => set("emotional", e.target.value)} className="w-40">
                    <option value="">Để AI đề xuất</option>
                    {names("EMOTIONAL_DIRECTION").map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </Select>
                </label>
                <label className="flex flex-col gap-1">
                  Định vị
                  <Select value={sel.positioning} onChange={(e) => set("positioning", e.target.value)} className="w-48">
                    <option value="">Để AI đề xuất</option>
                    {names("PRODUCT_POSITIONING").map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </Select>
                </label>
                <label className="flex flex-col gap-1">
                  Hướng sáng tạo của 3 ý tưởng
                  <Select value={sel.creativeDirection} onChange={(e) => set("creativeDirection", e.target.value as BriefSelections["creativeDirection"])} className="w-56" data-testid="creative-direction">
                    {CREATIVE_DIRECTIONS.map((d) => (
                      <option key={d} value={d}>
                        {CREATIVE_DIRECTION_LABEL[d]}
                      </option>
                    ))}
                  </Select>
                </label>
                <Textarea value={sel.restrictions} onChange={(e) => set("restrictions", e.target.value)} rows={2} placeholder="Giới hạn thiết kế (tuỳ chọn)" className="w-full" aria-label="Giới hạn thiết kế" />
              </div>
            </details>
            <div className="flex flex-col gap-2 text-xs" data-testid="memory-suggestions">
              <span className="font-medium">Gợi ý từ Bộ nhớ HOMIES (tham chiếu đã duyệt, không gọi AI)</span>
              {memory.loading ? <InlineLoader label="Đang tìm tham chiếu phù hợp…" /> : null}
              {memory.error ? <Alert variant="destructive">{memory.error}</Alert> : null}
              {!memory.loading && sel.theme.name && !memory.positives.length && !memory.error ? <span className="text-muted-foreground">Chưa có tham chiếu phù hợp.</span> : null}
              <div className="grid gap-2 sm:grid-cols-3">
                {memory.positives.map((m) => {
                  const on = sel.memoryReferenceIds.includes(m.id);
                  return (
                    <label key={m.id} className={cn("flex gap-2 rounded border p-2", on ? "border-primary" : "border-border")} data-testid="memory-card">
                      <input type="checkbox" checked={on} onChange={() => set("memoryReferenceIds", on ? sel.memoryReferenceIds.filter((x) => x !== m.id) : [...sel.memoryReferenceIds, m.id])} />
                      {m.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- signed URL
                        <img src={m.thumbUrl} alt={m.title} className="size-14 rounded bg-muted object-contain" />
                      ) : null}
                      <span className="flex flex-col">
                        <span className="font-medium">{m.title}</span>
                        <span className="text-muted-foreground">{m.style ?? ""}{m.score !== null ? ` · ${m.score}/100` : ""}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {memory.negatives.length ? (
                <Alert variant="warning" data-testid="memory-negatives">
                  Tham chiếu tiêu cực cần tránh: {memory.negatives.map((m) => m.title).join(", ")}.
                </Alert>
              ) : null}
            </div>
            <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1 text-xs" data-testid="brief-summary-list">
              <dt className="text-muted-foreground">Dòng sản phẩm</dt>
              <dd>{productLines.find((l) => l.code === sel.productLine)?.nameVi ?? "—"}</dd>
              <dt className="text-muted-foreground">Chủ đề</dt>
              <dd>{sel.theme.name ? `${sel.theme.name}${sel.theme.seasonalYear ? ` ${sel.theme.seasonalYear}` : ""}` : "—"}</dd>
              <dt className="text-muted-foreground">Khách hàng</dt>
              <dd>{sel.customers.names.join(", ") || (sel.customers.ai ? "Để AI đề xuất" : "—")}</dd>
              <dt className="text-muted-foreground">Phong cách</dt>
              <dd>{[sel.style.primary, ...sel.style.secondary].filter(Boolean).join(", ") || (sel.style.ai ? "Để AI đề xuất" : "—")}</dd>
              <dt className="text-muted-foreground">Bảng màu</dt>
              <dd>{sel.palette.hex.length ? <Swatches hex={sel.palette.hex} /> : sel.palette.ai ? "Để AI đề xuất" : "—"}</dd>
              <dt className="text-muted-foreground">Chữ</dt>
              <dd>{sel.artworks.map((a, i) => `#${i + 1} ${a.textLanguage === "NO_TEXT" ? "Không có chữ" : `“${a.text}”`}`).join(" · ")}</dd>
              <dt className="text-muted-foreground">Quy cách</dt>
              <dd>{sel.artworks.map((a, i) => `#${i + 1} ${a.widthCm}×${a.heightCm} cm ${SHAPE_LABEL[a.shape]}`).join(" · ")}</dd>
            </dl>
          </Section>

          <Section n={12} title="Xác nhận và phát triển ý tưởng" testId="brief-confirm">
            <Input value={sel.projectName} onChange={(e) => set("projectName", e.target.value)} placeholder="Tên dự án" aria-label="Tên dự án" className="w-96" data-testid="project-name" />
            {requiredMissing.length ? <p className="text-xs text-warning" data-testid="brief-missing">Còn thiếu: {requiredMissing.join(", ")}.</p> : null}
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} disabled={requiredMissing.length > 0} data-testid="brief-reviewed" /> Tôi đã xem lại yêu cầu (các đề xuất AI chưa được duyệt cho đến khi tôi lưu)
            </label>
            {state.message && !state.ok ? <Alert variant="destructive">{state.message}{state.fieldErrors ? ` ${Object.values(state.fieldErrors).slice(0, 3).join(" ")}` : ""}</Alert> : null}
            <div>
              <LoadingButton type="submit" pending={pending} pendingLabel="Đang lưu…" disabled={requiredMissing.length > 0 || !reviewed} data-testid="brief-submit">
                Lưu yêu cầu và sang bước tiếp theo
              </LoadingButton>
            </div>
            <p className="text-xs text-muted-foreground">Không gọi AI khi lưu. Ý tưởng chỉ được tạo ở bước 3 khi bạn yêu cầu (có ước tính chi phí).</p>
          </Section>
        </form>
      )}
    </div>
  );
}

/** AI đề xuất toàn bộ yêu cầu: ONE optional structured request (estimate + explicit confirmation), or manual JSON. */
function AutoBriefPanel({ productLines, productLine, providers, onLine, onResult }: { productLines: Line[]; productLine: string; providers: ProviderStatus[]; onLine: (l: string) => void; onResult: (id: string, r: AutoBrief) => void }) {
  const ready = providers.filter((p) => p.ready);
  const [provider, setProvider] = useState(ready[0]?.id ?? "MANUAL");
  const [input, setInput] = useState({ objective: "", restrictions: "", creativeFreedom: "AI", positioning: "" });
  const [estimate, setEstimate] = useState<{ costVnd: number | null; isPaid: boolean; model: string | null; requestCount: number; remainingBudgetVnd: number; cachedAt: string | null; note: string | null } | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [manual, setManual] = useState({ json: "", source: "" });
  const [pending, start] = useTransition();
  const full = useMemo(() => ({ productLine: productLine as never, ...input }), [productLine, input]);
  const paid = providers.find((p) => p.id === provider)?.isPaid ?? false;

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-dashed border-primary/40 bg-muted/40 p-4" data-testid="auto-brief">
      <p className="text-sm font-semibold">
        <Sparkles className="mr-1 inline size-4" aria-hidden /> AI đề xuất toàn bộ yêu cầu
      </p>
      <div className="flex flex-wrap gap-2">
        {productLines.map((l) => (
          <Chip key={l.code} on={productLine === l.code} onClick={() => onLine(l.code)} testId={`auto-line-${l.code}`}>
            {l.nameVi}
          </Chip>
        ))}
      </div>
      <Textarea value={input.objective} onChange={(e) => { setInput((i) => ({ ...i, objective: e.target.value })); setEstimate(null); setConfirmPaid(false); }} rows={2} placeholder="Chủ đề hoặc mục tiêu (VD: Phát triển thảm Giáng sinh 2027)" aria-label="Chủ đề hoặc mục tiêu" data-testid="auto-objective" />
      <Input value={input.restrictions} onChange={(e) => setInput((i) => ({ ...i, restrictions: e.target.value }))} placeholder="Giới hạn thiết kế (tuỳ chọn)" aria-label="Giới hạn (AI)" />
      <div className="flex flex-wrap items-end gap-2 text-xs">
        <label className="flex flex-col gap-1">
          Nguồn
          <Select value={provider} onChange={(e) => { setProvider(e.target.value); setEstimate(null); setConfirmPaid(false); }} className="w-56" data-testid="auto-provider">
            <option value="MANUAL">Thủ công (ChatGPT / Gemini, nhập JSON)</option>
            {ready.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </label>
        {provider !== "MANUAL" ? (
          <LoadingButton type="button" size="sm" variant="outline" pending={pending && !estimate} pendingLabel="Đang ước tính…" disabled={!productLine || input.objective.trim().length < 3} onClick={() => start(async () => {
            const r = await autoBriefEstimateAction(full, provider);
            if (r.ok) setEstimate(r.data);
            else setMessage({ ok: false, text: r.message });
          })} data-testid="auto-estimate">
            Ước tính chi phí
          </LoadingButton>
        ) : null}
      </div>
      {estimate ? (
        <p className="text-xs" data-testid="auto-estimate-result">
          {provider} {estimate.model ? `· ${estimate.model}` : ""} · {estimate.requestCount} yêu cầu · {estimate.isPaid ? `ước tính ~${estimate.costVnd?.toLocaleString("vi-VN") ?? "?"} VND (ESTIMATED)` : "MOCK: 0 VND, không phải AI thật"} · ngân sách còn lại{" "}
          {estimate.remainingBudgetVnd.toLocaleString("vi-VN")} VND{estimate.cachedAt ? " · đã có đề xuất cho cùng thông tin: dùng lại, không tính phí" : ""}
          {estimate.note ? ` · ${estimate.note}` : ""}
        </p>
      ) : null}
      {provider !== "MANUAL" ? (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {paid ? (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={confirmPaid} onChange={(e) => setConfirmPaid(e.target.checked)} disabled={!estimate} /> Tôi đồng ý chi phí ước tính
            </label>
          ) : null}
          <LoadingButton
            type="button"
            pending={pending && Boolean(estimate)}
            pendingLabel="AI đang đề xuất…"
            disabled={!estimate || (paid && !confirmPaid)}
            onClick={() =>
              start(async () => {
                const r = await autoBriefRunAction({ input: full, provider, requestKey: `brief-${crypto.randomUUID()}`, confirmPaid });
                setConfirmPaid(false);
                if (!r.ok) return setMessage({ ok: false, text: r.message });
                onResult(r.data.id, r.data.result);
                setMessage({ ok: true, text: r.message ?? "AI đã đề xuất. Mọi trường bên dưới đều sửa được; chưa có gì được duyệt." });
              })
            }
            data-testid="auto-run"
          >
            AI đề xuất toàn bộ yêu cầu
          </LoadingButton>
        </div>
      ) : (
        <div className="flex flex-col gap-2 text-xs">
          <div>
            <Button type="button" size="sm" variant="outline" disabled={pending || !productLine || input.objective.trim().length < 3} onClick={() => start(async () => {
              const r = await autoBriefManualPackageAction(full);
              if (r.ok) setPrompt(r.data);
              else setMessage({ ok: false, text: r.message });
            })} data-testid="auto-export">
              Xuất prompt
            </Button>
          </div>
          {prompt ? (
            <>
              <Textarea readOnly value={prompt} rows={4} className="font-mono text-[11px]" />
              <CopyButton text={prompt} label="Sao chép prompt" />
            </>
          ) : null}
          <Textarea value={manual.json} onChange={(e) => setManual((m) => ({ ...m, json: e.target.value }))} rows={4} placeholder="Dán JSON kết quả…" className="font-mono" aria-label="JSON đề xuất" data-testid="auto-import-json" />
          <div className="flex gap-2">
            <Input value={manual.source} onChange={(e) => setManual((m) => ({ ...m, source: e.target.value }))} placeholder="Nguồn (VD: ChatGPT)" className="h-8 w-48" aria-label="Nguồn JSON" />
            <Button type="button" size="sm" variant="secondary" disabled={pending || !manual.json.trim() || !productLine} onClick={() => start(async () => {
              const r = await autoBriefImportAction({ input: full, rawJson: manual.json, source: manual.source });
              if (!r.ok) return setMessage({ ok: false, text: r.message });
              onResult(r.data.id, r.data.result);
              setMessage({ ok: true, text: "Đã nhập đề xuất. Mọi trường bên dưới đều sửa được." });
            })} data-testid="auto-import">
              Nhập JSON
            </Button>
          </div>
        </div>
      )}
      {message ? <Alert variant={message.ok ? "success" : "destructive"}>{message.text}</Alert> : null}
    </div>
  );
}

