import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { planSize, ratioDeviation } from "@/modules/artwork/aspect";
import { actualCostVnd, maxCostPerImageVnd } from "@/modules/artwork/cost";
import { cropOrPad, technicalReport, validateCandidateImage } from "@/modules/artwork/image";
import { DEFAULT_IMAGE_SETTINGS } from "@/modules/artwork/image-settings";
import { finalImagePrompt, refinementPrompt } from "@/modules/artwork/prompt";
import { geminiCapabilities, openaiCapabilities } from "@/modules/artwork/providers/capabilities";
import { GeminiImageProvider, type GeminiModelsApi } from "@/modules/artwork/providers/gemini";
import { MockImageProvider } from "@/modules/artwork/providers/mock";
import { OpenAIImageProvider, type OpenAIImagesApi } from "@/modules/artwork/providers/openai";
import { imageProviderStatuses } from "@/modules/artwork/providers/registry";
import { ImageProviderError, classifyImageError } from "@/modules/artwork/providers/types";
import { FONTS, VIETNAMESE_ALPHABET, missingGlyphs, renderSignature, renderTextLayer, sameExactText, type FontId } from "@/modules/artwork/typography";

const png = (w = 1536, h = 1024) => sharp({ create: { width: w, height: h, channels: 3, background: "#B3121B" } }).png().toBuffer();
const size = { requestedRatio: "3:2", providerValue: "1536x1024", width: 1536, height: 1024, exact: true, note: "" };
const req = { prompt: "p", size, quality: "high", outputFormat: "png" as const, references: [], timeoutMs: 1000, slot: 1 };

describe("model capabilities (official docs 2026-12-01)", () => {
  it("knows current, deprecated and shut-down OpenAI models", () => {
    expect(openaiCapabilities("gpt-image-2.6-sunburst")).toMatchObject({ status: "CURRENT", qualities: ["low", "medium", "high", "xhigh", "max"], maxReferenceImages: 16 });
    expect(openaiCapabilities("gpt-image-2.5-flare").status).toBe("CURRENT");
    expect(openaiCapabilities("gpt-image-2").status).toBe("DEPRECATED");
    for (const m of ["gpt-image-1", "gpt-image-1.5", "gpt-image-1-mini", "chatgpt-image-latest", "dall-e-3"]) expect(openaiCapabilities(m).status).toBe("SHUT_DOWN");
    expect(openaiCapabilities("gpt-image-9")).toMatchObject({ status: "UNKNOWN", sizing: { kind: "fixed" } });
  });
  it("knows Gemini image models and refuses text-only models", () => {
    expect(geminiCapabilities("gemini-3-pro-image")).toMatchObject({ status: "CURRENT", maxReferenceImages: 14, qualities: ["1K", "2K", "4K"] });
    expect(geminiCapabilities("gemini-3.1-flash-lite-image").qualities).toEqual(["1K"]);
    expect(geminiCapabilities("gemini-2.5-flash-image").status).toBe("DEPRECATED");
    expect(geminiCapabilities("gemini-3.1-pro").status).toBe("NOT_IMAGE_MODEL");
  });
});

describe("aspect ratio planning (never stretch)", () => {
  it("custom-size models get the exact 3:2 at multiples of 16", () => {
    expect(planSize(openaiCapabilities("gpt-image-2.6-flare"), "3:2", 1536)).toMatchObject({ providerValue: "1536x1024", exact: true });
    const big = planSize(openaiCapabilities("gpt-image-2.6-flare"), "3:2", 3072);
    expect(big).toMatchObject({ providerValue: "3072x2048", exact: true });
    const p = planSize(openaiCapabilities("gpt-image-2.6-flare"), "5:4", 2000);
    expect(p.width! % 16 + p.height! % 16).toBe(0);
  });
  it("fixed-size models fall back to the nearest size and require crop/pad", () => {
    const p = planSize(openaiCapabilities("gpt-image-unknown"), "4:3");
    expect(p).toMatchObject({ providerValue: "1536x1024", exact: false });
    expect(p.note).toMatch(/không kéo giãn/);
    expect(planSize(openaiCapabilities("gpt-image-unknown"), "3:2")).toMatchObject({ exact: true });
  });
  it("Gemini uses its supported ratio list", () => {
    expect(planSize(geminiCapabilities("gemini-3.1-flash-image"), "3:2")).toMatchObject({ providerValue: "3:2", exact: true });
    expect(planSize(geminiCapabilities("gemini-3.1-flash-image"), "5:3")).toMatchObject({ providerValue: "16:9", exact: false });
  });
  it("measures ratio deviation", () => {
    expect(ratioDeviation(1536, 1024, "3:2")).toBe(0);
    expect(ratioDeviation(1024, 1024, "3:2")).toBeCloseTo(1 / 3, 3);
  });
});

describe("OpenAI image provider (official SDK shape, fake client)", () => {
  const b64 = async () => (await png()).toString("base64");
  it("is not configured without key or model, and refuses shut-down models", () => {
    expect(new OpenAIImageProvider(undefined, "gpt-image-2.6-sunburst").notConfiguredReason).toMatch(/OPENAI_API_KEY/);
    expect(new OpenAIImageProvider("k", null).notConfiguredReason).toMatch(/model/);
    expect(new OpenAIImageProvider("k", "gpt-image-1").notConfiguredReason).toMatch(/ngừng hoạt động/);
  });
  it("sends only supported params; uses images.edit when references are attached; no SDK retries", async () => {
    const seen: { kind: string; body: Record<string, unknown>; opts: unknown }[] = [];
    const data = await b64();
    const api: OpenAIImagesApi = {
      generate: async (body, opts) => (seen.push({ kind: "generate", body, opts }), { data: [{ b64_json: data }], output_format: "png", usage: { input_tokens: 50, output_tokens: 4000, input_tokens_details: { text_tokens: 50, image_tokens: 0 }, output_tokens_details: { image_tokens: 4000, text_tokens: 0 } }, _request_id: "req_123" }),
      edit: async (body, opts) => (seen.push({ kind: "edit", body, opts }), { data: [{ b64_json: data }] }),
    };
    const p = new OpenAIImageProvider("k", "gpt-image-2.6-sunburst", api);
    const r = await p.generate(req);
    expect(seen[0]).toMatchObject({ kind: "generate", body: { model: "gpt-image-2.6-sunburst", n: 1, size: "1536x1024", quality: "high", output_format: "png" }, opts: { maxRetries: 0, timeout: 1000 } });
    expect(Object.keys(seen[0]!.body).sort()).toEqual(["model", "n", "output_format", "prompt", "quality", "size"]);
    expect(r).toMatchObject({ requestId: "req_123", usage: { inputTextTokens: 50, outputImageTokens: 4000 } });
    expect(r.sentParams).not.toHaveProperty("prompt");
    await p.generate({ ...req, references: [{ id: "r", label: "r", mimeType: "image/png", data: await png() }] });
    expect(seen[1]!.kind).toBe("edit");
    expect((seen[1]!.body.image as unknown[]).length).toBe(1);
    await expect(p.generate({ ...req, quality: "ultra" })).rejects.toMatchObject({ code: "UNSUPPORTED" });
  });
  it("maps errors conservatively", async () => {
    const throwing = (e: unknown): OpenAIImagesApi => ({ generate: async () => { throw e; }, edit: async () => { throw e; } });
    const run = (e: unknown) => new OpenAIImageProvider("k", "gpt-image-2.6-sunburst", throwing(e)).generate(req).catch((x) => x as ImageProviderError);
    expect(await run(Object.assign(new Error("Request timed out."), { name: "APIConnectionTimeoutError" }))).toMatchObject({ code: "UNKNOWN_OUTCOME", outcomeUnknown: true, possiblyCharged: true });
    expect(await run(Object.assign(new Error("bad"), { status: 400 }))).toMatchObject({ code: "BAD_REQUEST", possiblyCharged: false });
    expect(await run(Object.assign(new Error("moderation_blocked"), { status: 400 }))).toMatchObject({ code: "SAFETY" });
    expect(await run(Object.assign(new Error("x"), { status: 429 }))).toMatchObject({ code: "RATE_LIMIT" });
    expect(await run(Object.assign(new Error("x"), { status: 503 }))).toMatchObject({ code: "SERVER", possiblyCharged: true });
    expect(await run(Object.assign(new Error("fetch failed"), { cause: { code: "ENOTFOUND" } }))).toMatchObject({ code: "NOT_SENT", possiblyCharged: false });
    const empty = await new OpenAIImageProvider("k", "gpt-image-2.6-sunburst", { generate: async () => ({ data: [] }), edit: async () => ({ data: [] }) }).generate(req).catch((x) => x);
    expect(empty).toMatchObject({ code: "EMPTY", possiblyCharged: true });
  });
});

describe("Gemini image provider (official SDK shape, fake client)", () => {
  it("sends imageConfig with a supported ratio/size and inline references; reads usage", async () => {
    const calls: Record<string, unknown>[] = [];
    const data = (await png()).toString("base64");
    const api: GeminiModelsApi = {
      generateContent: async (p) => (calls.push(p), { responseId: "resp_1", modelVersion: "gemini-3.1-flash-image", candidates: [{ content: { parts: [{ text: "ok" }, { inlineData: { data, mimeType: "image/png" } }] } }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 1680 } }),
    };
    const p = new GeminiImageProvider("k", "gemini-3.1-flash-image", api);
    const r = await p.generate({ ...req, quality: "2K", size: { ...size, providerValue: "3:2" }, references: [{ id: "r", label: "r", mimeType: "image/png", data: await png() }] });
    const cfg = (calls[0]!.config as Record<string, unknown>);
    expect(cfg).toMatchObject({ responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "3:2", imageSize: "2K" }, httpOptions: { timeout: 1000 } });
    const parts = (calls[0]!.contents as { parts: unknown[] }[])[0]!.parts;
    expect(parts).toHaveLength(2);
    expect(r).toMatchObject({ requestId: "resp_1", usage: { inputTokens: 300, outputTokens: 1680 } });
    await expect(p.generate({ ...req, quality: "8K", size: { ...size, providerValue: "3:2" } })).rejects.toMatchObject({ code: "UNSUPPORTED" });
    await expect(p.generate({ ...req, quality: "1K", size: { ...size, providerValue: "5:3" } })).rejects.toMatchObject({ code: "UNSUPPORTED" });
  });
  it("reports safety blocks and empty results", async () => {
    const blocked = new GeminiImageProvider("k", "gemini-3.1-flash-image", { generateContent: async () => ({ promptFeedback: { blockReason: "SAFETY" } }) });
    await expect(blocked.generate({ ...req, quality: "1K", size: { ...size, providerValue: "3:2" } })).rejects.toMatchObject({ code: "SAFETY" });
    const empty = new GeminiImageProvider("k", "gemini-3.1-flash-image", { generateContent: async () => ({ candidates: [{ content: { parts: [{ text: "sorry" }] } }] }) });
    await expect(empty.generate({ ...req, quality: "1K", size: { ...size, providerValue: "3:2" } })).rejects.toMatchObject({ code: "EMPTY" });
  });
});

describe("provider status and costs", () => {
  it("never exposes keys and requires a price for paid providers", () => {
    const st = imageProviderStatuses({ ...DEFAULT_IMAGE_SETTINGS, openai: { ...DEFAULT_IMAGE_SETTINGS.openai, model: "gpt-image-2.6-sunburst" } }, { OPENAI_API_KEY: "sk-secret-value" } as unknown as NodeJS.ProcessEnv);
    expect(JSON.stringify(st)).not.toContain("sk-secret-value");
    expect(st.find((s) => s.id === "OPENAI")).toMatchObject({ keyConfigured: true, priced: false, ready: false });
    expect(st.find((s) => s.id === "MANUAL")).toMatchObject({ ready: true, isPaid: false });
    expect(st.find((s) => s.id === "GEMINI")).toMatchObject({ keyConfigured: false, ready: false });
  });
  it("computes actual cost only when usage and every needed price are known", () => {
    expect(maxCostPerImageVnd("OPENAI", DEFAULT_IMAGE_SETTINGS)).toBeNull();
    expect(maxCostPerImageVnd("MOCK", DEFAULT_IMAGE_SETTINGS)).toBe(0);
    const s = { ...DEFAULT_IMAGE_SETTINGS, openai: { ...DEFAULT_IMAGE_SETTINGS.openai, textInputVndPer1M: 100_000, imageInputVndPer1M: 200_000, imageOutputVndPer1M: 800_000 } };
    const u = { inputTokens: 1000, outputTokens: 4000, inputTextTokens: 1000, inputImageTokens: 500, outputImageTokens: 4000 };
    expect(actualCostVnd("OPENAI", u, s)).toBe(Math.ceil(100 + 100 + 3200));
    expect(actualCostVnd("OPENAI", u, DEFAULT_IMAGE_SETTINGS)).toBeNull();
    expect(actualCostVnd("OPENAI", null, s)).toBeNull();
  });
  it("classifies unknown errors as unknown outcome (never assumed free)", () => {
    expect(classifyImageError(new Error("something odd"))).toMatchObject({ code: "UNKNOWN_OUTCOME", possiblyCharged: true });
  });
});

describe("mock provider", () => {
  it("produces a labelled PNG at the requested size and can edit", async () => {
    const m = new MockImageProvider();
    const r = await m.generate(req);
    const meta = await sharp(r.data).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([1536, 1024, "png"]);
    const e = await m.edit({ ...req, base: { id: "b", label: "b", mimeType: "image/png", data: r.data } });
    expect((await sharp(e.data).metadata()).width).toBe(1536);
    await expect(new MockImageProvider("timeout").generate(req)).rejects.toThrow();
  });
});

describe("image validation and technical checks", () => {
  it("rejects decompression-bomb sized images and accepts a normal 3:2 artwork", async () => {
    const huge = await sharp({ create: { width: 9000, height: 6000, channels: 3, background: "#fff" } }).png({ compressionLevel: 9 }).toBuffer();
    await expect(validateCandidateImage(huge)).rejects.toThrow(/quá lớn/);
    const v = await validateCandidateImage(await png());
    const r = await technicalReport(await png(), v, { aspectRatio: "3:2", widthCm: 60, heightCm: 40 });
    expect(r.status).toBe("PASSED");
    // Phase 05.3: no production DPI validation (the factory owns print specifications).
    expect(r.items.some((i) => i.key === "resolution" || /DPI/.test(i.detail ?? ""))).toBe(false);
  });
  it("crop and pad reach the target ratio without stretching", async () => {
    const sq = await png(1000, 1000);
    const crop = await sharp(await cropOrPad(sq, { mode: "CROP", targetRatio: "3:2", gravity: "center", background: "#000000" })).metadata();
    expect([crop.width, crop.height]).toEqual([1000, 667]);
    const pad = await sharp(await cropOrPad(sq, { mode: "PAD", targetRatio: "3:2", gravity: "center", background: "#FFFFFF" })).metadata();
    expect([pad.width, pad.height]).toEqual([1500, 1000]);
  });
});

describe("Vietnamese typography", () => {
  it.each(Object.keys(FONTS) as FontId[])("%s covers every Vietnamese letter", (id) => {
    expect(missingGlyphs(id, VIETNAMESE_ALPHABET)).toEqual([]);
  });
  it("detects characters a font cannot draw", () => {
    expect(missingGlyphs("be-vietnam-pro-bold", "Dê 漢")).toEqual(["漢"]);
  });
  it("compares exact text ignoring only whitespace/line breaks, after NFC normalisation", () => {
    const nfd = "Dê mang lộc về".normalize("NFD");
    expect(sameExactText("Dê mang\nlộc về", nfd)).toBe(true);
    expect(sameExactText("De mang loc ve", "Dê mang lộc về")).toBe(false);
    expect(sameExactText("Dê mang lộc về!", "Dê mang lộc về")).toBe(false);
  });
  it("renders a text layer and the HOMIES signature on a copy (original unchanged)", async () => {
    const base = await png();
    const copy = Buffer.from(base);
    const out = await renderTextLayer(base, { text: "Dê mang lộc về", fontId: "be-vietnam-pro-extrabold", sizePct: 10, color: "#FFF4D6", align: "centre", xPct: 50, yPct: 50, lineSpacingPct: 0, maxWidthPct: 80, outlineColor: "#000000", outlinePx: 2 });
    expect(Buffer.compare(base, copy)).toBe(0);
    const a = await sharp(base).raw().toBuffer();
    const b = await sharp(out).raw().toBuffer();
    expect(Buffer.compare(a, b)).not.toBe(0);
    expect((await sharp(out).metadata()).width).toBe(1536);
    const signed = await renderSignature(base);
    const corner = await sharp(signed).extract({ left: 1300, top: 900, width: 236, height: 124 }).stats();
    const plain = await sharp(base).extract({ left: 1300, top: 900, width: 236, height: 124 }).stats();
    expect(corner.channels[1]!.max).toBeGreaterThan(plain.channels[1]!.max);
    await expect(renderTextLayer(base, { text: "x", fontId: "be-vietnam-pro-bold", sizePct: 90, color: "#FFF", align: "left", xPct: 0, yPct: 0, lineSpacingPct: 0, maxWidthPct: 50, outlineColor: null, outlinePx: 0 })).rejects.toThrow();
  });
});

describe("prompts", () => {
  it("text-layer mode forbids any drawn text; AI-text mode pins the exact wording", () => {
    const t = finalImagePrompt("BASE", { typographyMode: "TEXT_LAYER", exactText: "Lộc về", references: [] });
    expect(t).toMatch(/Do NOT draw any letters/);
    const a = finalImagePrompt("BASE", { typographyMode: "AI_TEXT", exactText: "Lộc về".normalize("NFD"), references: [{ kind: "collection", label: "Artwork A01" }] });
    expect(a).toContain("«Lộc về»");
    expect(a).toMatch(/Do not make a collage/);
    expect(a).toMatch(/exactly one single artwork/);
    expect(refinementPrompt("Màu sắc nổi bật hơn.", { typographyMode: "AI_TEXT", exactText: "Lộc về", references: [] })).toMatch(/Apply ONLY these changes/);
  });
});
