import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, toDomainError } from "@/modules/knowledge/errors";
import { fieldErrors, settingsSchema, type SettingsInput } from "@/modules/knowledge/schemas";

export const DEFAULT_SETTINGS: SettingsInput = {
  monthlyAiBudgetVnd: 2_000_000,
  qualityTargetScore: 95,
  maxImageOperationsPerProject: 12,
};

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof SettingsInput)[];

/** Reads settings; any missing or invalid stored value falls back to the documented default. */
export async function getSettings(client: HomiesClient): Promise<SettingsInput> {
  const { data, error } = await client.from("ApplicationSetting").select("key, value").in("key", KEYS);
  if (error) throw toDomainError(error);
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of data ?? []) merged[row.key] = row.value;
  const parsed = settingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function updateSettings(
  client: HomiesClient,
  input: Partial<Record<keyof SettingsInput, number | undefined>>,
) {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Cài đặt chưa hợp lệ.", fieldErrors(parsed.error));
  const { error } = await client
    .from("ApplicationSetting")
    .upsert(KEYS.map((key) => ({ key, value: parsed.data[key] })), { onConflict: "key" });
  if (error) throw toDomainError(error);
  return parsed.data;
}
