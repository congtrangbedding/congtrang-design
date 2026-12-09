import { describe, expect, it } from "vitest";
import { packCandidates, packCompatibility, resolveImagePack, type ResolverPack } from "@/modules/commercial/image-packs";
import {
  THEME_PRESETS,
  THEME_PRESET_CODES,
  buildThemePrompt,
  contrastRatio,
  dnaFromPreset,
  mergePalettes,
  packQueryFromDna,
  presetForProjectTheme,
  themeDnaSchema,
  themeReadability,
  themeWarnings,
} from "@/modules/commercial/theme-dna";

describe("ST-B — presets and Theme DNA schema", () => {
  it("every preset yields a valid DNA mapped to an ST-A.3 pack concept", () => {
    for (const c of THEME_PRESET_CODES) {
      const d = dnaFromPreset(c, "Mùa thu");
      expect(themeDnaSchema.safeParse(d).success, c).toBe(true);
      expect(d.theme.presetCode).toBe(c);
    }
    expect(packQueryFromDna(dnaFromPreset("NEUTRAL_LIVING"))).toEqual({ themeCode: "NEUTRAL", customTheme: null });
    expect(packQueryFromDna(dnaFromPreset("CHRISTMAS")).themeCode).toBe("CHRISTMAS");
    expect(packQueryFromDna(dnaFromPreset("LUNAR_NEW_YEAR")).themeCode).toBe("TET");
    expect(packQueryFromDna(dnaFromPreset("JAPANDI"))).toEqual({ themeCode: "CUSTOM", customTheme: "Japandi Premium" });
    expect(packQueryFromDna(dnaFromPreset("CUSTOM", "Mùa thu"))).toEqual({ themeCode: "CUSTOM", customTheme: "Mùa thu" });
    expect(Object.keys(THEME_PRESETS)).toHaveLength(7);
  });

  it("strict: unknown keys, bad colours and technical specifications are rejected", () => {
    const base = dnaFromPreset("NEUTRAL_LIVING");
    expect(themeDnaSchema.safeParse({ ...base, thicknessMm: 8 }).success).toBe(false);
    expect(themeDnaSchema.safeParse({ ...base, dominantColors: [] }).success).toBe(false);
    expect(themeDnaSchema.safeParse({ ...base, dominantColors: [{ hex: "red" }] }).success).toBe(false);
    expect(themeDnaSchema.safeParse({ ...base, designStyle: ["Dày 8 mm"] }).success).toBe(false);
    expect(themeDnaSchema.safeParse({ ...base, notes: "Kích thước 160x230 cm, 1.2 kg" }).success).toBe(false);
    expect(themeDnaSchema.safeParse({ ...base, motifGroups: ["Hoa lá 2 màu"] }).success).toBe(true);
    expect(themeDnaSchema.safeParse({ ...base, concept: { packTheme: "CUSTOM", customConcept: null } }).success).toBe(false);
    expect(themeDnaSchema.safeParse({ ...base, schemaVersion: "theme-dna-2.0" }).success).toBe(false);
    // Normalisation: hex upper-cased with '#', duplicate tags removed.
    const n = themeDnaSchema.parse({ ...base, dominantColors: [{ hex: "f4efe6" }], designStyle: ["Tối giản", "tối giản"] });
    expect(n.dominantColors[0]).toEqual({ hex: "#F4EFE6", name: null, proportion: null });
    expect(n.designStyle).toEqual(["Tối giản"]);
  });

  it("project free-text theme → preset suggestion", () => {
    expect(["Giáng Sinh", "Tết Nguyên Đán", "Trẻ em", "Gia đình", null, "Hoa lá"].map(presetForProjectTheme)).toEqual(["CHRISTMAS", "LUNAR_NEW_YEAR", "KIDS", "FAMILY", "NEUTRAL_LIVING", "CUSTOM"]);
  });
});

describe("ST-B — local palette, readability, warnings", () => {
  it("merges palettes (equal weight per image), joins near colours, splits dominant / accent", () => {
    const m = mergePalettes([
      [
        { hex: "#F4EFE6", proportion: 0.7 },
        { hex: "#3F3A36", proportion: 0.3 },
      ],
      [
        { hex: "#F5F0E7", proportion: 0.5 },
        { hex: "#B22234", proportion: 0.5 },
      ],
      [],
    ]);
    expect(m.dominant[0]!.hex.startsWith("#F4") || m.dominant[0]!.hex.startsWith("#F5")).toBe(true);
    expect(m.dominant[0]!.proportion).toBeCloseTo(0.6, 2);
    expect(m.dominant.length + m.accent.length).toBe(3);
    expect(mergePalettes([])).toEqual({ dominant: [], accent: [] });
  });

  it("contrast ratio (WCAG) and safe alternative when the palette is not readable", () => {
    expect(contrastRatio("#FFFFFF", "#000000")).toBe(21);
    const ok = themeReadability(dnaFromPreset("NEUTRAL_LIVING"));
    expect(ok).toMatchObject({ background: "#F4EFE6", usesSafeAlternative: false });
    expect(ok.ratio).toBeGreaterThanOrEqual(4.5);
    const pale = themeReadability({ dominantColors: [{ hex: "#FFFFFF", name: null, proportion: null }, { hex: "#F0F0F0", name: null, proportion: null }], accentColors: [] });
    expect(pale).toMatchObject({ text: "#1F1F1F", usesSafeAlternative: true });
  });

  it("warnings: missing sources / material / shape, shape mismatch kept for the project, low confidence, uncertain fields", () => {
    const d = { ...dnaFromPreset("KIDS"), productShape: "ROUND" as const, uncertainFields: ["motifGroups" as const], theme: { ...dnaFromPreset("KIDS").theme, confidence: "LOW" as const } };
    const w = themeWarnings(d, { sourceCount: 0, materialCodes: [], projectShape: "RECTANGLE", selectedSources: 0 }).join(" | ");
    expect(w).toMatch(/chưa có ảnh/);
    expect(w).toMatch(/Chưa chọn chất liệu/);
    expect(w).toMatch(/Tròn.*khác.*Chữ nhật.*giữ nguyên/);
    expect(w).toMatch(/Độ tin cậy/);
    expect(w).toMatch(/Nhóm họa tiết/);
  });
});

describe("ST-B — Manual AI prompt", () => {
  it("lists the exact images in order, gives known project facts (not asked again) and forbids specifications", () => {
    const p = buildThemePrompt({
      collectionName: "Noel 2026",
      materialCodes: ["SILICON"],
      productShape: "ROUND",
      sizes: ["Ø100 cm"],
      sources: [
        { filename: "a.png", sourceType: "COMMERCIAL_IMAGE" },
        { filename: "b.jpg", sourceType: "LIFESTYLE_IMAGE" },
      ],
    });
    expect(p).toMatch(/1\. a\.png \(Ảnh thương mại\)\n2\. b\.jpg \(Ảnh Lifestyle\)/);
    expect(p).toMatch(/Cao su \(Silicon\)/);
    expect(p).toMatch(/Tròn \(đã xác nhận, không cần nhận diện lại\)/);
    expect(p).toMatch(/KHÔNG suy đoán thông số kỹ thuật/);
    // The embedded example is itself a valid DNA.
    const json = p.slice(p.indexOf("{"));
    expect(themeDnaSchema.safeParse(JSON.parse(json)).success).toBe(true);
  });
});

describe("ST-B — resolver candidates (concept, shape, approved vs draft)", () => {
  const p = (o: Partial<ResolverPack>): ResolverPack => ({ id: "x", name: "x", materialCode: "SILICON", themeCode: "NEUTRAL", isDefault: false, status: "ACTIVE", compatibility: {}, approvedVersion: { id: "v", versionNumber: 1 }, draftVersion: null, ...o });
  it("same concept first; drafts are PREVIEW only; other material / archived / incompatible never listed", () => {
    const packs = [
      p({ id: "neutral", approvedVersion: { id: "n1", versionNumber: 1 } }),
      p({ id: "kids", themeCode: "CUSTOM", customTheme: "Kids Premium", approvedVersion: null, draftVersion: { id: "k1", versionNumber: 1, filled: 5 } }),
      p({ id: "bali", materialCode: "BALI", approvedVersion: { id: "b1", versionNumber: 1 } }),
      p({ id: "old", status: "ARCHIVED", approvedVersion: { id: "o1", versionNumber: 1 } }),
      p({ id: "rect", compatibility: { shapes: ["RECTANGLE"] }, approvedVersion: { id: "r1", versionNumber: 1 } }),
    ];
    const q = { materialCode: "SILICON", themeCode: "CUSTOM", customTheme: "kids premium", productShape: "ROUND" };
    const c = packCandidates(packs, q);
    expect(c.map((x) => [x.versionId, x.usage, x.themeMatch])).toEqual([
      ["n1", "PRODUCTION", false],
      ["k1", "PREVIEW", true],
    ]);
    // The suggestion never picks a draft: no approved Kids pack → Neutral (priority 3).
    expect(resolveImagePack(packs, q)).toMatchObject({ kind: "SUGGESTED", rank: 3, pack: { id: "neutral" } });
    expect(packCompatibility(packs[4]!, "RECTANGLE")).toBe("MATCH");
    expect(packCompatibility(packs[4]!, null)).toBe("UNRESTRICTED");
    expect(packCompatibility(packs[4]!, "ROUND")).toBe("INCOMPATIBLE");
  });
});
