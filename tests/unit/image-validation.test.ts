import { describe, expect, it } from "vitest";
import { ImageValidationError, validateImage } from "@/lib/image-validation";
import { makeImage } from "../helpers/images";

const MB = 1024 * 1024;

describe("image content validation", () => {
  it.each(["png", "jpeg", "webp"] as const)("accepts a real %s and reports true dimensions", async (format) => {
    const data = await makeImage({ width: 900, height: 600, format });
    const result = await validateImage(data, 30 * MB);
    expect(result).toMatchObject({ format, width: 900, height: 600, sizeBytes: data.length });
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects an empty file", async () => {
    await expect(validateImage(Buffer.alloc(0), 30 * MB)).rejects.toThrow(ImageValidationError);
  });

  it("rejects non-image bytes even if named .png", async () => {
    await expect(validateImage(Buffer.from("<script>alert(1)</script>"), 30 * MB)).rejects.toThrow(/Không đọc được/);
  });

  it("rejects unsupported formats (GIF)", async () => {
    const gif = await makeImage({ format: "gif" });
    await expect(validateImage(gif, 30 * MB)).rejects.toThrow(/không được hỗ trợ/);
  });

  it("rejects files over the size limit", async () => {
    const data = await makeImage();
    await expect(validateImage(data, 100)).rejects.toThrow(/quá lớn/);
  });

  it("rejects images below the minimum dimension", async () => {
    const data = await makeImage({ width: 200, height: 120 });
    await expect(validateImage(data, 30 * MB)).rejects.toThrow(/quá nhỏ/);
  });

  it("rejects a truncated / corrupt image with a valid header", async () => {
    const data = await makeImage({ width: 800, height: 600, format: "png" });
    const truncated = data.subarray(0, Math.floor(data.length / 2));
    await expect(validateImage(truncated, 30 * MB)).rejects.toThrow(ImageValidationError);
  });
});
