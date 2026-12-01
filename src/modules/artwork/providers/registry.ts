import type { ImageSettings } from "../image-settings";
import { GeminiImageProvider } from "./gemini";
import { MockImageProvider } from "./mock";
import { OpenAIImageProvider } from "./openai";
import type { ImageProvider, ImageProviderId } from "./types";

export type ImageProviderFactory = (id: ImageProviderId, settings: ImageSettings) => ImageProvider;

/** API keys are read only here, on the server. Nothing returned to the browser contains them. */
export function createImageProvider(id: ImageProviderId, settings: ImageSettings, env: NodeJS.ProcessEnv = process.env): ImageProvider {
  switch (id) {
    case "MOCK":
      return new MockImageProvider();
    case "OPENAI":
      return new OpenAIImageProvider(env.OPENAI_API_KEY?.trim() || undefined, settings.openai.model || null);
    case "GEMINI":
      return new GeminiImageProvider(env.GEMINI_API_KEY?.trim() || undefined, settings.gemini.model || null);
  }
}

export type ImageProviderStatus = {
  id: ImageProviderId | "MANUAL";
  label: string;
  isPaid: boolean;
  keyConfigured: boolean;
  model: string | null;
  modelStatus: string | null;
  modelNote: string | null;
  priced: boolean;
  ready: boolean;
  note: string;
  edit: boolean;
  maxReferenceImages: number;
  qualities: string[];
  sizing: string;
};

export const IMAGE_PROVIDER_LABEL: Record<ImageProviderId | "MANUAL", string> = {
  MANUAL: "Thủ công (ChatGPT / Gemini)",
  MOCK: "Mock (thử nghiệm)",
  OPENAI: "OpenAI Image",
  GEMINI: "Gemini Image",
};

/** Safe-to-display status (no keys). */
export function imageProviderStatuses(settings: ImageSettings, env: NodeJS.ProcessEnv = process.env, includeMock = true): ImageProviderStatus[] {
  const out: ImageProviderStatus[] = [
    {
      id: "MANUAL", label: IMAGE_PROVIDER_LABEL.MANUAL, isPaid: false, keyConfigured: true, model: null, modelStatus: null, modelNote: null,
      priced: true, ready: true, note: "Luôn bật: xuất prompt, tạo ngoài, tải ảnh lên. Chi phí API ghi 0 VND.", edit: true, maxReferenceImages: 0, qualities: [], sizing: "Ảnh tải lên",
    },
  ];
  if (includeMock) {
    const m = createImageProvider("MOCK", settings, env);
    out.push({
      id: "MOCK", label: IMAGE_PROVIDER_LABEL.MOCK, isPaid: false, keyConfigured: true, model: m.model, modelStatus: "CURRENT", modelNote: m.capabilities?.note ?? null,
      priced: true, ready: true, note: "Ảnh thử nghiệm, không phải AI thật.", edit: true, maxReferenceImages: 16, qualities: m.capabilities?.qualities ?? [], sizing: "Tùy ý (thử nghiệm)",
    });
  }
  for (const id of ["OPENAI", "GEMINI"] as const) {
    const p = createImageProvider(id, settings, env);
    const keyConfigured = Boolean((id === "OPENAI" ? env.OPENAI_API_KEY : env.GEMINI_API_KEY)?.trim());
    const priced = (id === "OPENAI" ? settings.openai.maxVndPerImage : settings.gemini.maxVndPerImage) !== null;
    const c = p.capabilities;
    out.push({
      id,
      label: IMAGE_PROVIDER_LABEL[id],
      isPaid: true,
      keyConfigured,
      model: p.model,
      modelStatus: c?.status ?? null,
      modelNote: c?.note ?? null,
      priced,
      ready: p.notConfiguredReason === null && priced,
      note: p.notConfiguredReason ?? (priced ? "Sẵn sàng (có tính phí)" : "Chưa nhập chi phí tối đa mỗi ảnh (VND): không thể chạy có phí."),
      edit: c?.edit ?? false,
      maxReferenceImages: c?.maxReferenceImages ?? 0,
      qualities: c?.qualities ?? [],
      sizing: !c ? "—" : c.sizing.kind === "custom" ? `Tùy ý, bội số ${c.sizing.multipleOf}px, cạnh ≤ ${c.sizing.maxEdge}px` : c.sizing.kind === "fixed" ? c.sizing.sizes.join(", ") : c.sizing.ratios.join(", "),
    });
  }
  return out;
}
