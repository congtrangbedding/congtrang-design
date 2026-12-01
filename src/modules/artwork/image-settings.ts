import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, toDomainError } from "@/modules/knowledge/errors";

/**
 * Image provider configuration (ApplicationSetting "imageProviders", founder-editable in Cài đặt).
 * Models and prices are never hardcoded. A paid provider without a conservative maximum price per image
 * cannot run (the reservation would be 0 → refused server-side).
 * Prices are VND. Token prices (per 1,000,000 tokens) are optional and only used to compute the ACTUAL
 * cost from reported usage; the per-image maximum is what is reserved before the call.
 */
const price = z.number().nonnegative().nullable().default(null);

export const imageSettingsSchema = z.object({
  openai: z
    .object({
      model: z.string().trim().max(120).default(""),
      quality: z.enum(["low", "medium", "high", "xhigh", "max"]).default("high"),
      outputFormat: z.enum(["png", "webp", "jpeg"]).default("png"),
      longEdgePx: z.number().int().min(1024).max(3840).default(1536),
      maxVndPerImage: z.number().int().positive().nullable().default(null),
      textInputVndPer1M: price,
      imageInputVndPer1M: price,
      imageOutputVndPer1M: price,
    })
    .default({ model: "", quality: "high", outputFormat: "png", longEdgePx: 1536, maxVndPerImage: null, textInputVndPer1M: null, imageInputVndPer1M: null, imageOutputVndPer1M: null }),
  gemini: z
    .object({
      model: z.string().trim().max(120).default(""),
      imageSize: z.enum(["1K", "2K", "4K"]).default("2K"),
      maxVndPerImage: z.number().int().positive().nullable().default(null),
      inputVndPer1M: price,
      outputVndPer1M: price,
    })
    .default({ model: "", imageSize: "2K", maxVndPerImage: null, inputVndPer1M: null, outputVndPer1M: null }),
  timeoutSeconds: z.number().int().min(30).max(600).default(180),
});
export type ImageSettings = z.infer<typeof imageSettingsSchema>;
export const DEFAULT_IMAGE_SETTINGS: ImageSettings = imageSettingsSchema.parse({});

export async function getImageSettings(client: HomiesClient): Promise<ImageSettings> {
  const { data, error } = await client.from("ApplicationSetting").select("value").eq("key", "imageProviders").maybeSingle();
  if (error) throw toDomainError(error);
  const parsed = imageSettingsSchema.safeParse(data?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_IMAGE_SETTINGS;
}

export async function updateImageSettings(client: HomiesClient, input: unknown): Promise<ImageSettings> {
  const parsed = imageSettingsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError(`Cấu hình ảnh chưa hợp lệ: ${parsed.error.issues[0]?.path.join(".")}`);
  const { error } = await client.from("ApplicationSetting").upsert({ key: "imageProviders", value: parsed.data as never }, { onConflict: "key" });
  if (error) throw toDomainError(error);
  return parsed.data;
}

export type StudioLimits = {
  monthlyBudgetVnd: number;
  maxImageOperationsPerProject: number;
  concurrency: number;
  staleMinutes: number;
  storageQuotaMb: number;
  warningPercents: number[];
};

const DEFAULT_LIMITS: StudioLimits = {
  monthlyBudgetVnd: 2_000_000,
  maxImageOperationsPerProject: 12,
  concurrency: 2,
  staleMinutes: 15,
  storageQuotaMb: 1024,
  warningPercents: [70, 85, 95],
};

export async function getStudioLimits(client: HomiesClient): Promise<StudioLimits> {
  const { data, error } = await client
    .from("ApplicationSetting")
    .select("key, value")
    .in("key", ["monthlyAiBudgetVnd", "maxImageOperationsPerProject", "imageConcurrencyLimit", "imageAttemptStaleMinutes", "storageQuotaMb", "storageWarningPercents"]);
  if (error) throw toDomainError(error);
  const v = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
  const warn = Array.isArray(v.storageWarningPercents) ? (v.storageWarningPercents as unknown[]).filter((x): x is number => typeof x === "number") : DEFAULT_LIMITS.warningPercents;
  return {
    monthlyBudgetVnd: num(v.monthlyAiBudgetVnd, DEFAULT_LIMITS.monthlyBudgetVnd),
    maxImageOperationsPerProject: num(v.maxImageOperationsPerProject, DEFAULT_LIMITS.maxImageOperationsPerProject),
    concurrency: num(v.imageConcurrencyLimit, DEFAULT_LIMITS.concurrency),
    staleMinutes: num(v.imageAttemptStaleMinutes, DEFAULT_LIMITS.staleMinutes),
    storageQuotaMb: num(v.storageQuotaMb, DEFAULT_LIMITS.storageQuotaMb),
    warningPercents: warn.length ? warn.sort((a, b) => a - b) : DEFAULT_LIMITS.warningPercents,
  };
}

const limitsSchema = z.object({
  imageConcurrencyLimit: z.number().int().min(1).max(4),
  imageAttemptStaleMinutes: z.number().int().min(5).max(120),
  storageQuotaMb: z.number().int().min(100).max(1_000_000),
});

export async function updateStudioLimits(client: HomiesClient, input: unknown) {
  const parsed = limitsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Giới hạn chưa hợp lệ (đồng thời 1–4, quá hạn 5–120 phút, dung lượng ≥ 100 MB).");
  const rows = Object.entries(parsed.data).map(([key, value]) => ({ key, value }));
  const { error } = await client.from("ApplicationSetting").upsert(rows, { onConflict: "key" });
  if (error) throw toDomainError(error);
}
