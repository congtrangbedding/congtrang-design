/**
 * V1.4 PT-01 — Editable Master Template configuration (pure, client-safe).
 * A template is metadata on an existing Commercial Image Pack image: where the printed surface is and how an artwork
 * maps onto it. The source image is never modified. Coordinates are normalised to the source image (x / width,
 * y / height), so the same template applies to the original and to its 800 × 800 standard copy.
 */
import { z } from "zod";
import { applyHomography, homography, type Pt } from "@/modules/normalize/geometry";

export const PACK_TEMPLATE_SCHEMA = "pack-template-1.0" as const;

const pt = z.object({ x: z.number().min(-2).max(3), y: z.number().min(-2).max(3) }).strict();
const insidePt = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).strict();

export const FIT_MODES = ["COVER", "CONTAIN", "EXTEND"] as const;
export type FitMode = (typeof FIT_MODES)[number];
export const FIT_MODE_LABEL: Record<FitMode, string> = {
  COVER: "Phủ kín (cắt phần thừa, bạn chọn vùng hiển thị)",
  CONTAIN: "Vừa khít (giữ toàn bộ artwork, thêm nền ở phần thiếu)",
  EXTEND: "Mở rộng nền mép (lặp lại mép nền đơn giản, nội dung giữ nguyên — cần nghiệm thu)",
};

export const packTemplateSchema = z
  .object({
    schemaVersion: z.literal(PACK_TEMPLATE_SCHEMA),
    mappingMode: z.literal("PERSPECTIVE"),
    /** Physical corners of the printed product (TL, TR, BR, BL); may lie outside the image when the product is cropped. */
    quad: z.tuple([pt, pt, pt, pt]),
    /** Physical width / height of the product (confirmed by the user; never measured from pixels). */
    productAspect: z.number().min(0.2).max(5),
    /** FROM_QUAD: the surface is the product rectangle minus the edge band, with rounded corners. POLYGON: drawn by hand. */
    surfaceMode: z.enum(["FROM_QUAD", "POLYGON"]),
    /** Edge band kept untouched (fraction of the product's shorter side), e.g. the thin black Silicon edge. */
    edgeInset: z.number().min(0).max(0.2),
    /** Corner radius of the printed surface (fraction of the shorter side). */
    cornerRadius: z.number().min(0).max(0.5),
    polygon: z.array(insidePt).max(200).default([]),
    /** Locked areas inside the surface (hands, feet, cloths, objects in front of the product). */
    locks: z.array(z.array(insidePt).min(3).max(200)).max(20).default([]),
    /** Lighting & texture layer: estimated from the flat colour regions of the old print (no old pattern copied). */
    shading: z
      .object({
        mode: z.enum(["FLAT_REGIONS", "NONE"]),
        regions: z.number().int().min(2).max(10),
        strength: z.number().min(0).max(1),
      })
      .strict(),
    /**
     * PT-01.2: present only while the geometry is the one proposed by Smart Auto Surface Detection (any manual change
     * of the corners / surface / inset / radius removes it). A low-confidence region is never saved unreviewed.
     */
    detection: z
      .object({
        version: z.string().min(1).max(40),
        status: z.enum(["DETECTED", "PARTIAL", "NEEDS_REVIEW"]),
        confidence: z.number().min(0).max(1),
        /** A person confirmed the detected region on the image. */
        reviewed: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((t, ctx) => {
    if (t.surfaceMode === "POLYGON" && t.polygon.length < 3) ctx.addIssue({ code: "custom", message: "Vùng bề mặt cần ít nhất 3 điểm.", path: ["polygon"] });
    if (t.detection?.status === "NEEDS_REVIEW" && !t.detection.reviewed)
      ctx.addIssue({ code: "custom", message: "Vùng tự nhận diện cần xác nhận phối cảnh: hãy kiểm tra trên ảnh và xác nhận trước khi lưu.", path: ["detection"] });
  });
export type PackTemplate = z.output<typeof packTemplateSchema>;

/** Artwork placement chosen per render (never stored on the template; the template stays artwork-independent). */
export const placementSchema = z
  .object({
    fit: z.enum(FIT_MODES),
    /** COVER: which part of the artwork stays visible, 0 = left / top, 1 = right / bottom. */
    offsetX: z.number().min(0).max(1).default(0.5),
    offsetY: z.number().min(0).max(1).default(0.5),
    /** CONTAIN: background colour for the uncovered part. */
    background: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#FFFFFF"),
    /** EXTEND: a person accepted the extended background (required before a stored render). */
    extendAccepted: z.boolean().default(false),
  })
  .strict();
export type Placement = z.output<typeof placementSchema>;

export function defaultTemplate(): PackTemplate {
  return {
    schemaVersion: PACK_TEMPLATE_SCHEMA,
    mappingMode: "PERSPECTIVE",
    quad: [
      { x: 0.2, y: 0.45 },
      { x: 0.8, y: 0.45 },
      { x: 0.8, y: 0.85 },
      { x: 0.2, y: 0.85 },
    ],
    productAspect: 1.6,
    surfaceMode: "FROM_QUAD",
    edgeInset: 0.01,
    cornerRadius: 0.05,
    polygon: [],
    locks: [],
    shading: { mode: "FLAT_REGIONS", regions: 6, strength: 1 },
  };
}

// ---------------------------------------------------------------------------
// Geometry (product plane: u ∈ [0, A], v ∈ [0, 1], A = productAspect)
// ---------------------------------------------------------------------------
const toPx = (p: Pt, w: number, h: number): Pt => ({ x: p.x * w, y: p.y * h });

/** Homography product plane (u, v) → source pixels. */
export function planeToImage(t: Pick<PackTemplate, "quad" | "productAspect">, width: number, height: number): number[] {
  const A = t.productAspect;
  return homography(
    [
      { x: 0, y: 0 },
      { x: A, y: 0 },
      { x: A, y: 1 },
      { x: 0, y: 1 },
    ],
    t.quad.map((p) => toPx(p, width, height)),
  );
}

/** Inverse 3×3 (row-major, 9 entries). */
export function invert3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) throw new Error("Bốn góc không hợp lệ.");
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}

/** Signed distance (plane units) to the rounded inset rectangle; ≤ 0 = inside the printed surface. */
export function roundedRectDistance(u: number, v: number, t: Pick<PackTemplate, "productAspect" | "edgeInset" | "cornerRadius">): number {
  const A = t.productAspect;
  const s = Math.min(A, 1);
  const inset = t.edgeInset * s;
  const r = Math.min(t.cornerRadius * s, (Math.min(A, 1) - 2 * inset) / 2);
  const hx = A / 2 - inset;
  const hy = 0.5 - inset;
  const qx = Math.abs(u - A / 2) - (hx - r);
  const qy = Math.abs(v - 0.5) - (hy - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Outline of the FROM_QUAD surface in normalised image coordinates (for the editor overlay). */
export function surfaceOutline(t: PackTemplate, width: number, height: number, segments = 10): Pt[] {
  if (t.surfaceMode === "POLYGON") return t.polygon;
  const H = planeToImage(t, width, height);
  const A = t.productAspect;
  const s = Math.min(A, 1);
  const inset = t.edgeInset * s;
  const r = Math.min(t.cornerRadius * s, (s - 2 * inset) / 2);
  const corners = [
    { cx: A - inset - r, cy: inset + r, a0: -Math.PI / 2 },
    { cx: A - inset - r, cy: 1 - inset - r, a0: 0 },
    { cx: inset + r, cy: 1 - inset - r, a0: Math.PI / 2 },
    { cx: inset + r, cy: inset + r, a0: Math.PI },
  ];
  const out: Pt[] = [];
  for (const c of corners)
    for (let k = 0; k <= segments; k++) {
      const a = c.a0 + (k / segments) * (Math.PI / 2);
      const p = applyHomography(H, { x: c.cx + r * Math.cos(a), y: c.cy + r * Math.sin(a) });
      out.push({ x: p.x / width, y: p.y / height });
    }
  return out;
}

/** Suggested physical aspect from a (near-)frontal quad: mean of opposite side lengths. Suggestion only. */
export function frontalAspect(quad: PackTemplate["quad"], width: number, height: number): number {
  const q = quad.map((p) => toPx(p, width, height));
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  const w = (d(q[0]!, q[1]!) + d(q[3]!, q[2]!)) / 2;
  const h = (d(q[0]!, q[3]!) + d(q[1]!, q[2]!)) / 2;
  return h > 0 ? Math.round((w / h) * 1000) / 1000 : 1;
}

/** Artwork rectangle (artwork pixels) shown on the product for a placement; never stretched. */
export function artworkWindow(artW: number, artH: number, productAspect: number, p: Pick<Placement, "fit" | "offsetX" | "offsetY"> & { background?: string }): { x: number; y: number; w: number; h: number; scaleNote: string } {
  const a = artW / artH;
  if (p.fit === "COVER") {
    if (a > productAspect) {
      const w = artH * productAspect;
      return { x: (artW - w) * p.offsetX, y: 0, w, h: artH, scaleNote: `cắt ${Math.round((1 - w / artW) * 100)}% chiều ngang` };
    }
    const h = artW / productAspect;
    return { x: 0, y: (artH - h) * p.offsetY, w: artW, h, scaleNote: a === productAspect ? "đúng tỷ lệ" : `cắt ${Math.round((1 - h / artH) * 100)}% chiều dọc` };
  }
  // CONTAIN: window larger than the artwork; the outside is the background colour. EXTEND: same window, the outside
  // repeats the artwork's edge pixels (only allowed for a simple edge background).
  const how = p.fit === "EXTEND" ? "mở rộng nền mép" : "thêm nền";
  if (a > productAspect) {
    const h = artW / productAspect;
    return { x: 0, y: -(h - artH) / 2, w: artW, h, scaleNote: `${how} trên / dưới` };
  }
  const w = artH * productAspect;
  return { x: -(w - artW) / 2, y: 0, w, h: artH, scaleNote: a === productAspect ? "đúng tỷ lệ" : `${how} hai bên` };
}

/** Logo safe zone of the HOMIES 800 × 800 standard: top 80 px = 10 % of the height. */
export const LOGO_SAFE_ZONE = 0.1;

export function templateWarnings(t: PackTemplate, width: number, height: number): string[] {
  const w: string[] = [];
  const outline = surfaceOutline(t, width, height);
  if (outline.some((p) => p.y < LOGO_SAFE_ZONE && p.x >= 0 && p.x <= 1)) w.push("Vùng thay họa tiết chạm vùng logo (80 px trên cùng của ảnh 800 × 800).");
  if (t.quad.some((p) => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) w.push("Một số góc sản phẩm nằm ngoài khung ảnh: artwork bị khung ảnh cắt đúng như ảnh gốc.");
  if (t.shading.mode === "NONE") w.push("Không dùng lớp ánh sáng / kết cấu: mặt thảm sẽ phẳng như ảnh in, mất vân Silicon và bóng nắng.");
  return w;
}

// ---------------------------------------------------------------------------
// Template readiness (separate statuses, never merged)
// ---------------------------------------------------------------------------
export type TemplateReadiness = {
  uploaded: boolean;
  designQc: "COMPLETE" | "INCOMPLETE";
  mapped: boolean;
  renderCheck: "NOT_CHECKED" | "PASS" | "FAIL";
  sourceChanged: boolean;
  readyAsTemplate: boolean;
  publishable: boolean;
};
export function templateReadiness(i: { hasImage: boolean; manualQcComplete: boolean; template: { renderCheck: string; sourceSha256: string } | null; imageSha256: string | null; slotPublishable: boolean }): TemplateReadiness {
  const sourceChanged = Boolean(i.template && i.imageSha256 && i.template.sourceSha256 !== i.imageSha256);
  const renderCheck = (i.template?.renderCheck ?? "NOT_CHECKED") as TemplateReadiness["renderCheck"];
  return {
    uploaded: i.hasImage,
    designQc: i.manualQcComplete ? "COMPLETE" : "INCOMPLETE",
    mapped: Boolean(i.template) && !sourceChanged,
    renderCheck: sourceChanged ? "NOT_CHECKED" : renderCheck,
    sourceChanged,
    readyAsTemplate: i.hasImage && Boolean(i.template) && !sourceChanged && renderCheck === "PASS",
    publishable: i.slotPublishable,
  };
}
