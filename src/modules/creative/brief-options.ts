/**
 * Smart Creative Brief (V1.2) — client-safe helpers: option catalog types, dependent filtering (no AI), key
 * normalization / de-duplication, the structured brief selections schema and its mapping into the EXISTING project
 * fields (one Creative Director engine; nothing parallel).
 */
import { z } from "zod";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";
import { PRODUCT_TYPES, SHAPES } from "./constants";

export const OPTION_CATEGORIES = [
  "DESIGN_THEME",
  "TARGET_CUSTOMER",
  "DESIGN_STYLE",
  "COLOR_PALETTE",
  "CHARACTER",
  "DECORATIVE_MOTIF",
  "ARTWORK_MESSAGE",
  "PRODUCT_SHAPE",
  "PRODUCT_SIZE",
  "PERSONALIZATION",
  "EMOTIONAL_DIRECTION",
  "PRODUCT_POSITIONING",
  "DESIGN_OBJECTIVE",
] as const;
export type OptionCategory = (typeof OPTION_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<OptionCategory, string> = {
  DESIGN_THEME: "Chủ đề thiết kế",
  TARGET_CUSTOMER: "Khách hàng mục tiêu",
  DESIGN_STYLE: "Phong cách",
  COLOR_PALETTE: "Bảng màu",
  CHARACTER: "Nhân vật",
  DECORATIVE_MOTIF: "Họa tiết",
  ARTWORK_MESSAGE: "Nội dung chữ",
  PRODUCT_SHAPE: "Hình dạng",
  PRODUCT_SIZE: "Quy cách",
  PERSONALIZATION: "Cá nhân hóa",
  EMOTIONAL_DIRECTION: "Cảm xúc",
  PRODUCT_POSITIONING: "Định vị",
  DESIGN_OBJECTIVE: "Mục tiêu thiết kế",
};
export const OPTION_SOURCES = ["SYSTEM", "USER", "APPROVED_REFERENCE", "TREND_EVIDENCE", "SALES_EVIDENCE"] as const;
export const OPTION_STATUSES = ["ACTIVE", "PENDING_REVIEW", "ARCHIVED", "REJECTED"] as const;

export type CatalogOption = {
  id: string;
  category: OptionCategory;
  key: string;
  nameVi: string;
  description: string;
  productLines: string[];
  relatedThemes: string[];
  relatedStyles: string[];
  tags: string[];
  aliases: string[];
  attributes: { hex?: string[]; widthCm?: number; heightCm?: number; shape?: string; verified?: boolean; language?: string; seasonal?: boolean; needsInput?: boolean; seasonalYear?: number; group?: string; defaultLanguage?: string };
  source: (typeof OPTION_SOURCES)[number];
  status: (typeof OPTION_STATUSES)[number];
  sortOrder: number;
};

/** NFC, lower case, diacritics removed (đ → d), collapsed separators: one key per meaning; aliases map to it. */
export function optionKey(name: string): string {
  return name
    .normalize("NFC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

/** Existing option with the same key or alias in a category (prevents uncontrolled synonym growth). */
export function findDuplicate<T extends Pick<CatalogOption, "category" | "key" | "aliases" | "nameVi">>(options: T[], category: OptionCategory, name: string): T | null {
  const k = optionKey(name);
  return options.find((o) => o.category === category && (o.key === k || o.aliases.some((a) => optionKey(a) === k))) ?? null;
}

/**
 * Dependent options, computed locally (zero AI): product line → theme → customers / styles / palettes / characters /
 * motifs / messages. An option applies when its product lines are empty (universal) or include the line, and its
 * related themes / styles are empty or include the selection. Exact relation matches come first.
 */
export function relatedOptions(options: CatalogOption[], category: OptionCategory, ctx: { productLine?: string | null; themeKey?: string | null; styleKey?: string | null }): CatalogOption[] {
  const scoreOf = (o: CatalogOption) => {
    let s = 0;
    if (ctx.productLine && o.productLines.includes(ctx.productLine)) s += 2;
    if (ctx.themeKey && o.relatedThemes.includes(ctx.themeKey)) s += 4;
    if (ctx.styleKey && o.relatedStyles.includes(ctx.styleKey)) s += 1;
    return s;
  };
  return options
    .filter((o) => o.category === category && o.status === "ACTIVE")
    .filter((o) => !ctx.productLine || o.productLines.length === 0 || o.productLines.includes(ctx.productLine))
    .filter((o) => category === "DESIGN_THEME" || !ctx.themeKey || o.relatedThemes.length === 0 || o.relatedThemes.includes(ctx.themeKey))
    .sort((a, b) => scoreOf(b) - scoreOf(a) || a.sortOrder - b.sortOrder || a.nameVi.localeCompare(b.nameVi, "vi"));
}

/** Selected values no longer compatible with a new product line / theme (warned before removal, never silent). */
export function incompatibleSelections(options: CatalogOption[], selected: { category: OptionCategory; names: string[] }[], ctx: { productLine?: string | null; themeKey?: string | null }) {
  const out: { category: OptionCategory; name: string }[] = [];
  for (const s of selected) {
    const allowed = new Set(relatedOptions(options, s.category, ctx).map((o) => o.nameVi));
    for (const n of s.names) {
      const known = options.some((o) => o.category === s.category && o.nameVi === n);
      if (known && !allowed.has(n)) out.push({ category: s.category, name: n });
    }
  }
  return out;
}

/** Option groups (V1.2.1): displayed as sub-headings so each list stays short. */
export const OPTION_GROUP_LABEL: Record<string, string> = {
  FAMILY: "Nhóm gia đình",
  AGE: "Nhóm độ tuổi",
  LIFESTYLE: "Sở thích và phong cách sống",
  NEED: "Nhu cầu mua hàng",
  SEGMENT: "Phân khúc sản phẩm",
  MASCOT: "Linh vật",
  ANIMAL: "Động vật",
  FESTIVE: "Nhân vật / họa tiết lễ hội",
  KIDS: "Nhân vật trẻ em",
  FANTASY: "Nhân vật tưởng tượng",
  NATURE: "Thiên nhiên",
  FLORAL: "Hoa lá",
  TRADITION: "Văn hóa truyền thống",
  GEOMETRIC: "Hình học",
  BACKGROUND: "Họa tiết nền",
  ORNAMENT: "Họa tiết trang trí",
  LETTERING: "Chữ nghệ thuật",
};

/**
 * AI suggestion control per creative field (V1.2.1). AUTO is a deliberate choice (the existing concept request
 * proposes the field), not missing data. USER_SELECTED / CUSTOM values are requirements; NONE = explicitly not used.
 */
export const FIELD_MODES = ["AUTO", "USER_SELECTED", "CUSTOM", "NONE"] as const;
export type FieldMode = (typeof FIELD_MODES)[number];
export const CREATIVE_FIELDS = ["objective", "customers", "style", "palette", "characters", "motifs", "text", "emotional", "positioning"] as const;
export type CreativeField = (typeof CREATIVE_FIELDS)[number];

/** Default text language suggested by theme / product line (a default, never a requirement). */
export function defaultLanguageFor(theme: Pick<CatalogOption, "attributes"> | null | undefined, productLine: string | null | undefined): "VI" | "EN" | null {
  const l = theme?.attributes.defaultLanguage;
  if (l === "VI" || l === "EN") return l;
  return productLine === "FAMILY" ? "VI" : null;
}

/** Project name proposal from the selections (pure, no AI); the user can edit it. */
export function suggestProjectName(s: { theme: { name: string; seasonalYear: number | null }; productLine: string; artworks: unknown[] }, lineName?: string): string {
  if (!s.theme.name) return "";
  const parts = [`${s.theme.name}${s.theme.seasonalYear ? ` ${s.theme.seasonalYear}` : ""}`];
  if (lineName) parts.push(lineName);
  if (s.artworks.length > 1) parts.push(`combo ${s.artworks.length}`);
  return parts.join(" — ").slice(0, 160);
}

export const TEXT_LANGUAGES = ["VI", "EN", "BILINGUAL", "NO_TEXT"] as const;
export const CREATIVE_DIRECTIONS = ["INHERIT", "EXPLORE", "BREAKTHROUGH", "BALANCED", "AI"] as const;
export const CREATIVE_DIRECTION_LABEL: Record<(typeof CREATIVE_DIRECTIONS)[number], string> = {
  INHERIT: "A. Kế thừa HOMIES",
  EXPLORE: "B. Khám phá thị trường",
  BREAKTHROUGH: "C. Sáng tạo đột phá",
  BALANCED: "Kết hợp cân bằng A + B + C",
  AI: "Để AI đề xuất",
};
/** Fields the user may delegate to the existing concept request ("Để AI đề xuất"). */
export const AI_PROPOSABLE = ["customers", "style", "palette", "characters", "motifs", "message", "emotional", "positioning"] as const;

const name = z.string().trim().min(1).max(160);
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Mã màu dạng #RRGGBB");
const artworkSchema = z.object({
  textLanguage: z.enum(TEXT_LANGUAGES),
  /** Exact confirmed text (NFC at save); empty only when NO_TEXT. Never rewritten, translated or corrected. */
  text: z.string().max(120),
  widthCm: z.number().positive().max(1000),
  heightCm: z.number().positive().max(1000),
  shape: z.enum(SHAPES),
  aspectRatio: z.string().regex(/^\d+(\.\d+)?:\d+(\.\d+)?$/),
  /** AUTO: the concept request proposes the wording; the founder confirms the exact text before approving the brief. */
  textMode: z.enum(["USER_SELECTED", "AUTO"]).default("USER_SELECTED"),
});

export const BRIEF_SELECTIONS_VERSION = "brief-1.1";
export const briefSelectionsSchema = z
  .object({
    version: z.enum(["brief-1.0", BRIEF_SELECTIONS_VERSION]),
    mode: z.enum(["GUIDED", "AI_AUTO"]),
    productLine: z.enum(PRODUCT_LINE_CODES),
    projectName: z.string().trim().min(1, "Bắt buộc nhập tên dự án.").max(160),
    collection: z.object({ name: z.string().trim().max(160), existing: z.boolean() }).nullable(),
    theme: z.object({ key: z.string().max(120).nullable(), name, seasonalYear: z.number().int().min(2000).max(2100).nullable() }),
    objective: z.string().trim().max(500),
    objectives: z.object({ names: z.array(name).max(9) }).default({ names: [] }),
    /** Per-field AI suggestion control (absent in brief-1.0 snapshots: derived from the old ai flags). */
    fieldModes: z.partialRecord(z.enum(CREATIVE_FIELDS), z.enum(FIELD_MODES)).default({}),
    /** Memory retrieval across themes (off by default). */
    crossTheme: z.boolean().default(false),
    customers: z.object({ names: z.array(name).max(8), ai: z.boolean() }),
    style: z.object({ primary: z.string().trim().max(160), secondary: z.array(name).max(3), ai: z.boolean() }),
    palette: z.object({ name: z.string().trim().max(160), hex: z.array(hex).max(8), ai: z.boolean(), fromReferenceId: z.string().nullable() }),
    characters: z.object({ names: z.array(name).max(8), ai: z.boolean() }),
    motifs: z.object({ names: z.array(name).max(10), ai: z.boolean() }),
    emotional: z.string().trim().max(160),
    positioning: z.string().trim().max(160),
    creativeDirection: z.enum(CREATIVE_DIRECTIONS),
    productType: z.enum(PRODUCT_TYPES),
    artworks: z.array(artworkSchema).min(1).max(12),
    personalization: z.object({ type: z.string().trim().max(80), value: z.string().trim().max(300) }),
    memoryReferenceIds: z.array(z.string()).max(12),
    restrictions: z.string().trim().max(1000),
    autoBriefId: z.string().nullable(),
  })
  .superRefine((v, ctx) => {
    v.artworks.forEach((a, i) => {
      if (a.textLanguage !== "NO_TEXT" && a.textMode !== "AUTO" && !a.text.trim()) ctx.addIssue({ code: "custom", path: ["artworks", i, "text"], message: `Artwork ${i + 1}: nhập nội dung chữ chính xác, hoặc chọn “Không có chữ”.` });
    });
  });
export type BriefSelections = z.infer<typeof briefSelectionsSchema>;

/** Effective mode of a field (brief-1.0 snapshots: derived from the ai flags and values). */
export function modeOf(s: Pick<BriefSelections, "fieldModes"> & Partial<BriefSelections>, f: CreativeField): FieldMode {
  const m = s.fieldModes?.[f];
  if (m) return m;
  const legacy: Record<string, { ai?: boolean } | undefined> = { customers: s.customers, style: s.style, palette: s.palette, characters: s.characters, motifs: s.motifs };
  if (legacy[f]?.ai) return "AUTO";
  return "USER_SELECTED";
}

/**
 * Maps structured selections into the existing project input (same validation, same engine). The full selections are
 * stored as the project's briefSelections snapshot (names copied: later catalog edits never change this project).
 */
export function selectionsToProjectFields(s: BriefSelections, qualityTarget: number) {
  const first = s.artworks[0]!;
  // AUTO fields never send previous values as requirements; NONE is an explicit "do not use".
  const auto = (f: CreativeField) => modeOf(s, f) === "AUTO";
  const none = (f: CreativeField) => modeOf(s, f) === "NONE";
  const LABEL: Record<CreativeField, string> = { objective: "mục tiêu kinh doanh", customers: "khách hàng mục tiêu", style: "phong cách", palette: "bảng màu", characters: "nhân vật", motifs: "họa tiết", text: "nội dung chữ", emotional: "cảm xúc", positioning: "định vị" };
  const delegated = CREATIVE_FIELDS.filter((f) => f !== "text" && auto(f)).map((f) => LABEL[f]);
  const autoText = s.artworks.some((a) => a.textMode === "AUTO");
  const extra = [
    none("characters") ? "Không sử dụng nhân vật." : !auto("characters") && s.characters.names.length ? `Nhân vật: ${s.characters.names.join(", ")}.` : null,
    none("motifs") ? "Không dùng họa tiết trang trí riêng." : !auto("motifs") && s.motifs.names.length ? `Họa tiết: ${s.motifs.names.join(", ")}.` : null,
    !auto("emotional") && s.emotional ? `Cảm xúc: ${s.emotional}.` : null,
    `Hướng sáng tạo: ${CREATIVE_DIRECTION_LABEL[s.creativeDirection]}.`,
    delegated.length ? `Để AI đề xuất trong bước ý tưởng: ${delegated.join(", ")}.` : null,
    autoText ? "Nội dung chữ: AI đề xuất phương án ở bước ý tưởng; chữ chính xác do bạn xác nhận trước khi duyệt brief." : null,
    s.restrictions ? `Giới hạn thiết kế: ${s.restrictions}` : null,
  ].filter(Boolean);
  const objectives = auto("objective") ? [] : [...s.objectives.names, s.objective].filter(Boolean);
  return {
    name: s.projectName,
    productLineCode: s.productLine,
    collectionName: s.collection?.name || undefined,
    theme: `${s.theme.name}${s.theme.seasonalYear ? ` ${s.theme.seasonalYear}` : ""}`.slice(0, 300),
    targetCustomer: auto("customers") ? "Để AI đề xuất" : s.customers.names.join(", ") || undefined,
    productType: s.productType,
    artworkCount: s.artworks.length,
    // NO_TEXT is an explicit empty exact text (never the literal words "Không sử dụng chữ").
    exactTexts: s.artworks.map((a) => (a.textLanguage === "NO_TEXT" || a.textMode === "AUTO" ? "" : a.text.normalize("NFC"))),
    shape: first.shape,
    widthCm: first.widthCm,
    heightCm: first.heightCm,
    aspectRatio: first.aspectRatio,
    preferredStyle: auto("style") ? "Để AI đề xuất" : [s.style.primary, ...s.style.secondary].filter(Boolean).join(", ") || undefined,
    colorPreferences: auto("palette") ? "Để AI đề xuất" : s.palette.hex.length ? `${s.palette.name ? `${s.palette.name}: ` : ""}${s.palette.hex.join(", ")}` : undefined,
    personalization: s.personalization.type && s.personalization.type !== "Không cá nhân hóa" ? `${s.personalization.type}${s.personalization.value ? `: ${s.personalization.value}` : ""}` : undefined,
    commercialObjectives: [objectives.join("; "), !auto("positioning") && s.positioning ? `Định vị: ${s.positioning}` : ""].filter(Boolean).join(". ") || (auto("objective") ? "Để AI đề xuất" : undefined),
    additionalRequirements: extra.join(" ").slice(0, 2000) || undefined,
    qualityTarget,
  };
}

/** w:h ratio string from physical size (e.g. 60 × 40 → "3:2"). */
export function ratioOf(w: number, h: number): string {
  const gcd = (a: number, b: number): number => (b < 0.0001 ? a : gcd(b, a % b));
  const sw = Math.round(w * 10);
  const sh = Math.round(h * 10);
  const g = gcd(sw, sh) || 1;
  const a = sw / g;
  const b = sh / g;
  return a <= 50 && b <= 50 ? `${a}:${b}` : `${(w / h).toFixed(2)}:1`;
}
