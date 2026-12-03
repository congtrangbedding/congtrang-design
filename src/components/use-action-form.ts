"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { initialActionState, type ActionState } from "@/modules/knowledge/errors";
import { useAdvanceOnSuccess } from "./use-auto-advance";
import { useWorkflowPrefs } from "./workflow-prefs";

/**
 * useActionState wrapper that submits via onSubmit, so React does NOT auto-reset
 * the form — the founder's input is preserved when validation fails.
 */
export function useActionForm(action: (state: ActionState, formData: FormData) => Promise<ActionState>) {
  const [state, formAction, pending] = useActionState(action, initialActionState);
  // Auto step navigation after a proven success (server-provided `next`); never executes the next step.
  useAdvanceOnSuccess(state);
  const { autoAdvance } = useWorkflowPrefs();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Include the clicked submit button's name/value (e.g. mode=auto).
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const formData = new FormData(e.currentTarget, submitter);
    // The server redirects to the next workflow step only after a proven success and only when this is "on".
    formData.set("__autoAdvance", autoAdvance ? "on" : "off");
    startTransition(() => formAction(formData));
  };
  return { state, pending, onSubmit, fieldErrors: state.fieldErrors ?? {} };
}
