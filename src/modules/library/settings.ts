import type { HomiesClient } from "@/lib/supabase/types";

/** ZIP downloads are built in memory: default 4 MB fits a 4.5 MB serverless response limit (see PRODUCTION_DEPLOYMENT.md). */
export const DEFAULT_EXPORT_ZIP_MAX_MB = 4;

export async function exportZipMaxBytes(client: HomiesClient): Promise<number> {
  const { data } = await client.from("ApplicationSetting").select("value").eq("key", "exportZipMaxMb").maybeSingle();
  const mb = Number(data?.value);
  return (Number.isFinite(mb) && mb >= 1 && mb <= 500 ? mb : DEFAULT_EXPORT_ZIP_MAX_MB) * 1048576;
}
