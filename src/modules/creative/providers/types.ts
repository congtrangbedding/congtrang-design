/** Provider abstraction for text + multimodal creative analysis (Phase 02). */

export type ProviderImage = { referenceId: string; label: string; mimeType: string; base64: string };

export type StructuredRequest = {
  system: string;
  user: string;
  images: ProviderImage[];
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  maxOutputTokens: number;
  timeoutMs: number;
  /** Used only by MockCreativeProvider: deterministic offline output. */
  mock?: () => unknown;
};

export type StructuredResult = { text: string; model: string; inputTokens: number | null; outputTokens: number | null };

export type ProviderErrorCode = "NOT_CONFIGURED" | "TIMEOUT" | "AUTH" | "RATE_LIMIT" | "BAD_REQUEST" | "SAFETY" | "EMPTY" | "NETWORK" | "UNKNOWN";

const MESSAGES: Record<ProviderErrorCode, string> = {
  NOT_CONFIGURED: "Nhà cung cấp AI chưa được cấu hình (thiếu API key hoặc tên model).",
  TIMEOUT: "Nhà cung cấp AI phản hồi quá thời gian cho phép. Không có kết quả nào được lưu.",
  AUTH: "API key không hợp lệ hoặc không có quyền. Kiểm tra lại key trong .env.local.",
  RATE_LIMIT: "Nhà cung cấp AI đang giới hạn tần suất hoặc hết hạn mức. Thử lại sau.",
  BAD_REQUEST: "Nhà cung cấp AI từ chối yêu cầu (có thể tên model không đúng hoặc không hỗ trợ tính năng này).",
  SAFETY: "Nhà cung cấp AI chặn nội dung theo chính sách an toàn.",
  EMPTY: "Nhà cung cấp AI không trả về nội dung.",
  NETWORK: "Không kết nối được tới nhà cung cấp AI.",
  UNKNOWN: "Lỗi không xác định từ nhà cung cấp AI.",
};

/** A provider failure. Never replaced by a mock result. */
export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    readonly detail?: string,
  ) {
    super(MESSAGES[code]);
  }
}

export interface CreativeProvider {
  readonly id: "MOCK" | "OPENAI" | "GEMINI";
  readonly model: string | null;
  readonly supportsImages: boolean;
  readonly isPaid: boolean;
  /** null when ready; otherwise a Vietnamese explanation of what is missing. */
  readonly notConfiguredReason: string | null;
  generate(request: StructuredRequest): Promise<StructuredResult>;
}

/** Maps HTTP-ish errors from either SDK to a ProviderError. */
export function classifyProviderError(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  const err = e as { status?: number; code?: string; name?: string; message?: string };
  const msg = (err?.message ?? String(e)).slice(0, 300);
  if (err?.name === "AbortError" || err?.name === "APIConnectionTimeoutError" || /timed? ?out|timeout/i.test(msg)) {
    return new ProviderError("TIMEOUT", msg);
  }
  const status = err?.status;
  if (status === 401 || status === 403) return new ProviderError("AUTH", msg);
  if (status === 429) return new ProviderError("RATE_LIMIT", msg);
  if (status === 400 || status === 404 || status === 422) return new ProviderError("BAD_REQUEST", msg);
  if (err?.name === "APIConnectionError" || /fetch failed|ECONN|ENOTFOUND|network/i.test(msg)) return new ProviderError("NETWORK", msg);
  return new ProviderError("UNKNOWN", msg);
}
