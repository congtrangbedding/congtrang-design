import type { ImageSettings } from "./image-settings";
import type { ImageProviderId, ImageUsage } from "./providers/types";

/**
 * Conservative per-image reservation (VND) configured by the founder. null = unknown → paid execution refused.
 * Mock is free. Manual imports never call an API (0 VND API cost; external subscriptions/labour not counted).
 */
export function maxCostPerImageVnd(provider: ImageProviderId, settings: ImageSettings): number | null {
  if (provider === "MOCK") return 0;
  return provider === "OPENAI" ? settings.openai.maxVndPerImage : settings.gemini.maxVndPerImage;
}

const per1M = (tokens: number | null, vnd: number | null) => (tokens === null || vnd === null ? null : (tokens * vnd) / 1_000_000);

/** Actual cost from reported usage × configured token prices. null when usage or any needed price is missing. */
export function actualCostVnd(provider: ImageProviderId, usage: ImageUsage | null, settings: ImageSettings): number | null {
  if (provider === "MOCK") return 0;
  if (!usage) return null;
  if (provider === "OPENAI") {
    const s = settings.openai;
    const textIn = usage.inputTextTokens ?? (usage.inputImageTokens === null ? usage.inputTokens : null);
    const parts = [per1M(textIn, s.textInputVndPer1M), per1M(usage.inputImageTokens ?? 0, s.imageInputVndPer1M), per1M(usage.outputImageTokens ?? usage.outputTokens, s.imageOutputVndPer1M)];
    if (parts.some((p) => p === null)) return null;
    return Math.ceil(parts.reduce<number>((a, b) => a + (b ?? 0), 0));
  }
  const s = settings.gemini;
  const parts = [per1M(usage.inputTokens, s.inputVndPer1M), per1M(usage.outputTokens, s.outputVndPer1M)];
  if (parts.some((p) => p === null)) return null;
  return Math.ceil(parts.reduce<number>((a, b) => a + (b ?? 0), 0));
}
