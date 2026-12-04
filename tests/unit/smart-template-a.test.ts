import { describe, expect, it } from "vitest";
import { designInputSchema, parseSizeList, projectInputSchema, UPLOAD_SOURCE_TYPES } from "@/modules/commercial/constants";
import { collectionEntries, groupByDesign, moveId, suggestSampleCode } from "@/modules/commercial/grouping";
import { missingMaterialData } from "@/modules/commercial/materials";

const asset = (id: string, designId: string | null, extra: Partial<{ displayOrder: number; archivedAt: string | null; supersededAt: string | null }> = {}) => ({
  id,
  designId,
  displayOrder: extra.displayOrder ?? Number(id.replace(/\D/g, "")),
  createdAt: `2026-12-04T00:00:0${id.replace(/\D/g, "")}Z`,
  archivedAt: extra.archivedAt ?? null,
  supersededAt: extra.supersededAt ?? null,
});
const design = (id: string, order: number, rep: string | null = null, archivedAt: string | null = null) => ({ id, sampleName: id, sampleCode: id.toUpperCase(), displayOrder: order, representativeAssetId: rep, archivedAt });

describe("Smart Template ST-A — designs vs images (pure)", () => {
  it("6 images of 3 designs → 3 collection entries, never 6", () => {
    const assets = [asset("a1", "d1"), asset("a2", "d1"), asset("a3", "d1"), asset("a4", "d2"), asset("a5", "d2"), asset("a6", "d3")];
    const designs = [design("d1", 1), design("d2", 2), design("d3", 3)];
    const g = groupByDesign(designs, assets);
    expect(g.stats).toEqual({ designCount: 3, imageCount: 6, groupedImageCount: 6, ungroupedCount: 0, designsWithoutImage: 0 });
    expect(collectionEntries(designs, assets).map((e) => [e.designId, e.assetId, e.imageCount])).toEqual([
      ["d1", "a1", 3],
      ["d2", "a4", 2],
      ["d3", "a6", 1],
    ]);
  });

  it("stored representative wins; superseded / archived images are ignored; archived designs release their images", () => {
    const assets = [asset("a1", "d1"), asset("a2", "d1"), asset("a3", "d1", { supersededAt: "x" }), asset("a4", "d2"), asset("a5", null, { archivedAt: "x" })];
    const designs = [design("d1", 2, "a2"), design("d2", 1, "a3", "x")];
    const g = groupByDesign(designs, assets);
    expect(g.groups.map((x) => [x.design.id, x.representative?.id])).toEqual([["d1", "a2"]]);
    expect(g.ungrouped.map((a) => a.id)).toEqual(["a4"]); // its design is archived
    expect(g.stats.imageCount).toBe(3);
  });

  it("designs without images are reported, not padded into the collection; order follows displayOrder", () => {
    const designs = [design("d2", 2), design("d1", 1)];
    const g = groupByDesign(designs, [asset("a1", "d2")]);
    expect(g.groups.map((x) => x.design.id)).toEqual(["d1", "d2"]);
    expect(g.stats.designsWithoutImage).toBe(1);
    expect(collectionEntries(designs, [asset("a1", "d2")])).toHaveLength(1);
  });

  it("moveId and suggestSampleCode", () => {
    expect(moveId(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveId(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
    expect(suggestSampleCode(["M01", "m02", null])).toBe("M03");
    expect(suggestSampleCode([])).toBe("M01");
  });
});

describe("Smart Template ST-A — validation (pure)", () => {
  it("project defaults to Commercial Mode; size only from the user, positive; unknown materials refused", () => {
    expect(projectInputSchema.parse({ collectionName: " Giáng Sinh " })).toMatchObject({ collectionName: "Giáng Sinh", inputMode: "COMMERCIAL", materialCodes: [], widthCm: null, theme: null, status: "DRAFT" });
    expect(projectInputSchema.parse({ collectionName: "x", widthCm: "60,5", heightCm: 90 })).toMatchObject({ widthCm: 60.5, heightCm: 90 });
    expect(projectInputSchema.safeParse({ collectionName: "x", widthCm: "0" }).success).toBe(false);
    expect(projectInputSchema.safeParse({ collectionName: "x", materialCodes: ["WOOL"] }).success).toBe(false);
    expect(projectInputSchema.parse({ collectionName: "x", materialCodes: ["BALI", "BALI"] }).materialCodes).toEqual(["BALI"]);
    expect(projectInputSchema.safeParse({ collectionName: "" }).success).toBe(false);
  });

  it("sample codes: safe characters only; empty = none", () => {
    expect(designInputSchema.parse({ sampleName: "Tuần lộc", sampleCode: "" }).sampleCode).toBeNull();
    expect(designInputSchema.parse({ sampleName: "Tuần lộc", sampleCode: "HM-01" }).sampleCode).toBe("HM-01");
    expect(designInputSchema.safeParse({ sampleName: "x", sampleCode: "a/b" }).success).toBe(false);
  });

  it("uploads can never claim to be a Master Artwork or an approved transfer", () => {
    expect(UPLOAD_SOURCE_TYPES).not.toContain("ORIGINAL_ARTWORK");
    expect(UPLOAD_SOURCE_TYPES).not.toContain("APPROVED_MATERIAL_TRANSFER");
  });

  it("verified size list parsing reports what it cannot read instead of guessing", () => {
    expect(parseSizeList("60x90, 80 × 120 cm; Ø100\n50*50")).toEqual({
      sizes: [
        { label: "60 × 90 cm", widthCm: 60, heightCm: 90, shape: "RECTANGLE" },
        { label: "80 × 120 cm", widthCm: 80, heightCm: 120, shape: "RECTANGLE" },
        { label: "Ø100 cm", widthCm: 100, heightCm: 100, shape: "ROUND" },
        { label: "50 × 50 cm", widthCm: 50, heightCm: 50, shape: "SQUARE" },
      ],
      errors: [],
    });
    expect(parseSizeList("to lắm, 60x").errors).toEqual(["to lắm", "60x"]);
    expect(parseSizeList("")).toEqual({ sizes: [], errors: [] });
  });

  it("missing material data: wording, image, technical verification and sizes are reported separately; nothing assumed", () => {
    const profile = { availableSizes: [], approvalStatus: "DRAFT" } as never;
    const sec = (o: Partial<{ headline: string | null; shortDescription: string | null; contentApproval: string; technicalVerification: string; imageId: string | null }>) => ({
      headline: null, shortDescription: null, contentApproval: "DRAFT", technicalVerification: "PENDING", imageId: null, ...o,
    });
    const eight = Array.from({ length: 8 }, () => sec({}));
    expect(missingMaterialData(profile, eight, [])).toEqual([
      "8/8 nhóm chưa có nội dung", "8 nhóm chưa có ảnh đã duyệt", "8 nhóm chưa xác minh thông số", "Kích thước đã xác minh", "Phê duyệt hồ sơ (kích thước, hình dạng)",
    ]);
    const approvedWording = eight.map(() => sec({ headline: "H", shortDescription: "S", contentApproval: "APPROVED", imageId: "i1" }));
    const m = missingMaterialData(profile, approvedWording, [{ id: "i1", approvalStatus: "PENDING", archivedAt: null }]);
    expect(m).not.toContain("8/8 nhóm chưa có nội dung");
    expect(m).toContain("8 nhóm chưa có ảnh đã duyệt"); // approved wording ≠ approved image
    expect(m).toContain("8 nhóm chưa xác minh thông số"); // approved wording ≠ verified specification
  });
});

describe("Smart Template ST-A.1 — sizes (pure)", () => {
  it("rectangle / square / round; round uses a diameter; labels; invalid sizes refused", async () => {
    const { projectSizeSchema, sizeKey } = await import("@/modules/commercial/constants");
    expect(projectSizeSchema.parse({ shape: "RECTANGLE", widthCm: 60, heightCm: 90, source: "CUSTOM" })).toMatchObject({ label: "60 × 90 cm", diameterCm: null });
    expect(projectSizeSchema.parse({ shape: "ROUND", diameterCm: 100, widthCm: 5, source: "CUSTOM" })).toMatchObject({ label: "Ø100 cm", widthCm: null, heightCm: null, diameterCm: 100 });
    expect(projectSizeSchema.safeParse({ shape: "SQUARE", widthCm: 60, heightCm: 80, source: "CUSTOM" }).success).toBe(false);
    expect(projectSizeSchema.safeParse({ shape: "ROUND", source: "CUSTOM" }).success).toBe(false);
    expect(projectSizeSchema.safeParse({ shape: "RECTANGLE", widthCm: -1, heightCm: 2, source: "CUSTOM" }).success).toBe(false);
    expect(sizeKey({ shape: "ROUND", widthCm: null, heightCm: null, diameterCm: 100 })).toBe("R:100");
  });

  it("project sizes: duplicates removed; width / height mirror the first size; no sizes field = columns untouched", () => {
    const v = projectInputSchema.parse({
      collectionName: "x",
      sizes: [
        { shape: "ROUND", diameterCm: 120, source: "CUSTOM" },
        { shape: "RECTANGLE", widthCm: 60, heightCm: 90, source: "MATERIAL_LIBRARY", materialCode: "BALI" },
        { shape: "ROUND", diameterCm: 120, source: "MATERIAL_LIBRARY", materialCode: "CUU" },
      ],
    });
    expect(v.sizes!.map((s) => s.label)).toEqual(["Ø120 cm", "60 × 90 cm"]);
    expect([v.widthCm, v.heightCm]).toEqual([120, 120]);
    expect(projectInputSchema.parse({ collectionName: "x", sizes: [] })).toMatchObject({ widthCm: null, heightCm: null, sizes: [] });
    expect(projectInputSchema.parse({ collectionName: "x", widthCm: 50, heightCm: 70 })).toMatchObject({ widthCm: 50, heightCm: 70 });
    expect(projectInputSchema.parse({ collectionName: "x", widthCm: 50 }).sizes).toBeUndefined();
    expect(projectInputSchema.safeParse({ collectionName: "x", sizes: [{}] }).success).toBe(false);
  });

  it("Material Library sizes become selectable sizes; oval / custom shapes are never guessed", async () => {
    const { sizesFromMaterial } = await import("@/modules/commercial/constants");
    expect(
      sizesFromMaterial("BALI", [
        { widthCm: 60, heightCm: 90, shape: "RECTANGLE" },
        { widthCm: 100, heightCm: 100, shape: "ROUND" },
        { widthCm: 80, heightCm: 80, shape: "SQUARE" },
        { widthCm: 60, heightCm: 100, shape: "OVAL" },
      ]).map((s) => [s.label, s.source, s.materialCode]),
    ).toEqual([
      ["60 × 90 cm", "MATERIAL_LIBRARY", "BALI"],
      ["Ø100 cm", "MATERIAL_LIBRARY", "BALI"],
      ["80 × 80 cm", "MATERIAL_LIBRARY", "BALI"],
    ]);
  });
});
