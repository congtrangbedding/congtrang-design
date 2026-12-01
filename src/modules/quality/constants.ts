export const QC_STATUSES = ["PASS", "FAIL", "WARNING", "NOT_CHECKED", "REQUIRES_HUMAN_REVIEW"] as const;
export type QcStatus = (typeof QC_STATUSES)[number];

export const QC_STATUS_LABEL: Record<QcStatus, string> = {
  PASS: "Đạt",
  FAIL: "Không đạt",
  WARNING: "Cảnh báo",
  NOT_CHECKED: "Chưa kiểm tra",
  REQUIRES_HUMAN_REVIEW: "Cần người kiểm tra",
};

/** Severity order: the overall status of a report is its worst item. NOT_CHECKED is never treated as PASS. */
export const QC_SEVERITY: Record<QcStatus, number> = { PASS: 0, WARNING: 1, NOT_CHECKED: 2, REQUIRES_HUMAN_REVIEW: 3, FAIL: 4 };

export const HUMAN_CHECK_KEYS = ["EXACT_TEXT", "SIGNATURE", "VISUAL_DEFECTS"] as const;
export type HumanCheckKey = (typeof HUMAN_CHECK_KEYS)[number];
export const HUMAN_CHECK_LABEL: Record<HumanCheckKey, string> = {
  EXACT_TEXT: "Chữ tiếng Việt đúng nguyên văn, đủ dấu (kiểm tra bằng mắt)",
  SIGNATURE: "Chữ ký HOMIES đúng chính tả, đúng vị trí, kích thước phù hợp",
  VISUAL_DEFECTS: "Không lỗi hình ảnh, không chữ ký lặp, không slogan / watermark lạ, chữ ký không che nội dung chính",
};

export const FOUNDER_DECISIONS = ["APPROVE", "NEEDS_REFINEMENT", "REJECT", "UNDECIDED"] as const;
export type FounderDecision = (typeof FOUNDER_DECISIONS)[number];
export const FOUNDER_DECISION_LABEL: Record<FounderDecision, string> = {
  APPROVE: "Đề xuất phê duyệt",
  NEEDS_REFINEMENT: "Cần chỉnh sửa",
  REJECT: "Loại",
  UNDECIDED: "Chưa quyết định",
};

/** Founder positive-signal options (custom signals are also allowed). */
export const POSITIVE_SIGNALS = [
  "Eye-catching colors",
  "Beautiful composition",
  "Vietnamese market fit",
  "Artistic typography",
  "Adorable character",
  "Strong commercial message",
  "Seasonal suitability",
  "Design differentiation",
  "Expert intuition",
] as const;
export const POSITIVE_SIGNAL_LABEL: Record<string, string> = {
  "Eye-catching colors": "Màu sắc bắt mắt",
  "Beautiful composition": "Bố cục đẹp",
  "Vietnamese market fit": "Hợp thị trường Việt Nam",
  "Artistic typography": "Chữ nghệ thuật",
  "Adorable character": "Nhân vật dễ thương",
  "Strong commercial message": "Thông điệp thương mại mạnh",
  "Seasonal suitability": "Hợp mùa vụ",
  "Design differentiation": "Khác biệt về thiết kế",
  "Expert intuition": "Trực giác chuyên gia",
};

export const RECOMMENDATION_METHODS = ["IMAGE_EDIT", "REGENERATE", "TEXT_LAYER_CORRECTION", "BRAND_LAYER_CORRECTION", "CROP_OR_PADDING", "MANUAL_EDIT", "NO_CHANGE"] as const;
export type RecommendationMethod = (typeof RECOMMENDATION_METHODS)[number];
export const METHOD_LABEL: Record<RecommendationMethod, string> = {
  IMAGE_EDIT: "Chỉnh sửa bằng AI",
  REGENERATE: "Tạo lại phương án mới",
  TEXT_LAYER_CORRECTION: "Sửa bằng lớp chữ chính xác",
  BRAND_LAYER_CORRECTION: "Sửa chữ ký HOMIES",
  CROP_OR_PADDING: "Cắt / thêm viền",
  MANUAL_EDIT: "Chỉnh sửa thủ công",
  NO_CHANGE: "Giữ nguyên",
};

export const SEVERITIES = ["LOW", "MEDIUM", "HIGH", "BLOCKING"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_LABEL: Record<Severity, string> = { LOW: "Thấp", MEDIUM: "Trung bình", HIGH: "Cao", BLOCKING: "Chặn phê duyệt" };
export const SEVERITY_RANK: Record<Severity, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, BLOCKING: 3 };

export const EVALUATION_MODE_LABEL: Record<string, string> = {
  STANDARD: "Tiêu chuẩn (1 AI)",
  PREMIUM: "Kiểm tra chéo (OpenAI + Gemini, độc lập)",
  ADJUDICATION: "Phân xử (đã xem 2 đánh giá trước — không độc lập)",
  MANUAL_IMPORT: "Thủ công (dán kết quả từ ChatGPT / Gemini)",
};

export const PROVIDER_KIND_LABEL: Record<string, string> = {
  MOCK: "MOCK — dữ liệu thử, không phải AI thật",
  MANUAL: "Thủ công (kết quả dán từ ChatGPT / Gemini)",
  OPENAI: "OpenAI (AI thật, có phí)",
  GEMINI: "Google Gemini (AI thật, có phí)",
};

/** Derived (not stored) review state of a version, adapted to the Phase 03 candidate model. */
export const REVIEW_STATE_LABEL: Record<string, string> = {
  GENERATED: "Mới tạo",
  UNDER_REVIEW: "Đang kiểm duyệt",
  NEEDS_REFINEMENT: "Cần chỉnh sửa",
  QC_PASSED: "Đạt kiểm tra kỹ thuật",
  AWAITING_FOUNDER_APPROVAL: "Chờ nhà sáng lập phê duyệt",
  APPROVED: "Đã phê duyệt",
  REJECTED: "Đã loại",
};

export const COLLECTION_CHECKS = [
  { key: "exactMessages", label: "Mỗi artwork có đúng thông điệp riêng (nguyên văn)" },
  { key: "characterConsistency", label: "Nhân vật nhất quán" },
  { key: "paletteConsistency", label: "Bảng màu nhất quán" },
  { key: "typographyConsistency", label: "Kiểu chữ nhất quán" },
  { key: "decorativeConsistency", label: "Họa tiết trang trí nhất quán" },
  { key: "brandConsistency", label: "Chữ ký HOMIES nhất quán" },
  { key: "individualVariation", label: "Mỗi artwork vẫn có điểm riêng" },
  { key: "collectionIdentity", label: "Bộ sưu tập có bản sắc chung rõ ràng" },
] as const;

export const NOT_ENOUGH_DATA = "Chưa đủ dữ liệu đánh giá.";
