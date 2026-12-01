import { GoogleGenAI } from "@google/genai";
import { geminiCapabilities, usableModel, type ImageCapabilities } from "./capabilities";
import { ImageProviderError, classifyImageError, type ImageEditRequest, type ImageGenerateRequest, type ImageInput, type ImageProvider, type ImageResult } from "./types";

type Part = { text?: string; inlineData?: { data?: string; mimeType?: string } };
type GenerateResponseLike = {
  responseId?: string;
  modelVersion?: string;
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number };
};
/** Subset of the official SDK used here (injectable in tests: no network). */
export type GeminiModelsApi = { generateContent(params: Record<string, unknown>): Promise<GenerateResponseLike> };

/**
 * Google Gemini image models via the official @google/genai SDK (models.generateContent with
 * responseModalities IMAGE and imageConfig { aspectRatio, imageSize }). Reference images are sent as
 * inline data parts. No automatic retries. Model ID is configured; non-image models are refused.
 */
export class GeminiImageProvider implements ImageProvider {
  readonly id = "GEMINI" as const;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  readonly capabilities: ImageCapabilities | null;
  private readonly models: GeminiModelsApi | null;

  constructor(
    apiKey: string | undefined,
    readonly model: string | null,
    models?: GeminiModelsApi,
  ) {
    this.capabilities = model ? geminiCapabilities(model) : null;
    this.notConfiguredReason = !apiKey
      ? "Thiếu GEMINI_API_KEY trong .env.local."
      : !model
        ? "Chưa nhập model ảnh Gemini trong Cài đặt."
        : usableModel(this.capabilities);
    this.models = models ?? (apiKey ? (new GoogleGenAI({ apiKey }).models as unknown as GeminiModelsApi) : null);
  }

  private async run(inputs: ImageInput[], req: ImageGenerateRequest): Promise<ImageResult> {
    if (this.notConfiguredReason || !this.models || !this.model || !this.capabilities) throw new ImageProviderError("NOT_CONFIGURED", this.notConfiguredReason ?? undefined);
    const cap = this.capabilities;
    if (inputs.length > cap.maxReferenceImages) throw new ImageProviderError("UNSUPPORTED", `tối đa ${cap.maxReferenceImages} ảnh đầu vào`);
    if (req.quality && !cap.qualities.includes(req.quality)) throw new ImageProviderError("UNSUPPORTED", `imageSize ${req.quality}`);
    if (cap.sizing.kind === "ratios" && !cap.sizing.ratios.includes(req.size.providerValue)) throw new ImageProviderError("UNSUPPORTED", `aspectRatio ${req.size.providerValue}`);
    const imageConfig: Record<string, string> = { aspectRatio: req.size.providerValue };
    if (req.quality) imageConfig.imageSize = req.quality;
    const config = { responseModalities: ["TEXT", "IMAGE"], imageConfig, httpOptions: { timeout: req.timeoutMs } };
    const parts: Part[] = [
      ...inputs.map((i) => ({ inlineData: { data: i.data.toString("base64"), mimeType: i.mimeType } })),
      { text: req.prompt },
    ];
    let res: GenerateResponseLike;
    try {
      res = await this.models.generateContent({ model: this.model, contents: [{ role: "user", parts }], config });
    } catch (e) {
      throw classifyImageError(e);
    }
    if (res.promptFeedback?.blockReason) throw new ImageProviderError("SAFETY", res.promptFeedback.blockReason);
    const img = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!img?.inlineData?.data) {
      const reason = res.candidates?.[0]?.finishReason;
      if (reason && /SAFETY|PROHIBITED|BLOCK/i.test(reason)) throw new ImageProviderError("SAFETY", reason);
      throw new ImageProviderError("EMPTY", reason ?? "Không có phần ảnh trong phản hồi.");
    }
    const u = res.usageMetadata;
    return {
      data: Buffer.from(img.inlineData.data, "base64"),
      mimeType: img.inlineData.mimeType ?? "image/png",
      model: res.modelVersion ?? this.model,
      requestId: res.responseId ?? null,
      usage: u
        ? {
            inputTokens: u.promptTokenCount ?? null,
            outputTokens: u.candidatesTokenCount !== undefined ? u.candidatesTokenCount + (u.thoughtsTokenCount ?? 0) : null,
            inputTextTokens: null,
            inputImageTokens: null,
            outputImageTokens: u.candidatesTokenCount ?? null,
          }
        : null,
      sentParams: { model: this.model, endpoint: "models.generateContent", responseModalities: config.responseModalities, imageConfig, inputImages: inputs.length },
    };
  }

  generate(req: ImageGenerateRequest): Promise<ImageResult> {
    return this.run(req.references, req);
  }

  edit(req: ImageEditRequest): Promise<ImageResult> {
    if (!this.capabilities?.edit) throw new ImageProviderError("UNSUPPORTED", "Model không hỗ trợ chỉnh sửa ảnh.");
    return this.run([req.base, ...req.references], req);
  }
}
