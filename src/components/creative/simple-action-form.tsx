"use client";

import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form-controls";
import type { ActionState } from "@/modules/knowledge/errors";

export type SimpleField = { name: string; label: string; placeholder?: string; multiline?: boolean; defaultValue?: string; required?: boolean };

/** A small form: optional text fields + one submit button, with inline result message. */
export function SimpleActionForm({
  action,
  label,
  fields = [],
  variant = "default",
  confirmText,
  testId,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  label: string;
  fields?: SimpleField[];
  variant?: "default" | "outline" | "secondary" | "destructive";
  confirmText?: string;
  testId?: string;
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
      className="flex flex-col gap-2"
      data-testid={testId}
    >
      {fields.map((f) =>
        f.multiline ? (
          <Textarea key={f.name} name={f.name} aria-label={f.label} placeholder={f.placeholder ?? f.label} defaultValue={f.defaultValue} rows={3} />
        ) : (
          <Input key={f.name} name={f.name} aria-label={f.label} placeholder={f.placeholder ?? f.label} defaultValue={f.defaultValue} />
        ),
      )}
      <div>
        <Button type="submit" variant={variant} size="sm" disabled={pending}>
          {pending ? "Đang xử lý…" : label}
        </Button>
      </div>
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
    </form>
  );
}
