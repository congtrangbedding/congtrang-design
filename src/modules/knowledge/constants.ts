// Shared domain constants (safe to import from client components).

export const PRODUCT_LINE_CODES = ["FAMILY", "KIDS", "LIVING_SET", "SEASONAL", "GIFT", "SIGNATURE"] as const;
export type ProductLineCode = (typeof PRODUCT_LINE_CODES)[number];

/** Seed data for the six primary HOMIES product lines. Vietnamese names are editable later. */
export const PRODUCT_LINE_SEED: ReadonlyArray<{ code: ProductLineCode; nameVi: string; description: string }> = [
  { code: "FAMILY", nameVi: "Gia đình", description: "Thảm và sản phẩm cho không gian gia đình." },
  { code: "KIDS", nameVi: "Trẻ em", description: "Thiết kế dành cho trẻ em và phòng trẻ." },
  { code: "LIVING_SET", nameVi: "Bộ Living Set", description: "Bộ sản phẩm đồng bộ cho không gian sống." },
  { code: "SEASONAL", nameVi: "Theo mùa", description: "Bộ sưu tập theo mùa vụ, lễ Tết." },
  { code: "GIFT", nameVi: "Quà tặng", description: "Sản phẩm định hướng quà tặng." },
  { code: "SIGNATURE", nameVi: "Signature", description: "Thiết kế đặc trưng, nhận diện HOMIES." },
];

export const CLASSIFICATIONS = [
  "GOLDEN_REFERENCE",
  "POSITIVE_REFERENCE",
  "NEGATIVE_REFERENCE",
  "GENERAL_REFERENCE",
] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export const CLASSIFICATION_LABEL: Record<Classification, string> = {
  GOLDEN_REFERENCE: "Golden Reference",
  POSITIVE_REFERENCE: "Mẫu tích cực",
  NEGATIVE_REFERENCE: "Mẫu tiêu cực",
  GENERAL_REFERENCE: "Tham chiếu chung",
};

export const CONFIDENCE_LEVELS = ["LOW", "MEDIUM", "HIGH", "VERY_HIGH"] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

export const CONFIDENCE_LABEL: Record<ConfidenceLevel, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  VERY_HIGH: "Rất cao",
};

export const RULE_STATUSES = ["PROPOSED", "CONFIRMED", "ARCHIVED"] as const;
export type RuleStatusCode = (typeof RULE_STATUSES)[number];

export const RULE_STATUS_LABEL: Record<RuleStatusCode, string> = {
  PROPOSED: "Đề xuất",
  CONFIRMED: "Đã xác nhận",
  ARCHIVED: "Đã lưu trữ",
};

export const VALIDATION_LABEL = { PENDING: "Chờ xác minh", PASSED: "Đạt", FAILED: "Không đạt" } as const;

export const IMAGE_STATUS_LABEL = { AWAITING_UPLOAD: "Chờ tải ảnh gốc", UPLOADED: "Đã có ảnh gốc" } as const;
