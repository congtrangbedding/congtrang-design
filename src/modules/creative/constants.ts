// Phase 02 domain constants (safe for client components).

export const PRODUCT_TYPES = ["SINGLE_MAT", "COMBO_2", "COMBO_3", "CUSTOM_COLLECTION"] as const;
export type ProductTypeCode = (typeof PRODUCT_TYPES)[number];

export const PRODUCT_TYPE_LABEL: Record<ProductTypeCode, string> = {
  SINGLE_MAT: "Thảm đơn",
  COMBO_2: "Combo 2 thảm",
  COMBO_3: "Combo 3 thảm",
  CUSTOM_COLLECTION: "Bộ sưu tập tùy chỉnh",
};

/** Fixed artwork counts; CUSTOM_COLLECTION is founder-defined (2–12). */
export const PRODUCT_TYPE_COUNT: Record<ProductTypeCode, number | null> = {
  SINGLE_MAT: 1,
  COMBO_2: 2,
  COMBO_3: 3,
  CUSTOM_COLLECTION: null,
};

export const SHAPES = ["RECTANGLE", "SQUARE", "ROUND", "OVAL", "CUSTOM"] as const;
export type ShapeCode = (typeof SHAPES)[number];
export const SHAPE_LABEL: Record<ShapeCode, string> = {
  RECTANGLE: "Chữ nhật",
  SQUARE: "Vuông",
  ROUND: "Tròn",
  OVAL: "Oval",
  CUSTOM: "Tùy chỉnh",
};

/** HOMIES defaults: landscape 3:2, 60 × 40 cm, flat artwork, no mockup. */
export const ARTWORK_DEFAULTS = { shape: "RECTANGLE" as ShapeCode, widthCm: 60, heightCm: 40, aspectRatio: "3:2" };

export const AI_PROVIDERS = ["MOCK", "MANUAL", "OPENAI", "GEMINI"] as const;
export type AiProviderCode = (typeof AI_PROVIDERS)[number];
export const PROVIDER_LABEL: Record<AiProviderCode, string> = {
  MOCK: "Mock (dữ liệu thử nghiệm)",
  MANUAL: "Thủ công (ChatGPT / Gemini bên ngoài)",
  OPENAI: "OpenAI",
  GEMINI: "Google Gemini",
};

export const PROMPT_TARGETS = ["OPENAI_IMAGE", "GEMINI_IMAGE", "MANUAL_CHATGPT", "MANUAL_GEMINI"] as const;
export type PromptTargetCode = (typeof PROMPT_TARGETS)[number];
export const PROMPT_TARGET_LABEL: Record<PromptTargetCode, string> = {
  OPENAI_IMAGE: "OpenAI Image (API)",
  GEMINI_IMAGE: "Gemini Image (API)",
  MANUAL_CHATGPT: "ChatGPT (thủ công)",
  MANUAL_GEMINI: "Gemini (thủ công)",
};

export const PROJECT_STATUS_LABEL = {
  DRAFT: "Nháp",
  CONCEPTS_READY: "Đã có ý tưởng",
  CONCEPT_SELECTED: "Đã chọn ý tưởng",
  BRIEF_DRAFT: "Brief nháp",
  BRIEF_APPROVED: "Brief đã duyệt",
  PROMPTS_READY: "Đã có prompt",
} as const;

export const WORKFLOW_STEPS = [
  { step: 1, label: "Yêu cầu thiết kế" },
  { step: 2, label: "Kinh nghiệm và ảnh tham chiếu" },
  { step: 3, label: "So sánh ý tưởng" },
  { step: 4, label: "Master Design Brief" },
  { step: 5, label: "Prompt tạo Artwork" },
] as const;

/** Non-negotiable HOMIES artwork rules carried into every brief and prompt. */
export const BRAND_RULES = [
  'Small "HOMIES" text at the bottom-right corner (the only brand mark).',
  "Flat 2D artwork, full-bleed, viewed straight-on.",
  "No mockup, no room scene, no product photo, no perspective, no frame.",
  "No watermark, no extra logos, no added slogans or decorative symbols beyond the brief.",
  "Vietnamese text must be reproduced exactly, with every diacritic correct.",
] as const;
