import type { PrismaClient } from "@/generated/prisma/client";
import { DomainError } from "@/modules/knowledge/errors";
import { fieldErrors, settingsSchema, type SettingsInput } from "@/modules/knowledge/schemas";

export const DEFAULT_SETTINGS: SettingsInput = {
  monthlyAiBudgetVnd: 2_000_000,
  qualityTargetScore: 95,
  maxImageOperationsPerProject: 12,
};

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof SettingsInput)[];

/** Reads settings; any missing or invalid stored value falls back to the documented default. */
export async function getSettings(db: PrismaClient): Promise<SettingsInput> {
  const rows = await db.applicationSetting.findMany({ where: { key: { in: KEYS } } });
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) merged[row.key] = row.value;
  const parsed = settingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function updateSettings(db: PrismaClient, input: Partial<Record<keyof SettingsInput, number | undefined>>) {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Cài đặt chưa hợp lệ.", fieldErrors(parsed.error));
  await db.$transaction(
    KEYS.map((key) =>
      db.applicationSetting.upsert({
        where: { key },
        create: { key, value: parsed.data[key] },
        update: { value: parsed.data[key] },
      }),
    ),
  );
  return parsed.data;
}

/** Inserts defaults only where no value exists (never overwrites founder changes). */
export async function ensureDefaultSettings(db: PrismaClient) {
  for (const key of KEYS) {
    await db.applicationSetting.upsert({ where: { key }, create: { key, value: DEFAULT_SETTINGS[key] }, update: {} });
  }
}
