/**
 * Pure analysis functions (no I/O): cross-check disagreement, consolidated recommendations, derived review state,
 * AI ↔ founder alignment. Every metric is computed from saved rows; nothing is estimated or invented.
 */
import type { Tables } from "@/lib/supabase/types";
import { SEVERITY_RANK, type QcStatus, type RecommendationMethod, type Severity } from "./constants";
import type { QcItem } from "./technical-qc";
import { normalizeText } from "./text-check";

type AiEval = Tables<"ArtworkAiEvaluation">;
type FounderEval = Tables<"FounderArtworkEvaluation">;
type Criterion = { key: string; score: number; max: number; label: string };
type AiResult = {
  technicalIssues?: { issue: string; severity: Severity; location: string }[];
  textCheck?: { detectedText: string; confidence: string };
  recommendations?: Recommendation[];
  strengths?: string[];
  weaknesses?: string[];
};

export const resultOf = (e: AiEval) => (e.result ?? {}) as AiResult;
export const criteriaOf = (e: AiEval) => (Array.isArray(e.criteria) ? (e.criteria as unknown as Criterion[]) : []);

// ---------------------------------------------------------------------------
// Cross-check disagreement (operational threshold, not a statistical confidence measure)
// ---------------------------------------------------------------------------
export type Comparison = {
  aestheticDiff: number;
  commercialDiff: number;
  criteria: { key: string; label: string; a: number; b: number; max: number; diff: number; flagged: boolean }[];
  technicalOnlyA: string[];
  technicalOnlyB: string[];
  textA: string;
  textB: string;
  textDisagree: boolean;
  confidence: [string | null, string | null];
  flagged: boolean;
  reasons: string[];
};

/** A criterion disagrees when the gap is at least a quarter of its maximum. */
export const CRITERION_DISAGREEMENT_SHARE = 0.25;

export function compareEvaluations(a: AiEval, b: AiEval, threshold: number): Comparison {
  const aestheticDiff = Math.abs((a.aestheticScore ?? 0) - (b.aestheticScore ?? 0));
  const commercialDiff = Math.abs((a.commercialScore ?? 0) - (b.commercialScore ?? 0));
  const cb = new Map(criteriaOf(b).map((c) => [c.key, c]));
  const criteria = criteriaOf(a)
    .filter((c) => cb.has(c.key))
    .map((c) => {
      const o = cb.get(c.key)!;
      const diff = Math.abs(c.score - o.score);
      return { key: c.key, label: c.label, a: c.score, b: o.score, max: c.max, diff, flagged: c.max > 0 && diff / c.max >= CRITERION_DISAGREEMENT_SHARE };
    });
  const issues = (e: AiEval) => (resultOf(e).technicalIssues ?? []).filter((i) => SEVERITY_RANK[i.severity] >= SEVERITY_RANK.HIGH).map((i) => i.issue);
  const ia = issues(a);
  const ib = issues(b);
  const textA = normalizeText(resultOf(a).textCheck?.detectedText ?? "");
  const textB = normalizeText(resultOf(b).textCheck?.detectedText ?? "");
  const textDisagree = Boolean(textA && textB && textA !== textB);
  const reasons: string[] = [];
  if (aestheticDiff >= threshold) reasons.push(`Điểm thẩm mỹ lệch ${aestheticDiff} (ngưỡng ${threshold}).`);
  if (commercialDiff >= threshold) reasons.push(`Điểm thương mại lệch ${commercialDiff} (ngưỡng ${threshold}).`);
  const fc = criteria.filter((c) => c.flagged);
  if (fc.length) reasons.push(`Bất đồng ở tiêu chí: ${fc.map((c) => c.label).join(", ")}.`);
  if ((ia.length === 0) !== (ib.length === 0)) reasons.push("Chỉ một AI phát hiện lỗi kỹ thuật nghiêm trọng.");
  if (textDisagree) reasons.push("Hai AI đọc chữ khác nhau.");
  return {
    aestheticDiff,
    commercialDiff,
    criteria,
    technicalOnlyA: ia,
    technicalOnlyB: ib,
    textA,
    textB,
    textDisagree,
    confidence: [a.confidence, b.confidence],
    flagged: reasons.length > 0,
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Smart refinement recommendations
// ---------------------------------------------------------------------------
export type Recommendation = {
  weakness: string;
  evidence: string;
  severity: Severity;
  correction: string;
  keepUnchanged: string[];
  relevantRuleCode: string | null;
  expectedBenefit: string;
  risk: string;
  method: RecommendationMethod;
  source?: string;
};

/**
 * Deterministic corrections first (text layer, signature, crop/pad), then AI recommendations from completed
 * evaluations of THIS version, de-duplicated and ordered by severity. Nothing is applied automatically.
 */
export function buildRecommendations(args: { qcItems: QcItem[]; evaluations: AiEval[]; textMethod: "TEXT_LAYER" | "AI_TEXT"; humanTextFailed: boolean }): Recommendation[] {
  const out: Recommendation[] = [];
  const item = (k: string) => args.qcItems.find((i) => i.key === k);
  const status = (k: string): QcStatus | undefined => item(k)?.status;
  if (status("aspect_ratio") === "FAIL" || status("orientation") === "FAIL") {
    out.push({
      weakness: "Sai tỉ lệ khung / hướng ảnh",
      evidence: item("aspect_ratio")?.detail ?? "",
      severity: "BLOCKING",
      correction: "Cắt hoặc thêm viền về đúng tỉ lệ đã duyệt (không kéo giãn).",
      keepUnchanged: ["Nhân vật", "Chữ", "Bảng màu"],
      relevantRuleCode: null,
      expectedBenefit: "Đạt kiểm tra kỹ thuật bắt buộc.",
      risk: "Cắt có thể mất chi tiết ở mép; thêm viền làm thay đổi bố cục.",
      method: "CROP_OR_PADDING",
      source: "QC",
    });
  }
  if (status("exact_text") === "FAIL" || args.humanTextFailed) {
    out.push({
      weakness: "Chữ không đúng nguyên văn",
      evidence: item("exact_text")?.detail ?? "Đã xác nhận bằng mắt là sai.",
      severity: "BLOCKING",
      correction: args.textMethod === "TEXT_LAYER" ? "Vẽ lại lớp chữ chính xác với đúng nguyên văn." : "Dùng lớp chữ chính xác (phần mềm vẽ chữ) thay cho chữ do AI vẽ.",
      keepUnchanged: ["Hình ảnh", "Bố cục"],
      relevantRuleCode: null,
      expectedBenefit: "Chữ đúng từng dấu, kiểm soát được.",
      risk: "Kiểu chữ có thể khác phong cách chữ nghệ thuật ban đầu.",
      method: "TEXT_LAYER_CORRECTION",
      source: "QC",
    });
  }
  if (status("homies_signature") === "FAIL" || status("homies_signature") === "WARNING") {
    out.push({
      weakness: "Chữ ký HOMIES chưa chuẩn",
      evidence: item("homies_signature")?.detail ?? "",
      severity: status("homies_signature") === "FAIL" ? "HIGH" : "LOW",
      correction: "Thêm chữ ký HOMIES nhỏ ở góc dưới phải bằng lớp chữ ký của phần mềm.",
      keepUnchanged: ["Toàn bộ artwork"],
      relevantRuleCode: null,
      expectedBenefit: "Chữ ký đúng chính tả, vị trí, kích thước.",
      risk: "Thấp.",
      method: "BRAND_LAYER_CORRECTION",
      source: "QC",
    });
  }
  const seen = new Set(out.map((r) => normalizeText(r.weakness).toLowerCase()));
  for (const e of args.evaluations.filter((x) => x.status === "COMPLETED")) {
    for (const r of resultOf(e).recommendations ?? []) {
      const k = normalizeText(r.weakness).toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ ...r, source: `${e.provider}${e.model ? ` · ${e.model}` : ""}` });
    }
  }
  return out.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
}

// ---------------------------------------------------------------------------
// Derived review state (adapted to the Phase 03 candidate model; not stored)
// ---------------------------------------------------------------------------
export function reviewState(args: { candidateStatus: string; qcStatus: QcStatus | null; founder: FounderEval | null; approved: boolean; gateEligible: boolean }) {
  if (args.approved) return "APPROVED";
  if (["REJECTED", "ARCHIVED"].includes(args.candidateStatus) || args.founder?.decision === "REJECT") return "REJECTED";
  if (args.qcStatus === "FAIL" || args.founder?.decision === "NEEDS_REFINEMENT") return "NEEDS_REFINEMENT";
  if (args.gateEligible) return "AWAITING_FOUNDER_APPROVAL";
  if (args.qcStatus && args.qcStatus !== "NOT_CHECKED" && args.qcStatus !== "REQUIRES_HUMAN_REVIEW") return "QC_PASSED";
  if (args.qcStatus || args.founder) return "UNDER_REVIEW";
  return "GENERATED";
}

// ---------------------------------------------------------------------------
// Founder alignment (independent AI assessment made BEFORE the founder's evaluation of the same version)
// ---------------------------------------------------------------------------
export type AlignmentPair = { versionId: string; provider: string; productLine: string; aiAesthetic: number; aiCommercial: number; fAesthetic: number; fCommercial: number; aiConfidence: string | null };
export type AlignmentGroup = { n: number; maeAesthetic: number | null; maeCommercial: number | null; meanDiffAesthetic: number | null; meanDiffCommercial: number | null };
export type Alignment = {
  enoughData: boolean;
  minSamples: number;
  overall: AlignmentGroup;
  byProvider: Record<string, AlignmentGroup>;
  byProductLine: Record<string, AlignmentGroup>;
  confidence: Record<string, number>;
  pairwise: { comparable: number; agreed: number; rate: number | null; bothOrNeither: number };
  pairs: AlignmentPair[];
};

function group(pairs: AlignmentPair[]): AlignmentGroup {
  const n = pairs.length;
  if (!n) return { n, maeAesthetic: null, maeCommercial: null, meanDiffAesthetic: null, meanDiffCommercial: null };
  const r = (x: number) => Math.round(x * 10) / 10;
  return {
    n,
    maeAesthetic: r(pairs.reduce((s, p) => s + Math.abs(p.aiAesthetic - p.fAesthetic), 0) / n),
    maeCommercial: r(pairs.reduce((s, p) => s + Math.abs(p.aiCommercial - p.fCommercial), 0) / n),
    meanDiffAesthetic: r(pairs.reduce((s, p) => s + (p.aiAesthetic - p.fAesthetic), 0) / n),
    meanDiffCommercial: r(pairs.reduce((s, p) => s + (p.aiCommercial - p.fCommercial), 0) / n),
  };
}

export function computeAlignment(args: {
  aiEvaluations: AiEval[];
  founderEvaluations: FounderEval[];
  preferences: Tables<"ArtworkPairwisePreference">[];
  productLineOfProject: Record<string, string>;
  minSamples: number;
}): Alignment {
  const eligible = args.aiEvaluations.filter((e) => e.status === "COMPLETED" && e.independent && e.provider !== "MOCK");
  const firstFounder = new Map<string, FounderEval>();
  for (const f of [...args.founderEvaluations].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) if (!firstFounder.has(f.versionId)) firstFounder.set(f.versionId, f);
  const pairs: AlignmentPair[] = [];
  const used = new Set<string>();
  for (const e of [...eligible].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const f = firstFounder.get(e.versionId);
    const k = `${e.versionId}|${e.provider}`;
    if (!f || e.createdAt >= f.createdAt || used.has(k)) continue;
    used.add(k);
    pairs.push({ versionId: e.versionId, provider: e.provider, productLine: args.productLineOfProject[e.projectId] ?? "?", aiAesthetic: e.aestheticScore!, aiCommercial: e.commercialScore!, fAesthetic: f.aestheticScore, fCommercial: f.commercialScore, aiConfidence: e.confidence });
  }
  const by = (key: (p: AlignmentPair) => string) => {
    const m: Record<string, AlignmentPair[]> = {};
    for (const p of pairs) (m[key(p)] ??= []).push(p);
    return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, group(v)]));
  };
  const confidence: Record<string, number> = {};
  for (const p of pairs) confidence[p.aiConfidence ?? "?"] = (confidence[p.aiConfidence ?? "?"] ?? 0) + 1;
  // Pairwise: founder A/B choice vs the AI ordering (mean of the two scores, earliest independent AI evaluation per version).
  const aiScore = new Map<string, number>();
  for (const e of [...eligible].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) if (!aiScore.has(e.versionId)) aiScore.set(e.versionId, (e.aestheticScore! + e.commercialScore!) / 2);
  let comparable = 0;
  let agreed = 0;
  let bothOrNeither = 0;
  for (const p of args.preferences) {
    if (p.preference === "BOTH" || p.preference === "NEITHER") {
      bothOrNeither++;
      continue;
    }
    const a = aiScore.get(p.versionAId);
    const b = aiScore.get(p.versionBId);
    if (a === undefined || b === undefined || a === b) continue;
    comparable++;
    if ((a > b ? "A" : "B") === p.preference) agreed++;
  }
  return {
    enoughData: pairs.length >= args.minSamples,
    minSamples: args.minSamples,
    overall: group(pairs),
    byProvider: by((p) => p.provider),
    byProductLine: by((p) => p.productLine),
    confidence,
    pairwise: { comparable, agreed, rate: comparable ? Math.round((agreed / comparable) * 1000) / 10 : null, bothOrNeither },
    pairs,
  };
}
