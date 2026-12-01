import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, toDomainError } from "@/modules/knowledge/errors";
import { TAG_CATEGORIES, mergeVocabulary, type Vocabulary } from "./tags";

/**
 * DNA analyzer settings (ApplicationSetting "dnaSettings", founder-only writes since Phase 05).
 * The monthly budget is the shared one. The per-image ceiling is an operational limit chosen by the founder
 * (5,000 VND suggested for first trials), not a provider price. Defaults never select a paid provider.
 */
export const dnaSettingsSchema = z.object({
  defaultProvider: z.enum(["MANUAL", "MOCK", "OPENAI", "GEMINI"]).default("MANUAL"),
  maxCostPerImageVnd: z.number().int().min(1).max(1_000_000).nullable().default(5000),
  maxBatchSize: z.number().int().min(1).max(50).default(10),
  extraVocabulary: z.array(z.object({ tag: z.string().trim().min(1).max(40), category: z.enum(TAG_CATEGORIES) })).max(500).default([]),
  synonyms: z.array(z.object({ from: z.string().trim().min(1).max(40), to: z.string().trim().min(1).max(40) })).max(200).default([]),
});
export type DnaSettings = z.infer<typeof dnaSettingsSchema>;
export const DEFAULT_DNA_SETTINGS: DnaSettings = dnaSettingsSchema.parse({});

export async function getDnaSettings(client: HomiesClient): Promise<DnaSettings> {
  const { data, error } = await client.from("ApplicationSetting").select("value").eq("key", "dnaSettings").maybeSingle();
  if (error) throw toDomainError(error);
  const parsed = dnaSettingsSchema.safeParse(data?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_DNA_SETTINGS;
}

export async function updateDnaSettings(client: HomiesClient, input: unknown): Promise<DnaSettings> {
  const parsed = dnaSettingsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError(`Cài đặt phân tích DNA chưa hợp lệ: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const { error } = await client.from("ApplicationSetting").upsert({ key: "dnaSettings", value: parsed.data as never }, { onConflict: "key" });
  if (error) throw toDomainError(error);
  return parsed.data;
}

export function vocabularyFrom(settings: DnaSettings): Vocabulary {
  return mergeVocabulary({ entries: settings.extraVocabulary, synonyms: settings.synonyms });
}

/** "danh mục: thẻ, thẻ" lines → entries; "a => b" lines → synonyms. Used by the settings form. */
export function parseVocabularyText(vocabText: string, synonymText: string) {
  const extraVocabulary: { tag: string; category: (typeof TAG_CATEGORIES)[number] }[] = [];
  const errors: string[] = [];
  for (const raw of vocabText.split(/\n/)) {
    const lineText = raw.trim();
    if (!lineText) continue;
    const [cat, rest] = lineText.split(/:(.*)/s);
    const category = cat?.trim().toUpperCase() as (typeof TAG_CATEGORIES)[number];
    if (!TAG_CATEGORIES.includes(category) || !rest) {
      errors.push(`Dòng không hợp lệ: "${lineText.slice(0, 60)}" (dạng DANH_MỤC: thẻ, thẻ)`);
      continue;
    }
    for (const t of rest.split(",").map((s) => s.trim()).filter(Boolean)) extraVocabulary.push({ tag: t, category });
  }
  const synonyms: { from: string; to: string }[] = [];
  for (const raw of synonymText.split(/\n/)) {
    const lineText = raw.trim();
    if (!lineText) continue;
    const [from, to] = lineText.split("=>").map((s) => s?.trim());
    if (!from || !to) {
      errors.push(`Từ đồng nghĩa không hợp lệ: "${lineText.slice(0, 60)}" (dạng từ gốc => thẻ chuẩn)`);
      continue;
    }
    synonyms.push({ from, to });
  }
  return { extraVocabulary, synonyms, errors };
}
