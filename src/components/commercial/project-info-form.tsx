"use client";

import { Alert } from "@/components/ui/alert";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { LoadingButton } from "@/components/ui/loading";
import { useActionForm } from "@/components/use-action-form";
import {
  INPUT_MODES,
  INPUT_MODE_LABEL,
  MATERIAL_CODES,
  PRODUCT_SHAPES,
  PRODUCT_SHAPE_LABEL,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABEL,
  THEME_PRESETS,
  type ProjectSize,
} from "@/modules/commercial/constants";
import type { ActionState } from "@/modules/knowledge/errors";
import { SizePicker, type SizeLibrary } from "./size-picker";

type Values = {
  id?: string;
  revision?: number;
  collectionName: string;
  inputMode: string;
  theme: string | null;
  materialCodes: string[];
  productShape: string | null;
  sizes?: ProjectSize[];
  sizeNote: string | null;
  status: string;
};

const chip = "inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5";
const MATERIAL_SHORT: Record<string, string> = { BALI: "Bali (Nỉ)", CUU: "Cừu (Lông)", SILICON: "Silicon (Cao su)" };

/**
 * "create": collection name + image-source mode (Commercial Mode default).
 * "sidebar": Section 02 — product information in the right column (mode is chosen at the top of the project and kept
 * here as a hidden value). Presets and checkboxes first; free text only for the name, a custom theme and a note.
 */
export function ProjectInfoForm({
  action,
  values,
  submitLabel,
  variant,
  sizeLibrary = [],
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  values: Values;
  submitLabel: string;
  variant: "create" | "sidebar";
  sizeLibrary?: SizeLibrary;
}) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(action);
  const isPreset = !values.theme || (THEME_PRESETS as readonly string[]).includes(values.theme);
  return (
    <form onSubmit={onSubmit} className="grid gap-4" data-testid="project-info-form">
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
      {values.revision ? <input type="hidden" name="revision" value={values.revision} /> : null}
      <Field label="Tên bộ sưu tập" htmlFor="collectionName" required error={fieldErrors.collectionName}>
        <Input id="collectionName" name="collectionName" defaultValue={values.collectionName} maxLength={160} required />
      </Field>
      {variant === "create" ? (
        <>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Nguồn hình ảnh</legend>
            <div className="flex flex-wrap gap-2">
              {INPUT_MODES.map((m) => (
                <label key={m} className={chip}>
                  <input type="radio" name="inputMode" value={m} defaultChecked={values.inputMode === m} data-testid={`input-mode-${m}`} />
                  {INPUT_MODE_LABEL[m]}
                </label>
              ))}
            </div>
          </fieldset>
          <input type="hidden" name="status" value="DRAFT" />
        </>
      ) : (
        <>
          <input type="hidden" name="inputMode" value={values.inputMode} />
          <Field label="Chủ đề" htmlFor="theme">
            <Select id="theme" name="theme" defaultValue={isPreset ? values.theme ?? "" : ""}>
              <option value="">— Chưa chọn —</option>
              {THEME_PRESETS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="Chủ đề tùy chỉnh" htmlFor="themeCustom" hint="Nếu nhập, dùng thay cho chủ đề ở trên.">
            <Input id="themeCustom" name="themeCustom" defaultValue={isPreset ? "" : values.theme ?? ""} maxLength={120} />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Chất liệu có bán</legend>
            <div className="flex flex-wrap gap-2">
              {MATERIAL_CODES.map((m) => (
                <label key={m} className={chip}>
                  <input type="checkbox" name="materialCodes" value={m} defaultChecked={values.materialCodes.includes(m)} data-testid={`material-${m}`} />
                  {MATERIAL_SHORT[m]}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Hình dạng sản phẩm" htmlFor="productShape">
            <Select id="productShape" name="productShape" defaultValue={values.productShape ?? ""}>
              <option value="">— Chưa chọn —</option>
              {PRODUCT_SHAPES.map((s) => (
                <option key={s} value={s}>
                  {PRODUCT_SHAPE_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <SizePicker library={sizeLibrary} initial={values.sizes ?? []} />
          {fieldErrors.sizes ? <p className="text-xs text-destructive">{fieldErrors.sizes}</p> : null}
          <Field label="Ghi chú" htmlFor="sizeNote" hint="Không ước lượng kích thước từ ảnh.">
            <Input id="sizeNote" name="sizeNote" defaultValue={values.sizeNote ?? ""} maxLength={300} />
          </Field>
          <Field label="Trạng thái" htmlFor="status">
            <Select id="status" name="status" defaultValue={values.status}>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
        </>
      )}
      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      <div>
        <LoadingButton type="submit" pending={pending} pendingLabel="Đang lưu…" data-testid="project-save">
          {submitLabel}
        </LoadingButton>
      </div>
    </form>
  );
}
