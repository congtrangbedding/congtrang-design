/**
 * V1.2 image normalization: profile, local detection, QC, variants, existing reference repair. Synthetic, clearly
 * identified fixtures only. No AI provider is used anywhere (verified: no usage rows).
 */
import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { referenceStorage } from "@/lib/storage/supabase";
import { listAnalyses, runDnaAnalysis } from "@/modules/dna/analyze";
import { createFounderEvaluation } from "@/modules/knowledge/evaluations";
import { createReference, displayThumbUrls } from "@/modules/knowledge/references";
import { confirmAndProcess, confirmRegion, detectReferenceShape, listNormalizations, setDisplayedNormalization, setImageProfile, uploadManualVariant } from "@/modules/normalize/normalize";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
let seq = 0;
async function photo(body: string, w = 1200, h = 900): Promise<Buffer> {
  seq += 1;
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#8C6E50"/><rect width="${w}" height="${Math.round(h * 0.09)}" fill="#FF6A00"/>${body}<text x="20" y="${h - 20}" font-size="20" fill="#8D6F51">${seq}</text></svg>`)).jpeg({ quality: 92 }).toBuffer();
}
const RECT_RUG = `<polygon points="260,260 960,230 1040,780 190,820" fill="#1F5FA8"/><circle cx="600" cy="520" r="120" fill="#F2C14E"/>`;
const ROUND_RUG = `<circle cx="600" cy="520" r="300" fill="#B3121B"/><circle cx="600" cy="520" r="150" fill="#0F5132"/>`;

async function reference(body: string, title = "Tham chiếu V1.2", w?: number, h?: number) {
  const img = await photo(body, w, h);
  const ref = await createReference(ctx.founder, { title, productLineCode: "SEASONAL", classification: "GOLDEN_REFERENCE", tags: ["noel"], collection: "Bộ test" }, { data: img, filename: "p.jpg" });
  return { ref, img };
}

describe("V1.2 existing reference repair (no AI, no paid call)", () => {
  it("Scenario B: rectangular commercial photo → local detection → perspective correction; original, ids and knowledge preserved", async () => {
    const { ref, img } = await reference(RECT_RUG, "Xuân Phú Quý 2027 (fixture)");
    const ev = await createFounderEvaluation(ctx.founder, { referenceArtworkId: ref.id, aestheticScore: 93, commercialScore: 95, confidence: "HIGH", comment: "Giữ nguyên" });
    const before = (await ctx.founder.from("ReferenceArtwork").select("*").eq("id", ref.id).single()).data!;

    const d = await detectReferenceShape(ctx.founder, ref.id);
    expect(d).toMatchObject({ imageType: "COMMERCIAL_PHOTO", shape: "RECTANGLE" });
    await setImageProfile(ctx.founder, { referenceId: ref.id, imageType: d.imageType, productShape: d.shape, source: "LOCAL", confidence: d.confidence });
    const n = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: d.region, profile: { productShape: "RECTANGLE", imageType: "COMMERCIAL_PHOTO", detectionSource: "LOCAL", detectionConfidence: d.confidence } });
    expect(n).toMatchObject({ status: "PROCESSED", variant: "PERSPECTIVE_CORRECTED", productShape: "RECTANGLE", detectionSource: "LOCAL", reviewStatus: "CONFIRMED" });
    expect((n.qcReport as { checks: { key: string; status: string }[] }).checks.find((c) => c.key === "stretch")!.status).toBe("PASS");

    const after = (await ctx.founder.from("ReferenceArtwork").select("*").eq("id", ref.id).single()).data!;
    for (const k of ["id", "title", "collection", "tags", "goldenCode", "classification", "storageKey", "sha256", "thumbKey", "previewKey"] as const) expect(after[k]).toEqual(before[k]);
    // V2.0 one confirmation: saving records the user-confirmed type / shape (the local detection stays on the row).
    expect(after).toMatchObject({ imageType: "COMMERCIAL_PHOTO", productShape: "RECTANGLE", profileSource: "USER", normalizationId: n.id });
    const stored = await referenceStorage(ctx.founder).get(ref.storageKey!);
    expect(sha(stored)).toBe(sha(img));
    expect((await ctx.founder.from("ExpertEvaluation").select("aestheticScore, comment").eq("id", ev.id).single()).data).toEqual({ aestheticScore: 93, comment: "Giữ nguyên" });
    // 12. The library thumbnail is the normalized variant.
    const t = await displayThumbUrls(ctx.founder, [after]);
    expect(t.normalized.has(ref.id)).toBe(true);
    expect(t.meta.get(ref.id)).toMatchObject({ variant: "PERSPECTIVE_CORRECTED", reviewStatus: "CONFIRMED" });
    // 19. No AI request of any kind.
    expect(await rawQuery(`SELECT 1 FROM "AiUsageLog"`)).toHaveLength(0);
  });

  it("Scenario C: round commercial photo → ROUND, ellipse mask, transparent outside, never forced to a rectangle", async () => {
    const { ref } = await reference(ROUND_RUG, "Merry Christmas — Caro đỏ (fixture)");
    const d = await detectReferenceShape(ctx.founder, ref.id);
    expect(d.shape).toBe("ROUND");
    const n = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: d.region, profile: { productShape: "ROUND", imageType: "COMMERCIAL_PHOTO", detectionSource: "LOCAL" } });
    expect(n).toMatchObject({ variant: "MASK_EXTRACTED", productShape: "ROUND", reviewStatus: "CONFIRMED" });
    const png = await referenceStorage(ctx.founder).get(n.storageKey!);
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBe(0); // corner outside the circle is transparent
    const centre = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4;
    expect(data[centre + 3]).toBe(255);
    // 15–16. Product-only palette (no floor brown, no banner orange) summing to 100 %.
    const pal = n.palette as { hex: string; proportion: number }[];
    expect(pal.reduce((s, c) => s + c.proportion, 0)).toBeCloseTo(1, 6);
    expect(pal.some((c) => ["#8c6e50", "#ff6a00"].includes(c.hex.toLowerCase()))).toBe(false);
  });

  it("QC flags a round product forced into a rectangle and a stretched ratio (NEEDS_REVIEW), occlusion is marked incomplete", async () => {
    const { ref } = await reference(ROUND_RUG);
    const forced = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: { method: "RECT_CROP", rect: { x: 0.25, y: 0.24, w: 0.5, h: 0.67 } }, profile: { productShape: "ROUND", acceptLimitations: true } });
    expect(forced.reviewStatus).toBe("NEEDS_REVIEW");
    expect((forced.qcReport as { checks: { key: string; status: string }[] }).checks.find((c) => c.key === "shape")!.status).toBe("WARN");
    const { ref: r2 } = await reference(RECT_RUG);
    const quad = { method: "PERSPECTIVE_QUAD" as const, corners: [{ x: 260 / 1200, y: 260 / 900 }, { x: 960 / 1200, y: 230 / 900 }, { x: 1040 / 1200, y: 780 / 900 }, { x: 190 / 1200, y: 820 / 900 }], outputAspect: 3 };
    const stretched = await confirmAndProcess(ctx.founder, { referenceId: r2.id, region: quad, profile: { productShape: "RECTANGLE", incomplete: true, acceptLimitations: true } });
    expect(stretched).toMatchObject({ reviewStatus: "NEEDS_REVIEW", incomplete: true });
    const keys = (stretched.qcReport as { checks: { key: string; status: string }[] }).checks.filter((c) => c.status === "WARN").map((c) => c.key);
    expect(keys).toEqual(expect.arrayContaining(["stretch", "occlusion"]));
  });

  it("14. invalid geometry is rejected on the server (concave quad), nothing stored", async () => {
    const { ref } = await reference(RECT_RUG);
    const concave = { method: "PERSPECTIVE_QUAD", outputAspect: 1.5, corners: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.5, y: 0.3 }, { x: 0.1, y: 0.9 }] };
    await expect(confirmRegion(ctx.founder, { referenceId: ref.id, region: concave })).rejects.toThrow(/không lồi/);
    expect(await listNormalizations(ctx.founder, ref.id)).toHaveLength(0);
  });

  it("MANUAL_UPLOAD variant for an occluded product: new version, original untouched; preferred image change marks DNA / score potentially stale", async () => {
    const { ref, img } = await reference(RECT_RUG);
    const lean = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "MOCK", requestKey: `t-${seq}-lean`, confirmPaid: false, analysisMode: "LEAN" });
    expect((await listAnalyses(ctx.founder, ref.id))[0]!.imageStale).toBe(false);
    const flat = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#1F5FA8" } }).png().toBuffer();
    const m = await uploadManualVariant(ctx.founder, { referenceId: ref.id, data: flat, productShape: "RECTANGLE" });
    expect(m).toMatchObject({ method: "MANUAL_UPLOAD", variant: "MANUAL_UPLOAD", status: "PROCESSED", imageType: "FLAT_ARTWORK" });
    expect(sha(await referenceStorage(ctx.founder).get(ref.storageKey!))).toBe(sha(img));
    const rows = await listAnalyses(ctx.founder, ref.id);
    expect(rows.find((a) => a.id === lean.analysis.id)!.imageStale).toBe(true);
    // Choosing the original again: still one immutable history; nothing deleted.
    await setDisplayedNormalization(ctx.founder, ref.id, null);
    expect(await listNormalizations(ctx.founder, ref.id)).toHaveLength(1);
  });

  it("10. manual shape override is stored as the user's choice", async () => {
    const { ref } = await reference(ROUND_RUG);
    await setImageProfile(ctx.founder, { referenceId: ref.id, imageType: "COMMERCIAL_PHOTO", productShape: "OVAL", source: "USER" });
    const r = (await ctx.founder.from("ReferenceArtwork").select("productShape, profileSource, profileConfirmedAt").eq("id", ref.id).single()).data!;
    expect(r).toMatchObject({ productShape: "OVAL", profileSource: "USER" });
    expect(r.profileConfirmedAt).not.toBeNull();
    await expect(setImageProfile(ctx.viewer, { referenceId: ref.id, imageType: "FLAT_ARTWORK", productShape: "SQUARE", source: "USER" })).rejects.toThrow();
  });

  it("EXIF-rotated phone photo: stored size follows the displayed orientation", async () => {
    const jpg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#5A7D9A" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const ref = await createReference(ctx.founder, { title: "Ảnh xoay EXIF", productLineCode: "GIFT", classification: "GENERAL_REFERENCE" }, { data: jpg, filename: "exif.jpg" });
    expect([ref.width, ref.height]).toEqual([800, 1200]);
  });
});
