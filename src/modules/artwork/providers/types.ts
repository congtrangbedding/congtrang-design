/** Image provider abstraction (Phase 03). One interface for Mock, OpenAI and Gemini; Manual has no API calls. */
import type { ImageCapabilities } from "./capabilities";
import type { SizePlan } from "../aspect";

export type ImageProviderId = "MOCK" | "OPENAI" | "GEMINI";

export type ImageInput = { id: string; label: string; mimeType: string; data: Buffer };

export type ImageGenerateRequest = {
  prompt: string;
  size: SizePlan;
  /** OpenAI quality (low…max) or Gemini image size (1K/2K/4K); only values the capability lists are sent. */
  quality: string | null;
  outputFormat: "png" | "webp" | "jpeg";
  references: ImageInput[];
  timeoutMs: number;
  /** Deterministic variation for the mock provider only. */
  slot: number;
};

export type ImageEditRequest = ImageGenerateRequest & { base: ImageInput };

export type ImageUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
  inputTextTokens: number | null;
  inputImageTokens: number | null;
  outputImageTokens: number | null;
};

export type ImageResult = {
  data: Buffer;
  mimeType: string;
  model: string;
  requestId: string | null;
  usage: ImageUsage | null;
  /** Exact parameters that were sent (no keys, no image bytes). */
  sentParams: Record<string, unknown>;
};

export type ImageErrorCode =
  | "NOT_CONFIGURED"
  | "UNSUPPORTED"
  | "BAD_REQUEST"
  | "AUTH"
  | "RATE_LIMIT"
  | "SAFETY"
  | "SERVER"
  | "EMPTY"
  | "NOT_SENT"
  | "UNKNOWN_OUTCOME";

const MESSAGES: Record<ImageErrorCode, string> = {
  NOT_CONFIGURED: "Nhà cung cấp ảnh chưa được cấu hình (thiếu API key hoặc tên model).",
  UNSUPPORTED: "Model này không hỗ trợ thao tác hoặc tham số được yêu cầu.",
  BAD_REQUEST: "Nhà cung cấp từ chối yêu cầu (tham số không hợp lệ hoặc model không khả dụng với tài khoản này).",
  AUTH: "API key không hợp lệ hoặc tài khoản chưa có quyền dùng model này (có thể cần xác minh tổ chức).",
  RATE_LIMIT: "Nhà cung cấp đang giới hạn tần suất hoặc tài khoản hết hạn mức. Thử lại sau.",
  SAFETY: "Nhà cung cấp chặn nội dung theo chính sách an toàn.",
  SERVER: "Máy chủ của nhà cung cấp báo lỗi. Có thể đã bị tính phí; không tự động gửi lại.",
  EMPTY: "Nhà cung cấp không trả về ảnh hợp lệ. Có thể đã bị tính phí.",
  NOT_SENT: "Không kết nối được tới nhà cung cấp (yêu cầu chưa được gửi).",
  UNKNOWN_OUTCOME: "Không biết kết quả (quá thời gian hoặc mất kết nối sau khi gửi). Cần đối soát; không tự động gửi lại.",
};

/**
 * A provider failure. Never replaced by a mock result.
 *   possiblyCharged: the request reached the provider and may be billed → the estimate keeps counting.
 *   outcomeUnknown: the provider may still have produced (and billed) an image → founder reconciliation.
 */
export class ImageProviderError extends Error {
  readonly possiblyCharged: boolean;
  readonly outcomeUnknown: boolean;
  constructor(
    readonly code: ImageErrorCode,
    readonly detail?: string,
  ) {
    super(MESSAGES[code]);
    this.outcomeUnknown = code === "UNKNOWN_OUTCOME";
    this.possiblyCharged = code === "SERVER" || code === "EMPTY" || code === "UNKNOWN_OUTCOME";
  }
}

export interface ImageProvider {
  readonly id: ImageProviderId;
  readonly model: string | null;
  readonly isPaid: boolean;
  /** null when ready; otherwise a Vietnamese explanation. */
  readonly notConfiguredReason: string | null;
  readonly capabilities: ImageCapabilities | null;
  generate(request: ImageGenerateRequest): Promise<ImageResult>;
  edit(request: ImageEditRequest): Promise<ImageResult>;
}

/** Maps SDK errors (OpenAI / Google GenAI) to structured errors. Conservative about charges. */
export function classifyImageError(e: unknown): ImageProviderError {
  if (e instanceof ImageProviderError) return e;
  const err = e as { status?: number; code?: string | number; name?: string; message?: string; cause?: { code?: string } };
  const msg = (err?.message ?? String(e)).slice(0, 400);
  const causeCode = err?.cause?.code ?? (typeof err?.code === "string" ? err.code : undefined);
  // Connection could not be established: nothing reached the provider.
  if (causeCode && ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "CERT_HAS_EXPIRED"].includes(causeCode)) return new ImageProviderError("NOT_SENT", msg);
  if (err?.name === "AbortError" || err?.name === "APIConnectionTimeoutError" || /timed? ?out|timeout|aborted/i.test(msg)) {
    return new ImageProviderError("UNKNOWN_OUTCOME", msg);
  }
  const status = typeof err?.status === "number" ? err.status : undefined;
  if (status === 401 || status === 403) return new ImageProviderError("AUTH", msg);
  if (status === 429) return new ImageProviderError("RATE_LIMIT", msg);
  if (status && status >= 400 && status < 500) {
    if (/moderation|safety|policy|blocked/i.test(msg)) return new ImageProviderError("SAFETY", msg);
    return new ImageProviderError("BAD_REQUEST", msg);
  }
  if (status && status >= 500) return new ImageProviderError("SERVER", msg);
  if (err?.name === "APIConnectionError" || /fetch failed|ECONNRESET|socket|network/i.test(msg)) return new ImageProviderError("UNKNOWN_OUTCOME", msg);
  return new ImageProviderError("UNKNOWN_OUTCOME", msg);
}
