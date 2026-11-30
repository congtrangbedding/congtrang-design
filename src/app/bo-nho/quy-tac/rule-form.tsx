"use client";

import { useActionState } from "react";
import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Label, Select, Textarea } from "@/components/ui/form-controls";
import { initialActionState, type ActionState } from "@/modules/knowledge/errors";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

export function RuleForm({
  action,
  mode,
  productLines,
  evaluations,
  values,
}: {
  action: Action;
  mode: "create" | "revise";
  productLines: { code: string; nameVi: string }[];
  evaluations: { id: string; code: string | null; title: string }[];
  values: { statement: string; rationale: string; productLineCodes: string[]; sourceEvaluationIds: string[] };
}) {
  const { state, pending, onSubmit, fieldErrors: err } = useActionForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <Field label="Nội dung quy tắc" htmlFor="statement" required error={err.statement}>
        <Textarea id="statement" name="statement" rows={3} defaultValue={values.statement} aria-invalid={!!err.statement} />
      </Field>
      <Field label="Lý do / bối cảnh" htmlFor="rationale" error={err.rationale}>
        <Textarea id="rationale" name="rationale" rows={2} defaultValue={values.rationale} />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Dòng sản phẩm áp dụng</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {productLines.map((l) => (
            <Label key={l.code} className="flex items-center gap-2 font-normal">
              <input type="checkbox" name="productLineCodes" value={l.code} defaultChecked={values.productLineCodes.includes(l.code)} className="size-4 accent-[var(--color-primary)]" />
              {l.nameVi}
            </Label>
          ))}
        </div>
      </fieldset>
      <Field label="Đánh giá nguồn" htmlFor="sourceEvaluationIds" error={err.sourceEvaluationIds} hint="Giữ Ctrl (Cmd) để chọn nhiều.">
        <Select id="sourceEvaluationIds" name="sourceEvaluationIds" multiple defaultValue={values.sourceEvaluationIds} className="h-32 py-1">
          {evaluations.map((e) => (
            <option key={e.id} value={e.id}>
              {e.code} · {e.title}
            </option>
          ))}
        </Select>
      </Field>
      {mode === "revise" ? (
        <Field label="Ghi chú thay đổi" htmlFor="changeNote" required error={err.changeNote} hint="Sửa quy tắc sẽ tạo phiên bản mới và đưa về trạng thái Đề xuất.">
          <Textarea id="changeNote" name="changeNote" rows={2} aria-invalid={!!err.changeNote} />
        </Field>
      ) : (
        <Alert>Quy tắc mới được lưu ở trạng thái Đề xuất và chỉ trở thành tri thức chính thức sau khi được phê duyệt.</Alert>
      )}
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Đang lưu…" : mode === "create" ? "Tạo quy tắc" : "Lưu phiên bản mới"}
        </Button>
      </div>
    </form>
  );
}

/** Single-button form for approve / archive transitions. */
export function RuleTransitionButton({
  action,
  label,
  variant,
  confirmText,
}: {
  action: (state: ActionState) => Promise<ActionState>;
  label: string;
  variant: "default" | "outline";
  confirmText: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialActionState);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!window.confirm(confirmText)) e.preventDefault();
      }}
      className="flex flex-col gap-2"
    >
      <Button type="submit" variant={variant} disabled={pending}>
        {label}
      </Button>
      {state.message && !state.ok ? <Alert variant="destructive">{state.message}</Alert> : null}
    </form>
  );
}
