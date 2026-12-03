/**
 * Phase 05.3 (Core Rules V3.0): production / print features belong to the independent factory, not to HOMIES AI
 * Design Studio. They are RETIRED from the interface; this module and all stored data are kept (never deleted).
 */
export const PRODUCTION_FEATURES_RETIRED = true;

import sharp from "sharp";
import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, toDomainError } from "@/modules/knowledge/errors";
import { CANDIDATE_LIMITS } from "@/modules/artwork/image";

/**
 * Supplier print specifications (ApplicationSetting "printSpecifications", founder only). No default DPI is assumed:
 * empty fields mean "not specified by the supplier". Checks are technical; physical sample approval is human.
 */
export const printSpecSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(120),
  material: z.enum(["BALI", "CUU", "SILICON", "ANY"]).default("ANY"),
  widthCm: z.number().positive().max(1000),
  heightCm: z.number().positive().max(1000),
  pixelWidth: z.number().int().positive().max(20000).nullable(),
  pixelHeight: z.number().int().positive().max(20000).nullable(),
  targetDpi: z.number().int().min(10).max(1200).nullable(),
  fileFormat: z.enum(["ORIGINAL", "PNG", "JPEG", "TIFF"]),
  colorProfile: z.enum(["NONE", "sRGB", "CMYK"]),
  safeMarginMm: z.number().min(0).max(200).nullable(),
  bleedMm: z.number().min(0).max(200).nullable(),
  maxFileMb: z.number().positive().max(500).nullable(),
  notes: z.string().max(2000).nullable(),
});
export type PrintSpec = z.infer<typeof printSpecSchema>;

export async function getPrintSpecs(client: HomiesClient): Promise<PrintSpec[]> {
  const { data } = await client.from("ApplicationSetting").select("value").eq("key", "printSpecifications").maybeSingle();
  const parsed = z.array(printSpecSchema).safeParse(data?.value ?? []);
  return parsed.success ? parsed.data : [];
}

export async function savePrintSpecs(client: HomiesClient, specs: unknown): Promise<PrintSpec[]> {
  const parsed = z.array(printSpecSchema).max(30).safeParse(specs);
  if (!parsed.success) throw new DomainError(`Thông số nhà in chưa hợp lệ: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  const { error } = await client.from("ApplicationSetting").upsert({ key: "printSpecifications", value: parsed.data as never }, { onConflict: "key" });
  if (error) throw toDomainError(error);
  return parsed.data;
}

export type SpecCheck = { ok: boolean; items: { label: string; ok: boolean; detail: string }[] };

/** Pure technical comparison of an approved original with a supplier spec (no upscaling is ever proposed). */
export function checkAgainstSpec(img: { width: number; height: number; bytes: number; mime: string }, plan: { widthCm: number; heightCm: number }, spec: PrintSpec): SpecCheck {
  const items: SpecCheck["items"] = [];
  const ratio = img.width / img.height;
  const specRatio = spec.widthCm / spec.heightCm;
  const dev = Math.abs(ratio - specRatio) / specRatio;
  items.push({ label: "Tỉ lệ khung", ok: dev <= 0.01, detail: `${ratio.toFixed(3)} so với ${specRatio.toFixed(3)} (${spec.widthCm}×${spec.heightCm} cm), lệch ${(dev * 100).toFixed(2)}%` });
  if (Math.abs(plan.widthCm / plan.heightCm - specRatio) > 0.01) items.push({ label: "Kích thước vật lý", ok: false, detail: `Artwork ${plan.widthCm}×${plan.heightCm} cm khác thông số ${spec.widthCm}×${spec.heightCm} cm` });
  if (spec.pixelWidth && spec.pixelHeight) {
    const ok = img.width >= spec.pixelWidth && img.height >= spec.pixelHeight;
    items.push({ label: "Số pixel yêu cầu", ok, detail: `${img.width}×${img.height} px so với ${spec.pixelWidth}×${spec.pixelHeight} px${ok ? "" : " — ảnh gốc nhỏ hơn; phóng to không tạo thêm chi tiết thật"}` });
  }
  if (spec.targetDpi) {
    const dpi = Math.floor(img.width / (spec.widthCm / 2.54));
    items.push({ label: "DPI ở kích thước in", ok: dpi >= spec.targetDpi, detail: `≈ ${dpi} DPI so với yêu cầu ${spec.targetDpi}` });
  }
  if (spec.maxFileMb) items.push({ label: "Dung lượng tối đa", ok: img.bytes <= spec.maxFileMb * 1048576, detail: `${(img.bytes / 1048576).toFixed(2)} MB / ${spec.maxFileMb} MB` });
  if (spec.colorProfile === "CMYK") items.push({ label: "Hệ màu", ok: false, detail: "Nhà in yêu cầu CMYK: ứng dụng không chuyển đổi CMYK (cần nhà in hoặc phần mềm chuyên dụng)." });
  return { ok: items.every((i) => i.ok), items };
}

/** Production derivative: resize DOWN only (never up), same ratio, requested format / sRGB / DPI metadata. */
export async function productionDerivative(original: Buffer, spec: PrintSpec): Promise<{ data: Buffer; mime: string; ext: string }> {
  if (spec.colorProfile === "CMYK") throw new DomainError("Không hỗ trợ xuất CMYK. Hãy xuất bản gốc và để nhà in chuyển hệ màu.");
  const meta = await sharp(original, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).metadata();
  const w = meta.autoOrient?.width ?? meta.width ?? 0;
  const h = meta.autoOrient?.height ?? meta.height ?? 0;
  if (Math.abs(w / h - spec.widthCm / spec.heightCm) / (spec.widthCm / spec.heightCm) > 0.01) throw new DomainError("Tỉ lệ ảnh không khớp thông số nhà in. Không kéo giãn.");
  let img = sharp(original, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).rotate();
  if (spec.pixelWidth && spec.pixelHeight) {
    if (w < spec.pixelWidth || h < spec.pixelHeight) throw new DomainError("Ảnh gốc nhỏ hơn số pixel nhà in yêu cầu. Không phóng to (không tạo thêm chi tiết thật).");
    img = img.resize({ width: spec.pixelWidth, height: spec.pixelHeight, fit: "fill", kernel: "lanczos3" });
  }
  const density = spec.targetDpi ?? undefined;
  img = spec.colorProfile === "sRGB" ? img.withIccProfile("srgb") : img;
  if (density) img = img.withMetadata({ density });
  const fmt = spec.fileFormat === "ORIGINAL" ? (meta.format === "jpeg" ? "JPEG" : meta.format === "webp" ? "WEBP" : "PNG") : spec.fileFormat;
  const out =
    fmt === "JPEG" ? { data: await img.jpeg({ quality: 100, chromaSubsampling: "4:4:4" }).toBuffer(), mime: "image/jpeg", ext: "jpg" }
    : fmt === "TIFF" ? { data: await img.tiff({ compression: "lzw" }).toBuffer(), mime: "image/tiff", ext: "tif" }
    : fmt === "WEBP" ? { data: await img.webp({ lossless: true }).toBuffer(), mime: "image/webp", ext: "webp" }
    : { data: await img.png().toBuffer(), mime: "image/png", ext: "png" };
  if (spec.maxFileMb && out.data.length > spec.maxFileMb * 1048576) throw new DomainError(`Tệp sản xuất ${(out.data.length / 1048576).toFixed(1)} MB vượt giới hạn ${spec.maxFileMb} MB của nhà in.`);
  return out;
}
