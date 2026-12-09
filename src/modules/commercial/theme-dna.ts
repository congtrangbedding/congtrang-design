/**
 * Phase 06 — ST-B Smart Theme Sync (pure, client-safe).
 * Theme DNA describes the presentation AROUND a product (theme, colours, style, mood, motif groups, concept). It never
 * changes product pixels or artwork, never reconstructs artwork and never carries technical specifications: the schema
 * is strict (unknown keys rejected) and free text containing measurements is refused.
 * Three ways to fill it, none of which calls a paid API: presets, local colour measurement, Manual AI JSON import.
 */
import { z } from "zod";
import { MATERIAL_LABEL, PRODUCT_SHAPES, PRODUCT_SHAPE_LABEL, SOURCE_TYPE_LABEL, type MaterialCode, type ProductShape, type SourceType } from "./constants";
import { PACK_THEMES, type PackTheme } from "./image-packs";

export const THEME_DNA_SCHEMA_VERSION = "theme-dna-1.0" as const;

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------
export const THEME_PRESET_CODES = ["NEUTRAL_LIVING", "CHRISTMAS", "LUNAR_NEW_YEAR", "KIDS", "FAMILY", "JAPANDI", "CUSTOM"] as const;
export type ThemePresetCode = (typeof THEME_PRESET_CODES)[number];

type PresetDef = {
  label: string;
  /** Concept used to look up Commercial Image Packs (ST-A.3 themes; other presets use a named CUSTOM concept). */
  packTheme: PackTheme;
  customConcept: string | null;
  dominant: { hex: string; name: string }[];
  accent: { hex: string; name: string }[];
  designStyle: string[];
  commercialMood: string[];
  motifGroups: string[];
};

/** Starting points chosen by the user (a preset palette is a design suggestion, not a measurement). */
export const THEME_PRESETS: Record<ThemePresetCode, PresetDef> = {
  NEUTRAL_LIVING: {
    label: "Neutral Living Premium",
    packTheme: "NEUTRAL",
    customConcept: null,
    dominant: [
      { hex: "#F4EFE6", name: "Kem" },
      { hex: "#D9CBB5", name: "Be" },
      { hex: "#8C7B6B", name: "Nâu xám" },
    ],
    accent: [
      { hex: "#3F3A36", name: "Nâu đậm" },
      { hex: "#A3B18A", name: "Xanh ô liu nhạt" },
    ],
    designStyle: ["Tối giản", "Hiện đại"],
    commercialMood: ["Ấm áp", "Sang trọng nhẹ nhàng"],
    motifGroups: ["Trơn / tối giản"],
  },
  CHRISTMAS: {
    label: "Christmas Premium",
    packTheme: "CHRISTMAS",
    customConcept: null,
    dominant: [
      { hex: "#B22234", name: "Đỏ Giáng Sinh" },
      { hex: "#1E5631", name: "Xanh thông" },
      { hex: "#F7F3EA", name: "Kem tuyết" },
    ],
    accent: [
      { hex: "#C9A227", name: "Vàng ánh kim" },
      { hex: "#FFFFFF", name: "Trắng" },
    ],
    designStyle: ["Lễ hội", "Cổ điển"],
    commercialMood: ["Ấm cúng", "Quà tặng"],
    motifGroups: ["Cây thông", "Bông tuyết", "Quà tặng"],
  },
  LUNAR_NEW_YEAR: {
    label: "Lunar New Year Premium",
    packTheme: "TET",
    customConcept: null,
    dominant: [
      { hex: "#C8102E", name: "Đỏ Tết" },
      { hex: "#F2C14E", name: "Vàng mai" },
      { hex: "#FFF4E0", name: "Kem" },
    ],
    accent: [
      { hex: "#7A1E1E", name: "Đỏ trầm" },
      { hex: "#E87A5D", name: "Hồng đào" },
    ],
    designStyle: ["Lễ hội", "Truyền thống"],
    commercialMood: ["Sum vầy", "May mắn"],
    motifGroups: ["Hoa mai / đào", "Câu chúc"],
  },
  KIDS: {
    label: "Kids Premium",
    packTheme: "CUSTOM",
    customConcept: "Kids Premium",
    dominant: [
      { hex: "#FFD166", name: "Vàng nắng" },
      { hex: "#8ECAE6", name: "Xanh trời" },
      { hex: "#F7F7F2", name: "Trắng kem" },
    ],
    accent: [
      { hex: "#EF476F", name: "Hồng" },
      { hex: "#06D6A0", name: "Xanh bạc hà" },
    ],
    designStyle: ["Vui tươi", "Hoạt hình"],
    commercialMood: ["Đáng yêu", "An toàn"],
    motifGroups: ["Con vật", "Hoạt hình"],
  },
  FAMILY: {
    label: "Family Premium",
    packTheme: "CUSTOM",
    customConcept: "Family Premium",
    dominant: [
      { hex: "#F3E9DC", name: "Kem sữa" },
      { hex: "#C08552", name: "Nâu caramel" },
      { hex: "#5E3023", name: "Nâu gỗ" },
    ],
    accent: [
      { hex: "#895737", name: "Nâu đồng" },
      { hex: "#DAB49D", name: "Be hồng" },
    ],
    designStyle: ["Ấm áp", "Hiện đại"],
    commercialMood: ["Gia đình", "Gần gũi"],
    motifGroups: ["Hoa lá", "Câu chữ gia đình"],
  },
  JAPANDI: {
    label: "Japandi Premium",
    packTheme: "CUSTOM",
    customConcept: "Japandi Premium",
    dominant: [
      { hex: "#EDE6DB", name: "Giấy dó" },
      { hex: "#B9A68F", name: "Gỗ sồi" },
      { hex: "#4A4A48", name: "Than chì" },
    ],
    accent: [
      { hex: "#7D8C6A", name: "Xanh rêu" },
      { hex: "#2F2F2D", name: "Đen than" },
    ],
    designStyle: ["Japandi", "Tối giản"],
    commercialMood: ["Thư thái", "Tinh tế"],
    motifGroups: ["Hình học mềm", "Thiên nhiên"],
  },
  CUSTOM: {
    label: "Tùy chỉnh",
    packTheme: "CUSTOM",
    customConcept: null,
    dominant: [],
    accent: [],
    designStyle: [],
    commercialMood: [],
    motifGroups: [],
  },
};

// ---------------------------------------------------------------------------
// Schema (strict; used for presets, edits, local palette and Manual AI JSON alike)
// ---------------------------------------------------------------------------
export const CONFIDENCE_LEVELS = ["LOW", "MEDIUM", "HIGH"] as const;
export const CONFIDENCE_LABEL: Record<(typeof CONFIDENCE_LEVELS)[number], string> = { LOW: "Thấp", MEDIUM: "Trung bình", HIGH: "Cao" };
export const UNCERTAIN_FIELDS = ["theme", "dominantColors", "accentColors", "designStyle", "commercialMood", "motifGroups", "productShape", "concept"] as const;
export const FIELD_LABEL: Record<(typeof UNCERTAIN_FIELDS)[number], string> = {
  theme: "Chủ đề",
  dominantColors: "Màu chủ đạo",
  accentColors: "Màu bổ trợ",
  designStyle: "Phong cách thiết kế",
  commercialMood: "Không khí thương mại",
  motifGroups: "Nhóm họa tiết",
  productShape: "Hình dạng sản phẩm",
  concept: "Concept",
};

/** A number followed by a unit = a technical specification; Theme DNA never carries one. */
const SPEC_PATTERN = /\d+(?:[.,]\d+)?\s*(?:mm|cm|m|gsm|g\/m2|g\/m²|kg|g|%)(?![\p{L}])/iu;
const noSpec = (s: string) => !SPEC_PATTERN.test(s);
const SPEC_MESSAGE = "không được chứa thông số kỹ thuật (số đo, độ dày, trọng lượng…).";

const tag = z.string().trim().min(1).max(40).refine(noSpec, SPEC_MESSAGE);
const tagList = (max: number) =>
  z
    .array(tag)
    .max(max)
    .default([])
    .transform((a) => a.filter((v, i) => a.findIndex((x) => x.toLocaleLowerCase("vi") === v.toLocaleLowerCase("vi")) === i));

export const themeColorSchema = z
  .object({
    hex: z
      .string()
      .trim()
      .regex(/^#?[0-9A-Fa-f]{6}$/, "Mã màu HEX dạng #RRGGBB.")
      .transform((v) => `#${v.replace("#", "").toUpperCase()}`),
    name: z.string().trim().max(40).nullable().optional().transform((v) => v || null),
    proportion: z.number().min(0).max(1).nullable().optional().transform((v) => v ?? null),
  })
  .strict();
export type ThemeColor = z.output<typeof themeColorSchema>;

export const themeDnaSchema = z
  .object({
    schemaVersion: z.literal(THEME_DNA_SCHEMA_VERSION),
    theme: z
      .object({
        presetCode: z.enum(THEME_PRESET_CODES),
        name: z.string().trim().min(1, "Nhập tên chủ đề.").max(80).refine(noSpec, SPEC_MESSAGE),
        confidence: z.enum(CONFIDENCE_LEVELS),
      })
      .strict(),
    dominantColors: z.array(themeColorSchema).min(1, "Cần ít nhất 1 màu chủ đạo.").max(5),
    accentColors: z.array(themeColorSchema).max(5).default([]),
    designStyle: tagList(6),
    commercialMood: tagList(6),
    motifGroups: tagList(8),
    /** As seen in the images; the project's confirmed shape always wins. Null = not determined. */
    productShape: z.enum(PRODUCT_SHAPES).nullable().default(null),
    concept: z
      .object({
        packTheme: z.enum(PACK_THEMES),
        customConcept: z.string().trim().max(80).nullable().optional().transform((v) => v || null),
      })
      .strict()
      .refine((c) => c.packTheme !== "CUSTOM" || Boolean(c.customConcept), { message: "Concept tùy chỉnh cần tên.", path: ["customConcept"] }),
    uncertainFields: z
      .array(z.enum(UNCERTAIN_FIELDS))
      .default([])
      .transform((a) => Array.from(new Set(a))),
    notes: z.string().trim().max(500).refine(noSpec, SPEC_MESSAGE).nullable().optional().transform((v) => v || null),
  })
  .strict();
export type ThemeDna = z.output<typeof themeDnaSchema>;
export type ThemeDnaInput = z.input<typeof themeDnaSchema>;

export const THEME_ORIGINS = ["PRESET", "LOCAL_PALETTE", "MANUAL_AI", "EDITED"] as const;
export type ThemeOrigin = (typeof THEME_ORIGINS)[number];
export const THEME_ORIGIN_LABEL: Record<ThemeOrigin, string> = {
  PRESET: "Preset",
  LOCAL_PALETTE: "Đo màu từ ảnh",
  MANUAL_AI: "Manual AI (JSON)",
  EDITED: "Chỉnh sửa thủ công",
};

/** Sources accepted for Theme Sync (Master Artwork optional; material reference photos are not theme sources). */
export const THEME_SOURCE_TYPES = ["COMMERCIAL_IMAGE", "LIFESTYLE_IMAGE", "PRODUCT_MOCKUP", "ORIGINAL_ARTWORK"] as const satisfies readonly SourceType[];
export const isThemeSource = (t: string): boolean => (THEME_SOURCE_TYPES as readonly string[]).includes(t);

/** A fresh DNA from a preset (all fields come from the preset the user picked; confidence HIGH = user choice). */
export function dnaFromPreset(code: ThemePresetCode, customName?: string | null): ThemeDna {
  const p = THEME_PRESETS[code];
  const name = code === "CUSTOM" ? customName?.trim() || "Chủ đề tùy chỉnh" : p.label;
  return themeDnaSchema.parse({
    schemaVersion: THEME_DNA_SCHEMA_VERSION,
    theme: { presetCode: code, name, confidence: "HIGH" },
    dominantColors: p.dominant.length ? p.dominant : [{ hex: "#F4EFE6", name: "Kem" }],
    accentColors: p.accent,
    designStyle: p.designStyle,
    commercialMood: p.commercialMood,
    motifGroups: p.motifGroups,
    productShape: null,
    concept: { packTheme: p.packTheme, customConcept: code === "CUSTOM" ? name : p.customConcept },
    uncertainFields: [],
    notes: null,
  });
}

/** Preset suggested by the project's free-text theme (ST-A), if any. */
export function presetForProjectTheme(theme: string | null | undefined): ThemePresetCode {
  const t = (theme ?? "").toLocaleLowerCase("vi");
  if (/giáng sinh|noel|christmas/.test(t)) return "CHRISTMAS";
  if (/tết|lunar|năm mới/.test(t)) return "LUNAR_NEW_YEAR";
  if (/trẻ em|kids|hoạt hình/.test(t)) return "KIDS";
  if (/gia đình|family/.test(t)) return "FAMILY";
  if (/japandi/.test(t)) return "JAPANDI";
  if (!t || /tối giản|hiện đại|neutral/.test(t)) return "NEUTRAL_LIVING";
  return "CUSTOM";
}

/** Concept query for the Image Pack Resolver: the confirmed Theme DNA wins over the project's free-text theme. */
export function packQueryFromDna(dna: ThemeDna): { themeCode: PackTheme; customTheme: string | null } {
  return { themeCode: dna.concept.packTheme, customTheme: dna.concept.packTheme === "CUSTOM" ? dna.concept.customConcept : null };
}

// ---------------------------------------------------------------------------
// Local colour measurement → palette (no semantic recognition claimed)
// ---------------------------------------------------------------------------
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/**
 * Merges the palettes measured on several images (each image weighs the same), joins near-identical colours and
 * splits them into dominant (top 3) and accent (next 3) colours. Proportions are measured on the WHOLE image
 * (background and props included).
 */
export function mergePalettes(palettes: { hex: string; proportion: number }[][]): { dominant: ThemeColor[]; accent: ThemeColor[] } {
  const usable = palettes.filter((p) => p.length);
  const merged: { c: number[]; w: number }[] = [];
  for (const p of usable) {
    const total = p.reduce((s, x) => s + x.proportion, 0) || 1;
    for (const x of p) {
      const c = rgb(x.hex.toUpperCase());
      const w = x.proportion / total / usable.length;
      const near = merged.find((m) => dist(m.c, c) < 28);
      if (near) {
        near.c = near.c.map((v, i) => (v * near.w + c[i]! * w) / (near.w + w));
        near.w += w;
      } else merged.push({ c, w });
    }
  }
  merged.sort((a, b) => b.w - a.w);
  const colors = merged.slice(0, 6).map((m) => ({ hex: toHex(m.c), name: null, proportion: Math.round(m.w * 1000) / 1000 }));
  return { dominant: colors.slice(0, 3), accent: colors.slice(3, 6) };
}

// ---------------------------------------------------------------------------
// Readability (WCAG contrast) with a safe alternative
// ---------------------------------------------------------------------------
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
}
export const SAFE_DARK = "#1F1F1F";
export const SAFE_LIGHT = "#FFFFFF";
export const MIN_CONTRAST = 4.5;

/**
 * Text colour for headlines on the theme background (first dominant colour): the palette colour with the best
 * contrast when it reaches 4.5 : 1, otherwise the safe dark / light alternative.
 */
export function themeReadability(dna: Pick<ThemeDna, "dominantColors" | "accentColors">) {
  const background = dna.dominantColors[0]?.hex ?? SAFE_LIGHT;
  const palette = [...dna.dominantColors.slice(1), ...dna.accentColors].map((c) => c.hex);
  const best = palette.map((hex) => ({ hex, ratio: contrastRatio(background, hex) })).sort((a, b) => b.ratio - a.ratio)[0] ?? null;
  const safe = [SAFE_DARK, SAFE_LIGHT].map((hex) => ({ hex, ratio: contrastRatio(background, hex) })).sort((a, b) => b.ratio - a.ratio)[0]!;
  const ok = Boolean(best && best.ratio >= MIN_CONTRAST);
  return { background, text: ok ? best!.hex : safe.hex, ratio: ok ? best!.ratio : safe.ratio, paletteText: best, usesSafeAlternative: !ok };
}

// ---------------------------------------------------------------------------
// Warnings (missing data / to check) — facts only
// ---------------------------------------------------------------------------
export function themeWarnings(
  dna: ThemeDna | null,
  ctx: { sourceCount: number; materialCodes: string[]; projectShape: string | null; selectedSources: number },
): string[] {
  const w: string[] = [];
  if (!ctx.sourceCount) w.push("Dự án chưa có ảnh thương mại / lifestyle / mockup: chủ đề chỉ dựa trên preset bạn chọn.");
  if (!ctx.materialCodes.length) w.push("Chưa chọn chất liệu ở “Thông tin sản phẩm”: chưa đề xuất được bộ ảnh.");
  if (!ctx.projectShape) w.push("Chưa xác nhận hình dạng sản phẩm: bộ ảnh giới hạn theo hình dạng sẽ không được kiểm tra.");
  if (!dna) return w;
  if (ctx.projectShape && dna.productShape && dna.productShape !== ctx.projectShape)
    w.push(
      `Hình dạng nhận diện từ ảnh (${PRODUCT_SHAPE_LABEL[dna.productShape]}) khác hình dạng dự án (${PRODUCT_SHAPE_LABEL[ctx.projectShape as ProductShape] ?? ctx.projectShape}); dự án được giữ nguyên.`,
    );
  if (dna.theme.confidence === "LOW") w.push("Độ tin cậy của chủ đề thấp: hãy kiểm tra trước khi xác nhận.");
  if (dna.uncertainFields.length) w.push(`Trường chưa chắc chắn: ${dna.uncertainFields.map((f) => FIELD_LABEL[f]).join(", ")}.`);
  if (themeReadability(dna).usesSafeAlternative) w.push("Không màu nào trong bảng màu đủ tương phản với nền chính: chữ sẽ dùng màu an toàn.");
  return w;
}

// ---------------------------------------------------------------------------
// Manual AI prompt (copy to ChatGPT with the listed images; paste the JSON back)
// ---------------------------------------------------------------------------
export function buildThemePrompt(input: {
  collectionName: string;
  materialCodes: string[];
  productShape: string | null;
  sizes: string[];
  sources: { filename: string; sourceType: string }[];
}): string {
  const known = [
    `- Tên bộ sưu tập: ${input.collectionName}`,
    `- Chất liệu: ${input.materialCodes.length ? input.materialCodes.map((c) => MATERIAL_LABEL[c as MaterialCode] ?? c).join(", ") : "(chưa chọn)"}`,
    `- Hình dạng sản phẩm: ${input.productShape ? `${PRODUCT_SHAPE_LABEL[input.productShape as ProductShape] ?? input.productShape} (đã xác nhận, không cần nhận diện lại)` : "(chưa xác nhận)"}`,
    `- Kích thước: ${input.sizes.length ? `${input.sizes.join(", ")} (đã xác nhận)` : "(không cần)"}`,
  ];
  const files = input.sources.map((s, i) => `${i + 1}. ${s.filename} (${SOURCE_TYPE_LABEL[s.sourceType as SourceType] ?? s.sourceType})`);
  const example: ThemeDnaInput = {
    schemaVersion: THEME_DNA_SCHEMA_VERSION,
    theme: { presetCode: "NEUTRAL_LIVING", name: "Neutral Living Premium", confidence: "MEDIUM" },
    dominantColors: [{ hex: "#F4EFE6", name: "Kem", proportion: 0.45 }],
    accentColors: [{ hex: "#3F3A36", name: "Nâu đậm", proportion: 0.08 }],
    designStyle: ["Tối giản"],
    commercialMood: ["Ấm áp"],
    motifGroups: ["Trơn / tối giản"],
    productShape: null,
    concept: { packTheme: "NEUTRAL", customConcept: null },
    uncertainFields: [],
    notes: null,
  };
  return [
    "Bạn là Art Director thương mại cho HOMIES (thảm và đồ dệt gia dụng).",
    `Phân tích ${files.length} ảnh tôi đính kèm và mô tả THEME DNA: phần trình bày xung quanh sản phẩm (chủ đề, màu, phong cách, không khí, nhóm họa tiết, concept).`,
    "",
    "Ảnh đính kèm (đúng thứ tự):",
    ...(files.length ? files : ["(chưa chọn ảnh)"]),
    "",
    "Thông tin dự án đã có (KHÔNG hỏi lại, KHÔNG thay đổi):",
    ...known,
    "",
    "Quy tắc bắt buộc:",
    "- KHÔNG suy đoán thông số kỹ thuật (kích thước, độ dày, trọng lượng, chống trượt, thấm hút…) và không ghi bất kỳ số đo nào.",
    "- KHÔNG mô tả lại hay vẽ lại artwork; chỉ nhận xét phần trình bày thương mại.",
    "- Màu dạng HEX #RRGGBB; proportion là tỉ lệ ước lượng 0–1 hoặc null.",
    `- theme.presetCode ∈ ${THEME_PRESET_CODES.join(" | ")}; confidence ∈ LOW | MEDIUM | HIGH.`,
    `- concept.packTheme ∈ ${PACK_THEMES.join(" | ")}; nếu CUSTOM thì customConcept là tên concept (vd. "Kids Premium", "Family Premium", "Japandi Premium").`,
    `- productShape ∈ ${PRODUCT_SHAPES.join(" | ")} hoặc null nếu không chắc (dự án đã xác nhận thì để null).`,
    `- uncertainFields: liệt kê trường bạn không chắc, chọn trong ${UNCERTAIN_FIELDS.join(", ")}.`,
    "- Tối đa 5 màu chủ đạo, 5 màu bổ trợ, 6 phong cách, 6 không khí, 8 nhóm họa tiết. Không thêm trường nào khác.",
    "",
    "Chỉ trả về MỘT đối tượng JSON đúng cấu trúc sau (không giải thích):",
    JSON.stringify(example, null, 2),
  ].join("\n");
}
