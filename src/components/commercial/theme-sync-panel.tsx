"use client";

import { Check, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { CopyButton } from "@/components/copy-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { LoadingButton } from "@/components/ui/loading";
import { PRODUCT_SHAPES, PRODUCT_SHAPE_LABEL, SOURCE_TYPE_LABEL, type ProductShape, type SourceType } from "@/modules/commercial/constants";
import { PACK_THEMES, PACK_THEME_LABEL, type PackTheme } from "@/modules/commercial/image-packs";
import {
  CONFIDENCE_LABEL,
  CONFIDENCE_LEVELS,
  FIELD_LABEL,
  MIN_CONTRAST,
  THEME_ORIGIN_LABEL,
  THEME_PRESETS,
  THEME_PRESET_CODES,
  buildThemePrompt,
  dnaFromPreset,
  themeDnaSchema,
  themeReadability,
  themeWarnings,
  type ThemeColor,
  type ThemeDna,
  type ThemeOrigin,
  type ThemePresetCode,
} from "@/modules/commercial/theme-dna";
import type { ActionState } from "@/modules/knowledge/errors";
import { confirmThemeVersionAction, measureThemePaletteAction, saveThemeVersionAction, validateThemeJsonAction } from "@/app/(studio)/smart-template/actions";

export type ThemeSource = { id: string; thumbUrl: string | null; filename: string; sourceType: string };
export type ThemeVersionView = { id: string; versionNumber: number; origin: ThemeOrigin; createdAt: string; dna: ThemeDna; sourceAssetIds: string[]; note: string | null };

type Props = {
  projectId: string;
  readOnly: boolean;
  project: { collectionName: string; materialCodes: string[]; productShape: string | null; sizes: string[]; initialPreset: ThemePresetCode };
  sources: ThemeSource[];
  versions: ThemeVersionView[];
  confirmedId: string | null;
  confirmedAt: string | null;
};

const splitTags = (t: string) => t.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);

function TagField({ label, value, onChange, disabled, testId, uncertain }: { label: string; value: string[]; onChange: (v: string[]) => void; disabled: boolean; testId: string; uncertain: boolean }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <label className="grid gap-1 text-xs">
      <span className="font-medium">
        {label} {uncertain ? <Badge variant="warning">chưa chắc</Badge> : null}
      </span>
      <Input value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} onBlur={() => onChange(splitTags(text))} placeholder="Phân tách bằng dấu phẩy" className="h-8 text-xs" data-testid={testId} />
    </label>
  );
}

function Swatches({ title, colors, onChange, disabled, testId, max }: { title: string; colors: ThemeColor[]; onChange: (c: ThemeColor[]) => void; disabled: boolean; testId: string; max: number }) {
  const set = (i: number, patch: Partial<ThemeColor>) => onChange(colors.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  return (
    <div className="grid gap-1.5" data-testid={testId}>
      <p className="text-xs font-medium">{title}</p>
      <ul className="grid gap-1">
        {colors.map((c, i) => (
          <li key={i} className="flex min-w-0 items-center gap-1.5" data-testid={`${testId}-item`}>
            <input type="color" value={c.hex} disabled={disabled} onChange={(e) => set(i, { hex: e.target.value.toUpperCase(), proportion: null })} className="size-8 shrink-0 cursor-pointer rounded border" aria-label={`Màu ${i + 1}`} />
            <Input value={c.hex} disabled={disabled} onChange={(e) => set(i, { hex: e.target.value.trim().toUpperCase(), proportion: null })} className="h-8 w-[5.5rem] shrink-0 px-2 font-mono text-xs" aria-label={`Mã HEX ${i + 1}`} />
            <Input value={c.name ?? ""} disabled={disabled} onChange={(e) => set(i, { name: e.target.value || null })} placeholder="Tên màu" className="h-8 min-w-0 flex-1 text-xs" aria-label={`Tên màu ${i + 1}`} />
            {c.proportion !== null ? <span className="w-9 shrink-0 text-right text-[11px] text-muted-foreground">{Math.round(c.proportion * 100)}%</span> : null}
            {!disabled ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => onChange(colors.filter((_, n) => n !== i))} aria-label="Xóa màu">
                <X className="size-3.5" aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {!disabled && colors.length < max ? (
        <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => onChange([...colors, { hex: "#CCCCCC", name: null, proportion: null }])}>
          <Plus className="size-3.5" aria-hidden /> Thêm màu
        </Button>
      ) : null}
    </div>
  );
}

/** Step 03 · part A: Theme DNA (sources → theme / concept → palette → confirm). Never changes product pixels. */
export function ThemeSyncPanel({ projectId, readOnly, project, sources, versions, confirmedId, confirmedAt }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const confirmed = versions.find((v) => v.id === confirmedId) ?? null;
  const start0 = confirmed ?? versions[0] ?? null;
  const [dna, setDna] = useState<ThemeDna>(start0?.dna ?? dnaFromPreset(project.initialPreset));
  const [baseId, setBaseId] = useState<string | null>(start0?.id ?? null);
  const [sourceOrigin, setSourceOrigin] = useState<ThemeOrigin>(start0?.origin ?? "PRESET");
  const [edited, setEdited] = useState(false);
  const [dirty, setDirty] = useState(!start0);
  const [loadKey, setLoadKey] = useState(0);
  const [selected, setSelected] = useState<string[]>(start0?.sourceAssetIds.length ? start0.sourceAssetIds.filter((id) => sources.some((s) => s.id === id)) : sources.map((s) => s.id));
  const [jsonText, setJsonText] = useState("");
  const [msg, setMsg] = useState<ActionState | null>(null);
  const disabled = readOnly || pending;

  const load = (next: ThemeDna, origin: ThemeOrigin, base: string | null, isDirty: boolean) => {
    setDna(next);
    setSourceOrigin(origin);
    setBaseId(base);
    setEdited(false);
    setDirty(isDirty);
    setLoadKey((k) => k + 1);
  };
  const edit = (patch: Partial<ThemeDna>) => {
    setDna((d) => ({ ...d, ...patch }));
    setEdited(true);
    setDirty(true);
  };

  const valid = themeDnaSchema.safeParse(dna);
  const errors = valid.success ? [] : valid.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`);
  const read = themeReadability(dna);
  const warnings = themeWarnings(dna, { sourceCount: sources.length, materialCodes: project.materialCodes, projectShape: project.productShape, selectedSources: selected.length });
  const chosen = sources.filter((s) => selected.includes(s.id));
  const prompt = useMemo(
    () => buildThemePrompt({ collectionName: project.collectionName, materialCodes: project.materialCodes, productShape: project.productShape, sizes: project.sizes, sources: chosen.map((s) => ({ filename: s.filename, sourceType: s.sourceType })) }),
    [project, chosen],
  );
  const uncertain = (f: keyof typeof FIELD_LABEL) => dna.uncertainFields.includes(f);

  const save = (confirm: boolean) =>
    start(async () => {
      if (!dirty && baseId && confirm) {
        const r = await confirmThemeVersionAction(projectId, baseId);
        setMsg(r);
        if (r.ok) {
          router.refresh();
          document.getElementById("buoc-03-bo-anh")?.scrollIntoView({ behavior: "smooth" });
        }
        return;
      }
      const r = await saveThemeVersionAction(projectId, { origin: edited ? "EDITED" : sourceOrigin, dna, sourceAssetIds: selected, basedOnVersionId: baseId, confirm });
      setMsg(r);
      if (r.ok && r.versionId) {
        setBaseId(r.versionId);
        setSourceOrigin(edited ? "EDITED" : sourceOrigin);
        setEdited(false);
        setDirty(false);
        router.refresh();
        if (confirm) document.getElementById("buoc-03-bo-anh")?.scrollIntoView({ behavior: "smooth" });
      }
    });

  const measure = () =>
    start(async () => {
      const r = await measureThemePaletteAction(projectId, selected);
      setMsg(r);
      if (r.ok && r.dominant) {
        load({ ...dna, dominantColors: r.dominant, accentColors: r.accent ?? [] }, "LOCAL_PALETTE", baseId, true);
      }
    });

  const importJson = () =>
    start(async () => {
      const r = await validateThemeJsonAction(jsonText);
      setMsg(r);
      if (r.ok && r.dna) load(r.dna, "MANUAL_AI", baseId, true);
    });

  const currentBase = versions.find((v) => v.id === baseId) ?? null;
  return (
    <div className="grid gap-4" data-testid="theme-sync">
      {/* Status line */}
      <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="theme-status">
        {confirmed ? (
          <Badge variant="success" data-testid="theme-confirmed">
            <Check className="size-3.5" aria-hidden /> Đã xác nhận: {confirmed.dna.theme.name} · v{confirmed.versionNumber}
          </Badge>
        ) : (
          <Badge variant="warning" data-testid="theme-confirmed">
            Chưa xác nhận chủ đề
          </Badge>
        )}
        {confirmedAt ? <span className="text-xs text-muted-foreground">lúc {new Date(confirmedAt).toLocaleString("vi-VN")}</span> : null}
        <span className="text-xs text-muted-foreground" data-testid="theme-editor-state">
          Đang xem: {currentBase ? `v${currentBase.versionNumber} · ${THEME_ORIGIN_LABEL[currentBase.origin]}` : "bản mới"}
          {dirty ? ` · có thay đổi chưa lưu (${THEME_ORIGIN_LABEL[edited ? "EDITED" : sourceOrigin]})` : ""}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
        {/* 1. Sources */}
        <section className="grid content-start gap-2 rounded-md border p-3" data-testid="theme-sources">
          <h4 className="text-sm font-semibold">Ảnh sản phẩm nguồn</h4>
          {sources.length ? (
            <ul className="grid grid-cols-3 gap-2">
              {sources.map((s) => {
                const on = selected.includes(s.id);
                return (
                  <li key={s.id}>
                    <label className={`grid cursor-pointer gap-1 rounded border p-1 text-[11px] ${on ? "border-primary ring-1 ring-primary" : "opacity-60"}`} data-testid="theme-source">
                      {s.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.thumbUrl} alt={s.filename} className="aspect-square w-full rounded object-cover" />
                      ) : (
                        <span className="aspect-square w-full rounded bg-muted" />
                      )}
                      <span className="flex items-center gap-1">
                        <input type="checkbox" checked={on} disabled={readOnly} onChange={(e) => { setSelected(e.target.checked ? [...selected, s.id] : selected.filter((x) => x !== s.id)); setDirty(true); }} />
                        <span className="truncate">{SOURCE_TYPE_LABEL[s.sourceType as SourceType] ?? s.sourceType}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">Chưa có ảnh thương mại, lifestyle hoặc mockup. Thêm ở “01 · Nguồn hình ảnh” hoặc chọn preset.</p>
          )}
          <p className="text-[11px] text-muted-foreground">Master Artwork không bắt buộc. Chủ đề chỉ đổi phần trình bày quanh sản phẩm, không đổi điểm ảnh sản phẩm.</p>
          {!readOnly ? (
            <LoadingButton type="button" size="sm" variant="outline" pending={pending} disabled={!selected.length} onClick={measure} pendingLabel="Đang đo màu…" data-testid="theme-measure">
              Đo màu từ {selected.length} ảnh đã chọn
            </LoadingButton>
          ) : null}
        </section>

        {/* 2. Theme & concept */}
        <section className="grid min-w-0 content-start gap-3 rounded-md border p-3" data-testid="theme-concept" key={`c-${loadKey}`}>
          <h4 className="text-sm font-semibold">Chủ đề &amp; concept</h4>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Preset chủ đề">
            {THEME_PRESET_CODES.map((c) => (
              <Button
                key={c}
                type="button"
                size="sm"
                variant={dna.theme.presetCode === c ? "default" : "outline"}
                disabled={disabled}
                onClick={() => load(dnaFromPreset(c, c === "CUSTOM" ? dna.theme.name : null), "PRESET", baseId, true)}
                data-testid={`theme-preset-${c}`}
              >
                {THEME_PRESETS[c].label}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="grid gap-1 text-xs">
              <span className="font-medium">Tên chủ đề {uncertain("theme") ? <Badge variant="warning">chưa chắc</Badge> : null}</span>
              <Input value={dna.theme.name} disabled={disabled} onChange={(e) => edit({ theme: { ...dna.theme, name: e.target.value } })} className="h-8 text-xs" data-testid="theme-name" />
            </label>
            <label className="grid gap-1 text-xs">
              <span className="font-medium">Độ tin cậy</span>
              <Select value={dna.theme.confidence} disabled={disabled} onChange={(e) => edit({ theme: { ...dna.theme, confidence: e.target.value as ThemeDna["theme"]["confidence"] } })} className="h-8 text-xs">
                {CONFIDENCE_LEVELS.map((c) => (
                  <option key={c} value={c}>
                    {CONFIDENCE_LABEL[c]}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <div className={dna.concept.packTheme === "CUSTOM" ? "grid gap-2 sm:grid-cols-2" : "grid gap-2"}>
            <label className="grid gap-1 text-xs">
              <span className="font-medium">Concept bộ ảnh {uncertain("concept") ? <Badge variant="warning">chưa chắc</Badge> : null}</span>
              <Select value={dna.concept.packTheme} disabled={disabled} onChange={(e) => edit({ concept: { packTheme: e.target.value as PackTheme, customConcept: e.target.value === "CUSTOM" ? dna.concept.customConcept ?? dna.theme.name : null } })} className="h-8 w-full text-xs" data-testid="theme-pack-theme">
                {PACK_THEMES.map((t) => (
                  <option key={t} value={t}>
                    {PACK_THEME_LABEL[t]}
                  </option>
                ))}
              </Select>
            </label>
            {dna.concept.packTheme === "CUSTOM" ? (
              <label className="grid gap-1 text-xs">
                <span className="font-medium">Tên concept</span>
                <Input value={dna.concept.customConcept ?? ""} disabled={disabled} onChange={(e) => edit({ concept: { ...dna.concept, customConcept: e.target.value || null } })} className="h-8 text-xs" data-testid="theme-custom-concept" />
              </label>
            ) : null}
          </div>
          <TagField label="Phong cách thiết kế" value={dna.designStyle} onChange={(v) => edit({ designStyle: v })} disabled={disabled} testId="theme-style" uncertain={uncertain("designStyle")} />
          <TagField label="Không khí thương mại" value={dna.commercialMood} onChange={(v) => edit({ commercialMood: v })} disabled={disabled} testId="theme-mood" uncertain={uncertain("commercialMood")} />
          <TagField label="Nhóm họa tiết" value={dna.motifGroups} onChange={(v) => edit({ motifGroups: v })} disabled={disabled} testId="theme-motifs" uncertain={uncertain("motifGroups")} />
          <label className="grid gap-1 text-xs">
            <span className="font-medium">
              Hình dạng nhận diện từ ảnh {project.productShape ? <span className="font-normal text-muted-foreground">(dự án: {PRODUCT_SHAPE_LABEL[project.productShape as ProductShape]}, được giữ nguyên)</span> : null}
            </span>
            <Select value={dna.productShape ?? ""} disabled={disabled} onChange={(e) => edit({ productShape: (e.target.value || null) as ThemeDna["productShape"] })} className="h-8 text-xs" data-testid="theme-shape">
              <option value="">— Chưa xác định —</option>
              {PRODUCT_SHAPES.map((s) => (
                <option key={s} value={s}>
                  {PRODUCT_SHAPE_LABEL[s]}
                </option>
              ))}
            </Select>
          </label>
        </section>

        {/* 3. Palette + readability */}
        <section className="grid min-w-0 content-start gap-3 rounded-md border p-3" data-testid="theme-palette" key={`p-${loadKey}`}>
          <h4 className="text-sm font-semibold">Bảng màu</h4>
          <div className="flex h-8 overflow-hidden rounded border" aria-hidden data-testid="theme-palette-bar">
            {[...dna.dominantColors, ...dna.accentColors].map((c, i) => (
              <span key={i} style={{ background: c.hex, flex: c.proportion ?? (i < dna.dominantColors.length ? 2 : 1) }} />
            ))}
          </div>
          <Swatches title={`Màu chủ đạo${uncertain("dominantColors") ? " (chưa chắc)" : ""}`} colors={dna.dominantColors} onChange={(c) => edit({ dominantColors: c })} disabled={disabled} testId="theme-dominant" max={5} />
          <Swatches title={`Màu bổ trợ${uncertain("accentColors") ? " (chưa chắc)" : ""}`} colors={dna.accentColors} onChange={(c) => edit({ accentColors: c })} disabled={disabled} testId="theme-accent" max={5} />
          <div className="grid gap-1 rounded border p-2 text-xs" data-testid="theme-readability">
            <div className="break-words rounded px-3 py-2 text-base font-semibold" style={{ background: read.background, color: read.text }}>
              Thảm HOMIES · {dna.theme.name}
            </div>
            <span>
              Tương phản chữ / nền: <strong data-testid="theme-contrast">{read.ratio.toFixed(2)} : 1</strong>{" "}
              {read.usesSafeAlternative ? <Badge variant="warning">dùng màu an toàn</Badge> : <Badge variant="success">đạt (≥ {MIN_CONTRAST} : 1)</Badge>}
            </span>
            {read.usesSafeAlternative ? (
              <span className="text-muted-foreground">
                Không màu nào trong bảng màu đạt {MIN_CONTRAST} : 1 trên nền {read.background}; chữ dùng {read.text}.
              </span>
            ) : null}
          </div>
        </section>
      </div>

      {/* Manual AI (copy prompt → ChatGPT → paste JSON) */}
      {!readOnly ? (
        <details className="rounded-md border p-3 text-sm" data-testid="theme-manual-ai">
          <summary className="cursor-pointer font-medium">Manual AI — nhận diện chủ đề bằng ChatGPT (không gọi API trả phí)</summary>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="grid content-start gap-2">
              <p className="text-xs text-muted-foreground">
                1. Sao chép prompt. 2. Mở ChatGPT, đính kèm đúng {chosen.length} ảnh đã chọn theo thứ tự trong prompt. 3. Dán JSON kết quả vào ô bên phải. Thông tin dự án đã có được ghi sẵn trong
                prompt; không cần nhập lại.
              </p>
              <Textarea readOnly value={prompt} rows={8} className="font-mono text-[11px]" data-testid="theme-prompt" aria-label="Prompt phân tích chủ đề" />
              <CopyButton text={prompt} label="Sao chép prompt" />
            </div>
            <div className="grid content-start gap-2">
              <Textarea value={jsonText} onChange={(e) => setJsonText(e.target.value)} rows={8} placeholder='{ "schemaVersion": "theme-dna-1.0", … }' className="font-mono text-[11px]" data-testid="theme-json" aria-label="JSON kết quả" />
              <LoadingButton type="button" size="sm" pending={pending} disabled={!jsonText.trim()} onClick={importJson} pendingLabel="Đang kiểm tra…" data-testid="theme-json-check">
                Kiểm tra JSON &amp; nạp vào bảng chỉnh sửa
              </LoadingButton>
              <p className="text-[11px] text-muted-foreground">JSON được kiểm tra đúng cấu trúc trước khi nạp; trường lạ hoặc thông số kỹ thuật bị từ chối. Chưa có gì được lưu cho tới khi bạn bấm Lưu / Xác nhận.</p>
            </div>
          </div>
        </details>
      ) : null}

      {warnings.length ? (
        <Alert variant="warning" data-testid="theme-warnings">
          <ul className="list-disc pl-4 text-xs">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {errors.length ? (
        <Alert variant="destructive" data-testid="theme-errors">
          {errors.join(" · ")}
        </Alert>
      ) : null}

      {!readOnly ? (
        <div className="flex flex-wrap items-center gap-2">
          <LoadingButton type="button" variant="outline" pending={pending} disabled={!valid.success || !dirty} onClick={() => save(false)} data-testid="theme-save">
            Lưu bản nháp
          </LoadingButton>
          <LoadingButton type="button" pending={pending} disabled={!valid.success || (!dirty && baseId === confirmedId)} onClick={() => save(true)} pendingLabel="Đang xác nhận…" data-testid="theme-confirm">
            Xác nhận chủ đề &amp; tiếp tục
          </LoadingButton>
        </div>
      ) : null}
      {msg?.message ? (
        <p className={msg.ok ? "text-xs text-success" : "text-xs text-destructive"} role="status" data-testid="theme-message">
          {msg.message}
        </p>
      ) : null}

      {versions.length ? (
        <details className="rounded-md border p-3 text-xs" data-testid="theme-history">
          <summary className="cursor-pointer font-medium">Lịch sử phiên bản chủ đề ({versions.length}) — không phiên bản nào bị ghi đè</summary>
          <ul className="mt-2 grid gap-1">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-2" data-testid="theme-version">
                <span className="font-medium">v{v.versionNumber}</span>
                <span>{v.dna.theme.name}</span>
                <span className="text-muted-foreground">
                  {THEME_ORIGIN_LABEL[v.origin]} · {new Date(v.createdAt).toLocaleString("vi-VN")}
                </span>
                <span className="flex gap-0.5">
                  {v.dna.dominantColors.map((c, i) => (
                    <span key={i} className="size-3 rounded-sm border" style={{ background: c.hex }} />
                  ))}
                </span>
                {v.id === confirmedId ? <Badge variant="success">đã xác nhận</Badge> : null}
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => { load(v.dna, v.origin, v.id, false); setSelected(v.sourceAssetIds.filter((id) => sources.some((s) => s.id === id))); }}>
                  Mở
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
