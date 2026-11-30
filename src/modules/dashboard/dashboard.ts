import type { HomiesClient } from "@/lib/supabase/types";
import { assertOk } from "@/modules/knowledge/errors";
import { getSettings } from "@/modules/settings/settings";

type KnowledgeStats = {
  founderEvaluations: number;
  goldenReferences: number;
  references: number;
  awaitingUpload: number;
  confirmedRules: number;
  proposedRules: number;
  originalBytes: number;
  previewBytes: number;
};

/** Supabase Free storage quota (bytes). Used only to show remaining headroom. */
export const FREE_STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024;

/** Real counts only. Nothing here is estimated or simulated. */
export async function getDashboardData(client: HomiesClient) {
  const [lines, stats, settings] = await Promise.all([
    client.from("ProductLine").select("*, references:ReferenceArtwork(count)").order("sortOrder"),
    client.rpc("knowledge_stats"),
    getSettings(client),
  ]);
  const productLines = assertOk(lines).map(({ references, ...line }) => ({
    ...line,
    referenceCount: (references as { count: number }[] | null)?.[0]?.count ?? 0,
  }));
  return {
    productLines,
    ...(assertOk(stats) as unknown as KnowledgeStats),
    settings,
    // Phase 01 has no AI integration: no AI operation has been recorded.
    recordedAiUsageVnd: 0,
  };
}
