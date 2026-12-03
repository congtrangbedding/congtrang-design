/**
 * Auto step navigation (V1.1), pure and client-safe.
 *
 * A step advances automatically ONLY when its own completion is proven: status SUCCESS, output validated, required
 * persistence done, required human approval given and required cost confirmation given. Elapsed time or an HTTP 200
 * alone is never proof. Advancing only NAVIGATES to the next step: it never executes it (a paid step still waits for
 * the user's explicit confirmation on that step).
 */

export const ASYNC_STATES = ["IDLE", "LOADING", "PROCESSING", "SUCCESS", "ERROR", "CANCELLED"] as const;
export type AsyncState = (typeof ASYNC_STATES)[number];

export type StepStatus = "PENDING" | "PROCESSING" | "SUCCESS" | "NEEDS_CONFIRMATION" | "ERROR" | "STALE";

export const STEP_STATUS_LABEL: Record<StepStatus, string> = {
  PENDING: "Chờ xử lý",
  PROCESSING: "Đang xử lý",
  SUCCESS: "Hoàn tất",
  NEEDS_CONFIRMATION: "Cần xác nhận",
  ERROR: "Có lỗi",
  STALE: "Cần làm mới",
};

export type StepDef<Id extends string> = {
  stepId: Id;
  label: string;
  nextStepId: Id | null;
  /** A human decision (review, selection, approval, save) is part of completing this step. */
  requiresApproval?: boolean;
  /** A paid action happens in this step: its completion needs the user's cost confirmation. */
  requiresCostConfirmation?: boolean;
  /** Completion needs a successful database write (e.g. save). */
  requiresPersistence?: boolean;
  /** Default true. */
  autoAdvanceEnabled?: boolean;
};

export type StepRuntime = {
  status: StepStatus;
  /** Output passed validation (schema / business rules). */
  validated?: boolean;
  persisted?: boolean;
  approved?: boolean;
  costConfirmed?: boolean;
  /** Identifies one completion (e.g. the result id). The same completion never triggers a second navigation. */
  completionKey?: string | null;
};

export type AdvanceDecision = { advance: boolean; reason: string };

export function canAutoAdvance<Id extends string>(def: StepDef<Id>, rt: StepRuntime | undefined, globallyEnabled: boolean): AdvanceDecision {
  if (!globallyEnabled) return { advance: false, reason: "Tự chuyển bước đang tắt." };
  if (def.autoAdvanceEnabled === false) return { advance: false, reason: "Bước này không tự chuyển." };
  if (!def.nextStepId) return { advance: false, reason: "Bước cuối." };
  if (!rt) return { advance: false, reason: "Chưa bắt đầu." };
  if (rt.status !== "SUCCESS") return { advance: false, reason: `Trạng thái: ${STEP_STATUS_LABEL[rt.status]}.` };
  if (!rt.validated) return { advance: false, reason: "Kết quả chưa qua kiểm tra." };
  if (def.requiresPersistence && !rt.persisted) return { advance: false, reason: "Chưa lưu vào cơ sở dữ liệu." };
  if (def.requiresApproval && !rt.approved) return { advance: false, reason: "Cần người dùng xác nhận." };
  if (def.requiresCostConfirmation && !rt.costConfirmed) return { advance: false, reason: "Cần xác nhận chi phí." };
  if (!rt.completionKey) return { advance: false, reason: "Thiếu mã hoàn tất." };
  return { advance: true, reason: "Bước đã hoàn tất." };
}

/** Steps whose output depends on a changed step become STALE (their results are kept but must be refreshed). */
export function markStale<Id extends string>(order: readonly Id[], changed: Id, runtimes: Partial<Record<Id, StepRuntime>>): Partial<Record<Id, StepRuntime>> {
  const idx = order.indexOf(changed);
  const out = { ...runtimes };
  for (const id of order.slice(idx + 1)) {
    const rt = out[id];
    if (rt && (rt.status === "SUCCESS" || rt.status === "NEEDS_CONFIRMATION")) out[id] = { ...rt, status: "STALE" };
  }
  return out;
}
