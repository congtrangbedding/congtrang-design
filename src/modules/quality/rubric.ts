import { z } from "zod";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";

/**
 * Product-line rubrics are versioned rows of EvaluationRubric. PROPOSED = DRAFT (expert-informed, not trained);
 * ACTIVE = approved by the founder; RETIRED = kept for history. Old versions are never edited or deleted.
 * A product line without a rubric gets NO criterion scoring (weights are never invented).
 */
export const criterionSchema = z.object({ key: z.string().min(1).max(60), label: z.string().min(1).max(120), weight: z.number().int().positive() });
export type Criterion = z.infer<typeof criterionSchema>;
export type RubricRow = Tables<"EvaluationRubric">;
export type Rubric = { id: string; version: string; status: string; criteria: Criterion[]; notes: string | null };

export const RUBRIC_STATUS_LABEL: Record<string, string> = { PROPOSED: "DRAFT — chờ nhà sáng lập duyệt", ACTIVE: "Đang áp dụng (đã duyệt)", RETIRED: "Ngừng dùng (lưu lịch sử)" };

export function parseCriteria(raw: unknown): Criterion[] {
  const parsed = z.array(criterionSchema).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

/** Validates a weight set: unique keys, positive integers, total exactly 100. */
export function validateWeights(criteria: Criterion[]): string | null {
  if (criteria.length === 0) return "Rubric cần ít nhất 1 tiêu chí.";
  if (new Set(criteria.map((c) => c.key)).size !== criteria.length) return "Mã tiêu chí bị trùng.";
  const total = criteria.reduce((s, c) => s + c.weight, 0);
  return total === 100 ? null : `Tổng trọng số phải bằng 100 (hiện là ${total}).`;
}

/** The rubric used for evaluation: the ACTIVE version, else the newest DRAFT (labelled provisional). */
export function pickRubric(rows: RubricRow[]): Rubric | null {
  const usable = rows.filter((r) => r.status !== "RETIRED").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const row = usable.find((r) => r.status === "ACTIVE") ?? usable.find((r) => r.status === "PROPOSED");
  return row ? { id: row.id, version: row.version, status: row.status, criteria: parseCriteria(row.criteria), notes: row.notes } : null;
}

export async function rubricForProductLine(client: HomiesClient, productLineId: string): Promise<Rubric | null> {
  const rows = assertOk(await client.from("EvaluationRubric").select("*").eq("productLineId", productLineId));
  return pickRubric(rows);
}

export type CriterionScore = { key: string; score: number; evidence: string };

/**
 * Validates AI criterion scores against the rubric: every criterion exactly once, integer within 0..max,
 * no unknown keys. The total is COMPUTED here (any total stated by the model is ignored).
 */
export function validateCriterionScores(rubric: Rubric | null, scores: CriterionScore[]): { criteria: (CriterionScore & { max: number; label: string })[]; total: number | null } {
  if (!rubric || rubric.criteria.length === 0) {
    if (scores.length > 0) throw new DomainError("Không có rubric cho dòng sản phẩm này nhưng kết quả có điểm tiêu chí.");
    return { criteria: [], total: null };
  }
  const seen = new Set<string>();
  const out = rubric.criteria.map((c) => {
    const s = scores.filter((x) => x.key === c.key);
    if (s.length !== 1) throw new DomainError(`Tiêu chí “${c.label}” phải có đúng 1 điểm.`);
    const v = s[0]!;
    if (!Number.isInteger(v.score) || v.score < 0 || v.score > c.weight) throw new DomainError(`Điểm tiêu chí “${c.label}” phải từ 0 đến ${c.weight} (nhận ${v.score}).`);
    seen.add(c.key);
    return { ...v, max: c.weight, label: c.label };
  });
  const unknown = scores.filter((x) => !seen.has(x.key));
  if (unknown.length) throw new DomainError(`Tiêu chí không có trong rubric: ${unknown.map((u) => u.key).join(", ")}.`);
  return { criteria: out, total: out.reduce((s, c) => s + c.score, 0) };
}

export async function listRubrics(client: HomiesClient) {
  return assertOk(await client.from("EvaluationRubric").select("*, productLine:ProductLine(code, nameVi)").order("createdAt", { ascending: false }));
}

export async function createRubricVersion(client: HomiesClient, input: { productLineCode: string; version: string; criteria: Criterion[]; notes: string | null }) {
  const err = validateWeights(input.criteria);
  if (err) throw new DomainError(err);
  if (!input.version.trim()) throw new DomainError("Hãy nhập tên phiên bản (ví dụ v0.2).");
  const { data, error } = await client
    .rpc("create_rubric_version", { p_product_line_code: input.productLineCode, p_version: input.version.trim(), p_criteria: input.criteria as never, p_notes: (input.notes ?? "") as string })
    .single();
  if (error) throw toDomainError(error);
  return data!;
}

export async function setRubricStatus(client: HomiesClient, rubricId: string, status: "ACTIVE" | "RETIRED") {
  const { data, error } = await client.rpc("set_rubric_status", { p_rubric_id: rubricId, p_status: status }).single();
  if (error) throw toDomainError(error);
  return data!;
}

/** Parses "key | label | weight" lines (Settings form). */
export function parseCriteriaLines(text: string): Criterion[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [key, label, weight] = l.split("|").map((x) => x.trim());
      return { key: key ?? "", label: label ?? "", weight: Number(weight) };
    });
}
