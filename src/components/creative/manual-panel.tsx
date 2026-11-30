"use client";

import { CopyButton } from "@/components/copy-button";
import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form-controls";
import type { ActionState } from "@/modules/knowledge/errors";

/**
 * Manual provider: export the exact instructions for ChatGPT/Gemini (used outside this app),
 * then paste the JSON answer back. The answer is validated exactly like an API result.
 */
export function ManualPanel({
  pkg,
  importAction,
  requestKey,
}: {
  pkg: { system: string; user: string; jsonSchema: Record<string, unknown>; attachImages?: { id: string; title: string }[]; missingImages?: { id: string; title: string }[] };
  importAction: (s: ActionState, f: FormData) => Promise<ActionState>;
  requestKey: string;
}) {
  const { state, pending, onSubmit, fieldErrors } = useActionForm(importAction);
  const full = `${pkg.system}\n\n${pkg.user}\n\nTrả lời DUY NHẤT bằng JSON đúng theo JSON Schema sau:\n${JSON.stringify(pkg.jsonSchema)}`;
  return (
    <div className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Sao chép toàn bộ yêu cầu và dán vào ChatGPT hoặc Gemini.</li>
        {pkg.attachImages?.length ? <li>Đính kèm ảnh tham chiếu: {pkg.attachImages.map((a) => a.title).join(", ")} (tải từ Bộ nhớ HOMIES).</li> : null}
        <li>Dán câu trả lời JSON vào ô bên dưới. Hệ thống kiểm tra cấu trúc trước khi lưu.</li>
      </ol>
      {pkg.missingImages?.length ? (
        <Alert variant="warning">Chưa có ảnh gốc: {pkg.missingImages.map((m) => m.title).join(", ")}. AI chỉ dựa vào đánh giá bằng chữ.</Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <CopyButton text={full} label="Sao chép toàn bộ yêu cầu" />
        <CopyButton text={JSON.stringify(pkg.jsonSchema, null, 2)} label="Sao chép JSON Schema" />
      </div>
      <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
        <input type="hidden" name="requestKey" value={requestKey} />
        <Field label="Kết quả JSON từ ChatGPT / Gemini" htmlFor="json" error={fieldErrors.json}>
          <Textarea id="json" name="json" rows={8} className="font-mono text-xs" placeholder='{"commercialAnalysis": …}' />
        </Field>
        {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
        <div>
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? "Đang kiểm tra…" : "Nhập kết quả thủ công"}
          </Button>
        </div>
      </form>
    </div>
  );
}
