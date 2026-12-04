/**
 * Phase 06 — ST-A.2: HOMIES MATERIAL LIBRARY V2.0 vocabulary (pure, client-safe).
 * 8 content groups per material, the 9 + 6 Master Template slots each group feeds, and the four statuses that must
 * never be merged: content approved · image approved · specification verified · ready for production.
 */
import type { MaterialImageCategory } from "./constants";

export const SECTION_DEFS = [
  { code: "F01", section: "SURFACE", name: "Chất liệu bề mặt", imageCategory: "SURFACE", templates: ["M03", "M09", "D02"] },
  { code: "F02", section: "ABSORPTION", name: "Khả năng thấm hút", imageCategory: "OTHER", templates: ["D02"] },
  { code: "F03", section: "BACKING_GRIP", name: "Mặt đế & độ bám sàn", imageCategory: "BACKING", templates: ["M05", "D03"] },
  { code: "F04", section: "EDGE", name: "Đường viền & mép thảm", imageCategory: "EDGE", templates: ["M04", "D03"] },
  { code: "F05", section: "THICKNESS_CONSTRUCTION", name: "Độ dày & kết cấu", imageCategory: "ANGLED_VIEW", templates: ["D02", "D03"] },
  { code: "F06", section: "DIMENSIONS", name: "Kích thước sản phẩm", imageCategory: "PRODUCT_MOCKUP", templates: ["M07", "D04"] },
  { code: "F07", section: "FEATURES_USAGE", name: "Tính năng & công dụng", imageCategory: "LIFESTYLE", templates: ["D05"] },
  { code: "F08", section: "CLEANING_CARE", name: "Vệ sinh & bảo quản", imageCategory: "CLEANING", templates: ["M06", "D06"] },
] as const satisfies readonly { code: string; section: string; name: string; imageCategory: MaterialImageCategory; templates: readonly string[] }[];
export type SectionCode = (typeof SECTION_DEFS)[number]["code"];
export type SectionKey = (typeof SECTION_DEFS)[number]["section"];
export const SECTION_CODES = SECTION_DEFS.map((d) => d.code) as SectionCode[];
export const sectionDef = (code: string) => SECTION_DEFS.find((d) => d.code === code);

/** The 9 + 6 Master Templates (ST-C) and which material groups they draw content from (empty = project content). */
export const MASTER_TEMPLATES = ["M01", "M02", "M03", "M04", "M05", "M06", "M07", "M08", "M09", "D01", "D02", "D03", "D04", "D05", "D06"] as const;
export const TEMPLATES_WITHOUT_MATERIAL_CONTENT = ["M01", "M02", "M08", "D01"] as const;
export function sectionsForTemplate(template: string): SectionCode[] {
  return SECTION_DEFS.filter((d) => (d.templates as readonly string[]).includes(template)).map((d) => d.code);
}

export const CONTENT_FIELDS = ["name", "legacyDisplayCode", "headline", "emphasis", "shortDescription", "detailedDescription", "requiredImage", "patternSync", "verificationRequired"] as const;
export type ContentField = (typeof CONTENT_FIELDS)[number];
export const CONTENT_FIELD_LABEL: Record<ContentField, string> = {
  name: "Tên nhóm",
  legacyDisplayCode: "Mã hiển thị cũ",
  headline: "Tiêu đề chính",
  emphasis: "Tiêu đề nhấn mạnh",
  shortDescription: "Mô tả ngắn",
  detailedDescription: "Mô tả chi tiết",
  requiredImage: "Yêu cầu hình ảnh",
  patternSync: "Pattern Sync",
  verificationRequired: "Cần xác minh",
};
export const PATTERN_SYNC_LABEL: Record<string, string> = { ALLOWED: "Cho phép", CONDITIONAL: "Có điều kiện", DISABLED: "Không dùng" };

export const VERIFICATION_LABEL: Record<string, string> = {
  surfaceComposition: "Thành phần bề mặt",
  surfaceAppearance: "Hình thức bề mặt",
  waterAbsorption: "Khả năng thấm hút",
  backingConstruction: "Kết cấu mặt đế",
  slipResistance: "Độ bám / chống trượt",
  edgeConstruction: "Kết cấu viền",
  edgeDurability: "Độ bền viền",
  construction: "Kết cấu",
  thicknessMm: "Độ dày (mm)",
  availableSizes: "Kích thước có sẵn",
  intendedUses: "Vị trí sử dụng",
  careInstructions: "Cách vệ sinh",
};

/** Technical values (kind SPEC) and verified functions (kind FEATURE) of the V2.0 file. */
export const SPEC_KEYS = { SPEC: ["thicknessMm", "weight40x60g", "dryingTime", "waterAbsorption", "availableSizes"], FEATURE: ["rubberDotsBacking", "slipResistance", "waterAbsorption", "quickDry", "handWash", "machineWash", "vacuum", "robotVacuum", "dirtResistance"] } as const;
export const SPEC_LABEL: Record<string, string> = {
  thicknessMm: "Độ dày (mm)",
  weight40x60g: "Trọng lượng size 40×60 (g)",
  dryingTime: "Thời gian khô",
  waterAbsorption: "Khả năng thấm hút",
  availableSizes: "Kích thước có sẵn",
  rubberDotsBacking: "Đế hạt cao su",
  slipResistance: "Chống trượt",
  quickDry: "Nhanh khô",
  handWash: "Giặt tay",
  machineWash: "Giặt máy",
  vacuum: "Hút bụi",
  robotVacuum: "Robot hút bụi",
  dirtResistance: "Chống bám bẩn",
};

export type SectionStatusInput = {
  headline: string | null;
  shortDescription: string | null;
  contentApproval: string;
  technicalVerification: string;
};
export type ImageStatusInput = { approvalStatus: string; archivedAt: string | null } | null;
export type SectionStatus = {
  content: "EMPTY" | "DRAFT" | "APPROVED";
  image: "MISSING" | "PENDING" | "APPROVED" | "REJECTED";
  technical: "PENDING" | "VERIFIED" | "REJECTED";
  ready: boolean;
  blockers: string[];
};

/**
 * The four statuses, kept separate. Ready for production = wording approved AND image approved AND technical
 * verification passed. Exports (ST-E) must use `ready`: a group with unverified technical claims is never exported.
 */
export function sectionStatus(s: SectionStatusInput, image: ImageStatusInput): SectionStatus {
  const content = !s.headline || !s.shortDescription ? "EMPTY" : s.contentApproval === "APPROVED" ? "APPROVED" : "DRAFT";
  const img = !image || image.archivedAt ? "MISSING" : image.approvalStatus === "APPROVED" ? "APPROVED" : image.approvalStatus === "REJECTED" ? "REJECTED" : "PENDING";
  const technical = s.technicalVerification === "VERIFIED" ? "VERIFIED" : s.technicalVerification === "REJECTED" ? "REJECTED" : "PENDING";
  const blockers: string[] = [];
  if (content === "EMPTY") blockers.push("Chưa có nội dung");
  else if (content === "DRAFT") blockers.push("Câu chữ chưa duyệt");
  if (img === "MISSING") blockers.push("Chưa có ảnh");
  else if (img !== "APPROVED") blockers.push("Ảnh chưa duyệt");
  if (technical === "PENDING") blockers.push("Thông số chưa xác minh");
  if (technical === "REJECTED") blockers.push("Thông số không đạt");
  return { content, image: img, technical, ready: blockers.length === 0, blockers };
}
