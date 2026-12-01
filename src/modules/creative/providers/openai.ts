import OpenAI from "openai";
import type { ReasoningEffort } from "../ai-settings";
import { callOpenAIResponses, type ResponsesApi } from "./openai-responses";
import type { CreativeProvider, StructuredRequest, StructuredResult } from "./types";
import { ProviderError } from "./types";

/**
 * OpenAI via the official SDK (Responses API + Structured Outputs, strict JSON Schema) through the shared
 * callOpenAIResponses (no automatic retries, configured reasoning effort, incomplete-response detection).
 * Model comes from configuration. Images are sent as base64 data URLs (WebP previews).
 */
export class OpenAICreativeProvider implements CreativeProvider {
  readonly id = "OPENAI" as const;
  readonly supportsImages = true;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  private readonly responses: ResponsesApi | null;
  private readonly reasoningEffort: ReasoningEffort | null;

  constructor(
    apiKey: string | undefined,
    readonly model: string | null,
    responses?: ResponsesApi,
    options: { reasoningEffort?: ReasoningEffort | null } = {},
  ) {
    this.notConfiguredReason = !apiKey ? "Thiếu OPENAI_API_KEY trong biến môi trường máy chủ." : !model ? "Chưa nhập tên model OpenAI trong Cài đặt." : null;
    this.responses = responses ?? (apiKey ? new OpenAI({ apiKey, maxRetries: 0 }).responses : null);
    this.reasoningEffort = options.reasoningEffort === undefined ? "low" : options.reasoningEffort;
  }

  async generate(req: StructuredRequest): Promise<StructuredResult> {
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
              { type: "input_text" as const, text: `Reference image ${img.referenceId}: ${img.label}` },
              { type: "input_image" as const, image_url: `data:${img.mimeType};base64,${img.base64}`, detail: "auto" as const },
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
