import sharp from "sharp";
import { validateImage, type ImageLimits, type ValidatedImage } from "@/lib/image-validation";
import { parseRatio, ratioDeviation } from "./aspect";

/** Candidate images: stricter decoded-size limits than references (protects the server from decompression bombs). */
export const CANDIDATE_LIMITS: ImageLimits = { minSidePx: 512, maxSidePx: 8192, maxPixels: 40_000_000 };
export const CANDIDATE_MAX_BYTES = 30 * 1024 * 1024;
export const PREVIEW_WIDTH = 1600;

export type CheckItem = { key: string; label: string; status: "PASSED" | "WARNING" | "FAILED" | "INFO"; detail: string };
export type TechnicalReport = { status: "PASSED" | "WARNING" | "FAILED"; items: CheckItem[] };

export function validateCandidateImage(data: Buffer): Promise<ValidatedImage> {
  return validateImage(data, CANDIDATE_MAX_BYTES, CANDIDATE_LIMITS);
}

export async function makePreview(original: Buffer): Promise<Buffer> {
  return sharp(original, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).rotate().resize({ width: PREVIEW_WIDTH, withoutEnlargement: true }).webp({ quality: 82, effort: 5 }).toBuffer();
}

/**
 * Basic technical validation (Phase 03). It never claims print readiness: supplier validation is Phase 04/05.
 *   FAILED  : wrong orientation or ratio off by more than 10% (needs crop/pad or a new candidate)
 *   WARNING : ratio off by 1–10%, transparency, EXIF rotation, low effective resolution
 */
export async function technicalReport(
  data: Buffer,
  v: ValidatedImage,
  plan: { aspectRatio: string; widthCm: number; heightCm: number },
): Promise<TechnicalReport> {
  const meta = await sharp(data, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).metadata();
  const items: CheckItem[] = [];
  items.push({ key: "decode", label: "Giải mã ảnh", status: "PASSED", detail: `${v.format.toUpperCase()} hợp lệ, giải mã đầy đủ` });
  items.push({ key: "size", label: "Dung lượng", status: "PASSED", detail: `${(v.sizeBytes / 1048576).toFixed(2)} MB` });
  items.push({ key: "dimensions", label: "Kích thước", status: "PASSED", detail: `${v.width}×${v.height} px` });

  const dev = ratioDeviation(v.width, v.height, plan.aspectRatio);
  const wantLandscape = parseRatio(plan.aspectRatio) > 1;
  const isLandscape = v.width > v.height;
  const orientationOk = parseRatio(plan.aspectRatio) === 1 ? Math.abs(v.width - v.height) / Math.max(v.width, v.height) < 0.1 : wantLandscape === isLandscape;
  items.push({
    key: "orientation",
    label: "Hướng ảnh",
    status: orientationOk ? "PASSED" : "FAILED",
    detail: orientationOk ? (isLandscape ? "Ngang, đúng yêu cầu" : "Đúng yêu cầu") : `Yêu cầu ${wantLandscape ? "ngang" : "dọc"}, ảnh là ${isLandscape ? "ngang" : "dọc"}`,
  });
  items.push({
    key: "ratio",
    label: "Tỉ lệ khung",
    status: dev <= 0.01 ? "PASSED" : dev <= 0.1 ? "WARNING" : "FAILED",
    detail: `${(v.width / v.height).toFixed(3)} so với ${plan.aspectRatio} (${parseRatio(plan.aspectRatio).toFixed(3)}), lệch ${(dev * 100).toFixed(1)}%${dev > 0.01 ? " → cần cắt hoặc thêm viền (không kéo giãn)" : ""}`,
  });
  if (meta.hasAlpha) {
    const { isOpaque } = await sharp(data, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).stats();
    items.push({ key: "alpha", label: "Nền trong suốt", status: isOpaque ? "PASSED" : "WARNING", detail: isOpaque ? "Có kênh alpha nhưng ảnh không trong suốt" : "Ảnh có vùng trong suốt: cần kiểm tra khi in" });
  }
  if (meta.orientation && meta.orientation !== 1) {
    items.push({ key: "exif", label: "Xoay EXIF", status: "WARNING", detail: `Ảnh có cờ xoay EXIF (${meta.orientation}); bản gốc được giữ nguyên, bản xem trước đã xoay đúng` });
  }
  const dpi = v.width / (plan.widthCm / 2.54);
  items.push({
    key: "resolution",
    label: "Độ phân giải tương đương",
    status: dpi < 60 ? "WARNING" : "INFO",
    detail: `≈ ${Math.round(dpi)} DPI ở ${plan.widthCm}×${plan.heightCm} cm. Chưa kiểm tra theo yêu cầu nhà in: không phải "sẵn sàng in".`,
  });
  const status = items.some((i) => i.status === "FAILED") ? "FAILED" : items.some((i) => i.status === "WARNING") ? "WARNING" : "PASSED";
  return { status, items };
}

export type CropPadSpec = { mode: "CROP" | "PAD"; targetRatio: string; gravity: "center" | "north" | "south" | "east" | "west"; background: string };

/** Founder-controlled fit to the target ratio: crop (cuts edges) or pad (adds a border). Never stretches. */
export async function cropOrPad(data: Buffer, spec: CropPadSpec): Promise<Buffer> {
  const img = sharp(data, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).rotate();
  const meta = await img.metadata();
  const w = meta.autoOrient?.width ?? meta.width ?? 0;
  const h = meta.autoOrient?.height ?? meta.height ?? 0;
  const r = parseRatio(spec.targetRatio);
  if (!/^#[0-9a-fA-F]{6}$/.test(spec.background)) throw new Error("Màu nền phải có dạng #RRGGBB.");
  if (spec.mode === "CROP") {
    const tw = w / h > r ? Math.round(h * r) : w;
    const th = w / h > r ? h : Math.round(w / r);
    return img.resize({ width: tw, height: th, fit: "cover", position: spec.gravity }).png().toBuffer();
  }
  const tw = w / h > r ? w : Math.round(h * r);
  const th = w / h > r ? Math.round(w / r) : h;
  return img.resize({ width: tw, height: th, fit: "contain", position: spec.gravity, background: spec.background }).png().toBuffer();
}

export async function smallPreviewDataUrl(data: Buffer, width = 900): Promise<string> {
  const webp = await sharp(data, { limitInputPixels: CANDIDATE_LIMITS.maxPixels }).resize({ width, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  return `data:image/webp;base64,${webp.toString("base64")}`;
}
