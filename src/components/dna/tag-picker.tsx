"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { TAG_CATEGORIES, TAG_CATEGORY_LABEL, normalizeTag, searchVocabulary, type SuggestedTag, type TagCategory, type VocabularyEntry } from "@/modules/dna/tags";

/**
 * Controlled tag editor: current tags (removable), AI / measured suggestions (click to add; unknown ones are marked),
 * vocabulary search by category, and custom tags. Emits a comma-separated hidden input for the existing forms.
 */
export function TagPicker({
  name,
  inputId,
  value,
  onChange,
  suggestions = [],
  vocabulary,
  testId,
}: {
  name?: string;
  /** id of the text input, so an external <label htmlFor> ("Thẻ") targets it. */
  inputId?: string;
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: SuggestedTag[];
  vocabulary: VocabularyEntry[];
  testId?: string;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<TagCategory | "">("");
  const add = (t: string) => {
    const n = normalizeTag(t);
    if (n && n.length <= 40 && !value.includes(n) && value.length < 20) onChange([...value, n]);
  };
  const matches = query || category ? searchVocabulary({ entries: vocabulary, synonyms: [] }, query, category).filter((e) => !value.includes(e.tag)).slice(0, 24) : [];
  const pending = suggestions.filter((s) => !value.includes(s.tag));
  // Text typed but not yet committed (e.g. "mèo, pastel") is saved too: the form never silently drops user input.
  const typed = query.split(",").map(normalizeTag).filter((t) => t && t.length <= 40 && !value.includes(t));
  const submitted = [...value, ...typed].slice(0, 20);
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      {name ? <input type="hidden" name={name} value={submitted.join(", ")} /> : null}
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-[var(--radius-control)] border border-input bg-card px-2 py-1.5">
        {value.length === 0 ? <span className="text-xs text-muted-foreground">Chưa có thẻ.</span> : null}
        {value.map((t) => (
          <Badge key={t} className="gap-1">
            {t}
            <button type="button" aria-label={`Bỏ ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
              <X className="size-3" aria-hidden />
            </button>
          </Badge>
        ))}
      </div>
      {pending.length ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Gợi ý:</span>
          {pending.map((s) => (
            <button key={s.tag} type="button" onClick={() => add(s.tag)} title={s.known ? (s.category ? TAG_CATEGORY_LABEL[s.category] : "") : "Ngoài bộ từ vựng: chỉ là gợi ý, cần bạn xác nhận"}>
              <Badge variant={s.known ? "outline" : "warning"}>
                + {s.tag}
                {s.source === "MEASURED" ? " (đo)" : s.known ? "" : " (mới)"}
              </Badge>
            </button>
          ))}
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...value, ...pending.filter((s) => s.known).map((s) => s.tag)].slice(0, 20))}>
            Thêm các gợi ý trong từ vựng
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Select aria-label="Lọc theo danh mục" value={category} onChange={(e) => setCategory(e.target.value as TagCategory | "")} className="w-44">
          <option value="">Mọi danh mục</option>
          {TAG_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {TAG_CATEGORY_LABEL[c]}
            </option>
          ))}
        </Select>
        <Input
          id={inputId}
          placeholder="Tìm trong từ vựng hoặc gõ thẻ mới rồi Enter"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const next = [...value];
              for (const t of typed) if (next.length < 20) next.push(t);
              onChange(next);
              setQuery("");
            }
          }}
          className="min-w-56 flex-1"
        />
      </div>
      {matches.length ? (
        <div className="flex flex-wrap gap-1.5">
          {matches.map((m) => (
            <button key={m.tag} type="button" onClick={() => add(m.tag)}>
              <Badge variant="outline">+ {m.tag}</Badge>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
