"use client";

import { Alert } from "@/components/ui/alert";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { LoadingButton } from "@/components/ui/loading";
import { useActionForm } from "@/components/use-action-form";
import {
  INPUT_MODES,
  INPUT_MODE_LABEL,
  MATERIAL_CODES,
  MATERIAL_LABEL,
  PRODUCT_SHAPES,
  PRODUCT_SHAPE_LABEL,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABEL,
  THEME_PRESETS,
} from "@/modules/commercial/constants";
import type { ActionState } from "@/modules/knowledge/errors";
import { cn } from "@/lib/utils";

type Values = {
  id?: string;
  revision?: number;
  collectionName: string;
  inputMode: string;
  theme: string | null;
  materialCodes: string[];
  productShape: string | null;
  widthCm: number | null;
  heightCm: number | null;
  sizeNote: string | null;
  status: string;
};

const chip = "inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5";

/**
 * Section 02 — product information (also used to create a project). Selections and presets first; the only free-text
 * fields are the collection name, an optional custom theme and an optional size note. Size is never estimated.
 */
export function ProjectInfoForm({ action, values, submitLabel, compact = false }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; values: Values; submitLabel: string; compact?: boolean }) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(action);
  const presetTheme = values.theme && (THEME_PRESETS as readonly string[]).includes(values.theme) ? values.theme : values.theme ? "__custom" : "";
  return (
    <form onSubmit={onSubmit} className="grid gap-4" data-testid="project-info-form">
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
      {values.revision ? <input type="hidden" name="revision" value={values.revision} /> : null}
      <div className={cn("grid gap-4", !compact && "md:grid-cols-2")}>
        <Field label="Tên bộ sưu tập" htmlFor="collectionName" required error={fieldErrors.collectionName}>
          <Input id="collectionName" name="collectionName" defaultValue={values.collectionName} maxLength={160} required />
        </Field>
        <fieldset className="flex flex-col gap-1.5">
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
      </div>
      {!compact ? (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Chủ đề" htmlFor="theme" hint="Theme DNA đầy đủ sẽ có ở bước ST-B.">
              <Select id="theme" name="theme" defaultValue={presetTheme === "__custom" ? "" : presetTheme}>
                <option value="">— Chưa chọn —</option>
                {THEME_PRESETS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Chủ đề khác (tùy chọn)" htmlFor="themeCustom" hint="Ghi đè lựa chọn bên trái nếu nhập.">
              <Input id="themeCustom" name="themeCustom" defaultValue={presetTheme === "__custom" ? values.theme ?? "" : ""} maxLength={120} />
            </Field>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Chất liệu có bán cho sản phẩm này</legend>
            <div className="flex flex-wrap gap-2">
              {MATERIAL_CODES.map((m) => (
                <label key={m} className={chip}>
                  <input type="checkbox" name="materialCodes" value={m} defaultChecked={values.materialCodes.includes(m)} data-testid={`material-${m}`} />
                  {MATERIAL_LABEL[m]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 md:grid-cols-4">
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
            <Field label="Rộng (cm)" htmlFor="widthCm" error={fieldErrors.widthCm} hint="Kích thước đã xác nhận">
              <Input id="widthCm" name="widthCm" inputMode="decimal" defaultValue={values.widthCm ?? ""} />
            </Field>
            <Field label="Dài (cm)" htmlFor="heightCm" error={fieldErrors.heightCm}>
              <Input id="heightCm" name="heightCm" inputMode="decimal" defaultValue={values.heightCm ?? ""} />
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
          </div>
          <Field label="Ghi chú kích thước (tùy chọn)" htmlFor="sizeNote" hint="Ví dụ: có 2 size 60×90 và 80×120. Không ước lượng từ ảnh.">
            <Input id="sizeNote" name="sizeNote" defaultValue={values.sizeNote ?? ""} maxLength={300} />
          </Field>
        </>
      ) : (
        <input type="hidden" name="status" value="DRAFT" />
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
