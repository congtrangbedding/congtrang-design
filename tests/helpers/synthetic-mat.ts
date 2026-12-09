/**
 * Synthetic Silicon-like mat photo with a KNOWN geometry (tests only — never a substitute for the founder's acceptance
 * on real photos). Rounded printed surface in mild perspective, 4-px black rim, thicker front edge, dark grey print
 * touching the rim, white rings, grain noise, beige floor with a sun streak, dark brown text above, soft shadow.
 */
import sharp from "sharp";
import { packTemplateSchema, surfaceOutline, type PackTemplate } from "@/modules/commercial/pack-template";

export const MAT_SIZE = 1254;
export const MAT_ASPECT = 1020 / 545;

export function matTemplate(shiftX = 0): PackTemplate {
  const S = MAT_SIZE;
  return packTemplateSchema.parse({
    schemaVersion: "pack-template-1.0",
    mappingMode: "PERSPECTIVE",
    quad: [
      { x: (150 + shiftX) / S, y: 520 / S },
      { x: (1110 + shiftX) / S, y: 505 / S },
      { x: (1130 + shiftX) / S, y: 1060 / S },
      { x: (135 + shiftX) / S, y: 1075 / S },
    ],
    productAspect: MAT_ASPECT,
    surfaceMode: "FROM_QUAD",
    edgeInset: 0,
    cornerRadius: 0.11,
    shading: { mode: "FLAT_REGIONS", regions: 6, strength: 1 },
  });
}

export async function syntheticMat(opts: { shiftX?: number; rim?: boolean } = {}): Promise<{ png: Buffer; template: PackTemplate }> {
  const S = MAT_SIZE;
  const t = matTemplate(opts.shiftX ?? 0);
  const P = surfaceOutline(t, S, S, 24).map((p) => `${(p.x * S).toFixed(2)},${(p.y * S).toFixed(2)}`).join(" ");
  const down = (d: number) => surfaceOutline(t, S, S, 24).map((p) => `${(p.x * S).toFixed(2)},${(p.y * S + d).toFixed(2)}`).join(" ");
  const rim = opts.rim ?? true;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
  <defs><clipPath id="m"><polygon points="${P}"/></clipPath></defs>
  <rect width="${S}" height="${S}" fill="#ECE0CE"/>
  <polygon points="0,${S * 0.55} ${S * 0.35},0 ${S * 0.5},0 0,${S * 0.8}" fill="#F6EEE2"/>
  <text x="${S / 2}" y="260" text-anchor="middle" font-family="Arial" font-weight="700" font-size="84" fill="#461E14">KÍCH THƯỚC SẢN PHẨM</text>
  <polygon points="${down(18)}" fill="#9C7E62" opacity="0.55"/>
  ${rim ? `<polygon points="${down(9)}" fill="#141414"/><polygon points="${P}" fill="none" stroke="#0E0E0E" stroke-width="8" stroke-linejoin="round"/>` : ""}
  <g clip-path="url(#m)">
    <rect width="${S}" height="${S}" fill="#EFE6DA"/>
    <circle cx="${150 + (opts.shiftX ?? 0)}" cy="720" r="250" fill="#5A5A60"/>
    <circle cx="${1000 + (opts.shiftX ?? 0)}" cy="700" r="260" fill="#B08A68"/>
    ${Array.from({ length: 6 }, (_, i) => `<circle cx="${1000 + (opts.shiftX ?? 0)}" cy="700" r="${80 + i * 30}" fill="none" stroke="#F4EEE6" stroke-width="7"/>`).join("")}
    <circle cx="${700 + (opts.shiftX ?? 0)}" cy="1100" r="230" fill="#9D9AA2"/>
  </g>
</svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  // Deterministic grain (Silicon texture / floor texture).
  let seed = 42;
  for (let i = 0; i < data.length; i += 3) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const n = Math.round(((seed / 2147483648) - 0.5) * 20);
    for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, data[i + c]! + n));
  }
  const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
  return { png, template: t };
}

export async function toTestRaster(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height };
}
