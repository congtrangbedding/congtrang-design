/**
 * Phase 06 — Smart Template V1.3 FINAL (ST-A). Client-safe vocabulary for commercial image production.
 * Master Artwork is optional: a commercial project works with zero Master Artwork records.
 */
import { z } from "zod";

export const INPUT_MODES = ["COMMERCIAL", "ARTWORK"] as const;
export type InputMode = (typeof INPUT_MODES)[number];
export const INPUT_MODE_LABEL: Record<InputMode, string> = {
  COMMERCIAL: "Ảnh thương mại / Lifestyle",
  ARTWORK: "Master Artwork",
};

export const SOURCE_TYPES = [
  "COMMERCIAL_IMAGE",
  "LIFESTYLE_IMAGE",
  "PRODUCT_PHOTO",
  "PRODUCT_MOCKUP",
  "ORIGINAL_ARTWORK",
  "MATERIAL_REFERENCE",
  "APPROVED_MATERIAL_TRANSFER",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];
export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  COMMERCIAL_IMAGE: "Ảnh thương mại",
  LIFESTYLE_IMAGE: "Ảnh Lifestyle",
  PRODUCT_PHOTO: "Ảnh sản phẩm thực tế",
  PRODUCT_MOCKUP: "Ảnh mockup",
  ORIGINAL_ARTWORK: "Master Artwork",
  MATERIAL_REFERENCE: "Ảnh tham chiếu chất liệu",
  APPROVED_MATERIAL_TRANSFER: "Kết quả chuyển chất liệu đã duyệt",
};
/** Types a user can pick for an uploaded file (ORIGINAL_ARTWORK only via an approved Master Artwork; transfers come in ST-F). */
export const UPLOAD_SOURCE_TYPES = ["COMMERCIAL_IMAGE", "LIFESTYLE_IMAGE", "PRODUCT_PHOTO", "PRODUCT_MOCKUP", "MATERIAL_REFERENCE"] as const satisfies readonly SourceType[];

export const MATERIAL_CODES = ["BALI", "CUU", "SILICON"] as const;
export type MaterialCode = (typeof MATERIAL_CODES)[number];
export const MATERIAL_LABEL: Record<MaterialCode, string> = { BALI: "Nỉ (Bali)", CUU: "Lông / Cừu", SILICON: "Cao su (Silicon)" };

export const MATERIAL_IMAGE_CATEGORIES = ["SURFACE", "EDGE", "BACKING", "CURLED_CORNER", "ANGLED_VIEW", "CLEANING", "PRODUCT_MOCKUP", "LIFESTYLE", "OTHER"] as const;
export type MaterialImageCategory = (typeof MATERIAL_IMAGE_CATEGORIES)[number];
export const MATERIAL_IMAGE_CATEGORY_LABEL: Record<MaterialImageCategory, string> = {
  SURFACE: "Bề mặt",
  EDGE: "Đường viền / mép",
  BACKING: "Mặt sau",
  CURLED_CORNER: "Góc cuộn",
  ANGLED_VIEW: "Góc nghiêng",
  CLEANING: "Vệ sinh",
  PRODUCT_MOCKUP: "Mockup sản phẩm",
  LIFESTYLE: "Lifestyle",
  OTHER: "Khác",
};

export const CLAIM_KINDS = ["HEADLINE", "SELLING_POINT", "TECHNICAL_CLAIM"] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];
export const CLAIM_KIND_LABEL: Record<ClaimKind, string> = {
  HEADLINE: "Tiêu đề",
  SELLING_POINT: "Nội dung bán hàng",
  TECHNICAL_CLAIM: "Thông số / cam kết kỹ thuật",
};

export const PRODUCT_SHAPES = ["RECTANGLE", "SQUARE", "ROUND", "OVAL", "CUSTOM"] as const;
export type ProductShape = (typeof PRODUCT_SHAPES)[number];
export const PRODUCT_SHAPE_LABEL: Record<ProductShape, string> = {
  RECTANGLE: "Chữ nhật",
  SQUARE: "Vuông",
  ROUND: "Tròn",
  OVAL: "Oval",
  CUSTOM: "Hình đặc biệt",
};

export const PROJECT_STATUSES = ["DRAFT", "IN_PRODUCTION", "COMPLETED", "ARCHIVED"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  DRAFT: "Nháp",
  IN_PRODUCTION: "Đang sản xuất",
  COMPLETED: "Hoàn tất",
  ARCHIVED: "Lưu trữ",
};

/** Theme presets (U02). ST-A stores the chosen name only; Theme DNA arrives in ST-B. */
export const THEME_PRESETS = [
  "Giáng Sinh",
  "Tết Nguyên Đán",
  "Gia đình",
  "Trẻ em",
  "Hoạt hình",
  "Hoa lá",
  "Thiên nhiên",
  "Hiện đại",
  "Tối giản",
  "Sang trọng",
  "Hình học",
  "Trang trí nhà cửa",
] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Tối đa ${max} ký tự.`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const optionalCm = z
  .union([z.number(), z.string()])
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (v === undefined || v === null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    if (!Number.isFinite(n) || n <= 0 || n > 100000) {
      ctx.addIssue({ code: "custom", message: "Kích thước phải là số dương (cm)." });
      return z.NEVER;
    }
    return Math.round(n * 10) / 10;
  });

export const projectInputSchema = z.object({
  collectionName: z.string().trim().min(1, "Nhập tên bộ sưu tập.").max(160, "Tối đa 160 ký tự."),
  inputMode: z.enum(INPUT_MODES).default("COMMERCIAL"),
  theme: optionalText(120),
  materialCodes: z.array(z.enum(MATERIAL_CODES)).default([]).transform((a) => Array.from(new Set(a))),
  productShape: z.enum(PRODUCT_SHAPES).nullable().optional().transform((v) => v ?? null),
  widthCm: optionalCm,
  heightCm: optionalCm,
  sizeNote: optionalText(300),
  status: z.enum(PROJECT_STATUSES).default("DRAFT"),
});
export type ProjectInput = z.input<typeof projectInputSchema>;

export const designInputSchema = z.object({
  sampleName: z.string().trim().min(1, "Nhập tên mẫu.").max(120, "Tối đa 120 ký tự."),
  sampleCode: z
    .string()
    .trim()
    .max(40, "Tối đa 40 ký tự.")
    .regex(/^$|^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Mã mẫu chỉ gồm chữ, số, dấu chấm, gạch ngang, gạch dưới.")
    .optional()
    .transform((v) => (v ? v : null)),
});
export type DesignInput = z.input<typeof designInputSchema>;

/** Verified material sizes (only what the user enters; nothing is inferred). */
export const materialSizeSchema = z.object({
  label: z.string().trim().min(1).max(60),
  widthCm: z.number().positive().nullable(),
  heightCm: z.number().positive().nullable(),
  shape: z.enum(PRODUCT_SHAPES).nullable(),
});
export type MaterialSize = z.infer<typeof materialSizeSchema>;

export const materialProfileInputSchema = z.object({
  displayName: z.string().trim().min(1, "Nhập tên chất liệu.").max(80),
  description: optionalText(2000),
  surfaceDescription: optionalText(2000),
  edgeDescription: optionalText(2000),
  backingDescription: optionalText(2000),
  careInstructions: optionalText(2000),
  availableSizes: z.array(materialSizeSchema).max(40).default([]),
  supportedShapes: z.array(z.enum(PRODUCT_SHAPES)).default([]).transform((a) => Array.from(new Set(a))),
});
export type MaterialProfileInput = z.input<typeof materialProfileInputSchema>;

/**
 * Parses "60x90, 80 x 120 cm, Ø100" into verified size rows (user-entered text only). Unparseable parts are returned
 * as errors instead of being guessed.
 */
export function parseSizeList(text: string): { sizes: MaterialSize[]; errors: string[] } {
  const sizes: MaterialSize[] = [];
  const errors: string[] = [];
  for (const raw of text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean)) {
    const t = raw.replace(/cm/gi, "").replace(/,/g, ".").trim();
    const rect = t.match(/^(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/i);
    const round = t.match(/^(?:Ø|ø|d|D|phi)\s*(\d+(?:\.\d+)?)$/);
    if (rect) {
      const w = Number(rect[1]);
      const h = Number(rect[2]);
      if (w > 0 && h > 0) {
        sizes.push({ label: `${w} × ${h} cm`, widthCm: w, heightCm: h, shape: w === h ? "SQUARE" : "RECTANGLE" });
        continue;
      }
    } else if (round) {
      const d = Number(round[1]);
      if (d > 0) {
        sizes.push({ label: `Ø${d} cm`, widthCm: d, heightCm: d, shape: "ROUND" });
        continue;
      }
    }
    errors.push(raw);
  }
  return { sizes, errors };
}
