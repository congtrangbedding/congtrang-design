/**
 * Cost estimation from configured prices (VND per 1M tokens). Labelled as an ESTIMATE before
 * execution; after execution the cost is recomputed from the provider-reported token usage.
 * Token counts before execution are approximations (≈ 3 characters per token for mixed
 * Vietnamese/English text, plus a fixed allowance per image).
 */
export const IMAGE_TOKEN_ALLOWANCE = 1500;

export type Pricing = { inputVndPer1M: number | null; outputVndPer1M: number | null };

export function approxTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

export function estimateCostVnd(
  pricing: Pricing,
  input: { promptChars: number; images: number; maxOutputTokens: number },
): { inputTokens: number; outputTokens: number; costVnd: number } | null {
  if (pricing.inputVndPer1M === null || pricing.outputVndPer1M === null) return null;
  const inputTokens = Math.ceil(input.promptChars / 3) + input.images * IMAGE_TOKEN_ALLOWANCE;
  const outputTokens = input.maxOutputTokens;
  const costVnd = Math.ceil((inputTokens * pricing.inputVndPer1M + outputTokens * pricing.outputVndPer1M) / 1_000_000);
  return { inputTokens, outputTokens, costVnd: Math.max(1, costVnd) };
}

export function costFromUsage(pricing: Pricing, inputTokens: number, outputTokens: number): number | null {
  if (pricing.inputVndPer1M === null || pricing.outputVndPer1M === null) return null;
  return Math.ceil((inputTokens * pricing.inputVndPer1M + outputTokens * pricing.outputVndPer1M) / 1_000_000);
}
