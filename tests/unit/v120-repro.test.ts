import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { validateImage } from "@/lib/image-validation";
import { suggestTags, BASE_VOCABULARY } from "@/modules/dna/tags";
import { regionSchema } from "@/modules/normalize/geometry";

describe("05.2 reproduction (before fixes)", () => {
  it("EXIF orientation 6: stored dimensions follow the visible image", async () => {
    const jpg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#888" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const v = await validateImage(jpg, 20 * 1048576);
    expect([v.width, v.height]).toEqual([800, 1200]);
  });
  it("photo ratio is not added as an artwork tag", () => {
    const r = suggestTags(["kawaii"], BASE_VOCABULARY, "3:2");
    expect(r.tags.map((t) => t.tag)).not.toContain("3:2");
  });
  it("a concave / degenerate quad is rejected", () => {
    const concave = { method: "PERSPECTIVE_QUAD", outputAspect: 1.5, corners: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.5, y: 0.3 }, { x: 0.1, y: 0.9 }] };
    expect(regionSchema.safeParse(concave).success).toBe(false);
    const flat = { method: "PERSPECTIVE_QUAD", outputAspect: 1.5, corners: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.5, y: 0.1001 }] };
    expect(regionSchema.safeParse(flat).success).toBe(false);
  });
});
