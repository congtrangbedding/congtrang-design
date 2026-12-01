/**
 * Image model capability profiles, from the official provider documentation and SDK type definitions
 * as read on 2026-12-01 (openai 7.65.0, @google/genai 3.6.1). See docs/IMAGE_PROVIDER_SETUP.md.
 * Model IDs are configured by the founder; these profiles only describe what each known family accepts so
 * unsupported parameters are never sent. Unknown models get a conservative profile and a warning.
 */
export type ModelStatus = "CURRENT" | "DEPRECATED" | "SHUT_DOWN" | "UNKNOWN" | "NOT_IMAGE_MODEL";

export type Sizing =
  | { kind: "custom"; multipleOf: number; minRatio: number; maxRatio: number; maxEdge: number; minPixels: number; maxPixels: number }
  | { kind: "fixed"; sizes: string[] }
  | { kind: "ratios"; ratios: string[] };

export type ImageCapabilities = {
  provider: "OPENAI" | "GEMINI" | "MOCK";
  model: string;
  status: ModelStatus;
  note: string;
  edit: boolean;
  maxReferenceImages: number;
  sizing: Sizing;
  /** OpenAI: quality values; Gemini: imageSize values. */
  qualities: string[];
  outputFormats: ("png" | "webp" | "jpeg")[];
  inputFidelity: "omit" | "low-high" | "low-only";
};

const OPENAI_STANDARD = ["1024x1024", "1536x1024", "1024x1536"];
const OPENAI_CUSTOM: Sizing = { kind: "custom", multipleOf: 16, minRatio: 1 / 3, maxRatio: 3, maxEdge: 3840, minPixels: 655_360, maxPixels: 8_294_400 };
// generateContent ImageConfig.aspectRatio (SDK docs).
export const GEMINI_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"];

export function openaiCapabilities(model: string): ImageCapabilities {
  const m = model.trim();
  const base = { provider: "OPENAI" as const, model: m, edit: true, maxReferenceImages: 16, outputFormats: ["png", "webp", "jpeg"] as ("png" | "webp" | "jpeg")[] };
  if (/^gpt-image-2\.6-(sunburst|flare)/.test(m)) {
    return { ...base, status: "CURRENT", note: "Khuyến nghị cho tích hợp mới (01/12/2026).", sizing: OPENAI_CUSTOM, qualities: ["low", "medium", "high", "xhigh", "max"], inputFidelity: "omit" };
  }
  if (/^gpt-image-2\.5-(sunburst|flare)/.test(m)) {
    return { ...base, status: "CURRENT", note: "Đang hoạt động.", sizing: OPENAI_CUSTOM, qualities: ["low", "medium", "high", "xhigh", "max"], inputFidelity: "omit" };
  }
  if (/^gpt-image-2(-\d{4}-\d{2}-\d{2})?$/.test(m)) {
    return { ...base, status: "DEPRECATED", note: "Ngừng hoạt động ngày 10/02/2027. Nên chuyển sang gpt-image-2.6-sunburst/flare.", sizing: OPENAI_CUSTOM, qualities: ["low", "medium", "high"], inputFidelity: "omit" };
  }
  if (/^(gpt-image-1(\.5)?(-mini)?(-\d{4}-\d{2}-\d{2})?|chatgpt-image-latest|dall-e-[23])$/.test(m)) {
    return { ...base, status: "SHUT_DOWN", note: "Model đã ngừng hoạt động theo thông báo của OpenAI. Hãy chọn model khác.", sizing: { kind: "fixed", sizes: OPENAI_STANDARD }, qualities: ["low", "medium", "high"], inputFidelity: "omit" };
  }
  return {
    ...base,
    status: "UNKNOWN",
    note: "Model chưa có trong danh sách đã kiểm tra: chỉ dùng kích thước chuẩn và chất lượng low/medium/high.",
    sizing: { kind: "fixed", sizes: OPENAI_STANDARD },
    qualities: ["low", "medium", "high"],
    inputFidelity: "omit",
  };
}

export function geminiCapabilities(model: string): ImageCapabilities {
  const m = model.trim();
  const base = { provider: "GEMINI" as const, model: m, edit: true, outputFormats: ["png"] as ("png" | "webp" | "jpeg")[], inputFidelity: "omit" as const, sizing: { kind: "ratios", ratios: GEMINI_RATIOS } as Sizing };
  if (!/image|nano-banana/.test(m)) {
    return { ...base, status: "NOT_IMAGE_MODEL", note: "Model này không phải model tạo ảnh của Gemini.", edit: false, maxReferenceImages: 0, qualities: [] };
  }
  if (/^gemini-3-pro-image/.test(m)) return { ...base, status: "CURRENT", note: "Phù hợp ảnh chuyên nghiệp, chữ rõ.", maxReferenceImages: 14, qualities: ["1K", "2K", "4K"] };
  if (/^gemini-3\.1-flash-lite-image/.test(m)) return { ...base, status: "CURRENT", note: "Chỉ 1K; không tối ưu cho nhiều ảnh tham chiếu.", maxReferenceImages: 3, qualities: ["1K"] };
  if (/^gemini-3\.1-flash-image/.test(m)) return { ...base, status: "CURRENT", note: "Đang hoạt động.", maxReferenceImages: 14, qualities: ["1K", "2K", "4K"] };
  if (/^gemini-nano-banana-2\.1/.test(m)) return { ...base, status: "CURRENT", note: "Model mới.", maxReferenceImages: 14, qualities: ["1K", "2K", "4K"] };
  if (/^gemini-2\.5-flash-image/.test(m)) {
    return { ...base, status: "DEPRECATED", note: "Ngừng hoạt động ngày 15/03/2027. Nên dùng model Gemini 3.x.", maxReferenceImages: 3, qualities: ["1K"] };
  }
  return { ...base, status: "UNKNOWN", note: "Model chưa có trong danh sách đã kiểm tra: dùng 1K, tối đa 3 ảnh tham chiếu.", maxReferenceImages: 3, qualities: ["1K"] };
}

export const MOCK_CAPABILITIES: ImageCapabilities = {
  provider: "MOCK",
  model: "mock-image-v1",
  status: "CURRENT",
  note: "Ảnh thử nghiệm tạo trên máy, không phải AI thật.",
  edit: true,
  maxReferenceImages: 16,
  sizing: OPENAI_CUSTOM,
  qualities: ["low", "medium", "high"],
  outputFormats: ["png"],
  inputFidelity: "omit",
};

export function usableModel(c: ImageCapabilities | null): string | null {
  if (!c) return "Chưa cấu hình model.";
  if (c.status === "SHUT_DOWN" || c.status === "NOT_IMAGE_MODEL") return c.note;
  return null;
}
