"use client";

import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import type { SettingsInput } from "@/modules/knowledge/schemas";
import { saveSettingsAction } from "./actions";

export function SettingsForm({ values }: { values: SettingsInput }) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(saveSettingsAction);
  const err = fieldErrors;
  return (
    <form onSubmit={onSubmit} className="flex max-w-xl flex-col gap-5" noValidate>
      <Field label="Ngân sách AI hằng tháng (VND)" htmlFor="monthlyAiBudgetVnd" required error={err.monthlyAiBudgetVnd} hint="Mặc định 2.000.000 VND. Được áp dụng phía máy chủ từ Giai đoạn 03.">
        <Input id="monthlyAiBudgetVnd" name="monthlyAiBudgetVnd" inputMode="numeric" defaultValue={values.monthlyAiBudgetVnd} aria-invalid={!!err.monthlyAiBudgetVnd} />
      </Field>
      <Field label="Điểm chất lượng mục tiêu (0–100)" htmlFor="qualityTargetScore" required error={err.qualityTargetScore} hint="Mặc định 95. Là mục tiêu nghiệm thu, không phải kết quả AI được đảm bảo.">
        <Input id="qualityTargetScore" name="qualityTargetScore" type="number" min={0} max={100} step={1} defaultValue={values.qualityTargetScore} aria-invalid={!!err.qualityTargetScore} />
      </Field>
      <Field label="Số thao tác ảnh tối đa mỗi dự án" htmlFor="maxImageOperationsPerProject" required error={err.maxImageOperationsPerProject} hint="Mặc định 12 (tạo + tinh chỉnh). Áp dụng từ Giai đoạn 03.">
        <Input id="maxImageOperationsPerProject" name="maxImageOperationsPerProject" type="number" min={1} max={100} step={1} defaultValue={values.maxImageOperationsPerProject} aria-invalid={!!err.maxImageOperationsPerProject} />
      </Field>
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Đang lưu…" : "Lưu cài đặt"}
        </Button>
      </div>
    </form>
  );
}
