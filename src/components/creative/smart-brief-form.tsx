"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { autoBriefEstimateAction, autoBriefImportAction, autoBriefManualPackageAction, autoBriefRunAction, memorySuggestionsAction } from "@/app/(studio)/y-tuong/brief-actions";
import { CopyButton } from "@/components/copy-button";
import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { InlineLoader, LoadingButton } from "@/components/ui/loading";
import { cn } from "@/lib/utils";
import type { AutoBrief } from "@/modules/creative/auto-brief";
import {
  BRIEF_SELECTIONS_VERSION,
  CREATIVE_DIRECTIONS,
  CREATIVE_DIRECTION_LABEL,
  OPTION_GROUP_LABEL,
  TEXT_LANGUAGES,
  defaultLanguageFor,
  incompatibleSelections,
  optionKey,
  ratioOf,
  relatedOptions,
  suggestProjectName,
  type BriefSelections,
  type CatalogOption,
  type CreativeField,
  type FieldMode,
  type OptionCategory,
} from "@/modules/creative/brief-options";
import type { MemorySuggestion } from "@/modules/creative/catalog";
import { PRODUCT_TYPE_COUNT, PRODUCT_TYPE_LABEL, PRODUCT_TYPES, SHAPE_LABEL, SHAPES, type ProductTypeCode, type ShapeCode } from "@/modules/creative/constants";
import type { ProviderStatus } from "@/modules/dna/view";
import type { ActionState } from "@/modules/knowledge/errors";

type Line = { code: string; nameVi: string };
type Art = BriefSelections["artworks"][number] & { touched?: boolean };
type Sel = Omit<BriefSelections, "productLine" | "artworks"> & { productLine: string; artworks: Art[] };
const LANG_LABEL: Record<(typeof TEXT_LANGUAGES)[number], string> = { VI: "Tiếng Việt", EN: "Tiếng Anh", BILINGUAL: "Song ngữ", NO_TEXT: "Không sử dụng chữ" };
const newArt = (w = 60, h = 40, shape: ShapeCode = "RECTANGLE", lang: Art["textLanguage"] = "VI"): Art => ({ textLanguage: lang, text: "", widthCm: w, heightCm: h, shape, aspectRatio: ratioOf(w, h), textMode: "USER_SELECTED", touched: false });
/** Fields covered by "Để AI đề xuất tất cả yếu tố sáng tạo" (never product specifications or locked text). */
const ALL_AI: CreativeField[] = ["objective", "customers", "style", "palette", "characters", "motifs", "emotional", "positioning"];
const VISIBLE = 8;
/** Style cards shown first (4–6, those with a confirmed reference image first); the rest under "Xem thêm". */
const VISIBLE_STYLES = 6;
/** Unified Creative Mode: every creative element starts as AUTO ("AI đề xuất"); the user opens a category to choose. */
const AUTO_DEFAULTS = Object.fromEntries(ALL_AI.map((f) => [f, "AUTO"])) as Partial<Record<CreativeField, FieldMode>>;
/** Collapsible creative categories (style is always visible). */
type CategoryId = "customers" | "palette" | "characters";
const CATEGORY_FIELDS: Record<CategoryId | "style", CreativeField[]> = { customers: ["customers"], style: ["style"], palette: ["palette"], characters: ["characters", "motifs"] };

const empty = (): Sel => ({
  version: BRIEF_SELECTIONS_VERSION,
  mode: "GUIDED",
  productLine: "",
  projectName: "",
  collection: null,
  theme: { key: null, name: "", seasonalYear: null },
  objective: "",
  objectives: { names: [] },
  fieldModes: { ...AUTO_DEFAULTS },
  crossTheme: false,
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

/**
 * Collapsible creative category of "Sáng tạo thông minh": collapsed while the AI proposes it, opened by the user to choose
 * or type a value. "Khóa" keeps the user's choice when "AI đề xuất tất cả" is pressed.
 */
function Category({
  n,
  title,
  hint,
  status,
  open,
  onOpen,
  locked,
  onLock,
  testId,
  children,
}: {
  n: number;
  title: string;
  hint?: string;
  status: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  locked: boolean;
  onLock: (locked: boolean) => void;
  testId: string;
  children: ReactNode;
}) {
  return (
    <details open={open} onToggle={(e) => onOpen((e.currentTarget as HTMLDetailsElement).open)} className="rounded-[var(--radius-control)] border border-border bg-card" data-testid={`cat-${testId}`}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-sm">
        <span className="font-semibold">
          {n}. {title}
        </span>
        <Badge variant="outline" data-testid={`cat-${testId}-status`}>
          {status}
        </Badge>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
        <label className="ml-auto flex items-center gap-1 text-xs" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={locked} onChange={(e) => onLock(e.target.checked)} data-testid={`lock-${testId}`} /> Khóa lựa chọn
        </label>
      </summary>
      <div className="flex flex-col gap-2 px-3 pb-3">{children}</div>
    </details>
  );
}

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

function Chip({ on, onClick, children, testId, disabled }: { on: boolean; onClick: () => void; children: ReactNode; testId?: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on} className={cn("rounded-full border px-3 py-1 text-xs transition-colors disabled:opacity-40", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")} data-testid={testId}>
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

const MODE_LABEL: Record<FieldMode, string> = { AUTO: "AI đề xuất", USER_SELECTED: "Bạn chọn", CUSTOM: "Giá trị riêng", NONE: "Không sử dụng" };

/**
 * Multi-select chips grouped by category group, at most VISIBLE shown first ("Xem thêm"), search, custom value,
 * "Để AI đề xuất" (AUTO) and optionally "Không sử dụng" (NONE). Choosing a value switches the field to USER_SELECTED
 * (a custom value → CUSTOM). AUTO keeps the previous chips visible but they are NOT sent as requirements.
 */
function ChipPicker({
  options,
  value,
  onChange,
  mode,
  onMode,
  testId,
  max = 8,
  noneLabel,
  aiLabel = "Để AI đề xuất",
}: {
  options: CatalogOption[];
  value: string[];
  onChange: (v: string[], mode: FieldMode) => void;
  mode: FieldMode;
  onMode: (m: FieldMode) => void;
  testId: string;
  max?: number;
  noneLabel?: string;
  aiLabel?: string;
}) {
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState("");
  const names = options.map((o) => o.nameVi);
  const q = query.trim().toLowerCase();
  const filtered = q ? options.filter((o) => o.nameVi.toLowerCase().includes(q) || o.aliases.some((a) => a.toLowerCase().includes(q))) : options;
  const shown = more || q ? filtered : filtered.slice(0, VISIBLE);
  const extra = value.filter((v) => !names.includes(v));
  // AUTO keeps choices available: picking a value switches the field back to USER_SELECTED / CUSTOM.
  const disabled = mode === "NONE";
  const toggle = (n: string) => {
    const next = value.includes(n) ? value.filter((x) => x !== n) : value.length >= max ? value : [...value, n];
    onChange(next, next.some((x) => !names.includes(x)) ? "CUSTOM" : "USER_SELECTED");
  };
  const groups = Array.from(new Set(shown.map((o) => o.attributes.group ?? "")));
  return (
    <div className="flex flex-col gap-2" data-testid={testId} data-mode={mode}>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={mode === "AUTO"} onChange={(e) => onMode(e.target.checked ? "AUTO" : value.length ? "USER_SELECTED" : "USER_SELECTED")} data-testid={`${testId}-ai`} /> {aiLabel}
        </label>
        {noneLabel ? (
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={mode === "NONE"} onChange={(e) => onMode(e.target.checked ? "NONE" : "USER_SELECTED")} data-testid={`${testId}-none`} /> {noneLabel}
          </label>
        ) : null}
        <Badge variant="outline" data-testid={`${testId}-mode`}>
          {MODE_LABEL[mode]}
        </Badge>
        {options.length > VISIBLE ? <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm…" className="h-7 w-40" aria-label={`Tìm (${testId})`} /> : null}
      </div>
      <div className={cn("flex flex-col gap-1.5", (disabled || mode === "AUTO") && "opacity-60")}>
        {groups.map((g) => (
          <div key={g || "-"} className="flex flex-wrap items-center gap-1.5">
            {g ? <span className="w-full text-[11px] text-muted-foreground">{OPTION_GROUP_LABEL[g] ?? g}</span> : null}
            {shown
              .filter((o) => (o.attributes.group ?? "") === g)
              .map((o) => (
                <Chip key={o.id} on={value.includes(o.nameVi)} onClick={() => toggle(o.nameVi)} testId={`${testId}-chip`} disabled={disabled}>
                  {o.nameVi}
                </Chip>
              ))}
          </div>
        ))}
        {extra.length ? (
          <div className="flex flex-wrap gap-1.5">
            {extra.map((n) => (
              <Chip key={n} on onClick={() => toggle(n)} testId={`${testId}-chip`} disabled={disabled}>
                {n}
              </Chip>
            ))}
          </div>
        ) : null}
        {!q && filtered.length > VISIBLE ? (
          <button type="button" className="self-start text-xs text-primary hover:underline" onClick={() => setMore((m) => !m)} data-testid={`${testId}-more`}>
            {more ? "Thu gọn" : `Xem thêm (${filtered.length - VISIBLE})`}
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
          placeholder="Nhập giá trị riêng…"
          className="h-8 w-56"
          aria-label={`Nhập giá trị riêng (${testId})`}
          data-testid={`${testId}-custom`}
          disabled={disabled}
        />
      </div>
    </div>
  );
}

/**
 * Bước 1 — Yêu cầu thiết kế (Phase 05.3 Unified Creative Mode). ONE interface with the 12 sections. Creative elements
 * start as AUTO inside "Sáng tạo thông minh"; the user opens a category only to control it. AUTO fields are proposed
 * inside the existing concept request: nothing calls AI while choosing. The former mode buttons (Chọn nhanh, AI đề xuất,
 * Nhập thủ công) and "Bắt đầu nhanh" are gone from the UI; their business functions stay (the detailed manual form is
 * served at /y-tuong/moi?bieu-mau=thu-cong; the optional AI Auto Brief panel and its actions are kept, unrendered).
 */
export function SmartBriefForm({
  action,
  catalog,
  productLines,
  collections,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  catalog: CatalogOption[];
  productLines: Line[];
  collections: string[];
  /** Kept for compatibility (the optional AI Auto Brief panel); not rendered in the unified interface. */
  providers?: ProviderStatus[];
  /** Deprecated: the detailed manual form is served at /y-tuong/moi?bieu-mau=thu-cong. */
  manualForm?: ReactNode;
}) {
  const [sel, setSel] = useState<Sel>(empty);
  const [openCat, setOpenCat] = useState<Record<CategoryId, boolean>>({ customers: false, palette: false, characters: false });
  const [locked, setLocked] = useState<Record<CategoryId | "style", boolean>>({ customers: false, style: false, palette: false, characters: false });
  const [reviewed, setReviewed] = useState(false);
  const [moreStyles, setMoreStyles] = useState(false);
  const [memory, setMemory] = useState<{ loading: boolean; positives: MemorySuggestion[]; negatives: MemorySuggestion[]; error?: string }>({ loading: false, positives: [], negatives: [] });
  const { state, pending, onSubmit } = useActionForm(action);
  const set = <K extends keyof Sel>(k: K, v: Sel[K]) => {
    setSel((s) => ({ ...s, [k]: v }));
    setReviewed(false);
  };
  const modeOfField = (f: CreativeField): FieldMode => sel.fieldModes[f] ?? "USER_SELECTED";
  const setFieldMode = (f: CreativeField, m: FieldMode) => {
    setSel((s) => ({ ...s, fieldModes: { ...s.fieldModes, [f]: m } }));
    setReviewed(false);
  };

  const lineName = productLines.find((l) => l.code === sel.productLine)?.nameVi;
  const themeOption = catalog.find((o) => o.category === "DESIGN_THEME" && o.key === sel.theme.key);
  const ctx = { productLine: sel.productLine || null, themeKey: sel.theme.key, styleKey: sel.style.primary ? optionKey(sel.style.primary) : null };
  const rel = (cat: OptionCategory) => relatedOptions(catalog, cat, ctx);
  const themes = relatedOptions(catalog, "DESIGN_THEME", { productLine: sel.productLine || null });
  const styles = rel("DESIGN_STYLE");
  const selectedStyleKeys = [sel.style.primary, ...sel.style.secondary].filter(Boolean).map(optionKey);
  // Style cards: those with a confirmed reference image first (database + app logic, no AI).
  const styleCards = styles
    .map((o) => ({ o, ref: memory.positives.find((m) => m.thumbUrl && m.style && optionKey(m.style) === o.key) ?? null }))
    .sort((a, b) => Number(Boolean(b.ref)) - Number(Boolean(a.ref)));
  // Palettes: theme + primary + secondary styles; each selected style also offers its own representative palette.
  const palettes = [
    ...rel("COLOR_PALETTE").sort((a, b) => Number(b.relatedStyles.some((k) => selectedStyleKeys.includes(k))) - Number(a.relatedStyles.some((k) => selectedStyleKeys.includes(k)))),
  ];
  const stylePalettes = catalog.filter((o) => o.category === "DESIGN_STYLE" && selectedStyleKeys.includes(o.key) && (o.attributes.hex?.length ?? 0) >= 3);
  const sizes = relatedOptions(catalog, "PRODUCT_SIZE", {});
  const messages = rel("ARTWORK_MESSAGE");
  const fixedCount = PRODUCT_TYPE_COUNT[sel.productType as ProductTypeCode];
  const suggestedName = suggestProjectName({ theme: sel.theme, productLine: sel.productLine, artworks: sel.artworks }, lineName);
  const projectName = sel.projectName || suggestedName;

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
    const newTheme = catalog.find((o) => o.category === "DESIGN_THEME" && o.key === themeKey);
    const lang = defaultLanguageFor(newTheme, productLine);
    setSel((s) => ({
      ...s,
      productLine,
      theme: next.themeName !== undefined ? { key: themeKey, name: next.themeName, seasonalYear: s.theme.seasonalYear } : next.productLine && next.productLine !== s.productLine ? { key: null, name: "", seasonalYear: null } : s.theme,
      customers: { ...s.customers, names: s.customers.names.filter((n) => !drop.has(n)) },
      characters: { ...s.characters, names: s.characters.names.filter((n) => !drop.has(n)) },
      motifs: { ...s.motifs, names: s.motifs.names.filter((n) => !drop.has(n)) },
      style: { ...s.style, primary: drop.has(s.style.primary) ? "" : s.style.primary, secondary: s.style.secondary.filter((n) => !drop.has(n)) },
      // Default language per theme only for artworks whose text the user has not touched (confirmed text is kept).
      artworks: lang ? s.artworks.map((a) => (a.touched || a.text || a.textLanguage === "NO_TEXT" ? a : { ...a, textLanguage: lang })) : s.artworks,
    }));
    setReviewed(false);
  };

  // Approved HOMIES memory (database + app logic, no AI). Latest request wins.
  const memSeq = useRef(0);
  useEffect(() => {
    if (!sel.productLine || !sel.theme.name) return;
    const id = ++memSeq.current;
    const t = window.setTimeout(async () => {
      setMemory((m) => ({ ...m, loading: true, error: undefined }));
      const r = await memorySuggestionsAction({ productLine: sel.productLine, theme: sel.theme.name, themeKey: sel.theme.key, style: sel.style.primary || null, secondaryStyles: sel.style.secondary, tags: [...sel.motifs.names, ...sel.characters.names], crossTheme: sel.crossTheme });
      if (id !== memSeq.current) return;
      setMemory(r.ok ? { loading: false, ...r.data } : { loading: false, positives: [], negatives: [], error: r.message });
    }, 350);
    return () => window.clearTimeout(t);
  }, [sel.productLine, sel.theme.name, sel.theme.key, sel.style.primary, sel.style.secondary, sel.motifs.names, sel.characters.names, sel.crossTheme]);

  const setArtCount = (type: ProductTypeCode, count?: number) => {
    const n = PRODUCT_TYPE_COUNT[type] ?? Math.max(2, Math.min(12, count ?? sel.artworks.length));
    setSel((s) => ({ ...s, productType: type, artworks: Array.from({ length: n }, (_, i) => s.artworks[i] ?? { ...s.artworks[0]!, text: "", touched: false, textMode: "USER_SELECTED" }) }));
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

  /**
   * "AI đề xuất tất cả": unlocked creative fields → AUTO and their categories collapse. Never product specifications,
   * never confirmed text, never a locked choice; no API call (proposals happen in the existing concept request).
   */
  const allToAi = () => {
    const lockedFields = new Set((Object.keys(locked) as (CategoryId | "style")[]).filter((c) => locked[c]).flatMap((c) => CATEGORY_FIELDS[c]));
    setSel((s) => ({
      ...s,
      fieldModes: { ...s.fieldModes, ...Object.fromEntries(ALL_AI.filter((f) => !lockedFields.has(f)).map((f) => [f, "AUTO" as FieldMode])) },
      artworks: s.artworks.map((a) => (a.textLanguage === "NO_TEXT" || (a.text.trim() && a.touched) ? a : { ...a, textMode: "AUTO" })),
    }));
    setOpenCat((o) => ({ customers: locked.customers ? o.customers : false, palette: locked.palette ? o.palette : false, characters: locked.characters ? o.characters : false }));
    setReviewed(false);
  };
  const statusOf = (fields: CreativeField[]) => {
    const ms = fields.map(modeOfField);
    return ms.every((m) => m === "AUTO") ? "AI đề xuất" : ms.map((m) => MODE_LABEL[m]).filter((v, i, a) => a.indexOf(v) === i).join(" · ");
  };

  const textMissing = sel.artworks.some((a) => a.textLanguage !== "NO_TEXT" && a.textMode !== "AUTO" && !a.text.trim());
  const requiredMissing = [!sel.productLine && "dòng sản phẩm", !sel.theme.name.trim() && !sel.objective.trim() && !sel.objectives.names.length && "chủ đề hoặc mục tiêu", !projectName.trim() && "tên dự án", textMissing && "nội dung chữ (hoặc chọn Không sử dụng chữ / Để AI đề xuất)"].filter(Boolean) as string[];
  const valid = requiredMissing.length === 0;
  const payload = {
    ...sel,
    projectName,
    // Stored mode values are unchanged for compatibility (an Auto Brief result keeps "AI_AUTO").
    mode: sel.autoBriefId ? "AI_AUTO" : "GUIDED",
    customers: { ...sel.customers, ai: modeOfField("customers") === "AUTO" },
    style: { ...sel.style, ai: modeOfField("style") === "AUTO" },
    palette: { ...sel.palette, ai: modeOfField("palette") === "AUTO" },
    characters: { ...sel.characters, ai: modeOfField("characters") === "AUTO" },
    motifs: { ...sel.motifs, ai: modeOfField("motifs") === "AUTO" },
    artworks: sel.artworks.map(({ touched: _t, ...a }) => ({ ...a, text: a.textLanguage === "NO_TEXT" || a.textMode === "AUTO" ? "" : a.text })),
  };

  return (
    <div className="flex flex-col gap-5" data-testid="smart-brief">
      {(
        <form
          onSubmit={(e) => {
            if (!valid || !reviewed) {
              e.preventDefault();
              return;
            }
            onSubmit(e);
          }}
          className="flex flex-col gap-4 pb-40"
          noValidate
        >
          <input type="hidden" name="selections" value={JSON.stringify(payload)} />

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

          <Section n={3} title="Chủ đề thiết kế và mục tiêu kinh doanh" testId="brief-theme" hint="Gợi ý khởi tạo, không phải xu hướng đã xác minh">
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
            <span className="text-xs font-medium">Mục tiêu kinh doanh (chọn nhiều)</span>
            <ChipPicker
              testId="objectives"
              options={relatedOptions(catalog, "DESIGN_OBJECTIVE", {})}
              value={sel.objectives.names}
              onChange={(v, m) => {
                setSel((s) => ({ ...s, objectives: { names: v }, fieldModes: { ...s.fieldModes, objective: m } }));
                setReviewed(false);
              }}
              mode={modeOfField("objective")}
              onMode={(m) => setFieldMode("objective", m)}
              max={9}
            />
            <Input value={sel.objective} onChange={(e) => set("objective", e.target.value)} placeholder="Mô tả thêm (không bắt buộc)" aria-label="Mục tiêu kinh doanh" className="w-full" />
          </Section>

          <section className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-primary/30 bg-primary/5 p-4" data-testid="smart-creative">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">Sáng tạo thông minh</h3>
                <p className="text-sm text-muted-foreground">Chỉ lựa chọn những yếu tố bạn muốn kiểm soát. AI sẽ đề xuất các yếu tố còn lại.</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Button type="button" size="sm" variant="secondary" onClick={allToAi} data-testid="all-ai">
                  <Sparkles className="size-4" aria-hidden /> AI đề xuất tất cả
                </Button>
                <span className="text-[11px] text-muted-foreground">Không gọi AI khi bấm. Quy cách, chữ đã xác nhận và lựa chọn đã khóa giữ nguyên.</span>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <Category n={4} title="Khách hàng mục tiêu" hint="Nhóm gợi ý, không phải phân khúc đã kiểm chứng" status={statusOf(["customers"])} open={openCat.customers} onOpen={(o) => setOpenCat((c) => ({ ...c, customers: o }))} locked={locked.customers} onLock={(l) => setLocked((c) => ({ ...c, customers: l }))} testId="customers">
                <ChipPicker
                  testId="customers"
                  options={rel("TARGET_CUSTOMER")}
                  value={sel.customers.names}
                  onChange={(v, m) => {
                    setSel((s) => ({ ...s, customers: { ...s.customers, names: v }, fieldModes: { ...s.fieldModes, customers: m } }));
                    setReviewed(false);
                  }}
                  mode={modeOfField("customers")}
                  onMode={(m) => setFieldMode("customers", m)}
                />
              </Category>

              <Section n={5} title="Phong cách" testId="brief-style" hint="Luôn hiển thị · một phong cách chính, tối đa 3 phong cách phụ">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={locked.style} onChange={(e) => setLocked((c) => ({ ...c, style: e.target.checked }))} data-testid="lock-style" /> Khóa lựa chọn
                  </label>
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={modeOfField("style") === "AUTO"} onChange={(e) => setFieldMode("style", e.target.checked ? "AUTO" : "USER_SELECTED")} data-testid="style-ai" /> Để AI đề xuất
                  </label>
                  <Badge variant="outline" data-testid="style-mode">
                    {MODE_LABEL[modeOfField("style")]}
                  </Badge>
                </div>
                <div className={cn("grid gap-2 sm:grid-cols-2 lg:grid-cols-4", modeOfField("style") === "AUTO" && "opacity-50")} data-testid="style-cards">
                  {(moreStyles ? styleCards : styleCards.slice(0, VISIBLE_STYLES)).map(({ o, ref }) => {
                    const primary = sel.style.primary === o.nameVi;
                    const secondary = sel.style.secondary.includes(o.nameVi);
                    const choose = (patch: Partial<Sel["style"]>) => {
                      setSel((s) => ({ ...s, style: { ...s.style, ...patch }, fieldModes: { ...s.fieldModes, style: "USER_SELECTED" } }));
                      setReviewed(false);
                    };
                    return (
                      <div key={o.id} className={cn("flex flex-col gap-1.5 rounded-[var(--radius-control)] border p-2 text-xs", primary ? "border-primary ring-2 ring-primary/40" : secondary ? "border-primary/60" : "border-border")} data-testid="style-card">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{o.nameVi}</span>
                          {o.attributes.hex ? <Swatches hex={o.attributes.hex} /> : null}
                        </div>
                        {ref ? (
                          <figure>
                            {/* eslint-disable-next-line @next/next/no-img-element -- signed URL of a confirmed reference */}
                            <img src={ref.thumbUrl!} alt={ref.title} className="h-20 w-full rounded bg-muted object-contain" data-testid="style-ref-image" />
                            <figcaption className="text-[10px] text-muted-foreground">{ref.imageLabel}</figcaption>
                          </figure>
                        ) : (
                          // Never an invented image: say that no confirmed reference exists yet.
                          <div className="flex h-20 items-center justify-center rounded border border-dashed border-border bg-muted/50 px-2 text-center text-[10px] text-muted-foreground" data-testid="style-no-image">
                            Chưa có ảnh tham chiếu đã xác nhận cho phong cách này
                          </div>
                        )}
                        <span className="text-muted-foreground">{o.description}</span>
                        <div className="flex gap-1">
                          <Button type="button" size="sm" variant={primary ? "default" : "outline"} onClick={() => choose({ primary: primary ? "" : o.nameVi, secondary: sel.style.secondary.filter((x) => x !== o.nameVi) })} data-testid={`style-primary-${o.key}`}>
                            {primary ? "Phong cách chính" : "Chọn làm chính"}
                          </Button>
                          {!primary ? (
                            <Button type="button" size="sm" variant={secondary ? "secondary" : "ghost"} onClick={() => choose({ secondary: secondary ? sel.style.secondary.filter((x) => x !== o.nameVi) : sel.style.secondary.length >= 3 ? sel.style.secondary : [...sel.style.secondary, o.nameVi] })} data-testid={`style-secondary-${o.key}`}>
                              {secondary ? "Bỏ phụ" : "+ Phụ"}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {styleCards.length > VISIBLE_STYLES ? (
                  <button type="button" className="self-start text-xs text-primary hover:underline" onClick={() => setMoreStyles((m) => !m)} data-testid="styles-more">
                    {moreStyles ? "Thu gọn" : `Xem thêm (${styleCards.length - VISIBLE_STYLES})`}
                  </button>
                ) : null}
                <Input
                  value={styles.some((o) => o.nameVi === sel.style.primary) ? "" : sel.style.primary}
                  onChange={(e) => {
                    setSel((s) => ({ ...s, style: { ...s.style, primary: e.target.value }, fieldModes: { ...s.fieldModes, style: "CUSTOM" } }));
                    setReviewed(false);
                  }}
                  placeholder="Phong cách riêng…"
                  className="h-8 w-56"
                  aria-label="Phong cách riêng"
                />
              </Section>

              <Category n={6} title="Bảng màu" hint="Theo chủ đề và phong cách" status={statusOf(["palette"])} open={openCat.palette} onOpen={(o) => setOpenCat((c) => ({ ...c, palette: o }))} locked={locked.palette} onLock={(l) => setLocked((c) => ({ ...c, palette: l }))} testId="palette">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={modeOfField("palette") === "AUTO"} onChange={(e) => setFieldMode("palette", e.target.checked ? "AUTO" : "USER_SELECTED")} data-testid="palette-ai" /> Để AI đề xuất
                  </label>
                  <Badge variant="outline">{MODE_LABEL[modeOfField("palette")]}</Badge>
                </div>
                <div className={cn("flex flex-wrap gap-2", modeOfField("palette") === "AUTO" && "opacity-50")} data-testid="palette-cards">
                  {[...stylePalettes.map((o) => ({ id: `s-${o.id}`, key: `style-${o.key}`, name: `Màu phong cách ${o.nameVi}`, hex: o.attributes.hex ?? [], ref: null as string | null })), ...palettes.slice(0, VISIBLE).map((o) => ({ id: o.id, key: o.key, name: o.nameVi, hex: o.attributes.hex ?? [], ref: null as string | null })), ...memory.positives.filter((m) => m.palette.length >= 3).slice(0, 3).map((m) => ({ id: `m-${m.id}`, key: `ref-${m.id}`, name: `Từ “${m.title}”`, hex: m.palette, ref: m.id as string | null }))].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSel((s) => ({ ...s, palette: { name: p.name, hex: p.hex, ai: false, fromReferenceId: p.ref }, fieldModes: { ...s.fieldModes, palette: "USER_SELECTED" } }));
                        setReviewed(false);
                      }}
                      className={cn("flex flex-col gap-1 rounded-[var(--radius-control)] border p-2 text-left text-xs", sel.palette.name === p.name ? "border-primary ring-2 ring-primary/40" : p.ref ? "border-dashed border-border" : "border-border")}
                      data-testid={`palette-${p.key}`}
                    >
                      <span className="font-medium">{p.name}</span>
                      <Swatches hex={p.hex} />
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="palette-edit">
                  {sel.palette.hex.map((h, i) => (
                    <span key={i} className="flex items-center gap-1">
                      <input type="color" value={h} onChange={(e) => setSel((s) => ({ ...s, palette: { ...s.palette, hex: s.palette.hex.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)) }, fieldModes: { ...s.fieldModes, palette: "CUSTOM" } }))} aria-label={`Màu ${i + 1}`} />
                      <Input value={h} onChange={(e) => { const v = e.target.value.toUpperCase(); if (/^#[0-9A-F]{0,6}$/.test(v)) setSel((s) => ({ ...s, palette: { ...s.palette, hex: s.palette.hex.map((x, j) => (j === i ? v : x)) }, fieldModes: { ...s.fieldModes, palette: "CUSTOM" } })); }} className="h-7 w-24 font-mono" aria-label={`Mã HEX ${i + 1}`} />
                      <button type="button" className="text-muted-foreground hover:text-destructive" onClick={() => setSel((s) => ({ ...s, palette: { ...s.palette, hex: s.palette.hex.filter((_, j) => j !== i) } }))} aria-label={`Xoá màu ${i + 1}`}>
                        ×
                      </button>
                    </span>
                  ))}
                  {sel.palette.hex.length < 8 ? (
                    <Button type="button" size="sm" variant="ghost" onClick={() => setSel((s) => ({ ...s, palette: { ...s.palette, name: s.palette.name || "Bảng màu riêng", hex: [...s.palette.hex, "#FFFFFF"] }, fieldModes: { ...s.fieldModes, palette: "CUSTOM" } }))}>
                      + Thêm màu
                    </Button>
                  ) : null}
                </div>
              </Category>

              <Category n={7} title="Nhân vật và họa tiết" hint="Hai phần độc lập; không bắt buộc có nhân vật" status={statusOf(["characters", "motifs"])} open={openCat.characters} onOpen={(o) => setOpenCat((c) => ({ ...c, characters: o }))} locked={locked.characters} onLock={(l) => setLocked((c) => ({ ...c, characters: l }))} testId="characters">
                <span className="text-xs font-medium">A. Nhân vật</span>
                <ChipPicker
                  testId="characters"
                  options={rel("CHARACTER")}
                  value={sel.characters.names}
                  onChange={(v, m) => {
                    setSel((s) => ({ ...s, characters: { ...s.characters, names: v }, fieldModes: { ...s.fieldModes, characters: m } }));
                    setReviewed(false);
                  }}
                  mode={modeOfField("characters")}
                  onMode={(m) => setFieldMode("characters", m)}
                  noneLabel="Không sử dụng nhân vật"
                  aiLabel="Để AI đề xuất nhân vật"
                />
                <span className="text-xs font-medium">B. Họa tiết</span>
                <ChipPicker
                  testId="motifs"
                  options={rel("DECORATIVE_MOTIF")}
                  value={sel.motifs.names}
                  onChange={(v, m) => {
                    setSel((s) => ({ ...s, motifs: { ...s.motifs, names: v }, fieldModes: { ...s.fieldModes, motifs: m } }));
                    setReviewed(false);
                  }}
                  mode={modeOfField("motifs")}
                  onMode={(m) => setFieldMode("motifs", m)}
                  max={10}
                  aiLabel="Để AI đề xuất họa tiết"
                />
              </Category>
            </div>
          </section>

          <Section n={8} title="Ngôn ngữ và nội dung chữ chính xác trên artwork" testId="brief-text" hint="Ngôn ngữ gợi ý theo chủ đề (mặc định, không bắt buộc); chữ đã xác nhận giữ nguyên tuyệt đối">
            {sel.artworks.map((a, i) => (
              <div key={i} className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border/70 p-2" data-testid={`artwork-text-${i}`}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium">Artwork {i + 1}</span>
                  <Select value={a.textLanguage} onChange={(e) => setArt(i, { textLanguage: e.target.value as Art["textLanguage"], touched: true })} className="h-8 w-44" aria-label={`Ngôn ngữ artwork ${i + 1}`} data-testid={`text-lang-${i}`}>
                    {TEXT_LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {LANG_LABEL[l]}
                      </option>
                    ))}
                  </Select>
                  {a.textLanguage !== "NO_TEXT" ? (
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={a.textMode === "AUTO"} onChange={(e) => setArt(i, { textMode: e.target.checked ? "AUTO" : "USER_SELECTED" })} data-testid={`text-ai-${i}`} /> Để AI đề xuất nội dung chữ
                    </label>
                  ) : null}
                </div>
                {a.textLanguage === "NO_TEXT" ? (
                  <p className="text-xs text-muted-foreground">Artwork không có chữ (chỉ chữ ký HOMIES nhỏ). Không chèn câu “Không sử dụng chữ” vào thiết kế.</p>
                ) : a.textMode === "AUTO" ? (
                  <p className="text-xs text-muted-foreground" data-testid={`text-auto-${i}`}>
                    AI đề xuất phương án chữ ở bước tạo ý tưởng; bạn nhập chữ chính xác đã chọn (sửa yêu cầu) trước khi duyệt brief.
                  </p>
                ) : (
                  <>
                    <Input value={a.text} onChange={(e) => setArt(i, { text: e.target.value, touched: true })} placeholder="Gõ chính xác nội dung chữ…" className="text-base font-medium" aria-label={`Nội dung chữ artwork ${i + 1}`} data-testid={`text-${i}`} />
                    <div className="flex flex-wrap gap-1.5">
                      {messages
                        .filter((m) => a.textLanguage === "BILINGUAL" || !m.attributes.language || m.attributes.language === a.textLanguage)
                        .slice(0, VISIBLE)
                        .map((m) => (
                          <Chip key={m.id} on={a.text === m.nameVi} onClick={() => setArt(i, { text: m.nameVi, touched: true })} testId={`message-${i}`}>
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
                  <Chip key={o.id} on={a.widthCm === o.attributes.widthCm && a.heightCm === o.attributes.heightCm} onClick={() => setArt(i, { widthCm: o.attributes.widthCm!, heightCm: o.attributes.heightCm!, shape: (o.attributes.shape as ShapeCode) ?? "RECTANGLE" })} testId={`size-${i}-${o.key}`}>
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
              {rel("PERSONALIZATION").map((o) => (
                <Chip key={o.id} on={sel.personalization.type === o.nameVi} onClick={() => set("personalization", { type: o.nameVi, value: o.nameVi === "Không cá nhân hóa" ? "" : sel.personalization.value })} testId="personalization">
                  {o.nameVi}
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
                  <Select value={modeOfField("emotional") === "AUTO" ? "" : sel.emotional} onChange={(e) => { set("emotional", e.target.value); setFieldMode("emotional", e.target.value ? "USER_SELECTED" : "AUTO"); }} className="w-40" data-testid="emotional">
                    <option value="">Để AI đề xuất</option>
                    {rel("EMOTIONAL_DIRECTION").map((o) => (
                      <option key={o.id}>{o.nameVi}</option>
                    ))}
                  </Select>
                </label>
                <label className="flex flex-col gap-1">
                  Định vị
                  <Select value={modeOfField("positioning") === "AUTO" ? "" : sel.positioning} onChange={(e) => { set("positioning", e.target.value); setFieldMode("positioning", e.target.value ? "USER_SELECTED" : "AUTO"); }} className="w-48" data-testid="positioning">
                    <option value="">Để AI đề xuất</option>
                    {rel("PRODUCT_POSITIONING").map((o) => (
                      <option key={o.id}>{o.nameVi}</option>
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
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">Gợi ý từ Bộ nhớ HOMIES (đúng chủ đề, đã xác nhận; không gọi AI)</span>
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={sel.crossTheme} onChange={(e) => set("crossTheme", e.target.checked)} data-testid="cross-theme" /> Tham khảo chéo chủ đề
                </label>
              </div>
              {memory.loading ? <InlineLoader label="Đang tìm tham chiếu phù hợp…" /> : null}
              {memory.error ? <Alert variant="destructive">{memory.error}</Alert> : null}
              {!memory.loading && sel.theme.name && !memory.positives.length && !memory.error ? <span className="text-muted-foreground" data-testid="memory-empty">Chưa có tham chiếu phù hợp chủ đề này (không bắt buộc).</span> : null}
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {memory.positives.map((m) => {
                  const on = sel.memoryReferenceIds.includes(m.id);
                  return (
                    <label key={m.id} className={cn("flex flex-col gap-1 rounded border p-2", on ? "border-primary" : "border-border")} data-testid="memory-card">
                      <span className="flex items-center gap-1">
                        <input type="checkbox" checked={on} onChange={() => set("memoryReferenceIds", on ? sel.memoryReferenceIds.filter((x) => x !== m.id) : [...sel.memoryReferenceIds, m.id])} />
                        <span className="font-medium">{m.title}</span>
                      </span>
                      {m.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- signed URL
                        <img src={m.thumbUrl} alt={m.title} className="h-20 w-full rounded bg-muted object-contain" />
                      ) : null}
                      <span className="text-muted-foreground">
                        {m.imageLabel}
                        {m.style ? ` · ${m.style}` : ""}
                        {m.score !== null ? ` · ${m.score}/100` : ""} · phù hợp {m.breakdown.total}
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
              <dt className="text-muted-foreground">Mục tiêu</dt>
              <dd>{modeOfField("objective") === "AUTO" ? "Để AI đề xuất" : [...sel.objectives.names, sel.objective].filter(Boolean).join("; ") || "—"}</dd>
              <dt className="text-muted-foreground">Khách hàng</dt>
              <dd>{modeOfField("customers") === "AUTO" ? "Để AI đề xuất" : sel.customers.names.join(", ") || "—"}</dd>
              <dt className="text-muted-foreground">Phong cách</dt>
              <dd>{modeOfField("style") === "AUTO" ? "Để AI đề xuất" : [sel.style.primary, ...sel.style.secondary].filter(Boolean).join(", ") || "—"}</dd>
              <dt className="text-muted-foreground">Bảng màu</dt>
              <dd>{modeOfField("palette") === "AUTO" ? "Để AI đề xuất" : sel.palette.hex.length ? <Swatches hex={sel.palette.hex} /> : "—"}</dd>
              <dt className="text-muted-foreground">Nhân vật</dt>
              <dd>{modeOfField("characters") === "NONE" ? "Không sử dụng nhân vật" : modeOfField("characters") === "AUTO" ? "Để AI đề xuất" : sel.characters.names.join(", ") || "—"}</dd>
              <dt className="text-muted-foreground">Họa tiết</dt>
              <dd>{modeOfField("motifs") === "AUTO" ? "Để AI đề xuất" : sel.motifs.names.join(", ") || "—"}</dd>
              <dt className="text-muted-foreground">Chữ</dt>
              <dd>{sel.artworks.map((a, i) => `#${i + 1} ${a.textLanguage === "NO_TEXT" ? "Không sử dụng chữ" : a.textMode === "AUTO" ? `AI đề xuất (${LANG_LABEL[a.textLanguage]})` : `“${a.text}”`}`).join(" · ")}</dd>
              <dt className="text-muted-foreground">Quy cách</dt>
              <dd>{sel.artworks.map((a, i) => `#${i + 1} ${a.widthCm}×${a.heightCm} cm ${SHAPE_LABEL[a.shape]}`).join(" · ")}</dd>
            </dl>
          </Section>

          <Section n={12} title="Xác nhận và phát triển ý tưởng" testId="brief-confirm">
            {requiredMissing.length ? <p className="text-xs text-warning" data-testid="brief-missing">Còn thiếu: {requiredMissing.join(", ")}.</p> : <p className="text-xs text-success">Yêu cầu hợp lệ.</p>}
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} disabled={!valid} data-testid="brief-reviewed" /> Tôi đã xem lại yêu cầu (các đề xuất AI chưa được duyệt cho đến khi tôi lưu)
            </label>
            {state.message && !state.ok ? <Alert variant="destructive">{state.message}{state.fieldErrors ? ` ${Object.values(state.fieldErrors).slice(0, 3).join(" ")}` : ""}</Alert> : null}
            <p className="text-xs text-muted-foreground">Không gọi AI khi lưu. Ý tưởng chỉ được tạo ở bước 3 khi bạn yêu cầu (có ước tính chi phí).</p>
          </Section>

          {/* Sticky action bar: summary + the main action; the form has bottom padding so nothing is hidden. */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur md:left-64" data-testid="sticky-bar">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-xs md:px-10">
              <Input value={projectName} onChange={(e) => set("projectName", e.target.value)} placeholder="Tên dự án" aria-label="Tên dự án" className="h-9 w-64 text-sm font-medium" data-testid="project-name" />
              <span data-testid="bar-line">{lineName ?? "Chưa chọn dòng"}</span>
              <span data-testid="bar-theme">{sel.theme.name ? `${sel.theme.name}${sel.theme.seasonalYear ? ` ${sel.theme.seasonalYear}` : ""}` : "Chưa chọn chủ đề"}</span>
              <span data-testid="bar-count">{sel.artworks.length} artwork</span>
              <span data-testid="bar-refs">{sel.memoryReferenceIds.length} tham chiếu</span>
              <Badge variant={valid ? "success" : "warning"} data-testid="bar-valid">
                {valid ? "Hợp lệ" : `Thiếu ${requiredMissing.length} mục`}
              </Badge>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} disabled={!valid} data-testid="bar-reviewed" /> Đã xem lại
              </label>
              <LoadingButton type="submit" pending={pending} pendingLabel="Đang lưu…" disabled={!valid || !reviewed} className="ml-auto" data-testid="brief-submit">
                Lưu yêu cầu và sang bước tiếp theo
              </LoadingButton>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

/** AI đề xuất toàn bộ yêu cầu: ONE optional structured request (estimate + explicit confirmation), or manual JSON. */
/** Optional AI Auto Brief (one confirmed request or manual JSON). Kept for reuse; not rendered in the unified interface. */
export function AutoBriefPanel({ productLines, productLine, providers, onLine, onResult }: { productLines: Line[]; productLine: string; providers: ProviderStatus[]; onLine: (l: string) => void; onResult: (id: string, r: AutoBrief) => void }) {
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
