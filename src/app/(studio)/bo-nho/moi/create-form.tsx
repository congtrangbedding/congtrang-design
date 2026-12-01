"use client";

import { useRef, useState } from "react";
import { AnalysisControls } from "@/components/dna/analysis-controls";
import { DnaDetails, TechnicalFacts } from "@/components/dna/dna-details";
import { TagPicker } from "@/components/dna/tag-picker";
import { useActionForm } from "@/components/use-action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import type { DnaView, ProviderStatus } from "@/modules/dna/view";
import type { VocabularyEntry } from "@/modules/dna/tags";
import { CLASSIFICATIONS, CLASSIFICATION_LABEL } from "@/modules/knowledge/constants";
import type { ActionState } from "@/modules/knowledge/errors";

type Line = { code: string; nameVi: string };
type Text = "title" | "productLineCode" | "style" | "collection" | "notes" | "mainSubject";
type Lists = "tags" | "secondaryStyles" | "decorativeMotifs";

const asList = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);

/**
 * Thêm tham chiếu with the DNA analyzer: upload → (optional) analysis → suggestions fill EMPTY fields only → the user
 * edits anything → normal save. Manual entry works exactly as before without any analysis.
 */
export function CreateReferenceWithDna({
  action,
  productLines,
  maxUploadMb,
  providers,
  defaultProvider,
  vocabulary,
  collections,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  productLines: Line[];
  maxUploadMb: number;
  providers: ProviderStatus[];
  defaultProvider: string;
  vocabulary: VocabularyEntry[];
  collections: string[];
}) {
  const { state, pending, onSubmit, fieldErrors: err } = useActionForm(action);
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<Record<Text, string>>({ title: "", productLineCode: "", style: "", collection: "", notes: "", mainSubject: "" });
  const [classification, setClassification] = useState("GENERAL_REFERENCE");
  const [lists, setLists] = useState<Record<Lists, string[]>>({ tags: [], secondaryStyles: [], decorativeMotifs: [] });
  const [usePalette, setUsePalette] = useState(true);
  const [views, setViews] = useState<DnaView[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = views.find((v) => v.id === activeId) ?? views[0] ?? null;

  const fill = (v: DnaView) => {
    const p = v.proposed;
    setText((cur) => {
      const next = { ...cur };
      for (const k of Object.keys(cur) as Text[]) if (!cur[k].trim() && typeof p[k] === "string") next[k] = p[k] as string;
      return next;
    });
    setLists((cur) => ({
      tags: cur.tags.length ? cur.tags : asList(p.tags),
      secondaryStyles: cur.secondaryStyles.length ? cur.secondaryStyles : asList(p.secondaryStyles),
      decorativeMotifs: cur.decorativeMotifs.length ? cur.decorativeMotifs : asList(p.decorativeMotifs),
    }));
  };

  const suggestion = (k: Text) => {
    const s = active?.proposed[k];
    if (typeof s !== "string" || s === text[k]) return null;
    return (
      <span className="text-xs text-muted-foreground">
        Gợi ý AI: “{s}”{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => setText((c) => ({ ...c, [k]: s }))}>
          Dùng gợi ý
        </button>
      </span>
    );
  };

  const completed = active?.status === "COMPLETED" ? active : null;
  const dnaFields = completed
    ? (Object.keys(completed.proposed) as string[]).filter((f) => (f === "colorPalette" ? usePalette : f in text ? text[f as Text].trim() !== "" : lists[f as Lists]?.length > 0))
    : [];

  return (
    <form onSubmit={onSubmit} className="grid gap-5 md:grid-cols-2" noValidate data-testid="reference-create-form">
      <Field className="md:col-span-2" label="Ảnh gốc" htmlFor="file" error={err.file} hint={`PNG, JPEG hoặc WebP · tối đa ${maxUploadMb} MB · cạnh ngắn ≥ 300px. Có thể bỏ trống và tải lên sau. Ảnh gốc được lưu nguyên vẹn, riêng tư.`}>
        <Input
          ref={fileRef}
          id="file"
          name="file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="h-auto py-2"
          aria-invalid={!!err.file}
          onChange={() => {
            setViews([]);
            setActiveId(null);
          }}
        />
      </Field>

      <div className="md:col-span-2">
        <AnalysisControls
          providers={providers}
          defaultProvider={defaultProvider}
          hasPrevious={false}
          buildSource={() => {
            const f = fileRef.current?.files?.[0];
            if (!f) return null;
            const fd = new FormData();
            fd.set("file", f);
            return fd;
          }}
          onResult={(v) => {
            setViews(v);
            setActiveId(v[0]?.id ?? null);
            const first = v.find((x) => x.status === "COMPLETED");
            if (first) fill(first);
          }}
        />
      </div>

      {active ? (
        <div className="md:col-span-2 grid gap-4 rounded-[var(--radius-card)] border border-border p-4 lg:grid-cols-[1fr_2fr]" data-testid="dna-result">
          <div className="flex flex-col gap-3">
            {views.length > 1 ? (
              <Select value={active.id} onChange={(e) => setActiveId(e.target.value)} aria-label="Chọn kết quả kiểm tra chéo">
                {views.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.provider} {v.model ?? ""} {v.status === "COMPLETED" ? "" : "(chưa hoàn tất)"}
                  </option>
                ))}
              </Select>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {active.provider}
              {active.model ? ` · ${active.model}` : ""} · {active.promptVersion}
              {active.cached ? " · dùng lại kết quả đã có" : ""}
            </p>
            {active.technical ? <TechnicalFacts technical={active.technical} palette={active.palette} /> : null}
            {active.palette.length ? (
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={usePalette} onChange={(e) => setUsePalette(e.target.checked)} /> Lưu bảng màu đo được vào tham chiếu
              </label>
            ) : null}
          </div>
          <DnaDetails view={active} />
        </div>
      ) : null}

      <Field className="md:col-span-2" label="Tên tham chiếu" htmlFor="title" required error={err.title} hint={suggestion("title")}>
        <Input id="title" name="title" value={text.title} onChange={(e) => setText((c) => ({ ...c, title: e.target.value }))} aria-invalid={!!err.title} />
      </Field>
      <Field label="Dòng sản phẩm" htmlFor="productLineCode" required error={err.productLineCode} hint={suggestion("productLineCode") ?? "Bạn luôn có thể chọn khác gợi ý của AI."}>
        <Select id="productLineCode" name="productLineCode" value={text.productLineCode} onChange={(e) => setText((c) => ({ ...c, productLineCode: e.target.value }))} aria-invalid={!!err.productLineCode}>
          <option value="">Chọn dòng sản phẩm…</option>
          {productLines.map((l) => (
            <option key={l.code} value={l.code}>
              {l.nameVi} ({l.code})
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Phân loại" htmlFor="classification" required error={err.classification} hint="Do bạn chọn; AI không đề xuất phân loại. Golden Reference được cấp mã HM-GOLDEN-<DÒNG>-NNN.">
        <Select id="classification" name="classification" value={classification} onChange={(e) => setClassification(e.target.value)}>
          {CLASSIFICATIONS.map((c) => (
            <option key={c} value={c}>
              {CLASSIFICATION_LABEL[c]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Phong cách chính" htmlFor="style" error={err.style} hint={suggestion("style")}>
        <Input id="style" name="style" value={text.style} onChange={(e) => setText((c) => ({ ...c, style: e.target.value }))} placeholder="VD: kawaii, tối giản…" />
      </Field>
      <Field
        label="Bộ sưu tập"
        htmlFor="collection"
        error={err.collection}
        hint={
          completed?.result?.collection ? (
            <span className="text-xs text-muted-foreground">
              {completed.result.collection.existing ? "Trùng tên bộ sưu tập đã có." : "Tên mới do AI gợi ý (chưa có trong hệ thống, không cấp mã)."} {suggestion("collection")}
            </span>
          ) : (
            "Chọn tên có sẵn hoặc nhập tên mới. Không tự cấp mã bộ."
          )
        }
      >
        <Input id="collection" name="collection" list="dna-collections" value={text.collection} onChange={(e) => setText((c) => ({ ...c, collection: e.target.value }))} placeholder="VD: Tết Đinh Mùi 2027" />
        <datalist id="dna-collections">
          {collections.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field className="md:col-span-2" label="Thẻ" htmlFor="tags" error={err.tags} hint="Chuẩn hoá: chữ thường, Unicode NFC, bỏ trùng. Thẻ “mới” ngoài từ vựng chỉ được lưu khi bạn chọn.">
        <TagPicker name="tags" inputId="tags" value={lists.tags} onChange={(t) => setLists((c) => ({ ...c, tags: t }))} suggestions={completed?.result?.tags ?? []} vocabulary={vocabulary} testId="tag-picker" />
      </Field>
      {completed ? (
        <>
          <Field label="Chủ thể chính" htmlFor="mainSubject" hint={suggestion("mainSubject")}>
            <Input id="mainSubject" value={text.mainSubject} onChange={(e) => setText((c) => ({ ...c, mainSubject: e.target.value }))} />
          </Field>
          <Field label="Phong cách phụ" htmlFor="secondaryStyles" hint="Phân tách bằng dấu phẩy.">
            <Input id="secondaryStyles" value={lists.secondaryStyles.join(", ")} onChange={(e) => setLists((c) => ({ ...c, secondaryStyles: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))} />
          </Field>
          <Field className="md:col-span-2" label="Hoạ tiết trang trí" htmlFor="decorativeMotifs" hint="Phân tách bằng dấu phẩy.">
            <Input id="decorativeMotifs" value={lists.decorativeMotifs.join(", ")} onChange={(e) => setLists((c) => ({ ...c, decorativeMotifs: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))} />
          </Field>
          <input type="hidden" name="dnaAnalysisId" value={completed.id} />
          <input type="hidden" name="dnaFields" value={dnaFields.join(",")} />
          <input type="hidden" name="mainSubject" value={text.mainSubject} />
          <input type="hidden" name="secondaryStyles" value={lists.secondaryStyles.join(",")} />
          <input type="hidden" name="decorativeMotifs" value={lists.decorativeMotifs.join(",")} />
        </>
      ) : null}
      <Field className="md:col-span-2" label="Ghi chú" htmlFor="notes" error={err.notes} hint={suggestion("notes")}>
        <Textarea id="notes" name="notes" value={text.notes} onChange={(e) => setText((c) => ({ ...c, notes: e.target.value }))} />
      </Field>
      {state.message ? (
        <Alert className="md:col-span-2" variant={state.ok ? "success" : "destructive"}>
          {state.message}
        </Alert>
      ) : null}
      <div className="md:col-span-2 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Đang lưu…" : "Lưu tham chiếu"}
        </Button>
        {completed ? <span className="text-xs text-muted-foreground">Khi lưu, các trường bạn giữ lại được ghi nhận là đã xác nhận cho lần phân tích này.</span> : null}
      </div>
    </form>
  );
}
