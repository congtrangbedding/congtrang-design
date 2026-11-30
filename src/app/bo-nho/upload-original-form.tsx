"use client";

import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import type { ActionState } from "@/modules/knowledge/errors";

export function UploadOriginalForm({
  action,
  maxUploadMb,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  maxUploadMb: number;
}) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <Field
        label="Tải lên ảnh gốc"
        htmlFor="file"
        required
        error={fieldErrors.file}
        hint={`PNG, JPEG hoặc WebP · tối đa ${maxUploadMb} MB. Ảnh gốc chỉ được tải lên một lần và không thể thay thế.`}
      >
        <Input id="file" name="file" type="file" accept="image/png,image/jpeg,image/webp" className="h-auto py-2" />
      </Field>
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Đang tải lên…" : "Tải lên ảnh gốc"}
        </Button>
      </div>
    </form>
  );
}
