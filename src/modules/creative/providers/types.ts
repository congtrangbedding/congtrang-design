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

export type StructuredResult = {
  text: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Reasoning tokens when the provider reports them (already included in outputTokens for billing). */
  reasoningTokens?: number | null;
  /** Provider request id (safe to display), when the SDK exposes it. */
  requestId?: string | null;
  durationMs?: number;
};

export type ProviderErrorCode =
  | "NOT_CONFIGURED"
  | "MODEL_NOT_FOUND"
  | "UNSUPPORTED_PARAMETER"
  | "AUTH"
  | "QUOTA"
  | "RATE_LIMIT"
  | "BAD_REQUEST"
  | "SAFETY"
  | "TIMEOUT"
  | "APP_TIMEOUT"
  | "NETWORK"
  | "EMPTY"
  | "INCOMPLETE"
  | "UNKNOWN";

const MESSAGES: Record<ProviderErrorCode, string> = {
  NOT_CONFIGURED: "Nhà cung cấp AI chưa được cấu hình (thiếu API key hoặc tên model).",
  MODEL_NOT_FOUND: "Tên model không tồn tại hoặc API key không có quyền dùng model này. Kiểm tra tên model trong Cài đặt → Nhà cung cấp AI (model văn bản, không phải model tạo ảnh).",
  UNSUPPORTED_PARAMETER: "Model không chấp nhận một tham số của yêu cầu (ví dụ mức suy luận). Kiểm tra cấu hình model trong Cài đặt.",
  AUTH: "API key không hợp lệ hoặc không có quyền. Kiểm tra lại key trong biến môi trường của máy chủ.",
  QUOTA: "Tài khoản nhà cung cấp AI đã hết hạn mức / chưa nạp tiền. Kiểm tra billing của nhà cung cấp.",
  RATE_LIMIT: "Nhà cung cấp AI đang giới hạn tần suất. Chờ vài phút rồi thử lại.",
  BAD_REQUEST: "Nhà cung cấp AI từ chối yêu cầu (dữ liệu gửi đi không hợp lệ).",
  SAFETY: "Nhà cung cấp AI chặn nội dung theo chính sách an toàn.",
  TIMEOUT: "Nhà cung cấp AI không phản hồi trong thời gian cho phép.",
  APP_TIMEOUT: "Ứng dụng dừng chờ để không vượt giới hạn thời gian của máy chủ.",
  NETWORK: "Không kết nối được tới nhà cung cấp AI.",
  EMPTY: "Nhà cung cấp AI không trả về nội dung.",
  INCOMPLETE: "Phản hồi của AI bị cắt giữa chừng (hết giới hạn token đầu ra). Không lưu kết quả không đầy đủ.",
  UNKNOWN: "Lỗi không xác định từ nhà cung cấp AI.",
};

/** Outcome unknown: the provider may have processed (and billed) the request. Never resent automatically. */
export const AMBIGUOUS_CODES: ReadonlySet<ProviderErrorCode> = new Set(["TIMEOUT", "APP_TIMEOUT", "NETWORK", "UNKNOWN"]);

/** Sanitized diagnostics (never keys or request bodies). */
export type ProviderDiagnostics = {
  httpStatus?: number | null;
  providerCode?: string | null;
  param?: string | null;
  requestId?: string | null;
  durationMs?: number | null;
  /** Usage reported with an incomplete response (billed). */
  inputTokens?: number | null;
  outputTokens?: number | null;
  incompleteReason?: string | null;
};

/** A provider failure. Never replaced by a mock result. */
export class ProviderError extends Error {
  diag: ProviderDiagnostics;
  constructor(
    readonly code: ProviderErrorCode,
    readonly detail?: string,
    diag: ProviderDiagnostics = {},
  ) {
    super(MESSAGES[code]);
    this.diag = diag;
  }
  get ambiguous(): boolean {
    return AMBIGUOUS_CODES.has(this.code);
  }
  /** One-line, safe summary for logs and the UI: code, HTTP status, provider code, request id, duration. */
  summary(): string {
    const d = this.diag;
    const parts = [
      `mã ${this.code}`,
      d.httpStatus ? `HTTP ${d.httpStatus}` : null,
      d.providerCode ? `lỗi ${d.providerCode}` : null,
      d.param ? `tham số ${d.param}` : null,
      d.incompleteReason ? `lý do ${d.incompleteReason}` : null,
      d.requestId ? `request ${d.requestId}` : null,
      typeof d.durationMs === "number" ? `${(d.durationMs / 1000).toFixed(1)} giây` : null,
    ].filter(Boolean);
    return parts.join(" · ");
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

/** Maps errors from either SDK to a ProviderError with sanitized diagnostics. Secrets never appear in messages. */
export function classifyProviderError(e: unknown, durationMs?: number): ProviderError {
  if (e instanceof ProviderError) {
    if (durationMs !== undefined && e.diag.durationMs == null) e.diag.durationMs = durationMs;
    return e;
  }
  const err = e as { status?: number; code?: string | number | null; param?: string | null; type?: string; name?: string; message?: string; requestID?: string | null; error?: { code?: string; type?: string } };
  const msg = redact((err?.message ?? String(e)).slice(0, 400));
  const status = typeof err?.status === "number" ? err.status : null;
  const providerCode = (typeof err?.code === "string" ? err.code : null) ?? err?.error?.code ?? err?.type ?? null;
  const diag: ProviderDiagnostics = { httpStatus: status, providerCode, param: err?.param ?? null, requestId: err?.requestID ?? null, durationMs: durationMs ?? null };
  const make = (code: ProviderErrorCode) => new ProviderError(code, msg, diag);
  if (err?.name === "AbortError" || err?.name === "APIConnectionTimeoutError" || /timed? ?out|timeout|deadline/i.test(msg)) return make("TIMEOUT");
  if (status === 401 || status === 403) return make("AUTH");
  if (status === 429) return make(providerCode === "insufficient_quota" || /quota|billing/i.test(msg) ? "QUOTA" : "RATE_LIMIT");
  if (status === 404 || providerCode === "model_not_found" || /model .*(does not exist|not found)/i.test(msg)) return make("MODEL_NOT_FOUND");
  if ((status === 400 || status === 422) && (providerCode === "unsupported_parameter" || providerCode === "unsupported_value" || /unsupported (parameter|value)|not supported with this model|does not support/i.test(msg))) return make("UNSUPPORTED_PARAMETER");
  if (status === 400 || status === 422) return make("BAD_REQUEST");
  if (err?.name === "APIConnectionError" || /fetch failed|ECONN|ENOTFOUND|network|socket hang up/i.test(msg)) return make("NETWORK");
  return make("UNKNOWN");
}

/** Removes anything that looks like an API key from provider messages. */
export function redact(text: string): string {
  return text.replace(/\b(sk|sb|AIza)[-_A-Za-z0-9]{12,}/g, "[ẩn]");
}

/** Vietnamese message for the UI with safe diagnostics, plus the billing note for ambiguous outcomes. */
export function providerErrorMessage(err: ProviderError, opts: { paid: boolean }): string {
  const lines = [err.message];
  if (err.code === "TIMEOUT" || err.code === "APP_TIMEOUT") lines.push("Có thể tăng “Thời gian chờ” trong Cài đặt (tối đa 240 giây) hoặc giảm mức suy luận / số token đầu ra.");
  if (err.code === "INCOMPLETE") lines.push("Hãy tăng “Số token đầu ra tối đa” trong Cài đặt hoặc giảm mức suy luận rồi chạy lại.");
  if (err.ambiguous && opts.paid) lines.push("Kết quả chưa rõ: nhà cung cấp có thể đã tính phí. Hệ thống KHÔNG tự gửi lại; khoản ước tính được giữ trong ngân sách cho đến khi đối soát (Cài đặt → Đối soát chi phí AI).");
  const s = err.summary();
  if (s) lines.push(`Chi tiết: ${s}.`);
  return lines.join(" ");
}
