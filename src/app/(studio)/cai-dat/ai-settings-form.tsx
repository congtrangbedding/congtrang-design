"use client";

import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { PROVIDER_TIMEOUT_CAP_SECONDS, REASONING_EFFORTS, type AiSettings } from "@/modules/creative/ai-settings";
import type { RetrievalLimits } from "@/modules/creative/retrieval";
import { saveAiSettingsAction, saveRetrievalLimitsAction } from "./actions";

export function AiSettingsForm({ values }: { values: AiSettings }) {
  const { state, pending, onSubmit } = useActionForm(saveAiSettingsAction);
  const provider = (prefix: "openai" | "gemini", label: string, cfg: AiSettings["gemini"]) => (
    <fieldset className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-3">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <Field label="Tên model" htmlFor={`${prefix}Model`} hint="Lấy từ tài liệu chính thức của nhà cung cấp.">
        <Input id={`${prefix}Model`} name={`${prefix}Model`} defaultValue={cfg.model} placeholder="(chưa cấu hình)" />
      </Field>
      <Field label="Giá input (VND / 1 triệu token)" htmlFor={`${prefix}Input`}>
        <Input id={`${prefix}Input`} name={`${prefix}Input`} inputMode="decimal" defaultValue={cfg.inputVndPer1M ?? ""} />
      </Field>
      <Field label="Giá output (VND / 1 triệu token)" htmlFor={`${prefix}Output`}>
        <Input id={`${prefix}Output`} name={`${prefix}Output`} inputMode="decimal" defaultValue={cfg.outputVndPer1M ?? ""} />
      </Field>
    </fieldset>
  );
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {provider("openai", "OpenAI", values.openai)}
      <Field
        label="Mức suy luận OpenAI (reasoning effort)"
        htmlFor="openaiReasoningEffort"
        hint="“low” cho bước ý tưởng nhanh hơn. GPT-6.2 Sol từ chối “none” nên không có lựa chọn này. “Không gửi” chỉ dành cho model không hỗ trợ suy luận."
      >
        <Select id="openaiReasoningEffort" name="openaiReasoningEffort" defaultValue={values.openai.reasoningEffort ?? ""}>
          <option value="">Không gửi tham số</option>
          {REASONING_EFFORTS.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </Select>
      </Field>
      {provider("gemini", "Google Gemini", values.gemini)}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Token output tối đa mỗi yêu cầu" htmlFor="maxOutputTokens" hint="Dùng để ước tính chi phí tối đa.">
          <Input id="maxOutputTokens" name="maxOutputTokens" type="number" defaultValue={values.maxOutputTokens} />
        </Field>
        <Field label="Thời gian chờ (giây)" htmlFor="timeoutSeconds" hint={`Áp dụng tối đa ${PROVIDER_TIMEOUT_CAP_SECONDS} giây (giới hạn máy chủ 300 giây).`}>
          <Input id="timeoutSeconds" name="timeoutSeconds" type="number" defaultValue={values.timeoutSeconds} />
        </Field>
      </div>
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending}>
          Lưu cấu hình AI
        </Button>
      </div>
    </form>
  );
}

export function RetrievalLimitsForm({ values }: { values: RetrievalLimits }) {
  const { state, pending, onSubmit } = useActionForm(saveRetrievalLimitsAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["golden", "Golden"],
            ["positive", "Tích cực"],
            ["negative", "Tiêu cực"],
            ["rules", "Quy tắc"],
          ] as const
        ).map(([k, l]) => (
          <Field key={k} label={l} htmlFor={`lim-${k}`}>
            <Input id={`lim-${k}`} name={k} type="number" min={0} defaultValue={values[k]} />
          </Field>
        ))}
      </div>
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          Lưu giới hạn
        </Button>
      </div>
    </form>
  );
}
