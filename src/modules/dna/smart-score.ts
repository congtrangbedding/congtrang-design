/**
 * HOMIES SMART SCORE (reference scoring, Lean edition). Pure and client-safe.
 *
 * Five criteria, 100 points. The weights are initial DESIGN ASSUMPTIONS, not calibrated sales-prediction weights.
 * The total is always computed here from the criterion scores; an AI-provided total is never accepted (the schema has
 * no total field). A missing criterion (null) is never treated as zero: the result is PARTIAL, shows its coverage and
 * gets no official rank. This scores REFERENCE images only; it is not the Phase 04 production-artwork evaluation.
 */

/**
 * V3.0 (Phase 05.3, Core Rules V3.0): four criteria = HM-R01..HM-R04 (soft rules). Learning value is a short comment
 * only (learningNotes), no longer scored. Earlier scores keep their own rubric version and are never re-scored or
 * compared directly with V3.0 scores.
 */
export const SMART_RUBRIC_VERSION = "smart-3.0";

export const SMART_CRITERIA = [
  { key: "visualImpact", rule: "HM-R01", label: "Sức hút thị giác", max: 30, hint: "Ấn tượng đầu tiên, tương phản màu, sức hút ở ảnh thu nhỏ trên sàn TMĐT." },
  { key: "artisticQuality", rule: "HM-R02", label: "Chất lượng thẩm mỹ", max: 20, hint: "Bố cục, minh hoạ, chữ hoặc ngôn ngữ hình ảnh." },
  { key: "creativeDifferentiation", rule: "HM-R03", label: "Sáng tạo khác biệt", max: 20, hint: "Đặc điểm thị giác riêng, độ mới lạ cảm nhận được qua hình." },
  { key: "commercialPotential", rule: "HM-R04", label: "Tiềm năng thương mại", max: 30, hint: "Giả thuyết AI từ hình ảnh (chưa có dữ liệu bán hàng): khách hàng mục tiêu, động lực mua, mùa vụ, thị trường Việt Nam." },
] as const;

/** Historical rubric definitions (read-only, for display and audit). */
export const SMART_RUBRIC_HISTORY: Record<string, { key: string; label: string; max: number }[]> = {
  "smart-1.0": [
    { key: "visualImpact", label: "Sức hút thị giác", max: 25 },
    { key: "artisticQuality", label: "Chất lượng nghệ thuật", max: 20 },
    { key: "creativeDifferentiation", label: "Sáng tạo và khác biệt", max: 20 },
    { key: "commercialPotential", label: "Tiềm năng thương mại", max: 25 },
    { key: "learningValue", label: "Giá trị học hỏi", max: 10 },
  ],
};
export const isCurrentRubric = (v: string | null | undefined) => v === SMART_RUBRIC_VERSION;

export type SmartCriterionKey = (typeof SMART_CRITERIA)[number]["key"];
export type CriterionInput = { score: number | null; reason: string };
export type SmartScoreInput = Record<SmartCriterionKey, CriterionInput>;

export const SMART_MAX_TOTAL = SMART_CRITERIA.reduce((s, c) => s + c.max, 0);

export type SmartRank = "S" | "A" | "B" | "C" | "D";

export const RANK_BANDS: { rank: SmartRank; min: number; max: number; recommendation: string }[] = [
  { rank: "S", min: 95, max: 100, recommendation: "Ứng viên tham chiếu xuất sắc." },
  { rank: "A", min: 85, max: 94, recommendation: "Ưu tiên xem xét và lưu." },
  { rank: "B", min: 75, max: 84, recommendation: "Tham chiếu học hỏi có chọn lọc." },
  { rank: "C", min: 65, max: 74, recommendation: "Xem lại giá trị học hỏi cụ thể." },
  { rank: "D", min: 0, max: 64, recommendation: "Xem lại giá trị học hỏi cụ thể." },
];

/**
 * Commercial potential judged from an image alone is a hypothesis: sales, bestseller status, popularity, trends,
 * legal exclusivity and manufacturing quality are never verified by this score.
 */
export const COMMERCIAL_EVIDENCE = "AI_HYPOTHESIS" as const;
export const COMMERCIAL_VERIFICATION = "UNVERIFIED" as const;

export function rankFor(total: number): SmartRank {
  return (RANK_BANDS.find((b) => total >= b.min && total <= b.max) ?? RANK_BANDS[RANK_BANDS.length - 1]!).rank;
}

export function recommendationFor(rank: SmartRank): string {
  return RANK_BANDS.find((b) => b.rank === rank)!.recommendation;
}

export type ComputedSmartScore = {
  rubricVersion: string;
  criteria: { key: SmartCriterionKey; rule?: string; label: string; max: number; score: number | null; reason: string }[];
  complete: boolean;
  /** Sum of all criteria; null when any criterion is missing. */
  total: number | null;
  /** Sum of the available criteria (equals total when complete). */
  available: number;
  /** Sum of the weights of the available criteria. */
  availableWeight: number;
  /** availableWeight / 100 (0..1). */
  coverage: number;
  /** Official rank only for a complete evaluation. */
  rank: SmartRank | null;
  recommendation: string;
  /** smart-1.0 only (V3.0 no longer scores learning value: see learningNotes). */
  learningValue: number | null;
};

export class SmartScoreError extends Error {}

/** Validates each criterion against its own maximum (integers only) and computes totals. Throws on any out-of-range score. */
export function computeSmartScore(input: SmartScoreInput): ComputedSmartScore {
  const criteria = SMART_CRITERIA.map((c) => {
    const v = input[c.key];
    if (!v) throw new SmartScoreError(`Thiếu tiêu chí ${c.key}.`);
    const score = v.score;
    if (score !== null && (!Number.isInteger(score) || score < 0 || score > c.max)) {
      throw new SmartScoreError(`${c.key}: điểm ${score} ngoài khoảng 0–${c.max}.`);
    }
    return { key: c.key, rule: c.rule, label: c.label, max: c.max, score, reason: v.reason };
  });
  const scored = criteria.filter((c) => c.score !== null);
  const available = scored.reduce((s, c) => s + (c.score as number), 0);
  const availableWeight = scored.reduce((s, c) => s + c.max, 0);
  const complete = scored.length === criteria.length;
  const total = complete ? available : null;
  const rank = total !== null ? rankFor(total) : null;
  return {
    rubricVersion: SMART_RUBRIC_VERSION,
    criteria,
    complete,
    total,
    available,
    availableWeight,
    coverage: Math.round((availableWeight / SMART_MAX_TOTAL) * 1000) / 1000,
    rank,
    recommendation: rank ? recommendationFor(rank) : "Chưa đủ dữ liệu để xếp hạng: một số tiêu chí chưa được chấm.",
    learningValue: null,
  };
}

/** Library score filter buckets (complete evaluations only, except "none"). */
export const SCORE_FILTERS = [
  { value: "s", label: "95–100", min: 95, max: 100 },
  { value: "a", label: "85–94", min: 85, max: 94 },
  { value: "b", label: "75–84", min: 75, max: 84 },
  { value: "duoi75", label: "Dưới 75", min: 0, max: 74 },
] as const;
export type ScoreFilter = (typeof SCORE_FILTERS)[number]["value"] | "chua";

export type ScoreSummary = {
  total: number | null;
  available: number;
  coverage: number;
  rank: SmartRank | null;
  learningValue: number | null;
  confidence: string | null;
  createdAt: string;
  imageStale?: boolean;
  /** Rubric of this score. Only the CURRENT rubric takes part in score bands and score sorting. */
  rubricVersion?: string | null;
} | null;

/** A score of an older rubric is never compared with V3.0 scores (no conversion method exists). */
const current = (s: ScoreSummary) => (s && (s.rubricVersion === undefined || isCurrentRubric(s.rubricVersion)) ? s : null);

export function matchesScoreFilter(s0: ScoreSummary, f: ScoreFilter | undefined): boolean {
  if (!f) return true;
  const s = current(s0);
  if (f === "chua") return s === null;
  const band = SCORE_FILTERS.find((b) => b.value === f);
  if (!band || !s || s.total === null) return false;
  return s.total >= band.min && s.total <= band.max;
}

/** "hoc" (learning value) is kept for old links only: V3.0 does not score learning value, so it sorts by date. */
export type ScoreSort = "moi" | "diem" | "hoc";

/** Sorting keeps complete rankings separate: incomplete or missing scores always come after complete ones. */
export function compareByScore<T extends { createdAt: string }>(sort: ScoreSort, a: T & { score: ScoreSummary }, b: T & { score: ScoreSummary }): number {
  if (sort === "moi" || sort === "hoc") return b.createdAt.localeCompare(a.createdAt);
  const key = (s: ScoreSummary) => current(s)?.total ?? null;
  const ka = key(a.score);
  const kb = key(b.score);
  if (ka === null && kb === null) return b.createdAt.localeCompare(a.createdAt);
  if (ka === null) return 1;
  if (kb === null) return -1;
  return kb - ka || b.createdAt.localeCompare(a.createdAt);
}
