"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { initialActionState, type ActionState } from "@/modules/knowledge/errors";

/**
 * useActionState wrapper that submits via onSubmit, so React does NOT auto-reset
 * the form — the founder's input is preserved when validation fails.
 */
export function useActionForm(action: (state: ActionState, formData: FormData) => Promise<ActionState>) {
  const [state, formAction, pending] = useActionState(action, initialActionState);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Include the clicked submit button's name/value (e.g. mode=auto).
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const formData = new FormData(e.currentTarget, submitter);
    startTransition(() => formAction(formData));
  };
  return { state, pending, onSubmit, fieldErrors: state.fieldErrors ?? {} };
}
