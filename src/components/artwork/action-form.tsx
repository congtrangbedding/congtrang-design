"use client";

import type { ReactNode } from "react";
import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/knowledge/errors";

/** Generic form bound to a server action; children are the fields. Input is kept when validation fails. */
export function ActionForm({
  action,
  submitLabel,
  children,
  testId,
  variant = "default",
  className,
  confirmText,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  submitLabel: string;
  children?: ReactNode;
  testId?: string;
  variant?: "default" | "outline" | "secondary" | "destructive";
  className?: string;
  confirmText?: string;
}) {
  const { state, pending, onSubmit } = useActionForm(action);
  return (
    <form
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) {
          e.preventDefault();
          return;
        }
        onSubmit(e);
      }}
      className={className ?? "flex flex-col gap-3"}
      data-testid={testId}
      noValidate
    >
      {children}
      <div>
        <Button type="submit" variant={variant} size="sm" disabled={pending}>
          {pending ? "Đang xử lý…" : submitLabel}
        </Button>
      </div>
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
    </form>
  );
}
