import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, toDomainError } from "@/modules/knowledge/errors";

/**
 * Quality settings (ApplicationSetting "qualitySettings"). The founder quality target is the existing
 * "qualityTargetScore" (Cài đặt → Ngân sách & giới hạn) and the monthly budget is the shared one: no
 * overlapping allowances are introduced. Defaults never select a paid provider.
 */
export const qualitySettingsSchema = z.object({
  evaluationProvider: z.enum(["MANUAL", "MOCK", "OPENAI", "GEMINI"]).default("MANUAL"),
  evaluationMode: z.enum(["STANDARD", "PREMIUM"]).default("STANDARD"),
  disagreementThreshold: z.number().int().min(1).max(50).default(8),
  maxRefinementCycles: z.number().int().min(1).max(2).default(2),
  autoRefinementEnabled: z.boolean().default(false),
  autoLoopCostCeilingVnd: z.number().int().min(0).max(5_000_000).nullable().default(null),
  minImprovementPoints: z.number().int().min(0).max(50).default(2),
  maxCostPerProjectVnd: z.number().int().min(0).max(50_000_000).nullable().default(null),
  goldenSuggestion: z
    .object({
      aesthetic: z.number().int().min(0).max(100).default(95),
      commercial: z.number().int().min(0).max(100).default(95),
      minConfidence: z.enum(["LOW", "MEDIUM", "HIGH", "VERY_HIGH"]).default("HIGH"),
    })
    .default({ aesthetic: 95, commercial: 95, minConfidence: "HIGH" }),
  thumbnailSizes: z.array(z.number().int().min(60).max(800)).min(1).max(5).default([120, 200, 320]),
  minAlignmentSamples: z.number().int().min(2).max(100).default(5),
  qc: z
    .object({
      requireSignature: z.boolean().default(true),
      minShortSidePx: z.number().int().min(256).max(8192).default(1024),
      ratioTolerancePct: z.number().min(0.1).max(10).default(1),
      maxFileMb: z.number().min(1).max(30).default(30),
      minDpi: z.number().int().min(30).max(600).nullable().default(null),
    })
    .default({ requireSignature: true, minShortSidePx: 1024, ratioTolerancePct: 1, maxFileMb: 30, minDpi: null }),
});
export type QualitySettings = z.infer<typeof qualitySettingsSchema>;
export const DEFAULT_QUALITY_SETTINGS: QualitySettings = qualitySettingsSchema.parse({});

export async function getQualitySettings(client: HomiesClient): Promise<QualitySettings> {
  const { data, error } = await client.from("ApplicationSetting").select("value").eq("key", "qualitySettings").maybeSingle();
  if (error) throw toDomainError(error);
  const parsed = qualitySettingsSchema.safeParse(data?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_QUALITY_SETTINGS;
}

export async function updateQualitySettings(client: HomiesClient, input: unknown): Promise<QualitySettings> {
  const parsed = qualitySettingsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError(`Cài đặt kiểm duyệt chưa hợp lệ: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  if (parsed.data.autoRefinementEnabled && parsed.data.autoLoopCostCeilingVnd === null) {
    throw new DomainError("Hãy nhập trần chi phí cho vòng lặp tự động trước khi bật.");
  }
  const { error } = await client.from("ApplicationSetting").upsert({ key: "qualitySettings", value: parsed.data as never }, { onConflict: "key" });
  if (error) throw toDomainError(error);
  return parsed.data;
}
