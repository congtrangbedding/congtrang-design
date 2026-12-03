"use client";

import { useState } from "react";
import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import {
  ARTWORK_DEFAULTS,
  PRODUCT_TYPE_COUNT,
  PRODUCT_TYPE_LABEL,
  PRODUCT_TYPES,
  SHAPE_LABEL,
  SHAPES,
  type ProductTypeCode,
} from "@/modules/creative/constants";
import type { ActionState } from "@/modules/knowledge/errors";

export type ProjectFormValues = {
  name: string;
  productLineCode: string;
  collectionName: string;
  theme: string;
  targetCustomer: string;
  productType: ProductTypeCode;
  artworkCount: number;
  exactTexts: string[];
  shape: string;
  widthCm: number;
  heightCm: number;
  aspectRatio: string;
  preferredStyle: string;
  colorPreferences: string;
  personalization: string;
  commercialObjectives: string;
  additionalRequirements: string;
  qualityTarget: number;
};

export function ProjectForm({
  action,
  productLines,
  values,
  submitLabel,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  productLines: { code: string; nameVi: string }[];
  values: ProjectFormValues;
  submitLabel: string;
}) {
  const { state, pending, onSubmit, fieldErrors: err } = useActionForm(action);
  const [type, setType] = useState<ProductTypeCode>(values.productType);
  const [count, setCount] = useState(values.artworkCount);
  const fixed = PRODUCT_TYPE_COUNT[type];
  const effective = fixed ?? count;
  const textError = Object.entries(err).find(([k]) => k.startsWith("exactTexts"))?.[1];

  return (
    <form onSubmit={onSubmit} className="grid gap-5 md:grid-cols-2" noValidate>
      <Field className="md:col-span-2" label="Tên dự án" htmlFor="name" required error={err.name}>
        <Input id="name" name="name" defaultValue={values.name} aria-invalid={!!err.name} />
      </Field>
      <Field label="Dòng sản phẩm" htmlFor="productLineCode" required error={err.productLineCode}>
        <Select id="productLineCode" name="productLineCode" defaultValue={values.productLineCode}>
          <option value="">Chọn…</option>
          {productLines.map((l) => (
            <option key={l.code} value={l.code}>
              {l.nameVi} ({l.code})
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Bộ sưu tập" htmlFor="collectionName" error={err.collectionName}>
        <Input id="collectionName" name="collectionName" defaultValue={values.collectionName} placeholder="VD: Tết Đinh Mùi 2027" />
      </Field>
      <Field className="md:col-span-2" label="Chủ đề thiết kế" htmlFor="theme" required error={err.theme}>
        <Input id="theme" name="theme" defaultValue={values.theme} placeholder="VD: Dê con mang lộc về nhà" />
      </Field>
      <Field className="md:col-span-2" label="Khách hàng mục tiêu" htmlFor="targetCustomer" error={err.targetCustomer}>
        <Input id="targetCustomer" name="targetCustomer" defaultValue={values.targetCustomer} />
      </Field>
      <Field label="Loại sản phẩm" htmlFor="productType" required error={err.productType}>
        <Select id="productType" name="productType" value={type} onChange={(e) => setType(e.target.value as ProductTypeCode)}>
          {PRODUCT_TYPES.map((t) => (
            <option key={t} value={t}>
              {PRODUCT_TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Số artwork cần thiết kế" htmlFor="artworkCount" required error={err.artworkCount} hint={fixed ? "Cố định theo loại sản phẩm." : "2–12 artwork."}>
        <Input id="artworkCount" name="artworkCount" type="number" min={1} max={12} value={effective} disabled={fixed !== null} onChange={(e) => setCount(Number(e.target.value))} />
      </Field>
      <Field
        className="md:col-span-2"
        label={`Nội dung chữ chính xác trên artwork — ${effective} dòng (mỗi dòng cho một artwork)`}
        htmlFor="exactTexts"
        required
        error={textError ?? err.exactTexts}
        hint="Gõ bằng bộ gõ tiếng Việt Unicode. Chữ được giữ nguyên tuyệt đối trong ý tưởng, brief và prompt."
      >
        <Textarea id="exactTexts" name="exactTexts" rows={Math.max(2, effective)} defaultValue={values.exactTexts.join("\n")} className="text-base font-medium" aria-invalid={!!textError} />
      </Field>
      <Field label="Hình dạng" htmlFor="shape" error={err.shape}>
        <Select id="shape" name="shape" defaultValue={values.shape}>
          {SHAPES.map((s) => (
            <option key={s} value={s}>
              {SHAPE_LABEL[s]}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Rộng (cm)" htmlFor="widthCm" required error={err.widthCm}>
          <Input id="widthCm" name="widthCm" type="number" step="0.1" defaultValue={values.widthCm} />
        </Field>
        <Field label="Cao (cm)" htmlFor="heightCm" required error={err.heightCm}>
          <Input id="heightCm" name="heightCm" type="number" step="0.1" defaultValue={values.heightCm} />
        </Field>
        <Field label="Tỉ lệ" htmlFor="aspectRatio" required error={err.aspectRatio}>
          <Input id="aspectRatio" name="aspectRatio" defaultValue={values.aspectRatio} />
        </Field>
      </div>
      <Field label="Phong cách mong muốn" htmlFor="preferredStyle" error={err.preferredStyle}>
        <Input id="preferredStyle" name="preferredStyle" defaultValue={values.preferredStyle} />
      </Field>
      <Field label="Màu sắc ưu tiên" htmlFor="colorPreferences" error={err.colorPreferences}>
        <Input id="colorPreferences" name="colorPreferences" defaultValue={values.colorPreferences} />
      </Field>
      <Field className="md:col-span-2" label="Yêu cầu cá nhân hóa" htmlFor="personalization" error={err.personalization}>
        <Textarea id="personalization" name="personalization" rows={2} defaultValue={values.personalization} />
      </Field>
      <Field className="md:col-span-2" label="Mục tiêu thương mại" htmlFor="commercialObjectives" error={err.commercialObjectives}>
        <Textarea id="commercialObjectives" name="commercialObjectives" rows={2} defaultValue={values.commercialObjectives} />
      </Field>
      <Field className="md:col-span-2" label="Yêu cầu sáng tạo bổ sung" htmlFor="additionalRequirements" error={err.additionalRequirements}>
        <Textarea id="additionalRequirements" name="additionalRequirements" rows={2} defaultValue={values.additionalRequirements} />
      </Field>
      <Field label="Mục tiêu chất lượng (0–100)" htmlFor="qualityTarget" required error={err.qualityTarget}>
        <Input id="qualityTarget" name="qualityTarget" type="number" min={0} max={100} defaultValue={values.qualityTarget} />
      </Field>
      <p className="self-end text-xs text-muted-foreground">
        Mặc định HOMIES: ngang {ARTWORK_DEFAULTS.aspectRatio}, {ARTWORK_DEFAULTS.widthCm} × {ARTWORK_DEFAULTS.heightCm} cm, artwork phẳng, không mockup.
        Ảnh tham chiếu được chọn ở bước 2.
      </p>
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
