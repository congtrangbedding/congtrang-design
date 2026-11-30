"use client";

import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { signInAction } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(signInAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <Field label="Email" htmlFor="email" error={fieldErrors.email}>
        <Input id="email" name="email" type="email" autoComplete="username" required aria-invalid={!!fieldErrors.email} />
      </Field>
      <Field label="Mật khẩu" htmlFor="password" error={fieldErrors.password}>
        <Input id="password" name="password" type="password" autoComplete="current-password" required aria-invalid={!!fieldErrors.password} />
      </Field>
      {state.message ? <Alert variant="destructive">{state.message}</Alert> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Đang đăng nhập…" : "Đăng nhập"}
      </Button>
    </form>
  );
}
