import { readFileSync } from "node:fs";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { CANDIDATE_LIMITS } from "./image";

/**
 * Deterministic text layers (Typography mode B) and the HOMIES signature.
 * Fonts are bundled in assets/fonts with their licences (SIL Open Font License 1.1: commercial use allowed,
 * embedding in rendered images allowed). Coverage of every character is verified from the font's cmap
 * before rendering, so missing glyphs can never be silently replaced by another font.
 */
export const FONTS = {
  "be-vietnam-pro-extrabold": { label: "Be Vietnam Pro ExtraBold", file: "BeVietnamPro-ExtraBold.ttf", family: "Be Vietnam Pro ExtraBold", license: "SIL OFL 1.1" },
  "be-vietnam-pro-bold": { label: "Be Vietnam Pro Bold", file: "BeVietnamPro-Bold.ttf", family: "Be Vietnam Pro Bold", license: "SIL OFL 1.1" },
  "be-vietnam-pro-semibold": { label: "Be Vietnam Pro SemiBold", file: "BeVietnamPro-SemiBold.ttf", family: "Be Vietnam Pro SemiBold", license: "SIL OFL 1.1" },
  lobster: { label: "Lobster (chữ viết tay)", file: "Lobster-Regular.ttf", family: "Lobster", license: "SIL OFL 1.1" },
} as const;
export type FontId = keyof typeof FONTS;

export function fontPath(id: FontId): string {
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), "assets", "fonts", FONTS[id].file);
}

// ---------------------------------------------------------------------------
// cmap coverage (TrueType/OpenType formats 4 and 12)
// ---------------------------------------------------------------------------
const coverageCache = new Map<string, Set<number>>();

function readCmap(file: string): Set<number> {
  const cached = coverageCache.get(file);
  if (cached) return cached;
  const b = readFileSync(file);
  const numTables = b.readUInt16BE(4);
  let cmapOffset = -1;
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    if (b.toString("latin1", rec, rec + 4) === "cmap") cmapOffset = b.readUInt32BE(rec + 8);
  }
  if (cmapOffset < 0) throw new Error("Font không có bảng cmap.");
  const n = b.readUInt16BE(cmapOffset + 2);
  const subtables: { platform: number; encoding: number; offset: number; format: number }[] = [];
  for (let i = 0; i < n; i++) {
    const r = cmapOffset + 4 + i * 8;
    const offset = cmapOffset + b.readUInt32BE(r + 4);
    subtables.push({ platform: b.readUInt16BE(r), encoding: b.readUInt16BE(r + 2), offset, format: b.readUInt16BE(offset) });
  }
  const set = new Set<number>();
  const f12 = subtables.find((s) => s.format === 12);
  const f4 = subtables.find((s) => s.format === 4 && (s.platform === 3 || s.platform === 0));
  if (f12) {
    const groups = b.readUInt32BE(f12.offset + 12);
    for (let g = 0; g < groups; g++) {
      const p = f12.offset + 16 + g * 12;
      const start = b.readUInt32BE(p);
      const end = b.readUInt32BE(p + 4);
      for (let c = start; c <= end && c <= 0x10ffff; c++) set.add(c);
    }
  } else if (f4) {
    const o = f4.offset;
    const segX2 = b.readUInt16BE(o + 6);
    const endOff = o + 14;
    const startOff = endOff + segX2 + 2;
    const deltaOff = startOff + segX2;
    const rangeOff = deltaOff + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = b.readUInt16BE(endOff + s * 2);
      const start = b.readUInt16BE(startOff + s * 2);
      const delta = b.readInt16BE(deltaOff + s * 2);
      const ro = b.readUInt16BE(rangeOff + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let glyph: number;
        if (ro === 0) glyph = (c + delta) & 0xffff;
        else {
          const gi = rangeOff + s * 2 + ro + (c - start) * 2;
          glyph = b.readUInt16BE(gi);
          if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
        }
        if (glyph !== 0) set.add(c);
      }
    }
  } else {
    throw new Error("Không đọc được bảng ký tự của font.");
  }
  coverageCache.set(file, set);
  return set;
}

/** Characters of `text` the font cannot draw (whitespace ignored). Text is checked in NFC. */
export function missingGlyphs(id: FontId, text: string): string[] {
  const set = readCmap(fontPath(id));
  const missing = new Set<string>();
  for (const ch of text.normalize("NFC")) {
    if (/\s/.test(ch)) continue;
    if (!set.has(ch.codePointAt(0)!)) missing.add(ch);
  }
  return [...missing];
}

/** All Vietnamese letters (NFC precomposed), lower + upper case. */
export const VIETNAMESE_ALPHABET = (() => {
  const base = "aăâeêioôơuưy";
  const marks = ["", "̀", "́", "̃", "̉", "̣"];
  const out: string[] = ["đ", "Đ"];
  for (const v of base) for (const m of marks) {
    const lower = (v + m).normalize("NFC");
    out.push(lower, lower.toUpperCase());
  }
  return out.join("") + "bcdghklmnpqrstvx" + "BCDGHKLMNPQRSTVX";
})();

// ---------------------------------------------------------------------------
// Exact text check (wording is never changed; only line breaks may differ)
// ---------------------------------------------------------------------------
const collapse = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();

export function sameExactText(layerText: string, exactText: string): boolean {
  return collapse(layerText) === collapse(exactText);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
export type TextLayerSpec = {
  text: string;
  fontId: FontId;
  /** Font size as % of image height. */
  sizePct: number;
  color: string;
  align: "left" | "centre" | "right";
  /** Anchor point (centre of the text block) in % of width/height. */
  xPct: number;
  yPct: number;
  /** Extra line spacing in % of font size (0 = font default). */
  lineSpacingPct: number;
  maxWidthPct: number;
  outlineColor: string | null;
  outlinePx: number;
};

export type SignatureSpec = {
  fontId: FontId;
  heightPct: number;
  color: string;
  marginPct: number;
  position: "bottom-right" | "bottom-left";
};

export const DEFAULT_SIGNATURE: SignatureSpec = { fontId: "be-vietnam-pro-bold", heightPct: 3.2, color: "#FFFFFF", marginPct: 3, position: "bottom-right" };

const HEX = /^#[0-9a-fA-F]{6}$/;
const escape = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

async function renderText(text: string, fontId: FontId, sizePx: number, color: string, opts: { align: "left" | "centre" | "right"; widthPx: number; spacingPx: number }) {
  const markup = `<span foreground="${color}">${escape(text.normalize("NFC"))}</span>`;
  const { data, info } = await sharp({
    text: {
      text: markup,
      // Pango size in points; with dpi 72, 1 pt = 1 px.
      font: `${FONTS[fontId].family} ${Math.max(6, Math.round(sizePx))}`,
      fontfile: fontPath(fontId),
      rgba: true,
      align: opts.align,
      width: Math.max(10, Math.round(opts.widthPx)),
      wrap: "word",
      spacing: Math.round(opts.spacingPx),
      dpi: 72,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function validateSpec(s: TextLayerSpec) {
  if (!(s.fontId in FONTS)) throw new Error("Font không hợp lệ.");
  if (!HEX.test(s.color) || (s.outlineColor !== null && !HEX.test(s.outlineColor))) throw new Error("Màu phải có dạng #RRGGBB.");
  const inRange = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b;
  if (!inRange(s.sizePct, 1, 40) || !inRange(s.xPct, 0, 100) || !inRange(s.yPct, 0, 100) || !inRange(s.maxWidthPct, 10, 100) || !inRange(s.lineSpacingPct, 0, 200) || !inRange(s.outlinePx, 0, 30)) {
    throw new Error("Thông số chữ nằm ngoài giới hạn cho phép.");
  }
}

/** Composites an exact text block over a copy of the image (the original buffer is not modified). */
export async function renderTextLayer(base: Buffer, spec: TextLayerSpec): Promise<Buffer> {
  validateSpec(spec);
  const missing = missingGlyphs(spec.fontId, spec.text);
  if (missing.length) throw new Error(`Font ${FONTS[spec.fontId].label} không có ký tự: ${missing.join(" ")}. Hãy chọn font khác.`);
  const img = sharp(base, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).rotate();
  const meta = await img.metadata();
  const W = meta.autoOrient?.width ?? meta.width!;
  const H = meta.autoOrient?.height ?? meta.height!;
  const sizePx = (spec.sizePct / 100) * H;
  const opts = { align: spec.align, widthPx: (spec.maxWidthPct / 100) * W, spacingPx: (spec.lineSpacingPct / 100) * sizePx };
  const main = await renderText(spec.text, spec.fontId, sizePx, spec.color, opts);
  const left = Math.round(Math.min(Math.max((spec.xPct / 100) * W - main.width / 2, 0), Math.max(0, W - main.width)));
  const top = Math.round(Math.min(Math.max((spec.yPct / 100) * H - main.height / 2, 0), Math.max(0, H - main.height)));
  const layers: OverlayOptions[] = [];
  if (spec.outlineColor && spec.outlinePx > 0) {
    const outline = await renderText(spec.text, spec.fontId, sizePx, spec.outlineColor, opts);
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const a = (2 * Math.PI * i) / steps;
      layers.push({ input: outline.data, left: Math.max(0, left + Math.round(Math.cos(a) * spec.outlinePx)), top: Math.max(0, top + Math.round(Math.sin(a) * spec.outlinePx)) });
    }
  }
  layers.push({ input: main.data, left, top });
  return img.composite(layers).png().toBuffer();
}

/** Plain "HOMIES" text (no logo is invented; no slogan) inside configurable safe margins. */
export async function renderSignature(base: Buffer, spec: SignatureSpec = DEFAULT_SIGNATURE): Promise<Buffer> {
  if (!(spec.fontId in FONTS) || !HEX.test(spec.color)) throw new Error("Chữ ký không hợp lệ.");
  if (!(spec.heightPct >= 1 && spec.heightPct <= 10 && spec.marginPct >= 0 && spec.marginPct <= 15)) throw new Error("Kích thước hoặc lề chữ ký ngoài giới hạn.");
  const img = sharp(base, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).rotate();
  const meta = await img.metadata();
  const W = meta.autoOrient?.width ?? meta.width!;
  const H = meta.autoOrient?.height ?? meta.height!;
  const t = await renderText("HOMIES", spec.fontId, (spec.heightPct / 100) * H, spec.color, { align: "left", widthPx: W, spacingPx: 0 });
  const margin = Math.round((spec.marginPct / 100) * Math.min(W, H));
  const left = spec.position === "bottom-right" ? W - t.width - margin : margin;
  const top = H - t.height - margin;
  return img.composite([{ input: t.data, left: Math.max(0, left), top: Math.max(0, top) }]).png().toBuffer();
}
