import { describe, expect, it } from "vitest";
import { MANUAL_QC_ITEMS, automaticQc, detectSlotFromFilename, packStatus, planBulkUpload, resolveImagePack, slotStatus, themeCodeOf, type ResolverPack, type SlotStatusInput } from "@/modules/commercial/image-packs";

const FULL = Object.fromEntries(MANUAL_QC_ITEMS.map((i) => [i.key, true]));

describe("ST-A.3 — slot detection from file names (AC03 / AC04 / AC05)", () => {
  it("F / B / C / S prefixes map to F01–F08; unknown names stay unassigned (never by file order)", () => {
    expect(detectSlotFromFilename("S01-surface.png", "SILICON")).toMatchObject({ slot: "F01", materialMismatch: false });
    expect(detectSlotFromFilename("S03-backing_grip.png", "SILICON").slot).toBe("F03");
    expect(detectSlotFromFilename("S08-cleaning_care.png", "SILICON").slot).toBe("F08");
    expect(detectSlotFromFilename("f5 thickness.PNG", "BALI").slot).toBe("F05");
    expect(detectSlotFromFilename("C02.webp", "CUU").slot).toBe("F02");
    expect(detectSlotFromFilename("IMG_0001.png", "SILICON").slot).toBeNull();
    expect(detectSlotFromFilename("S09.png", "SILICON").slot).toBeNull();
    expect(detectSlotFromFilename("S010.png", "SILICON").slot).toBeNull();
    expect(detectSlotFromFilename("surface-S01.png", "SILICON").slot).toBeNull(); // code must lead the name
  });

  it("wrong material prefix, duplicate codes and filled slots require confirmation; > 8 files refused", () => {
    const p = planBulkUpload([{ filename: "B01-surface.png" }, { filename: "S02.png" }, { filename: "S02-bis.png" }, { filename: "anh.png" }, { filename: "S03.png" }], "SILICON", ["F03"]);
    expect(p.planned.map((x) => [x.slot, x.needsConfirmation])).toEqual([
      ["F01", true],
      ["F02", true],
      ["F02", true],
      [null, false],
      ["F03", true],
    ]);
    expect(p.planned[0]!.warnings.join(" ")).toMatch(/BALI/);
    expect(p.planned[4]!.warnings.join(" ")).toMatch(/thay thế/);
    expect(p).toMatchObject({ duplicateSlots: ["F02"], unassigned: 1, errors: [] });
    expect(planBulkUpload(Array.from({ length: 9 }, (_, i) => ({ filename: `S0${(i % 8) + 1}.png` })), "SILICON", []).errors[0]).toMatch(/Tối đa 8/);
    // A manual choice overrides the detection.
    expect(planBulkUpload([{ filename: "anh.png", slot: "F07" }], "SILICON", []).planned[0]!.slot).toBe("F07");
  });
});

describe("ST-A.3 — automatic QC (AC06): measurable facts only", () => {
  it("PNG 800 × 800 passes; JPEG warns; square of another size warns (standard copy derived); non-square fails", () => {
    const base = { mimeType: "image/png", width: 800, height: 800, fileSizeBytes: 300_000, filename: "S01.png" };
    expect(automaticQc(base, "F01").map((c) => c.status)).toEqual(["PASS", "PASS", "PASS", "PASS", "PASS"]);
    expect(automaticQc({ ...base, mimeType: "image/jpeg" }, "F01")[0]!.status).toBe("WARN");
    expect(automaticQc({ ...base, width: 1600, height: 1600 }, "F01")[1]).toMatchObject({ status: "WARN" });
    expect(automaticQc({ ...base, width: 800, height: 1000 }, "F01")[1]).toMatchObject({ status: "FAIL" });
    expect(automaticQc({ ...base, fileSizeBytes: 6 * 1048576 }, "F01")[2]!.status).toBe("WARN");
    expect(automaticQc({ ...base, filename: "S02.png" }, "F01")[4]).toMatchObject({ status: "WARN" });
    expect(automaticQc({ ...base, duplicateOf: "bộ ảnh khác" }, "F01")[3]!.status).toBe("WARN");
    // No visual criterion is claimed automatically.
    expect(automaticQc(base, "F01").map((c) => c.key)).toEqual(["format", "dimensions", "fileSize", "duplicate", "slotCode"]);
  });
});

describe("ST-A.3 — separate statuses (AC10 / AC13)", () => {
  const section = { headline: "H", shortDescription: "S", contentApproval: "APPROVED", technicalVerification: "PENDING" };
  const slot = (o: Partial<SlotStatusInput> = {}): SlotStatusInput => ({
    slotCode: "F01",
    image: { approvalStatus: "APPROVED", manualQc: FULL, autoQc: [{ key: "format", label: "", status: "PASS", detail: "" }] },
    copyApproval: "NONE",
    section,
    ...o,
  });
  it("an approved image with approved wording is ready for the pack but not publishable while technical claims are pending", () => {
    expect(slotStatus(slot())).toMatchObject({ image: "APPROVED", wording: "LIBRARY_APPROVED", technical: "PENDING", readyForPack: true, publishable: false });
    expect(slotStatus(slot({ section: { ...section, technicalVerification: "VERIFIED" } })).publishable).toBe(true);
    expect(slotStatus(slot({ copyApproval: "DRAFT" }))).toMatchObject({ wording: "OWN_DRAFT", readyForPack: false });
    expect(slotStatus(slot({ image: null }))).toMatchObject({ image: "MISSING", readyForPack: false });
  });
  it("pack: approvable only with 8 ready slots; publishable only when approved AND all 8 technically verified", () => {
    const eight = Array.from({ length: 8 }, (_, i) => slot({ slotCode: `F0${i + 1}` }));
    expect(packStatus("DRAFT", eight)).toMatchObject({ canApprove: true, isPublishable: false });
    expect(packStatus("APPROVED", eight)).toMatchObject({ canApprove: false, isPublishable: false, publishable: 0 });
    expect(packStatus("APPROVED", eight.map((s) => ({ ...s, section: { ...section, technicalVerification: "VERIFIED" } }))).isPublishable).toBe(true);
    expect(packStatus("DRAFT", eight.slice(0, 7)).canApprove).toBe(false);
  });
});

describe("ST-A.3 — Smart Image Pack Resolver (AC16)", () => {
  const p = (o: Partial<ResolverPack>): ResolverPack => ({ id: "x", name: "x", materialCode: "SILICON", themeCode: "NEUTRAL", isDefault: false, status: "ACTIVE", compatibility: {}, approvedVersion: { id: "v", versionNumber: 1 }, ...o });
  it("priority: same material + theme → default → NEUTRAL → manual → missing; never another material", () => {
    const packs = [
      p({ id: "bali-xmas", materialCode: "BALI", themeCode: "CHRISTMAS" }),
      p({ id: "neutral", themeCode: "NEUTRAL" }),
      p({ id: "tet", themeCode: "TET", isDefault: true }),
      p({ id: "xmas", themeCode: "CHRISTMAS" }),
    ];
    expect(resolveImagePack(packs, { materialCode: "SILICON", themeCode: "CHRISTMAS" })).toMatchObject({ kind: "SUGGESTED", rank: 1, pack: { id: "xmas" } });
    expect(resolveImagePack(packs.filter((x) => x.id !== "xmas"), { materialCode: "SILICON", themeCode: "CHRISTMAS" })).toMatchObject({ rank: 2, pack: { id: "tet" } });
    expect(resolveImagePack([packs[0]!, packs[1]!], { materialCode: "SILICON", themeCode: "CHRISTMAS" })).toMatchObject({ rank: 3, pack: { id: "neutral" } });
    expect(resolveImagePack([packs[0]!, p({ id: "c", themeCode: "CUSTOM", customTheme: "Thu" })], { materialCode: "SILICON", themeCode: "CHRISTMAS" })).toMatchObject({ kind: "MANUAL" });
    expect(resolveImagePack([packs[0]!], { materialCode: "SILICON", themeCode: "CHRISTMAS" })).toMatchObject({ kind: "MISSING" });
  });
  it("drafts, archived and shape-incompatible packs are never suggested; custom concepts match by name", () => {
    expect(resolveImagePack([p({ approvedVersion: null })], { materialCode: "SILICON", themeCode: "NEUTRAL" }).kind).toBe("MISSING");
    expect(resolveImagePack([p({ status: "ARCHIVED" })], { materialCode: "SILICON", themeCode: "NEUTRAL" }).kind).toBe("MISSING");
    expect(resolveImagePack([p({ compatibility: { shapes: ["RECTANGLE"] } })], { materialCode: "SILICON", themeCode: "NEUTRAL", productShape: "ROUND" }).kind).toBe("MISSING");
    expect(resolveImagePack([p({ compatibility: { shapes: ["ROUND"] } })], { materialCode: "SILICON", themeCode: "NEUTRAL", productShape: "ROUND" }).kind).toBe("SUGGESTED");
    const custom = [p({ id: "thu", themeCode: "CUSTOM", customTheme: "Mùa thu" })];
    expect(resolveImagePack(custom, { materialCode: "SILICON", themeCode: "CUSTOM", customTheme: "mùa thu" })).toMatchObject({ rank: 1 });
    expect(resolveImagePack(custom, { materialCode: "SILICON", themeCode: "CUSTOM", customTheme: "Hoa lá" }).kind).toBe("MANUAL");
    expect([themeCodeOf("Giáng Sinh"), themeCodeOf("Tết Nguyên Đán"), themeCodeOf(null), themeCodeOf("Hoa lá")]).toEqual(["CHRISTMAS", "TET", "NEUTRAL", "CUSTOM"]);
  });
});
