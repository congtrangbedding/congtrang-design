import { describe, expect, it, vi } from "vitest";
import { DEFAULT_AI_SETTINGS, PROVIDER_TIMEOUT_CAP_SECONDS, aiSettingsSchema, providerTimeoutMs } from "@/modules/creative/ai-settings";
import { conceptsPrompt } from "@/modules/creative/ai-prompts";
import { startDeadline } from "@/modules/creative/engine";
import { callOpenAIResponses } from "@/modules/creative/providers/openai-responses";
import { createProvider } from "@/modules/creative/providers/registry";
import { ProviderError, classifyProviderError, providerErrorMessage, redact } from "@/modules/creative/providers/types";
import { createVisionProvider } from "@/modules/quality/providers";

const base = { model: "gpt-6.2-sol", system: "s", input: [{ role: "user" as const, content: [{ type: "input_text" as const, text: "u" }] }], schemaName: "x", jsonSchema: { type: "object" }, maxOutputTokens: 8000, timeoutMs: 240_000, reasoningEffort: "low" as const };
const ok = { status: "completed", output_text: '{"a":1}', model: "gpt-6.2-sol", usage: { input_tokens: 100, output_tokens: 50 }, _request_id: "req_123" };

describe("shared OpenAI Responses call", () => {
  it("sends reasoning.effort low, strict JSON schema, max_output_tokens, no SDK retries, and returns request id + duration", async () => {
    const create = vi.fn().mockResolvedValue(ok);
    const r = await callOpenAIResponses({ create } as never, base);
    const [body, opts] = create.mock.calls[0]!;
    expect(body).toMatchObject({ model: "gpt-6.2-sol", max_output_tokens: 8000, reasoning: { effort: "low" }, text: { format: { type: "json_schema", strict: true } } });
    expect(body).not.toHaveProperty("temperature");
    expect(opts).toEqual({ timeout: 240_000, maxRetries: 0 });
    expect(r).toMatchObject({ text: '{"a":1}', inputTokens: 100, outputTokens: 50, requestId: "req_123" });
    expect(typeof r.durationMs).toBe("number");
  });
  it("omits the reasoning parameter when not configured", async () => {
    const create = vi.fn().mockResolvedValue(ok);
    await callOpenAIResponses({ create } as never, { ...base, reasoningEffort: null });
    expect(create.mock.calls[0]![0]).not.toHaveProperty("reasoning");
  });
  it("an incomplete response is an INCOMPLETE error carrying billed usage (never returned as text)", async () => {
    const create = vi.fn().mockResolvedValue({ ...ok, status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output_text: '{"a":' });
    const e = (await callOpenAIResponses({ create } as never, base).catch((x) => x)) as ProviderError;
    expect(e.code).toBe("INCOMPLETE");
    expect(e.diag).toMatchObject({ inputTokens: 100, outputTokens: 50, requestId: "req_123", incompleteReason: "max_output_tokens" });
    expect(e.ambiguous).toBe(false);
  });
  it("a single attempt only: a timeout is reported once with its duration (never retried)", async () => {
    const create = vi.fn().mockRejectedValue(Object.assign(new Error("Request timed out."), { name: "APIConnectionTimeoutError" }));
    const e = (await callOpenAIResponses({ create } as never, base).catch((x) => x)) as ProviderError;
    expect(create).toHaveBeenCalledTimes(1);
    expect(e.code).toBe("TIMEOUT");
    expect(e.ambiguous).toBe(true);
    expect(e.diag.durationMs).toBeGreaterThanOrEqual(0);
  });
});

describe("error classification and Vietnamese messages", () => {
  const api = (status: number, code: string | null, message: string, param: string | null = null) => Object.assign(new Error(message), { status, code, param, requestID: "req_abc" });
  it.each([
    [api(404, "model_not_found", "The model `gpt-image-2.6-flare` does not exist or you do not have access to it."), "MODEL_NOT_FOUND"],
    [api(400, "unsupported_value", "Unsupported value: 'none' is not supported with this model.", "reasoning.effort"), "UNSUPPORTED_PARAMETER"],
    [api(400, "unsupported_parameter", "Unsupported parameter: 'temperature'.", "temperature"), "UNSUPPORTED_PARAMETER"],
    [api(401, "invalid_api_key", "Incorrect API key provided"), "AUTH"],
    [api(429, "insufficient_quota", "You exceeded your current quota"), "QUOTA"],
    [api(429, "rate_limit_exceeded", "Rate limit reached"), "RATE_LIMIT"],
    [api(400, "invalid_request_error", "Invalid schema"), "BAD_REQUEST"],
    [Object.assign(new Error("fetch failed"), { name: "APIConnectionError" }), "NETWORK"],
  ])("%s → %s", (err, code) => {
    expect(classifyProviderError(err, 1234).code).toBe(code);
  });
  it("keeps safe diagnostics (HTTP status, provider code, parameter, request id, duration) and redacts keys", () => {
    const e = classifyProviderError(api(400, "unsupported_value", "bad sk-proj-ABCDEFGHIJKLMNOP1234 value", "reasoning.effort"), 1500);
    expect(e.diag).toMatchObject({ httpStatus: 400, providerCode: "unsupported_value", param: "reasoning.effort", requestId: "req_abc", durationMs: 1500 });
    expect(e.detail).not.toContain("sk-proj-ABCDEFGHIJKLMNOP1234");
    expect(redact("key sk-abcdefghijklmnopqrstu end")).toBe("key [ẩn] end");
    const msg = providerErrorMessage(e, { paid: true });
    expect(msg).toContain("tham số reasoning.effort");
    expect(msg).toContain("request req_abc");
    expect(msg).toContain("1.5 giây");
    expect(msg).not.toContain("có thể đã tính phí");
  });
  it("ambiguous outcomes explain the billing risk and that nothing is resent", () => {
    const msg = providerErrorMessage(new ProviderError("TIMEOUT", "x", { durationMs: 240_000 }), { paid: true });
    expect(msg).toMatch(/có thể đã tính phí/);
    expect(msg).toMatch(/KHÔNG tự gửi lại/);
    expect(msg).toContain("240.0 giây");
    expect(providerErrorMessage(new ProviderError("INCOMPLETE"), { paid: true })).toMatch(/token đầu ra/);
  });
});

describe("settings, deadlines and wiring", () => {
  it("reasoning effort defaults to low, never accepts none, and old stored settings keep working", () => {
    expect(DEFAULT_AI_SETTINGS.openai.reasoningEffort).toBe("low");
    expect(aiSettingsSchema.safeParse({ openai: { model: "gpt-6.2-sol", reasoningEffort: "none" } }).success).toBe(false);
    const legacy = aiSettingsSchema.parse({ openai: { model: "gpt-6.2-sol", inputVndPer1M: 52000, outputVndPer1M: 260000 }, maxOutputTokens: 12000, timeoutSeconds: 120 });
    expect(legacy.openai.reasoningEffort).toBe("low");
  });
  it("provider timeout is capped at 240 s (function limit 300 s, application deadline 270 s)", () => {
    expect(PROVIDER_TIMEOUT_CAP_SECONDS).toBe(240);
    expect(providerTimeoutMs({ timeoutSeconds: 120 })).toBe(120_000);
    expect(providerTimeoutMs({ timeoutSeconds: 600 })).toBe(240_000);
    let t = 0;
    const d = startDeadline(270, () => t);
    t = 100_000;
    expect(d.remainingMs()).toBe(170_000);
  });
  it("the configured effort reaches both the creative and the vision OpenAI providers", async () => {
    const settings = aiSettingsSchema.parse({ openai: { model: "gpt-6.2-sol", reasoningEffort: "medium", inputVndPer1M: 1, outputVndPer1M: 1 } });
    const creative = createProvider("OPENAI", settings, { OPENAI_API_KEY: "test-key" } as unknown as NodeJS.ProcessEnv);
    expect((creative as unknown as { reasoningEffort: string }).reasoningEffort).toBe("medium");
    const saved = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "test-key";
    try {
      expect((createVisionProvider("OPENAI", settings) as unknown as { reasoningEffort: string }).reasoningEffort).toBe("medium");
    } finally {
      process.env.OPENAI_API_KEY = saved;
    }
  });
  it("the concepts prompt sends compact JSON, asks for exactly 3 concepts and no brief", () => {
    const ctx = { project: { exactTexts: ["Lộc Xuân Sum Vầy"], artworkCount: 1, widthCm: 60, heightCm: 40, aspectRatio: "3:2", shape: "RECTANGLE" }, references: [] } as never;
    const p = conceptsPrompt(ctx);
    expect(p.user).toContain('"Lộc Xuân Sum Vầy"');
    expect(p.user).toContain("exactly 3");
    expect(p.user).toContain("Do not write a Master Design Brief");
    expect(p.user).not.toMatch(/\{\n {2}"/);
  });
});
