/**
 * LIVE (PAID) OpenAI text smoke test for the Creative Director adapter — DISABLED BY DEFAULT. One tiny request per run.
 *
 *   pnpm smoke:openai-text -- --model gpt-6.2-sol --reasoning low --input-vnd-per-1m 52000 --output-vnd-per-1m 260000 --max-cost-vnd 1000 --confirm-paid
 *
 * What it does (and does not do):
 *  - Refuses to run without --confirm-paid, --model, prices and --max-cost-vnd (your maximum for this one request).
 *  - Uses the server-side OPENAI_API_KEY from .env.local (never printed).
 *  - Checks that the key can access the model first (models.retrieve: free metadata call).
 *  - Sends ONE request through the same adapter as production (callOpenAIResponses: Responses API, strict JSON Schema,
 *    reasoning.effort, max_output_tokens, maxRetries 0) asking the model to return an exact Vietnamese text.
 *  - Prints status, request id, duration, token usage and cost; saves the same metadata (no key) under
 *    backups/live-smoke/ (git-ignored). Never writes to Supabase, never runs in test suites.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import OpenAI from "openai";
import { REASONING_EFFORTS, type ReasoningEffort } from "../src/modules/creative/ai-settings";
import { costFromUsage, estimateCostVnd } from "../src/modules/creative/cost";
import { callOpenAIResponses } from "../src/modules/creative/providers/openai-responses";
import { ProviderError, classifyProviderError, providerErrorMessage } from "../src/modules/creative/providers/types";
import { loadScriptEnv } from "./lib/env";

const EXACT = "Lộc Xuân Sum Vầy";
const MAX_OUTPUT_TOKENS = 2000;
const SCHEMA = {
  type: "object",
  properties: { exactText: { type: "string" }, oneSentenceIdea: { type: "string" } },
  required: ["exactText", "oneSentenceIdea"],
  additionalProperties: false,
};

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main() {
  const { args } = loadScriptEnv();
  const model = arg(args, "model");
  const effort = (arg(args, "reasoning") ?? "low") as ReasoningEffort;
  const inPrice = Number(arg(args, "input-vnd-per-1m"));
  const outPrice = Number(arg(args, "output-vnd-per-1m"));
  const maxCost = Number(arg(args, "max-cost-vnd"));
  if (!args.includes("--confirm-paid")) throw new Error("This makes ONE PAID request. Re-run with --confirm-paid.");
  if (!model) throw new Error("--model is required (no default model is assumed).");
  if (!REASONING_EFFORTS.includes(effort)) throw new Error(`--reasoning must be one of ${REASONING_EFFORTS.join(", ")} ("none" is rejected by GPT-6.2 Sol).`);
  if (!(inPrice > 0) || !(outPrice > 0)) throw new Error("--input-vnd-per-1m and --output-vnd-per-1m are required (from Cài đặt / the official price list).");
  if (!(maxCost > 0)) throw new Error("--max-cost-vnd <positive number> is required.");
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error("OPENAI_API_KEY is not set in .env.local.");

  const system = "You are a test endpoint. Return JSON only.";
  const user = `Return exactText exactly as given, character for character, with all Vietnamese diacritics: "${EXACT}". Then write one short Vietnamese sentence (oneSentenceIdea) describing a Tết rug idea.`;
  const estimate = estimateCostVnd({ inputVndPer1M: inPrice, outputVndPer1M: outPrice }, { promptChars: system.length + user.length, images: 0, maxOutputTokens: MAX_OUTPUT_TOKENS })!;
  console.log(`Model: ${model} · reasoning.effort: ${effort} · max_output_tokens: ${MAX_OUTPUT_TOKENS}`);
  console.log(`Conservative estimate: ~${estimate.costVnd.toLocaleString("vi-VN")} VND (your maximum: ${maxCost.toLocaleString("vi-VN")} VND)`);
  if (estimate.costVnd > maxCost) throw new Error("Estimate exceeds --max-cost-vnd. Nothing was sent.");

  const client = new OpenAI({ apiKey: key, maxRetries: 0 });
  try {
    const m = await client.models.retrieve(model);
    console.log(`Model access: OK (${m.id})`);
  } catch (e) {
    const err = classifyProviderError(e);
    throw new Error(`Model access check failed, nothing paid was sent. ${providerErrorMessage(err, { paid: false })}`);
  }

  const record: Record<string, unknown> = { at: new Date().toISOString(), model, effort, maxOutputTokens: MAX_OUTPUT_TOKENS, estimateVnd: estimate.costVnd };
  try {
    const r = await callOpenAIResponses(client.responses, {
      model,
      system,
      input: [{ role: "user", content: [{ type: "input_text", text: user }] }],
      schemaName: "homies_smoke",
      jsonSchema: SCHEMA,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      timeoutMs: 120_000,
      reasoningEffort: effort,
    });
    const parsed = JSON.parse(r.text) as { exactText: string; oneSentenceIdea: string };
    const cost = r.inputTokens !== null && r.outputTokens !== null ? costFromUsage({ inputVndPer1M: inPrice, outputVndPer1M: outPrice }, r.inputTokens, r.outputTokens) : null;
    Object.assign(record, { status: "completed", requestId: r.requestId, durationMs: r.durationMs, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costVnd: cost, exactTextMatches: parsed.exactText.normalize("NFC") === EXACT.normalize("NFC"), sample: parsed.oneSentenceIdea.slice(0, 200) });
    console.log(`Result: completed · request ${r.requestId ?? "-"} · ${((r.durationMs ?? 0) / 1000).toFixed(1)} s · tokens ${r.inputTokens}/${r.outputTokens} · ~${cost ?? "?"} VND`);
    console.log(`Exact Vietnamese text preserved: ${record.exactTextMatches ? "YES" : "NO"} ("${parsed.exactText}")`);
  } catch (e) {
    const err = e instanceof ProviderError ? e : classifyProviderError(e);
    Object.assign(record, { status: "failed", code: err.code, summary: err.summary() });
    console.error(`Result: FAILED · ${providerErrorMessage(err, { paid: true })}`);
    process.exitCode = 1;
  } finally {
    const dir = path.resolve("backups/live-smoke");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `openai-text-${Date.now()}.json`);
    await writeFile(file, JSON.stringify(record, null, 2));
    console.log(`Saved metadata (no key): ${file}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
