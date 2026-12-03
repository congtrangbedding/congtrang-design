import { createHash } from "node:crypto";
import sharp from "sharp";
import { IMAGE_LIMITS } from "@/lib/config";

export type ValidatedImage = {
  format: "png" | "jpeg" | "webp";
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
};

export class ImageValidationError extends Error {}

const MIME: Record<ValidatedImage["format"], string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/**
 * Validates the actual image CONTENT (not the filename or declared MIME type):
 * size, real format via decoder, dimensions, and a full decode to catch corrupt files.
 */
export type ImageLimits = { minSidePx: number; maxSidePx: number; maxPixels: number };

export async function validateImage(data: Buffer, maxBytes: number, limits: ImageLimits = IMAGE_LIMITS): Promise<ValidatedImage> {
  if (data.length === 0) throw new ImageValidationError("Tệp trống.");
  if (data.length > maxBytes) {
    throw new ImageValidationError(
      `Tệp quá lớn (${(data.length / 1048576).toFixed(1)} MB). Tối đa ${(maxBytes / 1048576).toFixed(0)} MB.`,
    );
  }

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(data, { limitInputPixels: limits.maxPixels }).metadata();
  } catch (e) {
    if (e instanceof Error && /pixel limit/i.test(e.message)) {
      throw new ImageValidationError(`Ảnh quá lớn (vượt ${Math.round(limits.maxPixels / 1e6)} triệu điểm ảnh).`);
    }
    throw new ImageValidationError("Không đọc được nội dung ảnh. Chỉ chấp nhận PNG, JPEG hoặc WebP hợp lệ.");
  }

  const format = meta.format;
  if (format !== "png" && format !== "jpeg" && format !== "webp") {
    throw new ImageValidationError(`Định dạng "${format ?? "không rõ"}" không được hỗ trợ. Chỉ chấp nhận PNG, JPEG, WebP.`);
  }
  if ((meta.pages ?? 1) > 1) throw new ImageValidationError("Không hỗ trợ ảnh động / nhiều trang.");

  // V1.2: dimensions as DISPLAYED (EXIF orientations 5–8 swap width and height), so stored sizes, previews and the
  // region editor all use the same orientation (sharp().rotate() applies EXIF everywhere else).
  const swap = (meta.orientation ?? 1) >= 5;
  const width = swap ? meta.height : meta.width;
  const height = swap ? meta.width : meta.height;
  if (!width || !height) throw new ImageValidationError("Không xác định được kích thước ảnh.");
  if (Math.min(width, height) < limits.minSidePx) {
    throw new ImageValidationError(`Ảnh quá nhỏ (${width}×${height}). Cạnh ngắn tối thiểu ${limits.minSidePx}px.`);
  }
  if (Math.max(width, height) > limits.maxSidePx || width * height > limits.maxPixels) {
    throw new ImageValidationError(`Ảnh quá lớn (${width}×${height}). Cạnh dài tối đa ${limits.maxSidePx}px, tối đa ${Math.round(limits.maxPixels / 1e6)} triệu điểm ảnh.`);
  }

  try {
    // Full decode: rejects truncated or corrupt files that still have a valid header.
    await sharp(data, { limitInputPixels: limits.maxPixels, failOn: "error" }).stats();
  } catch {
    throw new ImageValidationError("Ảnh bị hỏng hoặc không đầy đủ.");
  }

  return {
    format,
    mimeType: MIME[format],
    width,
    height,
    sizeBytes: data.length,
    sha256: createHash("sha256").update(data).digest("hex"),
  };
}
