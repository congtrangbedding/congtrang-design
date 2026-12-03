import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import type { AiSettings, ReasoningEffort } from "@/modules/creative/ai-settings";
import { callOpenAIResponses, type ResponsesApi } from "@/modules/creative/providers/openai-responses";
import { ProviderError, classifyProviderError } from "@/modules/creative/providers/types";

/**
 * VisionEvaluationProvider: one multimodal request with the ACTUAL candidate image (+ labelled reference images) and
 * strict JSON output. Keys stay on the server. No SDK automatic retries: an ambiguous outcome is never re-sent.
 * MANUAL is not a provider class: the founder exports the package and pastes the JSON back (see evaluate.ts).
 */
export type VisionImage = { role: "CANDIDATE" | "REFERENCE"; id: string; label: string; mimeType: string; base64: string };
export type VisionRequest = {
  system: string;
  user: string;
  images: VisionImage[];
  jsonSchema: Record<string, unknown>;
  schemaName: string;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Used only by the mock provider. */
  mock?: () => unknown;
};
export type VisionResult = { text: string; model: string; inputTokens: number | null; outputTokens: number | null; reasoningTokens?: number | null; requestId?: string | null; durationMs?: number };
export type VisionProviderId = "MOCK" | "OPENAI" | "GEMINI";

export interface VisionEvaluationProvider {
  readonly id: VisionProviderId;
  readonly model: string | null;
  readonly isPaid: boolean;
  readonly notConfiguredReason: string | null;
  evaluate(req: VisionRequest): Promise<VisionResult>;
}

const imageLabel = (img: VisionImage) =>
  img.role === "CANDIDATE" ? `CANDIDATE IMAGE (the artwork to evaluate): ${img.label}` : `REFERENCE IMAGE ${img.id} (context only, not the candidate): ${img.label}`;

export class OpenAIVisionProvider implements VisionEvaluationProvider {
  readonly id = "OPENAI" as const;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  private readonly responses: ResponsesApi | null;
  private readonly reasoningEffort: ReasoningEffort | null;
  constructor(apiKey: string | undefined, readonly model: string | null, responses?: ResponsesApi, options: { reasoningEffort?: ReasoningEffort | null } = {}) {
    this.notConfiguredReason = !apiKey ? "Thiếu OPENAI_API_KEY trong biến môi trường máy chủ." : !model ? "Chưa nhập tên model OpenAI trong Cài đặt." : null;
    this.responses = responses ?? (apiKey ? new OpenAI({ apiKey, maxRetries: 0 }).responses : null);
    this.reasoningEffort = options.reasoningEffort === undefined ? "low" : options.reasoningEffort;
  }
  async evaluate(req: VisionRequest): Promise<VisionResult> {
    if (this.notConfiguredReason || !this.responses || !this.model) throw new ProviderError("NOT_CONFIGURED", this.notConfiguredReason ?? undefined);
    return callOpenAIResponses(this.responses, {
      model: this.model,
      system: req.system,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: req.user },
            ...req.images.flatMap((img) => [
              { type: "input_text" as const, text: imageLabel(img) },
              { type: "input_image" as const, image_url: `data:${img.mimeType};base64,${img.base64}`, detail: img.role === "CANDIDATE" ? ("high" as const) : ("low" as const) },
            ]),
          ],
        },
      ],
      schemaName: req.schemaName,
      jsonSchema: req.jsonSchema,
      maxOutputTokens: req.maxOutputTokens,
      timeoutMs: req.timeoutMs,
      reasoningEffort: this.reasoningEffort,
    });
  }
}

type ModelsApi = Pick<GoogleGenAI["models"], "generateContent">;
export class GeminiVisionProvider implements VisionEvaluationProvider {
  readonly id = "GEMINI" as const;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  private readonly models: ModelsApi | null;
  constructor(apiKey: string | undefined, readonly model: string | null, models?: ModelsApi) {
    this.notConfiguredReason = !apiKey ? "Thiếu GEMINI_API_KEY trong biến môi trường máy chủ." : !model ? "Chưa nhập tên model Gemini trong Cài đặt." : null;
    this.models = models ?? (apiKey ? new GoogleGenAI({ apiKey }).models : null);
  }
  async evaluate(req: VisionRequest): Promise<VisionResult> {
    if (this.notConfiguredReason || !this.models || !this.model) throw new ProviderError("NOT_CONFIGURED", this.notConfiguredReason ?? undefined);
    const started = Date.now();
    try {
      const response = await this.models.generateContent({
        model: this.model,
        contents: [{ role: "user", parts: [{ text: req.user }, ...req.images.flatMap((img) => [{ text: imageLabel(img) }, { inlineData: { mimeType: img.mimeType, data: img.base64 } }])] }],
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: req.jsonSchema,
          maxOutputTokens: req.maxOutputTokens,
          abortSignal: AbortSignal.timeout(req.timeoutMs),
          httpOptions: { timeout: req.timeoutMs, retryOptions: { attempts: 1 } },
        },
      });
      const durationMs = Date.now() - started;
      const u = response.usageMetadata;
      const inputTokens = u?.promptTokenCount ?? null;
      const outputTokens = u ? (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) : null;
      if (response.promptFeedback?.blockReason) throw new ProviderError("SAFETY", String(response.promptFeedback.blockReason), { durationMs });
      if (String(response.candidates?.[0]?.finishReason ?? "") === "MAX_TOKENS") {
        throw new ProviderError("INCOMPLETE", "incomplete: MAX_TOKENS", { durationMs, inputTokens, outputTokens, incompleteReason: "max_output_tokens" });
      }
      if (!response.text) throw new ProviderError("EMPTY", undefined, { durationMs });
      return { text: response.text, model: response.modelVersion ?? this.model, inputTokens, outputTokens, reasoningTokens: u?.thoughtsTokenCount ?? null, requestId: response.responseId ?? null, durationMs };
    } catch (e) {
      throw classifyProviderError(e, Date.now() - started);
    }
  }
}

/** Offline, deterministic, clearly labelled MOCK output (tests and demos only; never a fallback). */
export class MockVisionProvider implements VisionEvaluationProvider {
  readonly id = "MOCK" as const;
  readonly model = "mock-vision-v1";
  readonly isPaid = false;
  readonly notConfiguredReason = null;
  async evaluate(req: VisionRequest): Promise<VisionResult> {
    if (!req.images.some((i) => i.role === "CANDIDATE")) throw new ProviderError("BAD_REQUEST", "missing candidate image");
    return { text: JSON.stringify(req.mock ? req.mock() : {}), model: this.model, inputTokens: null, outputTokens: null };
  }
}

export type VisionProviderFactory = (id: VisionProviderId, settings: AiSettings) => VisionEvaluationProvider;

export const createVisionProvider: VisionProviderFactory = (id, settings) => {
  switch (id) {
    case "MOCK":
      return new MockVisionProvider();
    case "OPENAI":
      return new OpenAIVisionProvider(process.env.OPENAI_API_KEY?.trim() || undefined, settings.openai.model || null, undefined, { reasoningEffort: settings.openai.reasoningEffort });
    case "GEMINI":
      return new GeminiVisionProvider(process.env.GEMINI_API_KEY?.trim() || undefined, settings.gemini.model || null);
  }
};
