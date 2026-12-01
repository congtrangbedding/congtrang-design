import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { retrieveKnowledge, scoreReference, type CandidateReference } from "@/modules/creative/retrieval";
import { mockDna, postProcessDna, validateDnaOutput } from "@/modules/dna/analyze";
import { DnaImageError, describeRatio, extractPalette, measureImage } from "@/modules/dna/image-dna";
import { DNA_JSON_SCHEMA, dnaAnalysisSchema } from "@/modules/dna/schemas";
import { parseVocabularyText } from "@/modules/dna/settings";
import { BASE_VOCABULARY, mergeVocabulary, normalizeTag, normalizeTagList, searchVocabulary, suggestTags } from "@/modules/dna/tags";
import { tagsSchema } from "@/modules/knowledge/schemas";
import { InvalidAiOutputError } from "@/modules/creative/validate";

const vocab = mergeVocabulary({});
const hexToRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const close = (a: string, b: string, tol = 12) => hexToRgb(a).every((v, i) => Math.abs(v - hexToRgb(b)[i]!) <= tol);

/** Real PNG with vertical colour bands of the given widths (pixels). */
async function bands(height: number, parts: { width: number; rgb: [number, number, number]; alpha?: number }[]) {
  const width = parts.reduce((s, p) => s + p.width, 0);
  let x = 0;
  const composites = [];
  for (const p of parts) {
    composites.push({ input: { create: { width: p.width, height, channels: 4 as const, background: { r: p.rgb[0], g: p.rgb[1], b: p.rgb[2], alpha: p.alpha ?? 1 } } }, left: x, top: 0 });
    x += p.width;
  }
  return sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(composites).png().toBuffer();
}

describe("tag normalization", () => {
  it("NFC, lowercase, trimmed, single spaces, keeps Vietnamese diacritics", () => {
    const decomposed = "Tết   Đinh  Mùi ".normalize("NFD");
    expect(normalizeTag(decomposed)).toBe("tết đinh mùi");
    expect(normalizeTag("  #Hoa   Mai ")).toBe("hoa mai");
    expect(normalizeTag("VÀNG KIM")).toBe("vàng kim");
  });
  it("removes duplicates after normalization and is used by the reference form schema", () => {
    expect(normalizeTagList(["Kawaii", "kawaii ", "KAWAII", "tết 2027".normalize("NFD")])).toEqual(["kawaii", "tết 2027"]);
    expect(tagsSchema.parse(["Hoa  Mai", "hoa mai", "Lì Xì"])).toEqual(["hoa mai", "lì xì"]);
  });
  it("vocabulary contains the brief's categories and searches with or without diacritics", () => {
    expect(BASE_VOCABULARY.entries.find((e) => e.tag === "linh vật dê")?.category).toBe("CHARACTER");
    expect(BASE_VOCABULARY.entries.find((e) => e.tag === "xanh cổ vịt")?.category).toBe("COLOR");
    expect(searchVocabulary(vocab, "vang").map((e) => e.tag)).toEqual(expect.arrayContaining(["vàng mai", "vàng kim"]));
    expect(searchVocabulary(vocab, "", "RATIO").map((e) => e.tag)).toEqual(["3:2", "3:1", "1:1"]);
  });
  it("configurable entries and synonyms are merged and normalized", () => {
    const v = mergeVocabulary({ entries: [{ tag: " Hoa Sen ", category: "MOTIF" }], synonyms: [{ from: "Bé Dê", to: "linh vật dê" }] });
    expect(v.entries.some((e) => e.tag === "hoa sen" && e.category === "MOTIF")).toBe(true);
    expect(suggestTags(["bé dê"], v, null).tags[0]!.tag).toBe("linh vật dê");
    const parsed = parseVocabularyText("motif: hoa sen, chim én\nSAI dòng", "con mèo => mèo\nlỗi");
    expect(parsed.extraVocabulary).toEqual([{ tag: "hoa sen", category: "MOTIF" }, { tag: "chim én", category: "MOTIF" }]);
    expect(parsed.synonyms).toEqual([{ from: "con mèo", to: "mèo" }]);
    expect(parsed.errors).toHaveLength(2);
  });
});

describe("smart tag suggestions", () => {
  it("maps synonyms, removes duplicates, drops combo / ratio / dimension tags, adds the measured ratio", () => {
    const r = suggestTags(["Con dê", "chú dê", "linh vật dê", "combo 2 thảm", "1:1", "thảm 60x90cm", "hoa mai", "kiểu lạ"], vocab, "3:2");
    const tags = r.tags.map((t) => t.tag);
    expect(tags).toEqual(["linh vật dê", "hoa mai", "kiểu lạ", "3:2"]);
    expect(r.tags.find((t) => t.tag === "kiểu lạ")!.known).toBe(false);
    expect(r.tags.find((t) => t.tag === "3:2")).toMatchObject({ source: "MEASURED", known: true, category: "RATIO" });
    expect(r.dropped.map((d) => d.tag)).toEqual(expect.arrayContaining(["combo 2 thảm", "1:1", "thảm 60x90cm"]));
  });
  it("keeps at most one product type and three styles; never pads; caps at 15", () => {
    const r = suggestTags(["thảm tết", "thảm cửa", "kawaii", "chibi", "pastel", "tối giản"], vocab, null);
    expect(r.tags.map((t) => t.tag)).toEqual(["thảm tết", "kawaii", "chibi", "pastel"]);
    expect(suggestTags(["hoa mai"], vocab, null).tags).toHaveLength(1);
    const many = Array.from({ length: 20 }, (_, i) => `thẻ ${i}`);
    expect(suggestTags(many, vocab, "1:1").tags).toHaveLength(15);
  });
});

describe("deterministic image measurement", () => {
  it("measures width, height, size, format, checksum, ratio and orientation from the real file", async () => {
    const png = await sharp({ create: { width: 1536, height: 1024, channels: 3, background: { r: 200, g: 30, b: 40 } } }).png().toBuffer();
    const t = await measureImage(png);
    expect(t).toMatchObject({ width: 1536, height: 1024, format: "png", mimeType: "image/png", fileSizeBytes: png.length, decoded: true, orientation: "LANDSCAPE" });
    expect(t.aspectRatio).toEqual({ exact: "3:2", decimal: 1.5, nearestStandard: "3:2" });
    expect(t.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(describeRatio(1800, 600)).toMatchObject({ exact: "3:1", nearestStandard: "3:1" });
    expect(describeRatio(1000, 1000).orientation).toBe("SQUARE");
    expect(describeRatio(1000, 1013).nearestStandard).toBe("1:1");
    expect(describeRatio(1000, 1300).nearestStandard).toBeNull();
  });
  it("rejects missing, corrupt or non-image data", async () => {
    await expect(measureImage(Buffer.alloc(0))).rejects.toBeInstanceOf(DnaImageError);
    await expect(measureImage(Buffer.from("not an image at all"))).rejects.toBeInstanceOf(DnaImageError);
    const png = await sharp({ create: { width: 600, height: 400, channels: 3, background: "#ffffff" } }).png().toBuffer();
    await expect(measureImage(png.subarray(0, Math.floor(png.length / 2)))).rejects.toBeInstanceOf(DnaImageError);
  });
});

describe("dominant colour palette from actual pixels", () => {
  it("returns the real colours with approximate proportions", async () => {
    const img = await bands(300, [
      { width: 500, rgb: [200, 20, 30] },
      { width: 300, rgb: [240, 200, 60] },
      { width: 200, rgb: [20, 110, 120] },
    ]);
    const p = await extractPalette(img);
    expect(p).toHaveLength(3);
    expect(close(p[0]!.hex, "#C8141E")).toBe(true);
    expect(close(p[1]!.hex, "#F0C83C")).toBe(true);
    expect(close(p[2]!.hex, "#146E78")).toBe(true);
    expect(p[0]!.proportion).toBeCloseTo(0.5, 1);
    expect(p[1]!.proportion).toBeCloseTo(0.3, 1);
    expect(p.reduce((s, c) => s + c.proportion, 0)).toBeCloseTo(1, 2);
  });
  it("is deterministic, ignores transparent pixels, returns at most 6 colours and never invents colours", async () => {
    const img = await bands(200, [
      { width: 400, rgb: [0, 0, 255] },
      { width: 400, rgb: [255, 0, 0], alpha: 0 },
    ]);
    const p = await extractPalette(img);
    expect(p).toEqual(await extractPalette(img));
    expect(p).toHaveLength(1);
    expect(close(p[0]!.hex, "#0000FF")).toBe(true);
    const rainbow = await bands(100, Array.from({ length: 10 }, (_, i) => ({ width: 100, rgb: [(i * 97) % 256, (i * 53) % 256, (i * 151) % 256] as [number, number, number] })));
    expect((await extractPalette(rainbow)).length).toBeLessThanOrEqual(6);
  });
});

describe("DNA response validation", () => {
  const technical = { width: 1536, height: 1024, fileSizeBytes: 1, format: "png" as const, mimeType: "image/png", sha256: "a".repeat(64), decoded: true as const, hasAlpha: false, aspectRatio: { exact: "3:2", decimal: 1.5, nearestStandard: "3:2" }, orientation: "LANDSCAPE" as const };

  it("accepts a complete response and the strict provider schema requires every key", () => {
    expect(dnaAnalysisSchema.safeParse(mockDna(technical)).success).toBe(true);
    const json = DNA_JSON_SCHEMA as { required: string[]; additionalProperties: boolean };
    expect(json.additionalProperties).toBe(false);
    expect(json.required).toEqual(expect.arrayContaining(["suggestedTitle", "primaryProductLine", "suggestedTags", "uncertainFields", "limitations", "typography", "commercial"]));
  });
  it("rejects malformed responses (missing field, bad enum, too many tags, wrong type)", () => {
    const good = mockDna(technical);
    const { suggestedTitle: _omit, ...missing } = good;
    for (const bad of [missing, { ...good, primaryProductLine: "BEDROOM" }, { ...good, suggestedTags: Array.from({ length: 21 }, (_, i) => `t${i}`) }, { ...good, observations: "x" }]) {
      expect(() => validateDnaOutput(bad)).toThrow(InvalidAiOutputError);
    }
  });
  it("post-processing: alternatives exclude the primary line, collections match existing names, detected text is NFC but never corrected", () => {
    const d = { ...mockDna(technical), suggestedCollection: "tết đinh mùi 2027", detectedText: "Dê mang loc vè".normalize("NFD") };
    const r = postProcessDna(d, vocab, technical, ["Tết Đinh Mùi 2027"]);
    expect(r.dna.alternativeProductLines).toEqual(["GIFT"]);
    expect(r.collection).toEqual({ name: "Tết Đinh Mùi 2027", existing: true });
    expect(r.dna.detectedText).toBe("Dê mang loc vè".normalize("NFC"));
    expect(postProcessDna({ ...d, suggestedCollection: "Bộ mới" }, vocab, technical, []).collection).toEqual({ name: "Bộ mới", existing: false });
    expect(postProcessDna({ ...d, suggestedCollection: null }, vocab, technical, []).collection).toBeNull();
    expect(r.tags.map((t) => t.tag)).toContain("linh vật dê");
    expect(r.tags.map((t) => t.tag)).not.toContain("combo 2 thảm");
  });
});

describe("retrieval uses confirmed DNA only", () => {
  const base: CandidateReference = { id: "r1", title: "Mẫu", classification: "POSITIVE_REFERENCE", goldenCode: null, productLineCode: "GIFT", collection: null, style: null, tags: [], imageStatus: "UPLOADED", previewKey: null, evaluations: [] };
  const project = { productLineCode: "SEASONAL", theme: "Linh vật dê và hoa mai", preferredStyle: "pastel" };

  it("confirmed main subject, motifs and secondary styles raise relevance with an explanation", () => {
    const plain = scoreReference(base, project);
    const dna = scoreReference({ ...base, mainSubject: "linh vật dê", decorativeMotifs: ["hoa mai"], secondaryStyles: ["pastel"] }, project);
    expect(plain.related).toBe(false);
    expect(dna.related).toBe(true);
    expect(dna.score).toBeGreaterThan(plain.score);
    expect(dna.reasons.join(" ")).toContain("đã xác nhận");
    const result = retrieveKnowledge(project, [base, { ...base, id: "r2", mainSubject: "linh vật dê" }], []);
    expect(result.positive.map((r) => r.id)).toEqual(["r2"]);
  });
});
