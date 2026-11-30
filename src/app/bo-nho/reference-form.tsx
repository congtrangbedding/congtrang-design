"use client";

import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { CLASSIFICATIONS, CLASSIFICATION_LABEL } from "@/modules/knowledge/constants";
import type { ActionState } from "@/modules/knowledge/errors";

type Line = { code: string; nameVi: string };
type Values = {
  title: string;
  productLineCode: string;
  classification: string;
  style: string;
  tags: string;
  collection: string;
  notes: string;
};

const EMPTY: Values = { title: "", productLineCode: "", classification: "GENERAL_REFERENCE", style: "", tags: "", collection: "", notes: "" };

export function ReferenceForm({
  action,
  productLines,
  values = EMPTY,
  withFile,
  submitLabel,
  maxUploadMb,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  productLines: Line[];
  values?: Values;
  withFile: boolean;
  submitLabel: string;
  maxUploadMb: number;
}) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(action);
  const err = fieldErrors;
  return (
    <form onSubmit={onSubmit} className="grid gap-5 md:grid-cols-2" noValidate>
      {withFile ? (
        <Field
          className="md:col-span-2"
          label="Ảnh gốc"
          htmlFor="file"
          error={err.file}
          hint={`PNG, JPEG hoặc WebP · tối đa ${maxUploadMb} MB · cạnh ngắn ≥ 300px. Có thể bỏ trống và tải lên sau. Ảnh gốc được lưu nguyên vẹn, riêng tư.`}
        >
          <Input id="file" name="file" type="file" accept="image/png,image/jpeg,image/webp" className="h-auto py-2" aria-invalid={!!err.file} />
        </Field>
      ) : null}
      <Field className="md:col-span-2" label="Tên tham chiếu" htmlFor="title" required error={err.title}>
        <Input id="title" name="title" defaultValue={values.title} aria-invalid={!!err.title} />
      </Field>
      <Field label="Dòng sản phẩm" htmlFor="productLineCode" required error={err.productLineCode}>
        <Select id="productLineCode" name="productLineCode" defaultValue={values.productLineCode} aria-invalid={!!err.productLineCode}>
          <option value="">Chọn dòng sản phẩm…</option>
          {productLines.map((l) => (
            <option key={l.code} value={l.code}>
              {l.nameVi} ({l.code})
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Phân loại" htmlFor="classification" required error={err.classification} hint="Golden Reference sẽ được cấp mã HM-GOLDEN-<DÒNG>-NNN.">
        <Select id="classification" name="classification" defaultValue={values.classification}>
          {CLASSIFICATIONS.map((c) => (
            <option key={c} value={c}>
              {CLASSIFICATION_LABEL[c]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Phong cách" htmlFor="style" error={err.style}>
        <Input id="style" name="style" defaultValue={values.style} placeholder="VD: hoạt hình dễ thương, tối giản…" />
      </Field>
      <Field label="Bộ sưu tập" htmlFor="collection" error={err.collection}>
        <Input id="collection" name="collection" defaultValue={values.collection} placeholder="VD: Tết Đinh Mùi 2027" />
      </Field>
      <Field className="md:col-span-2" label="Thẻ" htmlFor="tags" error={err.tags} hint="Phân tách bằng dấu phẩy.">
        <Input id="tags" name="tags" defaultValue={values.tags} placeholder="tết, con dê, màu đỏ" />
      </Field>
      <Field className="md:col-span-2" label="Ghi chú" htmlFor="notes" error={err.notes}>
        <Textarea id="notes" name="notes" defaultValue={values.notes} />
      </Field>
      {state.message ? (
        <Alert className="md:col-span-2" variant={state.ok ? "success" : "destructive"}>
          {state.message}
        </Alert>
      ) : null}
      <div className="md:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Đang lưu…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
