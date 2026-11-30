import OpenAI from "openai";
import type { CreativeProvider, StructuredRequest, StructuredResult } from "./types";
import { ProviderError, classifyProviderError } from "./types";

type ResponsesApi = Pick<OpenAI["responses"], "create">;

/**
 * OpenAI via the official SDK (Responses API + Structured Outputs, strict JSON Schema).
 * Model comes from configuration. Images are sent as base64 data URLs (WebP previews).
 * At most one automatic retry (SDK maxRetries=1) for transient errors; never infinite.
 */
export class OpenAICreativeProvider implements CreativeProvider {
  readonly id = "OPENAI" as const;
  readonly supportsImages = true;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  private readonly responses: ResponsesApi | null;

  constructor(
    apiKey: string | undefined,
    readonly model: string | null,
    responses?: ResponsesApi,
  ) {
    this.notConfiguredReason = !apiKey ? "Thiếu OPENAI_API_KEY trong .env.local." : !model ? "Chưa nhập tên model OpenAI trong Cài đặt." : null;
    this.responses = responses ?? (apiKey ? new OpenAI({ apiKey, maxRetries: 1 }).responses : null);
  }

  async generate(req: StructuredRequest): Promise<StructuredResult> {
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
                  { type: "input_text" as const, text: `Reference image ${img.referenceId}: ${img.label}` },
                  { type: "input_image" as const, image_url: `data:${img.mimeType};base64,${img.base64}`, detail: "auto" as const },
                ]),
              ],
            },
          ],
          text: { format: { type: "json_schema", name: req.schemaName, schema: req.jsonSchema, strict: true } },
          max_output_tokens: req.maxOutputTokens,
        },
        { timeout: req.timeoutMs, maxRetries: 1 },
      );
      const text = response.output_text;
      if (!text) throw new ProviderError("EMPTY");
      return {
        text,
        model: response.model ?? this.model,
        inputTokens: response.usage?.input_tokens ?? null,
        outputTokens: response.usage?.output_tokens ?? null,
      };
    } catch (e) {
      throw classifyProviderError(e);
    }
  }
}
