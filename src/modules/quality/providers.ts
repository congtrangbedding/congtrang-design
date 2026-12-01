import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import type { AiSettings } from "@/modules/creative/ai-settings";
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
export type VisionResult = { text: string; model: string; inputTokens: number | null; outputTokens: number | null };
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

type ResponsesApi = Pick<OpenAI["responses"], "create">;
export class OpenAIVisionProvider implements VisionEvaluationProvider {
  readonly id = "OPENAI" as const;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  private readonly responses: ResponsesApi | null;
  constructor(apiKey: string | undefined, readonly model: string | null, responses?: ResponsesApi) {
    this.notConfiguredReason = !apiKey ? "Thiếu OPENAI_API_KEY trong .env.local." : !model ? "Chưa nhập tên model OpenAI trong Cài đặt." : null;
    this.responses = responses ?? (apiKey ? new OpenAI({ apiKey, maxRetries: 0 }).responses : null);
  }
  async evaluate(req: VisionRequest): Promise<VisionResult> {
    if (this.notConfiguredReason || !this.responses || !this.model) throw new ProviderError("NOT_CONFIGURED", this.notConfiguredReason ?? undefined);
    try {
      const response = await this.responses.create(
        {
          model: this.model,
          instructions: req.system,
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
          text: { format: { type: "json_schema", name: req.schemaName, schema: req.jsonSchema, strict: true } },
          max_output_tokens: req.maxOutputTokens,
        },
        { timeout: req.timeoutMs, maxRetries: 0 },
      );
      if (!response.output_text) throw new ProviderError("EMPTY");
      return { text: response.output_text, model: response.model ?? this.model, inputTokens: response.usage?.input_tokens ?? null, outputTokens: response.usage?.output_tokens ?? null };
    } catch (e) {
      throw classifyProviderError(e);
    }
  }
}

type ModelsApi = Pick<GoogleGenAI["models"], "generateContent">;
export class GeminiVisionProvider implements VisionEvaluationProvider {
  readonly id = "GEMINI" as const;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  private readonly models: ModelsApi | null;
  constructor(apiKey: string | undefined, readonly model: string | null, models?: ModelsApi) {
    this.notConfiguredReason = !apiKey ? "Thiếu GEMINI_API_KEY trong .env.local." : !model ? "Chưa nhập tên model Gemini trong Cài đặt." : null;
    this.models = models ?? (apiKey ? new GoogleGenAI({ apiKey }).models : null);
  }
  async evaluate(req: VisionRequest): Promise<VisionResult> {
    if (this.notConfiguredReason || !this.models || !this.model) throw new ProviderError("NOT_CONFIGURED", this.notConfiguredReason ?? undefined);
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
      if (response.promptFeedback?.blockReason) throw new ProviderError("SAFETY", String(response.promptFeedback.blockReason));
      if (!response.text) throw new ProviderError("EMPTY");
      const u = response.usageMetadata;
      return { text: response.text, model: response.modelVersion ?? this.model, inputTokens: u?.promptTokenCount ?? null, outputTokens: u ? (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) : null };
    } catch (e) {
      throw classifyProviderError(e);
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
      return new OpenAIVisionProvider(process.env.OPENAI_API_KEY?.trim() || undefined, settings.openai.model || null);
    case "GEMINI":
      return new GeminiVisionProvider(process.env.GEMINI_API_KEY?.trim() || undefined, settings.gemini.model || null);
  }
};
