import type { HomiesClient } from "@/lib/supabase/types";
import type { ScoreSummary, SmartRank } from "@/modules/dna/smart-score";

/**
 * Latest COMPLETED LEAN Smart Score of each reference, for its CURRENT original (an analysis of an older image never
 * counts). References without one are "Chưa chấm điểm" (never 0/100). Read-only; nothing is recomputed or migrated.
 */
export async function latestScores(client: HomiesClient, refs: { id: string; sha256: string | null; normalizationId?: string | null }[]): Promise<Map<string, ScoreSummary>> {
  const out = new Map<string, ScoreSummary>();
  if (!refs.length) return out;
  const sha = new Map(refs.map((r) => [r.id, r.sha256]));
  const norm = new Map(refs.map((r) => [r.id, r.normalizationId ?? null]));
  const { data, error } = await client
    .from("ReferenceArtworkAnalysis")
    .select("referenceArtworkId, sourceSha256, smartTotal, smartAvailable, smartCoverage, smartRank, learningValue, confidence, createdAt, normalizationId, rubricVersion")
    .eq("analysisMode", "LEAN")
    .eq("status", "COMPLETED")
    .not("referenceArtworkId", "is", null)
    .order("createdAt", { ascending: false })
    .limit(2000);
  if (error) return out; // Scores are an enhancement: the library still loads without them.
  for (const a of data ?? []) {
    const id = a.referenceArtworkId!;
    if (out.has(id) || !sha.has(id) || sha.get(id) !== a.sourceSha256) continue;
    out.set(id, {
      total: a.smartTotal,
      available: a.smartAvailable ?? 0,
      coverage: Number(a.smartCoverage ?? 0),
      rank: (a.smartRank as SmartRank | null) ?? null,
      learningValue: a.learningValue,
      confidence: a.confidence,
      createdAt: a.createdAt,
      imageStale: (a.normalizationId ?? null) !== (norm.get(id) ?? null),
      rubricVersion: a.rubricVersion,
    });
  }
  return out;
}
