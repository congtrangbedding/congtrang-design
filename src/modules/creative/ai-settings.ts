import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, toDomainError } from "@/modules/knowledge/errors";
import { DEFAULT_RETRIEVAL_LIMITS, type RetrievalLimits } from "./retrieval";

/**
 * Provider configuration stored in ApplicationSetting (founder-editable in Cài đặt).
 * Model identifiers and prices are NEVER hardcoded: empty model = provider not configured;
 * missing price = paid execution refused (cost cannot be estimated).
 * Prices are VND per 1,000,000 tokens, taken from the provider's current price list.
 */
const providerConfig = z.object({
  model: z.string().trim().max(120).default(""),
  inputVndPer1M: z.number().nonnegative().nullable().default(null),
  outputVndPer1M: z.number().nonnegative().nullable().default(null),
});

export const aiSettingsSchema = z.object({
  openai: providerConfig.default({ model: "", inputVndPer1M: null, outputVndPer1M: null }),
  gemini: providerConfig.default({ model: "", inputVndPer1M: null, outputVndPer1M: null }),
  maxOutputTokens: z.number().int().min(1000).max(64000).default(12000),
  timeoutSeconds: z.number().int().min(15).max(600).default(120),
});
export type AiSettings = z.infer<typeof aiSettingsSchema>;
export const DEFAULT_AI_SETTINGS: AiSettings = aiSettingsSchema.parse({});

export const retrievalLimitsSchema = z.object({
  golden: z.number().int().min(0).max(10),
  positive: z.number().int().min(0).max(10),
  negative: z.number().int().min(0).max(10),
  rules: z.number().int().min(0).max(30),
});

export async function getAiSettings(client: HomiesClient): Promise<AiSettings> {
  const { data, error } = await client.from("ApplicationSetting").select("value").eq("key", "aiProviders").maybeSingle();
  if (error) throw toDomainError(error);
  const parsed = aiSettingsSchema.safeParse(data?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_AI_SETTINGS;
}

export async function updateAiSettings(client: HomiesClient, input: unknown): Promise<AiSettings> {
  const parsed = aiSettingsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Cấu hình AI chưa hợp lệ.");
  const { error } = await client
    .from("ApplicationSetting")
    .upsert({ key: "aiProviders", value: parsed.data as never }, { onConflict: "key" });
  if (error) throw toDomainError(error);
  return parsed.data;
}

export async function getRetrievalLimits(client: HomiesClient): Promise<RetrievalLimits> {
  const { data } = await client.from("ApplicationSetting").select("value").eq("key", "retrievalLimits").maybeSingle();
  const parsed = retrievalLimitsSchema.safeParse(data?.value);
  return parsed.success ? parsed.data : DEFAULT_RETRIEVAL_LIMITS;
}

export async function updateRetrievalLimits(client: HomiesClient, input: unknown): Promise<RetrievalLimits> {
  const parsed = retrievalLimitsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Giới hạn truy xuất chưa hợp lệ.");
  const { error } = await client.from("ApplicationSetting").upsert({ key: "retrievalLimits", value: parsed.data }, { onConflict: "key" });
  if (error) throw toDomainError(error);
  return parsed.data;
}
