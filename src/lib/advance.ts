import { redirect } from "next/navigation";
import type { ActionState } from "@/modules/knowledge/errors";

/**
 * Server side of auto step navigation: after an action has validated and persisted its result (state.ok with a
 * `next` step), redirect there when the submitting browser has auto advance on (useActionForm sends "__autoAdvance").
 * Redirecting from the server is reliable even when the submitting form disappears after revalidation. Navigation
 * only: the next step is never executed. Call it OUTSIDE try/catch (redirect throws by design).
 */
export function advance<T extends ActionState>(fd: FormData | undefined, state: T): T {
  if (state.ok && state.next && fd?.get("__autoAdvance") === "on") redirect(state.next);
  return state;
}
