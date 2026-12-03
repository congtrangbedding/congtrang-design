/** A user-facing domain error (message is Vietnamese and safe to display). */
export class DomainError extends Error {
  constructor(
    message: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

export type ActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  /**
   * V1.1 auto step navigation: the next workflow step, set by the server ONLY after the action's validation and
   * persistence succeeded. The client navigates there when auto advance is on; it never executes that step.
   */
  next?: string;
};

export const initialActionState: ActionState = { ok: false };

type PgError = { code?: string; message: string };

/**
 * Maps a Supabase/PostgREST error to a safe Vietnamese DomainError.
 * P0001 messages come from our own SQL functions/triggers and are already user-facing.
 */
export function toDomainError(error: PgError): DomainError {
  switch (error.code) {
    case "P0001":
      return new DomainError(error.message);
    case "23514":
      return new DomainError("Dữ liệu không hợp lệ (vi phạm ràng buộc, ví dụ điểm ngoài khoảng 0–100).");
    case "23505":
      return new DomainError("Dữ liệu bị trùng với bản ghi đã có.");
    case "42501":
      return new DomainError("Bạn không có quyền thực hiện thao tác này.");
    default:
      return new DomainError(`Không thực hiện được thao tác (${error.code ?? "lỗi"}).`);
  }
}

/** Throws a mapped DomainError when a Supabase call failed. */
export function assertOk<T>(result: { data: T; error: PgError | null }): NonNullable<T> {
  if (result.error) throw toDomainError(result.error);
  if (result.data === null || result.data === undefined) throw new DomainError("Không tìm thấy dữ liệu.");
  return result.data as NonNullable<T>;
}
