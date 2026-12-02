import { describe, expect, it } from "vitest";
import { InvalidAiOutputError } from "@/modules/creative/validate";
import { mockDna, postProcessDna, proposedValues } from "@/modules/dna/analyze";
import { DNA_MANUAL_JSON_SCHEMA, extractJsonText, parseManualJson, validateManualDna } from "@/modules/dna/manual-json";
import { DNA_JSON_SCHEMA } from "@/modules/dna/schemas";
import { mergeVocabulary, normalizeList } from "@/modules/dna/tags";

const technical = { width: 1200, height: 900, fileSizeBytes: 1, format: "jpeg" as const, mimeType: "image/jpeg", sha256: "b".repeat(64), decoded: true as const, hasAlpha: false, aspectRatio: { exact: "4:3", decimal: 1.3333, nearestStandard: "4:3" }, orientation: "LANDSCAPE" as const };
const valid = () => ({ ...mockDna(technical), suggestedTitle: "Thảm tròn Giáng Sinh", suggestedTags: ["Giáng Sinh", "kẻ tartan", "màu sắc nổi bật"], suggestedNotes: "Ảnh chụp sản phẩm thương mại." });
const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e as Error;
  }
  throw new Error("expected an error");
};

describe("manual JSON extraction", () => {
  it("accepts plain JSON, a ```json fence (with text around it) and a bare object inside prose", () => {
    const obj = JSON.stringify(valid());
    expect(extractJsonText(obj)).toBe(obj);
    expect(extractJsonText("Đây là kết quả:\n```json\n" + obj + "\n```\nChúc bạn thành công!")).toBe(obj);
    expect(extractJsonText("```\n" + obj + "\n```")).toBe(obj);
    expect(extractJsonText("Kết quả: " + obj + " — hết.")).toBe(obj);
    expect(extractJsonText("﻿" + obj)).toBe(obj);
  });
  it("invalid syntax → Vietnamese message with line and column; empty input → clear message", () => {
    const e = errorOf(() => parseManualJson('{\n  "a": 1,\n  "b": 2\n  "c": 3\n}'));
    expect(e).toBeInstanceOf(InvalidAiOutputError);
    expect(e.message).toMatch(/JSON sai cú pháp \(dòng 4, cột \d+\)/);
    expect(errorOf(() => parseManualJson("   ")).message).toMatch(/Chưa dán JSON/);
    expect(errorOf(() => parseManualJson("không có json")).message).toMatch(/Không tìm thấy đối tượng JSON/);
  });
});

describe("manual JSON validation (same schema as providers)", () => {
  it("valid JSON in a fence is accepted unchanged (no truncation, no repair)", () => {
    const d = validateManualDna("```json\n" + JSON.stringify(valid()) + "\n```");
    expect(d.suggestedTitle).toBe("Thảm tròn Giáng Sinh");
  });
  it.each([
    [(() => { const { suggestedTitle: _t, ...rest } = valid(); return rest; })(), /suggestedTitle: thiếu trường bắt buộc/],
    [{ ...valid(), primaryProductLine: "CHRISTMAS" }, /primaryProductLine: giá trị không hợp lệ \(chỉ nhận: .*"SEASONAL"/],
    [{ ...valid(), classificationReason: "x".repeat(801) }, /classificationReason: quá dài \(tối đa 800 ký tự\)/],
    [{ ...valid(), suggestedTags: Array.from({ length: 21 }, (_, i) => `t${i}`) }, /suggestedTags: quá nhiều phần tử \(tối đa 20\)/],
    [{ ...valid(), observations: [{ observation: 5, location: "x" }] }, /observations\[0\]\.observation: sai kiểu dữ liệu/],
    [{ ...valid(), typography: { ...valid().typography, confidence: "VERY_HIGH" } }, /typography\.confidence: giá trị không hợp lệ/],
  ])("rejects with the exact field path (%#)", (bad, pattern) => {
    const e = errorOf(() => validateManualDna(JSON.stringify(bad)));
    expect(e.message).toMatch(pattern);
    expect(e.message).toMatch(/được giữ nguyên để sửa/);
  });
  it("the exported manual schema carries the real limits (the provider schema strips string lengths)", () => {
    const s = JSON.stringify(DNA_MANUAL_JSON_SCHEMA);
    expect(s).toContain('"maxLength":800');
    expect(s).toContain('"maxItems":20');
    expect(s).toContain('"SEASONAL"');
    expect(JSON.stringify(DNA_JSON_SCHEMA)).not.toContain('"maxLength":800');
  });
});

describe("mapping and tags", () => {
  it("maps title, product line, style, collection, tags and notes; unknown tags stay pending (not rejected)", () => {
    const vocab = mergeVocabulary({});
    const p = postProcessDna({ ...valid(), suggestedCollection: "Noel 2026", primaryStyle: "tartan cổ điển" }, vocab, technical, []);
    const view = proposedValues({ status: "COMPLETED", result: { dna: p.dna, tags: p.tags, droppedTags: p.droppedTags, collection: p.collection } as never, palette: [{ hex: "#B3121B", proportion: 1 }] as never });
    expect(view).toMatchObject({ title: "Thảm tròn Giáng Sinh", productLineCode: "SEASONAL", style: "tartan cổ điển", collection: "Noel 2026", notes: "Ảnh chụp sản phẩm thương mại." });
    expect(view.tags).toEqual(["màu sắc nổi bật", "4:3"].filter((t) => p.tags.find((x) => x.tag === t)?.known));
    const unknown = p.tags.filter((t) => !t.known).map((t) => t.tag);
    expect(unknown).toEqual(expect.arrayContaining(["giáng sinh", "kẻ tartan"]));
  });
  it("free-text lists are normalized and de-duplicated but never truncated", () => {
    const long = "phong cách rất dài ".repeat(4).trim();
    expect(normalizeList(["  Tartan  Cổ điển", "tartan cổ điển", long.toUpperCase()])).toEqual(["tartan cổ điển", long]);
  });
});
