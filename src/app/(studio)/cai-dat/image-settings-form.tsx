"use client";

import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form-controls";
import type { ImageSettings, StudioLimits } from "@/modules/artwork/image-settings";
import { saveImageSettingsAction, saveStudioLimitsAction } from "./actions";

export function ImageSettingsForm({ values }: { values: ImageSettings }) {
  const { state, pending, onSubmit } = useActionForm(saveImageSettingsAction);
  const o = values.openai;
  const g = values.gemini;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate data-testid="image-settings-form">
      <fieldset className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-4">
        <legend className="px-1 text-sm font-medium">OpenAI Image</legend>
        <Field label="Model ảnh" htmlFor="imgOpenaiModel" hint="Ví dụ hiện tại: gpt-image-2.6-sunburst (xem docs/IMAGE_PROVIDER_SETUP.md).">
          <Input id="imgOpenaiModel" name="imgOpenaiModel" defaultValue={o.model} placeholder="(chưa cấu hình)" />
        </Field>
        <Field label="Chất lượng" htmlFor="imgOpenaiQuality">
          <Select id="imgOpenaiQuality" name="imgOpenaiQuality" defaultValue={o.quality}>
            {["low", "medium", "high", "xhigh", "max"].map((q) => (
              <option key={q}>{q}</option>
            ))}
          </Select>
        </Field>
        <Field label="Định dạng" htmlFor="imgOpenaiFormat">
          <Select id="imgOpenaiFormat" name="imgOpenaiFormat" defaultValue={o.outputFormat}>
            <option>png</option>
            <option>webp</option>
            <option>jpeg</option>
          </Select>
        </Field>
        <Field label="Cạnh dài (px)" htmlFor="imgOpenaiLongEdge" hint="Model hỗ trợ kích thước tùy ý: bội số 16, ≤ 3840.">
          <Input id="imgOpenaiLongEdge" name="imgOpenaiLongEdge" type="number" defaultValue={o.longEdgePx} />
        </Field>
        <Field label="Chi phí TỐI ĐA mỗi ảnh (VND)" htmlFor="imgOpenaiMax" hint="Bắt buộc để chạy có phí. Dùng để giữ chỗ ngân sách.">
          <Input id="imgOpenaiMax" name="imgOpenaiMax" inputMode="numeric" defaultValue={o.maxVndPerImage ?? ""} />
        </Field>
        <Field label="Text input (VND / 1M token)" htmlFor="imgOpenaiTextIn">
          <Input id="imgOpenaiTextIn" name="imgOpenaiTextIn" inputMode="numeric" defaultValue={o.textInputVndPer1M ?? ""} />
        </Field>
        <Field label="Image input (VND / 1M token)" htmlFor="imgOpenaiImageIn">
          <Input id="imgOpenaiImageIn" name="imgOpenaiImageIn" inputMode="numeric" defaultValue={o.imageInputVndPer1M ?? ""} />
        </Field>
        <Field label="Image output (VND / 1M token)" htmlFor="imgOpenaiImageOut" hint="Giá token chỉ để tính chi phí thực tế.">
          <Input id="imgOpenaiImageOut" name="imgOpenaiImageOut" inputMode="numeric" defaultValue={o.imageOutputVndPer1M ?? ""} />
        </Field>
      </fieldset>
      <fieldset className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-4">
        <legend className="px-1 text-sm font-medium">Gemini Image</legend>
        <Field label="Model ảnh" htmlFor="imgGeminiModel" hint="Ví dụ: gemini-3.1-flash-image, gemini-3-pro-image.">
          <Input id="imgGeminiModel" name="imgGeminiModel" defaultValue={g.model} placeholder="(chưa cấu hình)" />
        </Field>
        <Field label="Độ phân giải" htmlFor="imgGeminiSize">
          <Select id="imgGeminiSize" name="imgGeminiSize" defaultValue={g.imageSize}>
            <option>1K</option>
            <option>2K</option>
            <option>4K</option>
          </Select>
        </Field>
        <Field label="Chi phí TỐI ĐA mỗi ảnh (VND)" htmlFor="imgGeminiMax">
          <Input id="imgGeminiMax" name="imgGeminiMax" inputMode="numeric" defaultValue={g.maxVndPerImage ?? ""} />
        </Field>
        <Field label="Input / Output (VND / 1M token)" htmlFor="imgGeminiIn">
          <div className="flex gap-1">
            <Input id="imgGeminiIn" name="imgGeminiIn" inputMode="numeric" defaultValue={g.inputVndPer1M ?? ""} aria-label="Gemini input" />
            <Input name="imgGeminiOut" inputMode="numeric" defaultValue={g.outputVndPer1M ?? ""} aria-label="Gemini output" />
          </div>
        </Field>
      </fieldset>
      <Field label="Thời gian chờ mỗi ảnh (giây)" htmlFor="imgTimeout" hint="Ảnh phức tạp có thể mất tới ~2 phút. Hết giờ = kết quả chưa rõ, cần đối soát.">
        <Input id="imgTimeout" name="imgTimeout" type="number" defaultValue={values.timeoutSeconds} className="max-w-32" />
      </Field>
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending}>
          Lưu cấu hình tạo ảnh
        </Button>
      </div>
    </form>
  );
}

export function StudioLimitsForm({ values }: { values: StudioLimits }) {
  const { state, pending, onSubmit } = useActionForm(saveStudioLimitsAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Yêu cầu ảnh đồng thời" htmlFor="imageConcurrencyLimit">
          <Input id="imageConcurrencyLimit" name="imageConcurrencyLimit" type="number" min={1} max={4} defaultValue={values.concurrency} />
        </Field>
        <Field label="Coi là quá hạn sau (phút)" htmlFor="imageAttemptStaleMinutes">
          <Input id="imageAttemptStaleMinutes" name="imageAttemptStaleMinutes" type="number" defaultValue={values.staleMinutes} />
        </Field>
        <Field label="Hạn mức lưu trữ (MB)" htmlFor="storageQuotaMb" hint="Supabase Free: 1024 MB.">
          <Input id="storageQuotaMb" name="storageQuotaMb" type="number" defaultValue={values.storageQuotaMb} />
        </Field>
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
