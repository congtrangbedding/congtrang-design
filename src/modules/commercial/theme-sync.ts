/**
 * Phase 06 — ST-B Smart Theme Sync (server). Theme DNA versions are immutable rows (insert only); the project points at
 * the confirmed one. Every call uses the signed-in user's client (RLS + guard triggers). No AI provider is called:
 * Manual AI = the user copies a prompt to ChatGPT and pastes the JSON back; it is validated before anything is saved.
 */
import { SupabaseStorage } from "@/lib/storage/supabase";
import type { Json, Tables } from "@/lib/supabase/database.types";
import type { HomiesClient } from "@/lib/supabase/types";
import { extractPalette } from "@/modules/dna/image-dna";
import { describeIssues, parseManualJson } from "@/modules/dna/manual-json";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { InvalidAiOutputError } from "@/modules/creative/validate";
import { THEME_ORIGINS, isThemeSource, mergePalettes, themeDnaSchema, type ThemeColor, type ThemeDna, type ThemeOrigin } from "./theme-dna";

export type ThemeDnaVersion = Tables<"ThemeDnaVersion">;

/** Validates a DNA (strict schema) and returns Vietnamese, path-precise messages on failure. */
export function parseThemeDna(raw: unknown, what = "Theme DNA"): ThemeDna {
  const parsed = themeDnaSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = describeIssues(parsed.error);
    const more = parsed.error.issues.length > lines.length ? ` (và ${parsed.error.issues.length - lines.length} lỗi khác)` : "";
    throw new InvalidAiOutputError(`${what} không đúng cấu trúc: ${lines.join("; ")}${more}. Không có gì được lưu.`);
  }
  return parsed.data;
}

/** Manual AI: pasted answer → validated DNA (nothing saved here; the user reviews and edits first). */
export function validateThemeJson(text: string): ThemeDna {
  return parseThemeDna(parseManualJson(text), "JSON kết quả");
}

export async function listThemeVersions(client: HomiesClient, projectId: string): Promise<ThemeDnaVersion[]> {
  return assertOk(await client.from("ThemeDnaVersion").select("*").eq("projectId", projectId).order("versionNumber", { ascending: false }).limit(100));
}

/** Saves a new immutable version; with `confirm`, the project points at it (confirmation recorded by the database). */
export async function saveThemeVersion(
  client: HomiesClient,
  projectId: string,
  input: { origin: ThemeOrigin; dna: unknown; sourceAssetIds?: string[]; basedOnVersionId?: string | null; note?: string | null; confirm?: boolean },
) {
  if (!(THEME_ORIGINS as readonly string[]).includes(input.origin)) throw new DomainError("Nguồn Theme DNA không hợp lệ.");
  const dna = parseThemeDna(input.dna);
  const sourceAssetIds = Array.from(new Set(input.sourceAssetIds ?? [])).slice(0, 40);
  if (sourceAssetIds.length) {
    const rows = assertOk(await client.from("SourceAsset").select("id, sourceType, projectId").in("id", sourceAssetIds));
    if (rows.length !== sourceAssetIds.length || rows.some((r) => r.projectId !== projectId || !isThemeSource(r.sourceType)))
      throw new DomainError("Chỉ chọn được ảnh thương mại, lifestyle, mockup hoặc Master Artwork của dự án này.");
  }
  const { data, error } = await client
    .from("ThemeDnaVersion")
    .insert({
      projectId,
      versionNumber: 1, // assigned by the database under a project lock
      origin: input.origin,
      presetCode: dna.theme.presetCode,
      schemaVersion: dna.schemaVersion,
      dna: dna as unknown as NonNullable<Json>,
      sourceAssetIds,
      basedOnVersionId: input.basedOnVersionId ?? null,
      note: input.note?.trim().slice(0, 500) || null,
    })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  if (input.confirm) await confirmThemeVersion(client, projectId, data.id);
  return data;
}

export async function confirmThemeVersion(client: HomiesClient, projectId: string, versionId: string) {
  return assertOk(await client.from("CommercialProject").update({ themeDnaVersionId: versionId }).eq("id", projectId).select("id, themeDnaVersionId, themeConfirmedAt, revision").single());
}

/**
 * Local colour measurement on the chosen project images (Sharp, no AI). Measured on the whole image, so background
 * and props count too; the user edits the result before saving.
 */
export async function measureThemePalette(client: HomiesClient, projectId: string, assetIds: string[]): Promise<{ dominant: ThemeColor[]; accent: ThemeColor[]; measured: number }> {
  const ids = Array.from(new Set(assetIds)).slice(0, 12);
  if (!ids.length) throw new DomainError("Chọn ít nhất một ảnh để đo màu.");
  const rows = assertOk(await client.from("SourceAsset").select("*").in("id", ids).eq("projectId", projectId).is("archivedAt", null).is("supersededAt", null));
  const usable = rows.filter((r) => isThemeSource(r.sourceType));
  if (!usable.length) throw new DomainError("Không có ảnh hợp lệ để đo màu.");
  const palettes = [];
  for (const a of usable) {
    try {
      const bytes = await new SupabaseStorage(client, a.storageBucket).get(a.previewKey ?? a.storageKey);
      palettes.push(await extractPalette(bytes, 6));
    } catch {
      throw new DomainError(`Không đọc được ảnh “${a.originalFilename ?? a.id}” để đo màu.`);
    }
  }
  return { ...mergePalettes(palettes), measured: usable.length };
}
