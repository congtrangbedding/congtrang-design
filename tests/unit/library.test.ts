import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { filterLibrary, manifestFor, type LibraryItem } from "@/modules/library/library";
import { readmeVi, validateManifest, verifyPackage } from "@/modules/library/manifest";
import { checkAgainstSpec, type PrintSpec } from "@/modules/library/print-spec";
import { buildZip, crc32, readZip } from "@/modules/library/zip";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const item = (n: number, over: Partial<LibraryItem> = {}): LibraryItem =>
  ({
    id: `m${n}`, code: `HM-SEASONAL-000${n}`, title: `Thảm ${n}`, style: n === 1 ? "Hoạt hình" : null, tags: n === 1 ? ["Tết"] : [], status: "ACTIVE", printStatus: "DIGITAL_QC_PASSED",
    productLineCode: "SEASONAL", collectionId: "c1", createdAt: `2026-12-0${n}T00:00:00Z`,
    collection: { id: "c1", code: "HM-CB-0001", name: "Tết", expectedCount: 2 },
    approval: { id: `a${n}`, approvedAt: `2026-12-0${n}T00:00:00Z`, approvedBy: "u", sha256: sha(String(n)), printValidation: "PENDING", versionId: `v${n}`, founderEvaluationId: "f", qcReportId: "q", aiEvaluationIds: [],
      version: { id: `v${n}`, versionNumber: 1, width: 1536, height: 1024, mimeType: "image/png", fileSizeBytes: 100, previewKey: "p", storageKey: "s", provider: "MANUAL", model: null, kind: "MANUAL_IMPORT" },
      founder: { aestheticScore: 90 + n, commercialScore: 90 + n, confidence: "HIGH" } },
    plan: { designCode: `HM-PRJ-0001-A0${n}`, exactText: n === 1 ? "Dê mang lộc về" : "An khang", widthCm: 60, heightCm: 40, aspectRatio: "3:2", shape: "RECTANGLE" },
    project: { id: "p", code: "HM-PRJ-0001", name: "Combo", collectionName: "Tết", productType: "COMBO_2" },
    ...over,
  }) as unknown as LibraryItem;
const collection = { id: "c1", code: "HM-CB-0001", name: "Tết", productType: "COMBO_2", expectedCount: 2, identity: { palette: "đỏ" } } as never;

describe("library filters", () => {
  it("searches Vietnamese text, filters and sorts without inventing data", () => {
    const rows = [item(1), item(2), item(3, { status: "REVOKED", approval: null })];
    expect(filterLibrary(rows, {}).total).toBe(2);
    expect(filterLibrary(rows, { q: "LỘC" }).rows.map((r) => r.code)).toEqual(["HM-SEASONAL-0001"]);
    expect(filterLibrary(rows, { tag: "tết", style: "hoạt" }).total).toBe(1);
    expect(filterLibrary(rows, { sort: "score" }).rows[0]!.code).toBe("HM-SEASONAL-0002");
    expect(filterLibrary(rows, { minScore: 92 }).total).toBe(1);
    expect(filterLibrary(rows, { status: "REVOKED" }).total).toBe(1);
    expect(filterLibrary(rows, { pageSize: 1, page: 2 })).toMatchObject({ page: 2, pages: 2, total: 2 });
  });
});

describe("manifest", () => {
  it("is built from records in plan order, validated, and refuses incomplete collections or duplicates", () => {
    const m = manifestFor([item(2), item(1)], { profile: "EXTERNAL", collection, now: new Date("2026-12-01T00:00:00Z") });
    expect(m.artworks.map((a) => a.artwork_id)).toEqual(["HM-SEASONAL-0001", "HM-SEASONAL-0002"]);
    expect(m).toMatchObject({ schema_version: "1.0", brand: "HOMIES", expected_artwork_count: 2, approved_artwork_count: 2, supported_materials: ["BALI", "CUU", "SILICON"] });
    expect(m.artworks[0]!.filename).toBe("artworks/HM-SEASONAL-0001.png");
    expect(() => manifestFor([item(1)], { profile: "EXTERNAL", collection })).toThrow(/chưa đầy đủ/);
    expect(() => validateManifest({ ...m, artworks: [m.artworks[0], m.artworks[0]] })).toThrow(/trùng|hai lần/);
    expect(() => validateManifest({ ...m, artworks: [{ ...m.artworks[0], sha256: "x" }, m.artworks[1]] })).toThrow();
    expect(readmeVi(m)).toContain("«Dê mang lộc về»");
  });
  it("verifies files against the manifest (missing, mismatched, extra)", () => {
    const m = manifestFor([item(1), item(2)], { profile: "EXTERNAL", collection });
    const files = m.artworks.map((a) => ({ path: a.filename, sha256: a.sha256 }));
    expect(verifyPackage(m, files)).toEqual([]);
    expect(verifyPackage(m, [files[0]!])).toEqual(["Thiếu tệp artworks/HM-SEASONAL-0002.png"]);
    expect(verifyPackage(m, [files[0]!, { ...files[1]!, sha256: "0" }, { path: "artworks/x.png", sha256: "1" }])).toHaveLength(2);
  });
});

describe("zip and print spec", () => {
  it("writes a standard STORE zip that round-trips with correct CRC32", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    const files = [{ path: "HM-CB-0001/manifest.json", data: Buffer.from("{}") }, { path: "HM-CB-0001/artworks/Ảnh.png", data: Buffer.from([1, 2, 3]) }];
    const back = readZip(buildZip(files));
    expect(back.map((f) => [f.path, [...f.data]])).toEqual(files.map((f) => [f.path, [...f.data]]));
  });
  it("never proposes upscaling; reports DPI and CMYK limits honestly", () => {
    const spec: PrintSpec = { id: "s", name: "A", material: "ANY", widthCm: 60, heightCm: 40, pixelWidth: null, pixelHeight: null, targetDpi: 100, fileFormat: "ORIGINAL", colorProfile: "CMYK", safeMarginMm: null, bleedMm: null, maxFileMb: null, notes: null };
    const r = checkAgainstSpec({ width: 1536, height: 1024, bytes: 1, mime: "image/png" }, { widthCm: 60, heightCm: 40 }, spec);
    expect(r.ok).toBe(false);
    expect(r.items.find((i) => i.label === "DPI ở kích thước in")).toMatchObject({ ok: false, detail: expect.stringContaining("65") });
    expect(r.items.find((i) => i.label === "Hệ màu")!.ok).toBe(false);
  });
});
