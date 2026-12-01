import type { AiSettings } from "../ai-settings";
import { PROVIDER_LABEL, type AiProviderCode } from "../constants";
import { GeminiCreativeProvider } from "./gemini";
import { MockCreativeProvider } from "./mock";
import { OpenAICreativeProvider } from "./openai";
import type { CreativeProvider } from "./types";

/**
 * Builds providers from server-side env keys + founder settings. API keys are read only here,
 * on the server; they are never returned to the browser (only booleans/status text are).
 */
export function createProvider(id: "MOCK" | "OPENAI" | "GEMINI", settings: AiSettings, env: NodeJS.ProcessEnv = process.env): CreativeProvider {
  switch (id) {
    case "MOCK":
      return new MockCreativeProvider();
    case "OPENAI":
      return new OpenAICreativeProvider(env.OPENAI_API_KEY?.trim() || undefined, settings.openai.model || null, undefined, { reasoningEffort: settings.openai.reasoningEffort });
    case "GEMINI":
      return new GeminiCreativeProvider(env.GEMINI_API_KEY?.trim() || undefined, settings.gemini.model || null);
  }
}

export type ProviderStatus = {
  id: AiProviderCode;
  label: string;
  ready: boolean;
  isPaid: boolean;
  model: string | null;
  supportsImages: boolean;
  priced: boolean;
  note: string;
};

/** Safe-to-display provider status (no keys, no secrets). */
export function providerStatuses(settings: AiSettings, env: NodeJS.ProcessEnv = process.env): ProviderStatus[] {
  const paid = (["OPENAI", "GEMINI"] as const).map((id) => {
    const p = createProvider(id, settings, env);
    const cfg = id === "OPENAI" ? settings.openai : settings.gemini;
    const priced = cfg.inputVndPer1M !== null && cfg.outputVndPer1M !== null;
    const ready = p.notConfiguredReason === null && priced;
    return {
      id,
      label: PROVIDER_LABEL[id],
      ready,
      isPaid: true,
      model: p.model,
      supportsImages: p.supportsImages,
      priced,
      note: p.notConfiguredReason ?? (priced ? "Sẵn sàng (có tính phí)" : "Chưa nhập giá (VND / 1 triệu token) trong Cài đặt."),
    };
  });
  return [
    { id: "MOCK", label: PROVIDER_LABEL.MOCK, ready: true, isPaid: false, model: "mock-creative-v1", supportsImages: false, priced: true, note: "Dữ liệu thử nghiệm, không phải AI thật" },
    { id: "MANUAL", label: PROVIDER_LABEL.MANUAL, ready: true, isPaid: false, model: null, supportsImages: true, priced: true, note: "Xuất prompt, dán kết quả JSON từ ChatGPT / Gemini" },
    ...paid,
  ];
}
