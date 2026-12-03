/** Reference detail tabs (Phase 05.2 hotfix). Plain module: usable by server pages and client components. */
export const REFERENCE_TABS = [
  { id: "tong-quan", label: "Tổng quan" },
  { id: "chuan-hoa", label: "Chuẩn hóa ảnh" },
  { id: "dna", label: "DNA & Smart Score" },
  { id: "danh-gia", label: "Đánh giá" },
  { id: "lich-su", label: "Lịch sử" },
] as const;
export type ReferenceTabId = (typeof REFERENCE_TABS)[number]["id"];
export const isReferenceTab = (v: unknown): v is ReferenceTabId => REFERENCE_TABS.some((t) => t.id === v);
