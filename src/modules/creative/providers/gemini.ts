import { GoogleGenAI } from "@google/genai";
import type { CreativeProvider, StructuredRequest, StructuredResult } from "./types";
import { ProviderError, classifyProviderError } from "./types";

type ModelsApi = Pick<GoogleGenAI["models"], "generateContent">;

/**
 * Google Gemini via the official @google/genai SDK (JSON output with responseJsonSchema).
 * Model comes from configuration. Images are sent as inline WebP data.
 */
export class GeminiCreativeProvider implements CreativeProvider {
  readonly id = "GEMINI" as const;
  readonly supportsImages = true;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  private readonly models: ModelsApi | null;

  constructor(
    apiKey: string | undefined,
    readonly model: string | null,
    models?: ModelsApi,
  ) {
    this.notConfiguredReason = !apiKey ? "Thiếu GEMINI_API_KEY trong .env.local." : !model ? "Chưa nhập tên model Gemini trong Cài đặt." : null;
    this.models = models ?? (apiKey ? new GoogleGenAI({ apiKey }).models : null);
  }

  async generate(req: StructuredRequest): Promise<StructuredResult> {
    if (this.notConfiguredReason || !this.models || !this.model) throw new ProviderError("NOT_CONFIGURED", this.notConfiguredReason ?? undefined);
    try {
      const response = await this.models.generateContent({
        model: this.model,
        contents: [
          {
            role: "user",
            parts: [
              { text: req.user },
              ...req.images.flatMap((img) => [
                { text: `Reference image ${img.referenceId}: ${img.label}` },
                { inlineData: { mimeType: img.mimeType, data: img.base64 } },
              ]),
            ],
          },
        ],
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: req.jsonSchema,
          maxOutputTokens: req.maxOutputTokens,
          abortSignal: AbortSignal.timeout(req.timeoutMs),
          httpOptions: { timeout: req.timeoutMs },
        },
      });
      if (response.promptFeedback?.blockReason) throw new ProviderError("SAFETY", String(response.promptFeedback.blockReason));
      const text = response.text;
      if (!text) throw new ProviderError("EMPTY");
      const usage = response.usageMetadata;
      return {
        text,
        model: response.modelVersion ?? this.model,
        inputTokens: usage?.promptTokenCount ?? null,
        outputTokens: usage ? (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0) : null,
      };
    } catch (e) {
      throw classifyProviderError(e);
    }
  }
}
