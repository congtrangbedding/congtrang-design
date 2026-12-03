/**
 * Expert-knowledge feedback loop: AI PROPOSES rules from founder ARTWORK evaluations. Proposals are PROPOSED
 * ExpertRule versions (confirmed only by the founder in Bộ nhớ HOMIES → Quy tắc chuyên gia). Quotes must be verbatim,
 * sources must exist, one evaluation never yields a broad high-confidence rule, possible duplicates are flagged
 * (never merged) and conflicts are listed.
 */
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { getAiSettings, providerTimeoutMs } from "@/modules/creative/ai-settings";
import { recordProviderFailure } from "@/modules/creative/usage";
import { costFromUsage, estimateCostVnd } from "@/modules/creative/cost";
import { createProvider } from "@/modules/creative/providers/registry";
import type { CreativeProvider } from "@/modules/creative/providers/types";
import { tokens } from "@/modules/creative/retrieval";
import { InvalidAiOutputError, parseJsonOutput } from "@/modules/creative/validate";
import { ARTWORK_RULES_JSON_SCHEMA, ARTWORK_RULES_LIMITS, artworkRuleProposalsSchema, type ArtworkRuleProposals } from "./schemas";

export type ArtworkEvaluationForRules = {
  id: string;
  productLineCode: string;
  designCode: string;
  aestheticScore: number;
  commercialScore: number;
  confidence: string;
  firstImpression: string | null;
  commercialRationale: string | null;
  comments: string | null;
  positiveSignals: string[];
  negativeSignals: string[];
};
type ExistingRule = { ruleCode: string; statement: string; status: string };
export type RuleDeps = { providerFactory?: (id: "MOCK" | "OPENAI" | "GEMINI") => CreativeProvider };

const RANK = { LOW: 0, MEDIUM: 1, HIGH: 2 } as const;
export const DUPLICATE_SIMILARITY = 0.5;

export function ruleSimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  const inter = [...ta].filter((t) => tb.has(t)).length;
  return inter / (ta.size + tb.size - inter);
}

const commentsOf = (e: ArtworkEvaluationForRules) => [e.firstImpression, e.commercialRationale, e.comments].filter(Boolean).join("\n").normalize("NFC");

export function validateArtworkRuleProposals(raw: unknown, evaluations: ArtworkEvaluationForRules[], existing: ExistingRule[]) {
  const parsed = artworkRuleProposalsSchema.safeParse(raw);
  if (!parsed.success) throw new InvalidAiOutputError(`Đề xuất quy tắc không đúng cấu trúc: ${parsed.error.issues.slice(0, 4).map((i) => i.path.join(".")).join(", ")}`);
  const byId = new Map(evaluations.map((e) => [e.id, e]));
  const out: (ArtworkRuleProposals["rules"][number] & { possibleDuplicates: { ruleCode: string; similarity: number }[] })[] = [];
  for (const r of parsed.data.rules) {
    const sources = [...new Set(r.sourceEvaluationIds.filter((id) => byId.has(id)))];
    if (!sources.length) continue;
    const text = sources.map((id) => commentsOf(byId.get(id)!)).join("\n");
    const supportingComments = r.supportingComments.filter((q) => q.trim() && text.includes(q.normalize("NFC").trim()));
    let { confidence, productLineCodes, uncertainty } = r;
    if (sources.length === 1) {
      if (RANK[confidence] > RANK.MEDIUM) confidence = "MEDIUM";
      productLineCodes = [byId.get(sources[0]!)!.productLineCode as (typeof productLineCodes)[number]];
      uncertainty = `${uncertainty} (Chỉ dựa trên 1 đánh giá — chưa đủ để khái quát.)`;
    }
    const possibleDuplicates = existing
      .filter((x) => x.status !== "ARCHIVED")
      .map((x) => ({ ruleCode: x.ruleCode, similarity: Math.round(ruleSimilarity(`${r.title} ${r.description}`, x.statement) * 100) / 100 }))
      .filter((x) => x.similarity >= DUPLICATE_SIMILARITY);
    out.push({ ...r, sourceEvaluationIds: sources, supportingComments, confidence, productLineCodes, uncertainty, possibleDuplicates });
  }
  return out;
}

function prompt(evaluations: ArtworkEvaluationForRules[], existing: ExistingRule[]) {
  return {
    system: `You analyse the HOMIES founder's evaluations of generated rug ARTWORKS and PROPOSE candidate design rules.
- Proposals are hypotheses for the founder to approve; never confirmed automatically.
- Do not overgeneralise: one evaluation → LOW or MEDIUM confidence, only that artwork's product line; state scope limitations.
- supportingComments must be verbatim quotes from the founder text provided.
- sourceEvaluationIds only from the input. List potential conflicts with existing rules instead of merging them.
- Never claim sales performance or legal exclusivity as fact. Write in Vietnamese.`,
    user: `FOUNDER ARTWORK EVALUATIONS (JSON):\n${JSON.stringify(evaluations, null, 2)}\n\nEXISTING RULES:\n${JSON.stringify(existing, null, 2)}\n\nTASK: Propose up to 5 rules.\n\n${ARTWORK_RULES_LIMITS}`,
  };
}

function mockProposals(evaluations: ArtworkEvaluationForRules[]): ArtworkRuleProposals {
  const e = evaluations[0]!;
  const quote = (e.comments ?? e.firstImpression ?? e.commercialRationale ?? "").slice(0, 80);
  return {
    rules: [
      {
        title: "MOCK — quy tắc thử nghiệm",
        description: "MOCK: Ưu tiên nhân vật chính rõ ràng ở trung tâm (dữ liệu thử, không phải AI thật).",
        productLineCodes: [e.productLineCode as "SEASONAL"],
        styles: [],
        sourceEvaluationIds: [e.id],
        supportingComments: quote ? [quote] : [],
        positiveExamples: [e.designCode],
        negativeExamples: [],
        scopeLimitations: "MOCK",
        potentialConflicts: [],
        confidence: "LOW",
        uncertainty: "MOCK",
        reasoning: "MOCK",
      },
    ],
  };
}

export async function loadEvaluationsForRules(client: HomiesClient, ids: string[]): Promise<ArtworkEvaluationForRules[]> {
  if (!ids.length) throw new DomainError("Hãy chọn ít nhất một đánh giá artwork.");
  const rows = assertOk(
    await client
      .from("FounderArtworkEvaluation")
      .select("*, project:DesignProject!FounderArtworkEvaluation_projectId_fkey(productLine:ProductLine(code)), plan:ArtworkPlan!FounderArtworkEvaluation_artworkPlanId_fkey(designCode)")
      .in("id", ids),
  );
  return rows.map((r) => ({
    id: r.id,
    productLineCode: (r.project as unknown as { productLine: { code: string } }).productLine.code,
    designCode: (r.plan as unknown as { designCode: string }).designCode,
    aestheticScore: r.aestheticScore,
    commercialScore: r.commercialScore,
    confidence: r.confidence,
    firstImpression: r.firstImpression,
    commercialRationale: r.commercialRationale,
    comments: r.comments,
    positiveSignals: r.positiveSignals,
    negativeSignals: r.negativeSignals,
  }));
}

export async function proposeRulesFromArtworkEvaluations(
  client: HomiesClient,
  args: { evaluationIds: string[]; providerId: "MOCK" | "OPENAI" | "GEMINI"; requestKey: string; confirmPaid: boolean },
  deps: RuleDeps = {},
) {
  const evaluations = await loadEvaluationsForRules(client, args.evaluationIds);
  const existing = assertOk(await client.from("ExpertRule").select("ruleCode, statement, status").eq("isCurrent", true));
  const settings = await getAiSettings(client);
  const provider = deps.providerFactory ? deps.providerFactory(args.providerId) : createProvider(args.providerId, settings);
  if (provider.notConfiguredReason) throw new DomainError(provider.notConfiguredReason);
  const p = prompt(evaluations, existing);
  const pricing = args.providerId === "OPENAI" ? settings.openai : args.providerId === "GEMINI" ? settings.gemini : null;
  let estimate = 0;
  if (provider.isPaid) {
    const e = pricing ? estimateCostVnd(pricing, { promptChars: p.system.length + p.user.length, images: 0, maxOutputTokens: settings.maxOutputTokens }) : null;
    if (!e) throw new DomainError("Chưa cấu hình giá cho nhà cung cấp này.");
    if (!args.confirmPaid) throw new DomainError(`Yêu cầu có tính phí (~${e.costVnd.toLocaleString("vi-VN")} VND). Hãy tích xác nhận.`);
    estimate = e.costVnd;
  }
  const { data: usage, error } = await client
    .rpc("reserve_ai_usage", { p_provider: args.providerId, p_model: provider.model ?? "", p_operation: "RULE_EXTRACTION_ARTWORK", p_project_id: null as unknown as string, p_request_key: args.requestKey, p_estimated_cost_vnd: estimate })
    .single();
  if (error) throw toDomainError(error);
  if (usage!.status === "BLOCKED") throw new DomainError(usage!.errorMessage ?? "Vượt ngân sách AI.");
  let result;
  try {
    result = await provider.generate({ system: p.system, user: p.user, images: [], schemaName: "homies_artwork_rules", jsonSchema: ARTWORK_RULES_JSON_SCHEMA, maxOutputTokens: settings.maxOutputTokens, timeoutMs: providerTimeoutMs(settings), mock: () => mockProposals(evaluations) });
  } catch (e) {
    const { message } = await recordProviderFailure(client, usage!.id, e, { paid: provider.isPaid, pricing: provider.isPaid ? pricing : null });
    throw new DomainError(message);
  }
  const cost = provider.isPaid && pricing && result.inputTokens !== null && result.outputTokens !== null ? costFromUsage(pricing, result.inputTokens, result.outputTokens) : null;
  await client.rpc("complete_ai_usage", { p_id: usage!.id, p_status: "SUCCEEDED", p_input_tokens: result.inputTokens ?? undefined, p_output_tokens: result.outputTokens ?? undefined, p_actual_cost_vnd: cost ?? undefined });
  const raw = parseJsonOutput(result.text);
  const rules = validateArtworkRuleProposals(raw, evaluations, existing);
  if (!rules.length) throw new DomainError("AI không đề xuất được quy tắc hợp lệ (nguồn không khớp). Không có gì được lưu.");
  const { data, error: sErr } = await client.rpc("save_artwork_rule_proposals", {
    p_provider: args.providerId,
    p_model: result.model,
    p_usage_log_id: usage!.id,
    p_output: raw as never,
    p_rules: rules.map((r) => ({
      ...r,
      details: { styles: r.styles, positiveExamples: r.positiveExamples, negativeExamples: r.negativeExamples, scopeLimitations: r.scopeLimitations, potentialConflicts: r.potentialConflicts, possibleDuplicates: r.possibleDuplicates },
    })) as never,
  });
  if (sErr) throw toDomainError(sErr);
  return data ?? [];
}
