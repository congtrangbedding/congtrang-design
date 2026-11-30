"use client";

import { useActionForm } from "@/components/use-action-form";
import { useEffect, useRef } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { CONFIDENCE_LABEL, CONFIDENCE_LEVELS } from "@/modules/knowledge/constants";
import type { ActionState } from "@/modules/knowledge/errors";

/** Founder evaluation. Scores start EMPTY and must be entered explicitly (no default). */
export function EvaluationForm({ action }: { action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(action);
  const formRef = useRef<HTMLFormElement>(null);
  const err = fieldErrors;

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-3" noValidate>
      <Field label="Điểm thẩm mỹ (0–100)" htmlFor="aestheticScore" required error={err.aestheticScore}>
        <Input id="aestheticScore" name="aestheticScore" type="number" min={0} max={100} step={1} inputMode="numeric" aria-invalid={!!err.aestheticScore} />
      </Field>
      <Field label="Điểm thương mại (0–100)" htmlFor="commercialScore" required error={err.commercialScore}>
        <Input id="commercialScore" name="commercialScore" type="number" min={0} max={100} step={1} inputMode="numeric" aria-invalid={!!err.commercialScore} />
      </Field>
      <Field label="Mức độ tự tin" htmlFor="confidence" required error={err.confidence}>
        <Select id="confidence" name="confidence" defaultValue="" aria-invalid={!!err.confidence}>
          <option value="" disabled>
            Chọn…
          </option>
          {CONFIDENCE_LEVELS.map((c) => (
            <option key={c} value={c}>
              {CONFIDENCE_LABEL[c]}
            </option>
          ))}
        </Select>
      </Field>
      <Field className="sm:col-span-3 lg:col-span-1" label="Tín hiệu tích cực" htmlFor="positiveSignals" hint="Mỗi dòng một tín hiệu." error={err.positiveSignals}>
        <Textarea id="positiveSignals" name="positiveSignals" rows={4} />
      </Field>
      <Field className="sm:col-span-3 lg:col-span-1" label="Tín hiệu tiêu cực" htmlFor="negativeSignals" hint="Mỗi dòng một tín hiệu." error={err.negativeSignals}>
        <Textarea id="negativeSignals" name="negativeSignals" rows={4} />
      </Field>
      <Field className="sm:col-span-3 lg:col-span-1" label="Nhận xét chuyên gia" htmlFor="comment" hint="Được lưu nguyên văn." error={err.comment}>
        <Textarea id="comment" name="comment" rows={4} />
      </Field>
      {state.message ? (
        <Alert className="sm:col-span-3" variant={state.ok ? "success" : "destructive"}>
          {state.message}
        </Alert>
      ) : null}
      <div className="sm:col-span-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Đang lưu…" : "Lưu đánh giá mới"}
        </Button>
      </div>
    </form>
  );
}
