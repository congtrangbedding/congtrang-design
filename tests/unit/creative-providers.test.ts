import { describe, expect, it, vi } from "vitest";
import { DEFAULT_AI_SETTINGS } from "@/modules/creative/ai-settings";
import { GeminiCreativeProvider } from "@/modules/creative/providers/gemini";
import { MockCreativeProvider } from "@/modules/creative/providers/mock";
import { OpenAICreativeProvider } from "@/modules/creative/providers/openai";
import { providerStatuses } from "@/modules/creative/providers/registry";
import { ProviderError, type StructuredRequest } from "@/modules/creative/providers/types";

// No network: the official SDK clients are replaced by fakes. No paid API is ever called in tests.
const req: StructuredRequest = {
  system: "s",
  user: "u",
  images: [{ referenceId: "r1", label: "Dê", mimeType: "image/webp", base64: "AAAA" }],
  schemaName: "x",
  jsonSchema: { type: "object" },
  maxOutputTokens: 1000,
  timeoutMs: 5000,
};

describe("OpenAICreativeProvider", () => {
  it("is not configured without key or model", async () => {
    expect(new OpenAICreativeProvider(undefined, "m").notConfiguredReason).toMatch(/OPENAI_API_KEY/);
    expect(new OpenAICreativeProvider("k", null).notConfiguredReason).toMatch(/model/);
    await expect(new OpenAICreativeProvider(undefined, "m").generate(req)).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });

  it("sends structured-output request with images and returns text + token usage", async () => {
    const create = vi.fn().mockResolvedValue({ output_text: '{"ok":true}', model: "m-2026", usage: { input_tokens: 10, output_tokens: 20 } });
    const p = new OpenAICreativeProvider("k", "m", { create } as never);
    const r = await p.generate(req);
    expect(r).toMatchObject({ text: '{"ok":true}', model: "m-2026", inputTokens: 10, outputTokens: 20 });
    const [body, opts] = create.mock.calls[0]!;
    expect(body.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(JSON.stringify(body.input)).toContain("data:image/webp;base64,AAAA");
    // Hotfix: no SDK retries (a timed-out request may be billed) and the configured reasoning effort (never "none").
    expect(opts).toMatchObject({ timeout: 5000, maxRetries: 0 });
    expect(body.reasoning).toEqual({ effort: "low" });
  });

  it.each([
    [{ status: 401, message: "bad key" }, "AUTH"],
    [{ status: 429, message: "slow down" }, "RATE_LIMIT"],
    [{ name: "APIConnectionTimeoutError", message: "Request timed out." }, "TIMEOUT"],
    [{ status: 404, message: "model not found" }, "MODEL_NOT_FOUND"],
    [{ status: 400, message: "bad input" }, "BAD_REQUEST"],
  ])("maps SDK error %o to %s (never to a mock result)", async (err, code) => {
    const p = new OpenAICreativeProvider("k", "m", { create: vi.fn().mockRejectedValue(Object.assign(new Error(err.message), err)) } as never);
    const e = await p.generate(req).catch((x) => x);
    expect(e).toBeInstanceOf(ProviderError);
    expect(e.code).toBe(code);
  });

  it("treats an empty response as an error", async () => {
    const p = new OpenAICreativeProvider("k", "m", { create: vi.fn().mockResolvedValue({ output_text: "" }) } as never);
    await expect(p.generate(req)).rejects.toMatchObject({ code: "EMPTY" });
  });
});

describe("GeminiCreativeProvider", () => {
  it("sends JSON-schema request with inline images and returns usage (incl. thinking tokens)", async () => {
    const generateContent = vi.fn().mockResolvedValue({ text: "{}", modelVersion: "g-1", usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 7, thoughtsTokenCount: 3 } });
    const p = new GeminiCreativeProvider("k", "g", { generateContent } as never);
    const r = await p.generate(req);
    expect(r).toMatchObject({ text: "{}", model: "g-1", inputTokens: 5, outputTokens: 10 });
    const arg = generateContent.mock.calls[0]![0];
    expect(arg.config).toMatchObject({ responseMimeType: "application/json", responseJsonSchema: { type: "object" }, maxOutputTokens: 1000, httpOptions: { retryOptions: { attempts: 1 } } });
    expect(JSON.stringify(arg.contents)).toContain('"inlineData":{"mimeType":"image/webp","data":"AAAA"}');
  });

  it("reports safety blocks", async () => {
    const p = new GeminiCreativeProvider("k", "g", { generateContent: vi.fn().mockResolvedValue({ promptFeedback: { blockReason: "SAFETY" } }) } as never);
    await expect(p.generate(req)).rejects.toMatchObject({ code: "SAFETY" });
  });
});

describe("MockCreativeProvider and status", () => {
  it("only returns the supplied deterministic mock output", async () => {
    const r = await new MockCreativeProvider().generate({ ...req, mock: () => ({ a: 1 }) });
    expect(JSON.parse(r.text)).toEqual({ a: 1 });
    await expect(new MockCreativeProvider().generate(req)).rejects.toBeInstanceOf(ProviderError);
  });

  it("status never exposes keys and requires model + pricing for paid providers", () => {
    const env = { OPENAI_API_KEY: "sk-secret-value", GEMINI_API_KEY: "" } as unknown as NodeJS.ProcessEnv;
    const s = providerStatuses({ ...DEFAULT_AI_SETTINGS, openai: { model: "m", inputVndPer1M: null, outputVndPer1M: null, reasoningEffort: "low" } }, env);
    expect(JSON.stringify(s)).not.toContain("sk-secret-value");
    expect(s.find((x) => x.id === "OPENAI")).toMatchObject({ ready: false, priced: false });
    expect(s.find((x) => x.id === "GEMINI")?.note).toMatch(/GEMINI_API_KEY/);
    expect(s.find((x) => x.id === "MOCK")).toMatchObject({ ready: true, isPaid: false });
  });
});
