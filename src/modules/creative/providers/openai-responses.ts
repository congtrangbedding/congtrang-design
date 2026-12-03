import type OpenAI from "openai";
import type { ReasoningEffort } from "../ai-settings";
import { ProviderError, classifyProviderError, type StructuredResult } from "./types";

export type ResponsesApi = Pick<OpenAI["responses"], "create">;
type Input = Exclude<Parameters<ResponsesApi["create"]>[0]["input"], string | undefined>;

/**
 * The single OpenAI Responses call used by every text/vision feature (Creative Director, briefs, rule extraction,
 * vision evaluation, DNA analysis):
 * - maxRetries 0 (a timed-out request may already be billed; it is reconciled, never resent automatically);
 * - `reasoning.effort` only when configured (never "none");
 * - strict JSON Schema Structured Outputs;
 * - `status: "incomplete"` is an error carrying the billed usage (an incomplete JSON is never saved);
 * - sanitized diagnostics: request id, HTTP status, provider error code, duration.
 */
export async function callOpenAIResponses(
  responses: ResponsesApi,
  args: {
    model: string;
    system: string;
    input: Input;
    schemaName: string;
    jsonSchema: Record<string, unknown>;
    maxOutputTokens: number;
    timeoutMs: number;
    reasoningEffort: ReasoningEffort | null;
  },
): Promise<StructuredResult> {
  const started = Date.now();
  // Non-streaming call: the SDK returns a Response (the Stream overload is never used here).
  let response: OpenAI.Responses.Response & { _request_id?: string | null };
  try {
    response = (await responses.create(
      {
        model: args.model,
        instructions: args.system,
        input: args.input,
        text: { format: { type: "json_schema", name: args.schemaName, schema: args.jsonSchema, strict: true } },
        max_output_tokens: args.maxOutputTokens,
        ...(args.reasoningEffort ? { reasoning: { effort: args.reasoningEffort } } : {}),
      },
      { timeout: args.timeoutMs, maxRetries: 0 },
    )) as unknown as typeof response;
  } catch (e) {
    throw classifyProviderError(e, Date.now() - started);
  }
  const durationMs = Date.now() - started;
  const requestId = response._request_id ?? null;
  const inputTokens = response.usage?.input_tokens ?? null;
  const outputTokens = response.usage?.output_tokens ?? null;
  // Reasoning tokens are part of output_tokens (billed as output); recorded separately only for transparency.
  const reasoningTokens = response.usage?.output_tokens_details?.reasoning_tokens ?? null;
  if (response.status === "incomplete") {
    const reason = response.incomplete_details?.reason ?? "unknown";
    throw new ProviderError(reason === "content_filter" ? "SAFETY" : "INCOMPLETE", `incomplete: ${reason}`, { requestId, durationMs, inputTokens, outputTokens, incompleteReason: reason });
  }
  if (response.status === "failed") {
    throw new ProviderError("UNKNOWN", response.error?.message?.slice(0, 300) ?? "failed", { requestId, durationMs, providerCode: response.error?.code ?? null, inputTokens, outputTokens });
  }
  const text = response.output_text;
  if (!text) throw new ProviderError("EMPTY", "no output_text (possible refusal)", { requestId, durationMs, inputTokens, outputTokens });
  return { text, model: response.model ?? args.model, inputTokens, outputTokens, reasoningTokens, requestId, durationMs };
}
