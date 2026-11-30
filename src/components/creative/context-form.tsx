"use client";

import { useActionForm } from "@/components/use-action-form";
import { ClassificationBadge } from "@/components/knowledge-badges";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Classification } from "@/modules/knowledge/constants";
import type { ActionState } from "@/modules/knowledge/errors";

export type ContextRefItem = {
  id: string;
  title: string;
  classification: Classification;
  goldenCode: string | null;
  productLineName: string;
  thumbUrl: string | null;
  imageAvailable: boolean;
  reasons: string[];
  founderComment: string | null;
  founderScores: string | null;
  selected: boolean;
  suggested: boolean;
};
export type ContextRuleItem = { id: string; ruleCode: string; statement: string; reasons: string[]; selected: boolean };

/** Step 2: the founder reviews, removes or adds references and rules before any AI run. */
export function ContextForm({
  action,
  refs,
  others,
  rules,
  disabled,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  refs: ContextRefItem[];
  others: { id: string; title: string; classification: Classification; productLineName: string }[];
  rules: ContextRuleItem[];
  disabled: boolean;
}) {
  const { state, pending, onSubmit } = useActionForm(action);
  const groups: [string, Classification][] = [
    ["Golden Reference", "GOLDEN_REFERENCE"],
    ["Mẫu tích cực", "POSITIVE_REFERENCE"],
    ["Mẫu tiêu cực", "NEGATIVE_REFERENCE"],
    ["Tham chiếu chung", "GENERAL_REFERENCE"],
  ];
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" data-testid="context-form">
      {groups.map(([label, cls]) => {
        const items = refs.filter((r) => r.classification === cls);
        if (items.length === 0 && cls === "GENERAL_REFERENCE") return null;
        return (
          <section key={cls}>
            <h3 className="mb-2 text-sm font-semibold">{label}</h3>
            {items.length === 0 ? (
              <p className="text-xs text-muted-foreground">Không có tham chiếu phù hợp.</p>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {items.map((r) => (
                  <li key={r.id}>
                    <label className="flex h-full cursor-pointer flex-col gap-2 rounded-lg border border-border bg-card p-3 text-sm has-[:checked]:border-primary">
                      <span className="flex items-center gap-2">
                        <input type="checkbox" name="ref" value={r.id} defaultChecked={r.selected} disabled={disabled} className="size-4 accent-[var(--color-primary)]" />
                        <span className="font-medium">{r.title}</span>
                      </span>
                      {r.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.thumbUrl} alt={r.title} className="aspect-[3/2] w-full rounded object-contain bg-muted" />
                      ) : (
                        <span className="flex aspect-[3/2] w-full items-center justify-center rounded bg-muted text-xs text-muted-foreground">
                          {r.imageAvailable ? "Không tải được bản xem trước" : "Ảnh gốc chưa có — chỉ dùng đánh giá bằng chữ"}
                        </span>
                      )}
                      <span className="flex flex-wrap gap-1">
                        <ClassificationBadge value={r.classification} />
                        {r.goldenCode ? <Badge variant="gold">{r.goldenCode}</Badge> : null}
                        <Badge>{r.productLineName}</Badge>
                        {r.suggested ? <Badge variant="success">Gợi ý</Badge> : <Badge variant="outline">Thêm thủ công</Badge>}
                      </span>
                      {r.founderScores ? <span className="text-xs">Founder: {r.founderScores}</span> : null}
                      {r.founderComment ? <span className="text-xs italic text-muted-foreground">“{r.founderComment}”</span> : null}
                      {r.reasons.length ? <span className="text-xs text-muted-foreground">Lý do: {r.reasons.join(" · ")}</span> : null}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {others.length ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Thêm tham chiếu khác</h3>
          <select name="ref" multiple disabled={disabled} className="h-32 w-full rounded-[var(--radius-control)] border border-input bg-card p-1 text-sm" aria-label="Thêm tham chiếu khác">
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title} · {o.productLineName} · {o.classification}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">Giữ Ctrl (Cmd) để chọn nhiều.</p>
        </section>
      ) : null}

      <section>
        <h3 className="mb-2 text-sm font-semibold">Quy tắc chuyên gia đã xác nhận</h3>
        {rules.length === 0 ? (
          <p className="text-xs text-muted-foreground">Chưa có quy tắc đã xác nhận áp dụng cho dòng sản phẩm này. Quy tắc “Đề xuất” không được dùng.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {rules.map((r) => (
              <li key={r.id}>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="rule" value={r.id} defaultChecked={r.selected} disabled={disabled} className="mt-1 size-4 accent-[var(--color-primary)]" />
                  <span>
                    <Badge variant="outline">{r.ruleCode}</Badge> {r.statement}
                    {r.reasons.length ? <span className="block text-xs text-muted-foreground">{r.reasons.join(" · ")}</span> : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      {state.message ? <Alert variant={state.ok ? "success" : "destructive"}>{state.message}</Alert> : null}
      {!disabled ? (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="mode" value="custom" disabled={pending}>
            Lưu ngữ cảnh đã chọn
          </Button>
          <Button type="submit" name="mode" value="auto" variant="outline" disabled={pending}>
            Dùng gợi ý tự động
          </Button>
        </div>
      ) : null}
    </form>
  );
}
