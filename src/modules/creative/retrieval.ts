/**
 * Lightweight, explainable knowledge retrieval (no vectors, no embeddings).
 * Pure functions: given candidate references/rules and a project, pick the most relevant
 * Golden / positive / negative references and confirmed rules, with Vietnamese reasons.
 */
import type { Classification, ConfidenceLevel } from "@/modules/knowledge/constants";

export type RetrievalLimits = { golden: number; positive: number; negative: number; rules: number };
export const DEFAULT_RETRIEVAL_LIMITS: RetrievalLimits = { golden: 3, positive: 3, negative: 2, rules: 10 };

export type CandidateEvaluation = {
  id: string;
  code: string | null;
  evaluatorType: "FOUNDER" | "AI_HISTORICAL";
  aestheticScore: number | null;
  commercialScore: number | null;
  overallScore: number | null;
  confidence: ConfidenceLevel | null;
  comment: string | null;
  positiveSignals: string[];
  negativeSignals: string[];
  createdAt: string;
};

export type CandidateReference = {
  id: string;
  title: string;
  classification: Classification;
  goldenCode: string | null;
  productLineCode: string;
  collection: string | null;
  style: string | null;
  tags: string[];
  /** V1.0.1 DNA fields: present only after the founder confirmed them (unconfirmed AI suggestions never appear here). */
  secondaryStyles?: string[];
  mainSubject?: string | null;
  decorativeMotifs?: string[];
  imageStatus: "AWAITING_UPLOAD" | "UPLOADED";
  previewKey: string | null;
  evaluations: CandidateEvaluation[];
};

export type CandidateRule = {
  id: string;
  ruleCode: string;
  statement: string;
  rationale: string | null;
  status: "PROPOSED" | "CONFIRMED" | "ARCHIVED";
  productLineCodes: string[];
};

export type RetrievalProject = {
  productLineCode: string;
  collectionName?: string | null;
  theme: string;
  name?: string | null;
  preferredStyle?: string | null;
};

export type ScoredReference = CandidateReference & { score: number; reasons: string[] };
export type ScoredRule = CandidateRule & { score: number; reasons: string[] };

export type RetrievalResult = {
  golden: ScoredReference[];
  positive: ScoredReference[];
  negative: ScoredReference[];
  rules: ScoredRule[];
  excludedProposedRules: number;
};

const CONFIDENCE_BONUS: Record<ConfidenceLevel, number> = { VERY_HIGH: 6, HIGH: 4, MEDIUM: 2, LOW: 0 };

/** Lower-case NFC word tokens (≥ 2 chars) for overlap matching. */
export function tokens(...values: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  for (const v of values) {
    if (!v) continue;
    for (const t of v.normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (t.length >= 2) out.add(t);
  }
  return out;
}

function latestFounder(ref: CandidateReference): CandidateEvaluation | undefined {
  return [...ref.evaluations]
    .filter((e) => e.evaluatorType === "FOUNDER")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

export function scoreReference(ref: CandidateReference, project: RetrievalProject): { score: number; reasons: string[]; related: boolean } {
  const reasons: string[] = [];
  let score = 0;
  let related = false;

  if (ref.productLineCode === project.productLineCode) {
    score += 40;
    related = true;
    reasons.push("Cùng dòng sản phẩm");
  }
  const col = project.collectionName?.trim().toLowerCase();
  const refCol = ref.collection?.trim().toLowerCase();
  if (col && refCol && (col === refCol || col.includes(refCol) || refCol.includes(col))) {
    score += 25;
    related = true;
    reasons.push(`Cùng bộ sưu tập “${ref.collection}”`);
  }
  const projectWords = tokens(project.theme, project.collectionName, project.name, project.preferredStyle);
  const tagHits = ref.tags.filter((t) => [...tokens(t)].some((w) => projectWords.has(w)));
  if (tagHits.length) {
    score += Math.min(24, tagHits.length * 6);
    related = true;
    reasons.push(`Thẻ liên quan: ${tagHits.join(", ")}`);
  }
  const projectStyle = tokens(project.preferredStyle);
  if (ref.style && project.preferredStyle && [...tokens(ref.style)].some((w) => projectStyle.has(w))) {
    score += 8;
    reasons.push("Phong cách tương đồng");
  } else if (project.preferredStyle && (ref.secondaryStyles ?? []).some((s) => [...tokens(s)].some((w) => projectStyle.has(w)))) {
    score += 4;
    reasons.push("Phong cách phụ tương đồng (đã xác nhận)");
  }
  const dnaHits = [ref.mainSubject, ...(ref.decorativeMotifs ?? [])].filter((v): v is string => Boolean(v) && [...tokens(v)].some((w) => projectWords.has(w)));
  if (dnaHits.length) {
    score += Math.min(10, dnaHits.length * 5);
    related = true;
    reasons.push(`Chủ thể / hoạ tiết liên quan (đã xác nhận): ${dnaHits.join(", ")}`);
  }
  const f = latestFounder(ref);
  if (f && f.aestheticScore !== null && f.commercialScore !== null) {
    const avg = (f.aestheticScore + f.commercialScore) / 2;
    score += avg / 10;
    reasons.push(`Nhà sáng lập chấm ${f.aestheticScore}/${f.commercialScore}`);
    if (f.confidence) score += CONFIDENCE_BONUS[f.confidence];
  }
  return { score: Math.round(score * 10) / 10, reasons, related };
}

export function scoreRule(rule: CandidateRule, project: RetrievalProject): { score: number; reasons: string[]; applicable: boolean } {
  if (rule.status !== "CONFIRMED") return { score: 0, reasons: [], applicable: false };
  const reasons: string[] = [];
  let score = 0;
  if (rule.productLineCodes.includes(project.productLineCode)) {
    score += 20;
    reasons.push("Áp dụng cho dòng sản phẩm này");
  } else if (rule.productLineCodes.length === 0) {
    score += 10;
    reasons.push("Quy tắc chung (mọi dòng sản phẩm)");
  } else {
    return { score: 0, reasons: [], applicable: false };
  }
  const overlap = [...tokens(rule.statement)].filter((w) => tokens(project.theme, project.preferredStyle).has(w)).length;
  if (overlap) {
    score += Math.min(10, overlap * 2);
    reasons.push("Liên quan tới chủ đề");
  }
  return { score, reasons, applicable: true };
}

/**
 * Golden: same product line or same collection only (a SEASONAL golden never becomes a universal
 * standard). Positive: related by line, collection or tags. Negative: same product line only.
 */
export function retrieveKnowledge(
  project: RetrievalProject,
  references: CandidateReference[],
  rules: CandidateRule[],
  limits: RetrievalLimits = DEFAULT_RETRIEVAL_LIMITS,
): RetrievalResult {
  const scored = references.map((r) => ({ ...r, ...scoreReference(r, project) }));
  const byScore = (a: { score: number; title: string }, b: { score: number; title: string }) =>
    b.score - a.score || a.title.localeCompare(b.title);
  const strip = ({ related: _r, ...rest }: (typeof scored)[number]): ScoredReference => rest;

  const golden = scored
    .filter((r) => r.classification === "GOLDEN_REFERENCE" && (r.productLineCode === project.productLineCode || r.reasons.some((x) => x.startsWith("Cùng bộ sưu tập"))))
    .sort(byScore)
    .slice(0, limits.golden)
    .map(strip);
  const positive = scored
    .filter((r) => r.classification === "POSITIVE_REFERENCE" && r.related)
    .sort(byScore)
    .slice(0, limits.positive)
    .map(strip);
  const negative = scored
    .filter((r) => r.classification === "NEGATIVE_REFERENCE" && r.productLineCode === project.productLineCode)
    .sort(byScore)
    .slice(0, limits.negative)
    .map(strip);

  const ruleScored = rules.map((r) => ({ ...r, ...scoreRule(r, project) }));
  const chosenRules = ruleScored
    .filter((r) => r.applicable)
    .sort((a, b) => b.score - a.score || a.ruleCode.localeCompare(b.ruleCode))
    .slice(0, limits.rules)
    .map(({ applicable: _a, ...rest }) => rest);

  return {
    golden,
    positive,
    negative,
    rules: chosenRules,
    excludedProposedRules: rules.filter((r) => r.status === "PROPOSED").length,
  };
}
