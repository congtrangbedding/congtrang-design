/**
 * Shared recording of provider failures and manual cost reconciliation for text / vision AI calls
 * (Creative Director, briefs, rule extraction, vision evaluation, DNA analysis). Image generation (Phase 03) keeps its
 * own attempt-level reconciliation and is excluded here.
 *
 * Billing semantics:
 * - definite failure (invalid model, unsupported parameter, auth, quota, rate limit, bad request, safety, empty):
 *   FAILED, not charged;
 * - incomplete response: the provider billed the tokens → FAILED + chargeAssumed + actual cost from reported usage;
 * - ambiguous outcome (provider timeout, application timeout, network, unknown): the row STAYS PENDING with
 *   errorCode UNKNOWN_OUTCOME. Its estimate keeps counting in the monthly budget (never assumed zero), the identical
 *   request is refused while it is pending, and a founder reconciles it from Cài đặt (charged / not charged).
 */
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { costFromUsage, type Pricing } from "./cost";
import { ProviderError, providerErrorMessage } from "./providers/types";

export const UNKNOWN_OUTCOME = "UNKNOWN_OUTCOME";
/** Operations handled by this module (image generation uses ArtworkGenerationAttempt reconciliation instead). */
const RECONCILABLE = /^(CONCEPTS|BRIEF|RULE_EXTRACTION|RULE_EXTRACTION_ARTWORK|QUALITY_EVAL_.+|DNA_ANALYSIS:.+|DNA_LEAN:.+|REGION_DETECT:.+|AUTO_BRIEF:.+)$/;
/** A pending row older than this was most likely cut off by the hosting time limit (300 s). */
export const STALE_PENDING_MINUTES = 6;

export async function recordProviderFailure(
  client: HomiesClient,
  usageId: string,
  error: unknown,
  opts: { paid: boolean; pricing: Pricing | null },
): Promise<{ err: ProviderError; message: string }> {
  const err = error instanceof ProviderError ? error : new ProviderError("UNKNOWN", error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300));
  const summary = `${err.message} ${err.summary()}`.trim().slice(0, 1000);
  const now = new Date().toISOString();
  let update: Partial<Tables<"AiUsageLog">>;
  if (err.ambiguous && opts.paid) {
    update = { errorCode: UNKNOWN_OUTCOME, errorMessage: summary };
  } else if (err.code === "INCOMPLETE" && opts.paid) {
    const i = err.diag.inputTokens ?? null;
    const o = err.diag.outputTokens ?? null;
    const cost = i !== null && o !== null && opts.pricing ? costFromUsage(opts.pricing, i, o) : null;
    update = {
      status: "FAILED",
      chargeAssumed: true,
      inputTokens: i,
      outputTokens: o,
      actualCostVnd: cost,
      ...(cost !== null ? { costStatus: "ACTUAL" as const } : {}),
      errorCode: err.code,
      errorMessage: summary,
      completedAt: now,
    };
  } else {
    update = { status: "FAILED", chargeAssumed: false, errorCode: err.code, errorMessage: summary, completedAt: now };
  }
  const { error: uErr } = await client.from("AiUsageLog").update(update).eq("id", usageId).eq("status", "PENDING");
  if (uErr) console.error("[ai-usage] failure not recorded", uErr.message);
  return { err, message: providerErrorMessage(err, { paid: opts.paid }) };
}

export type UnresolvedUsage = Pick<Tables<"AiUsageLog">, "id" | "createdAt" | "provider" | "model" | "operation" | "projectId" | "estimatedCostVnd" | "errorCode" | "errorMessage" | "requestKey"> & { reason: "UNKNOWN_OUTCOME" | "STALE" };

/** Paid text / vision requests whose billing outcome is unknown (timeouts, or cut off by the hosting time limit). */
export async function listUnresolvedUsage(client: HomiesClient): Promise<UnresolvedUsage[]> {
  const rows = assertOk(
    await client
      .from("AiUsageLog")
      .select("id, createdAt, provider, model, operation, projectId, estimatedCostVnd, errorCode, errorMessage, requestKey")
      .eq("status", "PENDING")
      .in("provider", ["OPENAI", "GEMINI"])
      .order("createdAt", { ascending: false })
      .limit(100),
  );
  const staleBefore = Date.now() - STALE_PENDING_MINUTES * 60_000;
  return rows
    .filter((r) => RECONCILABLE.test(r.operation))
    .filter((r) => r.errorCode === UNKNOWN_OUTCOME || new Date(r.createdAt).getTime() < staleBefore)
    .map((r) => ({ ...r, reason: r.errorCode === UNKNOWN_OUTCOME ? "UNKNOWN_OUTCOME" : "STALE" }));
}

/**
 * Founder reconciliation after checking the provider dashboard. Charged → counts in the monthly budget (actual cost
 * if given, otherwise the estimate); not charged → released. Only unresolved PENDING rows can be reconciled.
 */
export async function reconcileUsage(client: HomiesClient, args: { id: string; charged: boolean; actualCostVnd: number | null; note: string }) {
  if (args.actualCostVnd !== null && (!Number.isInteger(args.actualCostVnd) || args.actualCostVnd < 0 || args.actualCostVnd > 10_000_000)) {
    throw new DomainError("Chi phí thực tế phải là số nguyên VND không âm.");
  }
  const note = args.note.trim().slice(0, 300);
  if (!note) throw new DomainError("Hãy ghi nguồn đối soát (ví dụ: bảng Usage của OpenAI, ngày giờ).");
  const row = (await listUnresolvedUsage(client)).find((r) => r.id === args.id);
  if (!row) throw new DomainError("Không tìm thấy yêu cầu cần đối soát (có thể đã được đối soát).");
  const { data, error } = await client
    .from("AiUsageLog")
    .update({
      status: "FAILED",
      chargeAssumed: args.charged,
      actualCostVnd: args.charged ? args.actualCostVnd : null,
      ...(args.charged && args.actualCostVnd !== null ? { costStatus: "ACTUAL" as const } : {}),
      errorCode: args.charged ? "RECONCILED_CHARGED" : "RECONCILED_NOT_CHARGED",
      errorMessage: `${row.errorMessage ?? ""} | Đối soát: ${note}`.slice(0, 1000),
      completedAt: new Date().toISOString(),
    })
    .eq("id", args.id)
    .eq("status", "PENDING")
    .select("id");
  if (error) throw toDomainError(error);
  if (!data?.length) throw new DomainError("Yêu cầu đã được đối soát trước đó.");
}
