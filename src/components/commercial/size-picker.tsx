"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";
import { MATERIAL_LABEL, projectSizeSchema, sizeKey, type MaterialCode, type ProjectSize, type SizeShape } from "@/modules/commercial/constants";

export type SizeLibrary = { code: MaterialCode; approved: boolean; sizes: ProjectSize[] }[];

const SHAPES: { id: SizeShape; label: string }[] = [
  { id: "RECTANGLE", label: "Chữ nhật" },
  { id: "SQUARE", label: "Vuông" },
  { id: "ROUND", label: "Tròn" },
];
const num = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * ST-A.1 — several sizes per product. Suggestions come only from APPROVED Material Library profiles; anything else is a
 * size the user types. Round products use a diameter. The selection is posted as JSON in the hidden "sizes" field.
 */
export function SizePicker({ library, initial }: { library: SizeLibrary; initial: ProjectSize[] }) {
  const [selected, setSelected] = useState<ProjectSize[]>(initial);
  const [shape, setShape] = useState<SizeShape>("RECTANGLE");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [error, setError] = useState<string | null>(null);
  const keys = new Set(selected.map(sizeKey));
  const offered = library.filter((m) => m.approved && m.sizes.length > 0);

  const toggle = (s: ProjectSize) => setSelected((cur) => (cur.some((x) => sizeKey(x) === sizeKey(s)) ? cur.filter((x) => sizeKey(x) !== sizeKey(s)) : [...cur, s]));
  const addCustom = () => {
    const raw =
      shape === "ROUND"
        ? { shape, diameterCm: num(a), source: "CUSTOM" as const }
        : { shape, widthCm: num(a), heightCm: shape === "SQUARE" ? num(a) : num(b), source: "CUSTOM" as const };
    const parsed = projectSizeSchema.safeParse(raw);
    if (!parsed.success) return setError(shape === "ROUND" ? "Nhập đường kính (cm) là số dương." : "Nhập kích thước (cm) là số dương.");
    if (keys.has(sizeKey(parsed.data))) return setError("Kích thước này đã được chọn.");
    setSelected((cur) => [...cur, parsed.data]);
    setA("");
    setB("");
    setError(null);
  };

  return (
    <fieldset className="grid gap-2" data-testid="size-picker">
      <legend className="mb-1 text-sm font-medium">Kích thước</legend>
      <input type="hidden" name="sizes" value={JSON.stringify(selected)} />
      {offered.length ? (
        <div className="grid gap-1.5">
          {offered.map((m) => (
            <div key={m.code} className="flex flex-wrap items-center gap-1.5">
              <span className="w-full text-xs text-muted-foreground">{MATERIAL_LABEL[m.code]} · đã duyệt</span>
              {m.sizes.map((s) => (
                <button
                  key={sizeKey(s)}
                  type="button"
                  aria-pressed={keys.has(sizeKey(s))}
                  onClick={() => toggle(s)}
                  className={cn("rounded-full border px-2.5 py-1 text-xs", keys.has(sizeKey(s)) ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted")}
                  data-testid="library-size"
                >
                  {s.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="no-approved-sizes">
          Chưa có kích thước đã duyệt trong Thư viện chất liệu. Có thể thêm kích thước riêng bên dưới.
        </p>
      )}
      <div className="grid grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1.5">
        <Select value={shape} onChange={(e) => setShape(e.target.value as SizeShape)} aria-label="Hình dạng kích thước" className="h-9" data-testid="size-shape">
          {SHAPES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </Select>
        <Input
          value={a}
          onChange={(e) => setA(e.target.value)}
          inputMode="decimal"
          placeholder={shape === "ROUND" ? "Đường kính (cm)" : shape === "SQUARE" ? "Cạnh (cm)" : "Rộng (cm)"}
          aria-label={shape === "ROUND" ? "Đường kính (cm)" : shape === "SQUARE" ? "Cạnh (cm)" : "Rộng (cm)"}
          className={cn("h-9", shape !== "RECTANGLE" && "col-span-2")}
          data-testid="size-a"
        />
        {shape === "RECTANGLE" ? (
          <Input value={b} onChange={(e) => setB(e.target.value)} inputMode="decimal" placeholder="Dài (cm)" aria-label="Dài (cm)" className="h-9" data-testid="size-b" />
        ) : null}
      </div>
      <div>
        <Button type="button" size="sm" variant="outline" onClick={addCustom} data-testid="size-add">
          + Thêm kích thước riêng
        </Button>
      </div>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {selected.length ? (
        <ul className="flex flex-wrap gap-1.5" data-testid="selected-sizes">
          {selected.map((s) => (
            <li key={sizeKey(s)} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs" data-testid="selected-size">
              {s.label}
              <span className="text-muted-foreground">{s.source === "CUSTOM" ? "· riêng" : s.materialCode ? `· ${s.materialCode}` : ""}</span>
              <button type="button" onClick={() => toggle(s)} aria-label={`Bỏ ${s.label}`} className="rounded-full p-0.5 hover:bg-muted" data-testid="size-remove">
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">Chưa chọn kích thước nào.</p>
      )}
    </fieldset>
  );
}
