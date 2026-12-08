/** Material detail tabs (shared by the server page and the client tab bar; not a client module). */
export const MATERIAL_TABS = [
  { id: "noi-dung", label: "Nội dung" },
  { id: "anh-thuc-te", label: "Ảnh thực tế" },
  { id: "bo-anh", label: "Bộ ảnh thương mại" },
  { id: "ho-so", label: "Hồ sơ" },
] as const;
export type MaterialTabId = (typeof MATERIAL_TABS)[number]["id"];
export const isMaterialTab = (v: string | undefined): v is MaterialTabId => MATERIAL_TABS.some((t) => t.id === v);
