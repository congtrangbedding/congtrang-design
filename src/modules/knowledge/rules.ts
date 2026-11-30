import type { HomiesClient } from "@/lib/supabase/types";
import type { RuleStatusCode } from "./constants";
import { DomainError, assertOk } from "./errors";
import {
  fieldErrors,
  ruleContentSchema,
  ruleRevisionSchema,
  type RuleContentInput,
  type RuleRevisionInput,
} from "./schemas";

const RULE_SELECT =
  "*, productLines:ProductLine(id, code, nameVi, sortOrder), sourceEvaluations:ExpertEvaluation(id, code, referenceArtwork:ReferenceArtwork(id, title))";

async function fetchVersion(client: HomiesClient, id: string) {
  const rule = assertOk(await client.from("ExpertRule").select(RULE_SELECT).eq("id", id).single());
  return { ...rule, productLines: [...rule.productLines].sort((a, b) => a.sortOrder - b.sortOrder) };
}

/** Creates a founder-authored rule. New rules start as PROPOSED until explicitly approved. */
export async function createRule(client: HomiesClient, input: RuleContentInput) {
  const parsed = ruleContentSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Quy tắc chưa hợp lệ.", fieldErrors(parsed.error));
  const d = parsed.data;
  const row = assertOk(
    await client
      .rpc("create_rule", {
        p_statement: d.statement,
        p_rationale: d.rationale,
        p_product_line_codes: d.productLineCodes,
        p_source_evaluation_ids: d.sourceEvaluationIds,
      })
      .single(),
  );
  return fetchVersion(client, row.id);
}

/**
 * Edits a rule by creating a new immutable version. Editing changes business knowledge, so
 * a CONFIRMED rule returns to PROPOSED and needs re-approval. ARCHIVED rules cannot be edited.
 */
export async function reviseRule(client: HomiesClient, ruleCode: string, input: RuleRevisionInput) {
  const parsed = ruleRevisionSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Quy tắc chưa hợp lệ.", fieldErrors(parsed.error));
  const d = parsed.data;
  const row = assertOk(
    await client
      .rpc("revise_rule", {
        p_rule_code: ruleCode,
        p_statement: d.statement,
        p_change_note: d.changeNote,
        p_rationale: d.rationale,
        p_product_line_codes: d.productLineCodes,
        p_source_evaluation_ids: d.sourceEvaluationIds,
      })
      .single(),
  );
  return fetchVersion(client, row.id);
}

async function setStatus(client: HomiesClient, ruleCode: string, status: RuleStatusCode) {
  const row = assertOk(await client.rpc("set_rule_status", { p_rule_code: ruleCode, p_status: status }).single());
  return fetchVersion(client, row.id);
}

/** Founder approval: PROPOSED → CONFIRMED. */
export function approveRule(client: HomiesClient, ruleCode: string) {
  return setStatus(client, ruleCode, "CONFIRMED");
}

export function archiveRule(client: HomiesClient, ruleCode: string) {
  return setStatus(client, ruleCode, "ARCHIVED");
}

export async function listCurrentRules(
  client: HomiesClient,
  filter: { status?: RuleStatusCode; productLine?: string } = {},
) {
  let query = client.from("ExpertRule").select(RULE_SELECT).eq("isCurrent", true).order("ruleCode");
  if (filter.status) query = query.eq("status", filter.status);
  const rows = assertOk(await query);
  return rows
    .map((r) => ({ ...r, productLines: [...r.productLines].sort((a, b) => a.sortOrder - b.sortOrder) }))
    .filter((r) => !filter.productLine || r.productLines.some((p) => p.code === filter.productLine));
}

export async function getRuleHistory(client: HomiesClient, ruleCode: string) {
  const rows = assertOk(
    await client.from("ExpertRule").select(RULE_SELECT).eq("ruleCode", ruleCode).order("version", { ascending: false }),
  );
  return rows.map((r) => ({ ...r, productLines: [...r.productLines].sort((a, b) => a.sortOrder - b.sortOrder) }));
}
