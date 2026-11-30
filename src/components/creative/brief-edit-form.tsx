"use client";

import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import type { ActionState } from "@/modules/knowledge/errors";

export type BriefEditValues = {
  designStory: string;
  commercialObjective: string;
  mainSubject: string;
  compositionLayout: string;
  typographyStyle: string;
  colorPalette: string;
  negativeRequirements: string;
  qualityChecklist: string;
  artworks: { position: number; exactText: string; layout: string; uniqueMessage: string }[];
};

/** Editing never changes a stored version: it saves a NEW draft version (re-approval needed). */
export function BriefEditForm({ action, values }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; values: BriefEditValues }) {
  const { state, pending, onSubmit, fieldErrors: err } = useActionForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Field label="Câu chuyện thiết kế" htmlFor="designStory">
        <Textarea id="designStory" name="designStory" rows={3} defaultValue={values.designStory} />
      </Field>
      <Field label="Mục tiêu thương mại" htmlFor="commercialObjective">
        <Textarea id="commercialObjective" name="commercialObjective" rows={2} defaultValue={values.commercialObjective} />
      </Field>
      <Field label="Chủ thể chính" htmlFor="mainSubject">
        <Textarea id="mainSubject" name="mainSubject" rows={2} defaultValue={values.mainSubject} />
      </Field>
      <Field label="Bố cục" htmlFor="compositionLayout">
        <Textarea id="compositionLayout" name="compositionLayout" rows={2} defaultValue={values.compositionLayout} />
      </Field>
      <Field label="Typography" htmlFor="typographyStyle">
        <Textarea id="typographyStyle" name="typographyStyle" rows={2} defaultValue={values.typographyStyle} />
      </Field>
      <Field label="Bảng màu (mỗi dòng: #HEX | tên | vai trò)" htmlFor="colorPalette">
        <Textarea id="colorPalette" name="colorPalette" rows={4} className="font-mono text-xs" defaultValue={values.colorPalette} />
      </Field>
      <Field label="Yêu cầu loại trừ (mỗi dòng một mục)" htmlFor="negativeRequirements">
        <Textarea id="negativeRequirements" name="negativeRequirements" rows={3} defaultValue={values.negativeRequirements} />
      </Field>
      <Field label="Checklist chất lượng (mỗi dòng một mục)" htmlFor="qualityChecklist">
        <Textarea id="qualityChecklist" name="qualityChecklist" rows={3} defaultValue={values.qualityChecklist} />
      </Field>
      {values.artworks.map((a) => (
        <fieldset key={a.position} className="rounded-lg border border-border p-3">
          <legend className="px-1 text-sm font-medium">
            Artwork {a.position}: “{a.exactText}” <span className="text-xs text-muted-foreground">(chữ cố định, sửa ở bước 1)</span>
          </legend>
          <input type="hidden" name="artworkPosition" value={a.position} />
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Bố cục riêng" htmlFor={`artwork-${a.position}-layout`}>
              <Textarea id={`artwork-${a.position}-layout`} name={`artwork-${a.position}-layout`} rows={2} defaultValue={a.layout} />
            </Field>
            <Field label="Thông điệp riêng" htmlFor={`artwork-${a.position}-message`}>
              <Textarea id={`artwork-${a.position}-message`} name={`artwork-${a.position}-message`} rows={2} defaultValue={a.uniqueMessage} />
            </Field>
          </div>
        </fieldset>
      ))}
      <Field label="Ghi chú thay đổi" htmlFor="changeNote" required error={err.changeNote}>
        <Input id="changeNote" name="changeNote" />
      </Field>
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Đang lưu…" : "Lưu phiên bản brief mới"}
        </Button>
      </div>
    </form>
  );
}
