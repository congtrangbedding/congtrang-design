import sharp from "sharp";
import { z } from "zod";
import { generatePreviews } from "@/lib/image-previews";
import { candidateStorage, previewStorage } from "@/lib/storage/supabase";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { CANDIDATE_LIMITS } from "@/modules/artwork/image";
import { FOUNDER_DECISIONS, HUMAN_CHECK_KEYS, type HumanCheckKey } from "./constants";
import type { EvalDeps } from "./evaluate";

// ---------------------------------------------------------------------------
// Founder evaluation (explicit input; never defaults to 100; never overwrites AI scores)
// ---------------------------------------------------------------------------
const score = z.number({ error: "Bắt buộc nhập điểm (0–100)." }).int("Điểm phải là số nguyên.").min(0, "Tối thiểu 0.").max(100, "Tối đa 100.");
export const founderEvaluationSchema = z.object({
  versionId: z.string().min(1),
  aestheticScore: score,
  commercialScore: score,
  confidence: z.enum(["LOW", "MEDIUM", "HIGH", "VERY_HIGH"], { error: "Chọn mức độ tự tin." }),
  firstImpression: z.string().trim().max(2000).nullable(),
  positiveSignals: z.array(z.string().trim().min(1).max(120)).max(20),
  negativeSignals: z.array(z.string().trim().min(1).max(120)).max(20),
  commercialRationale: z.string().trim().max(3000).nullable(),
  recommendations: z.string().trim().max(3000).nullable(),
  decision: z.enum(FOUNDER_DECISIONS, { error: "Chọn quyết định." }),
  comments: z.string().trim().max(3000).nullable(),
  aiScoresVisible: z.boolean(),
});
export type FounderEvaluationInput = z.input<typeof founderEvaluationSchema>;

export async function saveFounderEvaluation(client: HomiesClient, input: FounderEvaluationInput) {
  const parsed = founderEvaluationSchema.safeParse(input);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    throw new DomainError("Đánh giá chưa hợp lệ.", fe);
  }
  const d = parsed.data;
  const v = assertOk(await client.from("ArtworkVersion").select("id, projectId, artworkPlanId, sha256").eq("id", d.versionId).single());
  const { data, error } = await client
    .from("FounderArtworkEvaluation")
    .insert({
      versionId: v.id,
      projectId: v.projectId,
      artworkPlanId: v.artworkPlanId,
      sha256: v.sha256,
      aestheticScore: d.aestheticScore,
      commercialScore: d.commercialScore,
      confidence: d.confidence,
      firstImpression: d.firstImpression || null,
      positiveSignals: [...new Set(d.positiveSignals)],
      negativeSignals: [...new Set(d.negativeSignals)],
      commercialRationale: d.commercialRationale || null,
      recommendations: d.recommendations || null,
      decision: d.decision,
      comments: d.comments || null,
      aiScoresVisible: d.aiScoresVisible,
    })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

// ---------------------------------------------------------------------------
// Human visual confirmations and pairwise preferences
// ---------------------------------------------------------------------------
export async function saveHumanCheck(client: HomiesClient, args: { versionId: string; checkKey: HumanCheckKey; status: "PASS" | "FAIL"; note: string | null; observedText?: string | null }) {
  if (!HUMAN_CHECK_KEYS.includes(args.checkKey)) throw new DomainError("Mục kiểm tra không hợp lệ.");
  if (args.status === "FAIL" && !args.note?.trim()) throw new DomainError("Hãy ghi rõ lỗi phát hiện được.");
  const { data, error } = await client
    .from("ArtworkHumanCheck")
    .insert({ versionId: args.versionId, checkKey: args.checkKey, status: args.status, note: args.note?.trim() || null, observedText: args.observedText?.normalize("NFC").trim() || null })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

export async function savePairwisePreference(client: HomiesClient, args: { versionAId: string; versionBId: string; preference: "A" | "B" | "BOTH" | "NEITHER"; reason: string; blind: boolean }) {
  if (!args.reason.trim()) throw new DomainError("Hãy ghi lý do lựa chọn.");
  const a = assertOk(await client.from("ArtworkVersion").select("projectId").eq("id", args.versionAId).single());
  const { data, error } = await client
    .from("ArtworkPairwisePreference")
    .insert({ projectId: a.projectId, versionAId: args.versionAId, versionBId: args.versionBId, preference: args.preference, reason: args.reason.trim(), blind: args.blind })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

// ---------------------------------------------------------------------------
// Final quality gate (computed by SQL: the same function the approval trigger enforces)
// ---------------------------------------------------------------------------
export type Gate = {
  eligible: boolean;
  blockers: string[];
  needsOverride: boolean;
  overrideReasons: string[];
  qualityTarget: number;
  qcReportId: string | null;
  founderEvaluationId: string | null;
};

export async function approvalGate(client: HomiesClient, versionId: string): Promise<Gate> {
  const { data, error } = await client.rpc("approval_gate", { p_version_id: versionId });
  if (error) throw toDomainError(error);
  const g = data as unknown as Partial<Gate>;
  return {
    eligible: Boolean(g.eligible),
    blockers: g.blockers ?? [],
    needsOverride: Boolean(g.needsOverride),
    overrideReasons: g.overrideReasons ?? [],
    qualityTarget: g.qualityTarget ?? 95,
    qcReportId: g.qcReportId ?? null,
    founderEvaluationId: g.founderEvaluationId ?? null,
  };
}

/** Explicit, version-specific, transactional, idempotent (requestKey) approval. Print validation stays PENDING. */
export async function approveVersion(client: HomiesClient, args: { versionId: string; requestKey: string; notes: string | null; overrideReason: string | null; confirmed: boolean }) {
  if (!args.confirmed) throw new DomainError("Hãy tích xác nhận phê duyệt Master Artwork cho đúng phiên bản này.");
  const { data, error } = await client
    .rpc("approve_artwork_version", { p_version_id: args.versionId, p_request_key: args.requestKey, p_notes: (args.notes ?? "") as string, p_override_reason: (args.overrideReason ?? "") as string })
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

export async function revokeApproval(client: HomiesClient, args: { approvalId: string; reason: string }) {
  if (!args.reason.trim()) throw new DomainError("Hãy ghi lý do thu hồi phê duyệt.");
  const { data, error } = await client.rpc("revoke_artwork_approval", { p_approval_id: args.approvalId, p_reason: args.reason }).single();
  if (error) throw toDomainError(error);
  return data!;
}

export async function approveCollection(client: HomiesClient, args: { briefId: string; requestKey: string; checks: Record<string, "PASS" | "FAIL">; notes: string | null }) {
  const { data, error } = await client
    .rpc("approve_collection", { p_brief_id: args.briefId, p_request_key: args.requestKey, p_checks: args.checks as never, p_notes: (args.notes ?? "") as string })
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

/** Collection completeness (each artwork checked separately; one good artwork never hides another). */
export function collectionStatus(plans: Tables<"ArtworkPlan">[], approvals: Tables<"ArtworkApproval">[]) {
  const active = approvals.filter((a) => a.status === "ACTIVE");
  const rows = plans.map((p) => ({ plan: p, approval: active.find((a) => a.artworkPlanId === p.id) ?? null }));
  return { rows, complete: rows.every((r) => r.approval), approved: rows.filter((r) => r.approval).length, total: plans.length };
}

// ---------------------------------------------------------------------------
// Golden Reference promotion (explicit founder action; score never promotes automatically)
// ---------------------------------------------------------------------------
const RANK = { LOW: 0, MEDIUM: 1, HIGH: 2, VERY_HIGH: 3 } as const;
export function meetsGoldenSuggestion(f: Pick<Tables<"FounderArtworkEvaluation">, "aestheticScore" | "commercialScore" | "confidence">, s: { aesthetic: number; commercial: number; minConfidence: keyof typeof RANK }) {
  return f.aestheticScore >= s.aesthetic && f.commercialScore >= s.commercial && RANK[f.confidence] >= RANK[s.minConfidence];
}

export async function promoteToGolden(
  client: HomiesClient,
  args: { versionId: string; title: string; style: string | null; reason: string; confirmed: boolean; suggestion: { aesthetic: number; commercial: number; minConfidence: keyof typeof RANK } },
  deps: EvalDeps = {},
) {
  if (!args.confirmed) throw new DomainError("Hãy tích xác nhận nâng artwork này thành Golden Reference.");
  if (!args.title.trim() || !args.reason.trim()) throw new DomainError("Hãy nhập tên và lý do.");
  const v = assertOk(await client.from("ArtworkVersion").select("*").eq("id", args.versionId).single());
  const f = assertOk(await client.from("FounderArtworkEvaluation").select("*").eq("versionId", v.id).order("createdAt", { ascending: false }).limit(1).maybeSingle());
  if (!f) throw new DomainError("Chưa có đánh giá của nhà sáng lập.");
  // Only the small derived previews are written (homies-previews); the original is re-used in place.
  const original = await (deps.candidateStorage ?? candidateStorage)(client).get(v.storageKey);
  const rotated = await sharp(original, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).rotate().png().toBuffer();
  const previews = await generatePreviews(rotated);
  const base = `golden/${v.id.toLowerCase()}`;
  const keys = { thumbKey: `${base}-thumb.webp`, previewKey: `${base}-preview.webp` };
  const store = (deps.previewStorage ?? previewStorage)(client);
  await store.put(keys.thumbKey, previews.thumb, "image/webp");
  await store.put(keys.previewKey, previews.preview, "image/webp");
  const { data, error } = await client
    .rpc("promote_to_golden", {
      p_version_id: v.id,
      p_title: args.title,
      p_style: (args.style ?? "") as string,
      p_reason: args.reason,
      p_meets_suggestion: meetsGoldenSuggestion(f, args.suggestion),
      p_image: { ...keys, previewSizeBytes: previews.preview.length } as never,
    })
    .single();
  if (error) {
    await store.removeUncommitted(keys.thumbKey).catch(() => undefined);
    await store.removeUncommitted(keys.previewKey).catch(() => undefined);
    throw toDomainError(error);
  }
  return data!;
}

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------
export type QualityWorkspace = Awaited<ReturnType<typeof getQualityWorkspace>>;

export async function getQualityWorkspace(client: HomiesClient, projectId: string) {
  const [reports, human, ai, founder, prefs, loops, approvals, collections, golden] = await Promise.all([
    client.from("ArtworkQcReport").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
    client.from("ArtworkHumanCheck").select("*, version:ArtworkVersion!inner(projectId)").eq("version.projectId", projectId).order("createdAt", { ascending: false }),
    client.from("ArtworkAiEvaluation").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
    client.from("FounderArtworkEvaluation").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
    client.from("ArtworkPairwisePreference").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
    client.from("QualityLoopRun").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
    client.from("ArtworkApproval").select("*").eq("projectId", projectId).order("approvedAt", { ascending: false }),
    client.from("CollectionApproval").select("*").eq("projectId", projectId).order("approvedAt", { ascending: false }),
    client.from("GoldenPromotion").select("*, version:ArtworkVersion!inner(projectId)").eq("version.projectId", projectId),
  ]);
  return {
    reports: assertOk(reports),
    human: assertOk(human) as unknown as Tables<"ArtworkHumanCheck">[],
    ai: assertOk(ai),
    founder: assertOk(founder),
    prefs: assertOk(prefs),
    loops: assertOk(loops),
    approvals: assertOk(approvals),
    collections: assertOk(collections),
    golden: assertOk(golden) as unknown as Tables<"GoldenPromotion">[],
  };
}

/** Small display derivatives of the ACTUAL artwork (data URLs; not stored, not a CTR prediction). */
export async function thumbnailPreviews(client: HomiesClient, previewKey: string, sizes: number[], deps: EvalDeps = {}) {
  try {
    const data = await (deps.candidateStorage ?? candidateStorage)(client).get(previewKey);
    return Promise.all(
      sizes.map(async (w) => ({ width: w, url: `data:image/webp;base64,${(await sharp(data).resize({ width: w }).webp({ quality: 80 }).toBuffer()).toString("base64")}` })),
    );
  } catch {
    return [];
  }
}

/** True when the Phase 04 schema exists in the connected Supabase project (the cloud may lag behind the code). */
export async function phase04Available(client: HomiesClient): Promise<boolean> {
  const { data } = await client.rpc("app_health");
  return (data as unknown as { phase04?: boolean } | null)?.phase04 === true;
}
