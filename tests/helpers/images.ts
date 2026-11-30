import sharp from "sharp";

let counter = 0;

/** Generates a real, unique test image (distinct colour → distinct SHA-256). Test-only. */
export async function makeImage(
  opts: { width?: number; height?: number; format?: "png" | "jpeg" | "webp" | "gif" } = {},
): Promise<Buffer> {
  counter += 1;
  const { width = 600, height = 400, format = "png" } = opts;
  const background = { r: (counter * 37) % 256, g: (counter * 91) % 256, b: (counter * 151 + Date.now()) % 256 };
  const img = sharp({ create: { width, height, channels: 3, background } });
  return img.toFormat(format).toBuffer();
}
