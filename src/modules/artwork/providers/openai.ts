import OpenAI, { toFile } from "openai";
import { openaiCapabilities, usableModel, type ImageCapabilities } from "./capabilities";
import { ImageProviderError, classifyImageError, type ImageEditRequest, type ImageGenerateRequest, type ImageProvider, type ImageResult, type ImageUsage } from "./types";

type ImagesResponseLike = {
  data?: { b64_json?: string | null }[];
  output_format?: string;
  size?: string;
  quality?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    input_tokens_details?: { image_tokens?: number; text_tokens?: number };
    output_tokens_details?: { image_tokens?: number; text_tokens?: number };
  };
  _request_id?: string | null;
};
/** Subset of the official SDK used here (injectable in tests: no network). */
export type OpenAIImagesApi = {
  generate(body: Record<string, unknown>, options?: { timeout?: number; maxRetries?: number }): Promise<ImagesResponseLike>;
  edit(body: Record<string, unknown>, options?: { timeout?: number; maxRetries?: number }): Promise<ImagesResponseLike>;
};

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/**
 * OpenAI GPT Image via the official SDK (Images API: images.generate / images.edit).
 * - No automatic retries (maxRetries 0): a timed-out request may still be billed; it is reconciled, not resent.
 * - Reference images use images.edit with several input images (supported by GPT Image models).
 * - Only parameters listed in the model's capability profile are sent.
 */
export class OpenAIImageProvider implements ImageProvider {
  readonly id = "OPENAI" as const;
  readonly isPaid = true;
  readonly notConfiguredReason: string | null;
  readonly capabilities: ImageCapabilities | null;
  private readonly images: OpenAIImagesApi | null;

  constructor(
    apiKey: string | undefined,
    readonly model: string | null,
    images?: OpenAIImagesApi,
  ) {
    this.capabilities = model ? openaiCapabilities(model) : null;
    this.notConfiguredReason = !apiKey
      ? "Thiếu OPENAI_API_KEY trong .env.local."
      : !model
        ? "Chưa nhập model ảnh OpenAI trong Cài đặt."
        : usableModel(this.capabilities);
    this.images = images ?? (apiKey ? (new OpenAI({ apiKey, maxRetries: 0 }).images as unknown as OpenAIImagesApi) : null);
  }

  private params(req: ImageGenerateRequest): Record<string, unknown> {
    const cap = this.capabilities!;
    if (!cap.outputFormats.includes(req.outputFormat)) throw new ImageProviderError("UNSUPPORTED", `output_format ${req.outputFormat}`);
    if (req.quality && !cap.qualities.includes(req.quality)) throw new ImageProviderError("UNSUPPORTED", `quality ${req.quality}`);
    if (req.references.length > cap.maxReferenceImages) throw new ImageProviderError("UNSUPPORTED", `tối đa ${cap.maxReferenceImages} ảnh tham chiếu`);
    const p: Record<string, unknown> = { model: this.model, prompt: req.prompt, n: 1, size: req.size.providerValue, output_format: req.outputFormat };
    if (req.quality) p.quality = req.quality;
    return p;
  }

  private async call(kind: "generate" | "edit", body: Record<string, unknown>, timeoutMs: number): Promise<ImageResult> {
    if (this.notConfiguredReason || !this.images || !this.model) throw new ImageProviderError("NOT_CONFIGURED", this.notConfiguredReason ?? undefined);
    let res: ImagesResponseLike;
    try {
      res = await this.images[kind](body, { timeout: timeoutMs, maxRetries: 0 });
    } catch (e) {
      throw classifyImageError(e);
    }
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new ImageProviderError("EMPTY", "Không có dữ liệu ảnh (b64_json).");
    const fmt = res.output_format ?? (body.output_format as string) ?? "png";
    const u = res.usage;
    const usage: ImageUsage | null = u
      ? {
          inputTokens: u.input_tokens ?? null,
          outputTokens: u.output_tokens ?? null,
          inputTextTokens: u.input_tokens_details?.text_tokens ?? null,
          inputImageTokens: u.input_tokens_details?.image_tokens ?? null,
          outputImageTokens: u.output_tokens_details?.image_tokens ?? u.output_tokens ?? null,
        }
      : null;
    const sentParams = Object.fromEntries(Object.entries(body).filter(([k]) => k !== "image" && k !== "prompt"));
    return {
      data: Buffer.from(b64, "base64"),
      mimeType: fmt === "jpeg" ? "image/jpeg" : fmt === "webp" ? "image/webp" : "image/png",
      model: this.model,
      requestId: res._request_id ?? null,
      usage,
      sentParams: { ...sentParams, endpoint: kind === "edit" ? "images.edit" : "images.generate", returnedSize: res.size ?? null, returnedQuality: res.quality ?? null },
    };
  }

  async generate(req: ImageGenerateRequest): Promise<ImageResult> {
    if (this.notConfiguredReason) throw new ImageProviderError("NOT_CONFIGURED", this.notConfiguredReason);
    const body = this.params(req);
    if (req.references.length === 0) return this.call("generate", body, req.timeoutMs);
    // References → images.edit with the reference images as inputs (a new image is generated from them).
    body.image = await Promise.all(req.references.map((r, i) => toFile(r.data, `reference-${i + 1}.${EXT[r.mimeType] ?? "png"}`, { type: r.mimeType })));
    return this.call("edit", body, req.timeoutMs);
  }

  async edit(req: ImageEditRequest): Promise<ImageResult> {
    if (this.notConfiguredReason) throw new ImageProviderError("NOT_CONFIGURED", this.notConfiguredReason);
    if (!this.capabilities?.edit) throw new ImageProviderError("UNSUPPORTED", "Model không hỗ trợ chỉnh sửa ảnh.");
    if (req.references.length + 1 > this.capabilities.maxReferenceImages) throw new ImageProviderError("UNSUPPORTED", "Quá nhiều ảnh đầu vào.");
    const body = this.params(req);
    const inputs = [req.base, ...req.references];
    body.image = await Promise.all(inputs.map((r, i) => toFile(r.data, `input-${i + 1}.${EXT[r.mimeType] ?? "png"}`, { type: r.mimeType })));
    return this.call("edit", body, req.timeoutMs);
  }
}
