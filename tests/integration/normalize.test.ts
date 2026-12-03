import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { referenceStorage } from "@/lib/storage/supabase";
import { updateAiSettings } from "@/modules/creative/ai-settings";
import { runDnaAnalysis } from "@/modules/dna/analyze";
import { createFounderEvaluation } from "@/modules/knowledge/evaluations";
import { createReference } from "@/modules/knowledge/references";
import { mockDetection, runRegionDetection } from "@/modules/normalize/detect";
import { confirmAndProcess, confirmRegion, listNormalizations, processNormalization, setDisplayedNormalization } from "@/modules/normalize/normalize";
import { createVisionProvider, type VisionEvaluationProvider } from "@/modules/quality/providers";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Commercial-style photo: floor, orange banner, red round rug with a green centre (JPEG, like a marketplace photo). */
let photoSeq = 0;
async function roundRugPhoto(): Promise<Buffer> {
  photoSeq += 1;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#8C6E50"/>
    <rect width="1200" height="120" fill="#FF6A00"/><ellipse cx="600" cy="540" rx="400" ry="250" fill="#B3121B"/>
    <ellipse cx="600" cy="540" rx="200" ry="125" fill="#0F5132"/><text x="40" y="80" font-size="48" fill="#fff">SALE ${photoSeq}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}
const ellipse = { method: "ELLIPSE_MASK" as const, rect: { x: 200 / 1200, y: 290 / 900, w: 800 / 1200, h: 500 / 900 }, fitCircle: false };

async function photoReference(classification: "GENERAL_REFERENCE" | "GOLDEN_REFERENCE" = "GENERAL_REFERENCE") {
  const img = await roundRugPhoto();
  const ref = await createReference(ctx.founder, { title: "Thảm tròn Noel (ảnh chụp)", productLineCode: "SEASONAL", classification }, { data: img, filename: "noel.jpg" });
  return { ref, img };
}

describe("Phase 05.1: confirmed region → normalized reference artwork", () => {
  it("renders from the untouched original: PNG with transparency, previews, product-only palette summing to 100 %, displayed", async () => {
    const { ref, img } = await photoReference("GOLDEN_REFERENCE");
    const ev = await createFounderEvaluation(ctx.founder, { referenceArtworkId: ref.id, aestheticScore: 90, commercialScore: 92, confidence: "HIGH", comment: "Nhận xét gốc" });
    const n = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: ellipse });
    expect(n).toMatchObject({ status: "PROCESSED", method: "ELLIPSE_MASK", sourceSha256: sha(img) });
    const out = await referenceStorage(ctx.founder).get(n.storageKey!);
    expect(sha(out)).toBe(n.sha256);
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ format: "png", hasAlpha: true, width: n.width, height: n.height });
    const corner = await sharp(out).ensureAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
    expect(corner[3]).toBe(0);
    const palette = n.palette as { hex: string; proportion: number }[];
    expect(palette.reduce((s, c) => s + c.proportion, 0)).toBeCloseTo(1, 6);
    expect(palette.map((c) => c.hex)).not.toContain("#FF6A00");
    expect(palette.map((c) => c.hex)).not.toContain("#8C6E50");
    // Original, reference fields, Golden status and founder evaluation untouched.
    expect(sha(await referenceStorage(ctx.founder).get(ref.storageKey!))).toBe(sha(img));
    const after = (await ctx.founder.from("ReferenceArtwork").select("*").eq("id", ref.id).single()).data!;
    expect(after).toMatchObject({ normalizationId: n.id, storageKey: ref.storageKey, sha256: ref.sha256, classification: "GOLDEN_REFERENCE", goldenCode: ref.goldenCode, title: ref.title });
    const evAfter = (await ctx.founder.from("ExpertEvaluation").select("*").eq("id", ev.id).single()).data!;
    expect(evAfter).toMatchObject({ aestheticScore: 90, commercialScore: 92, comment: "Nhận xét gốc" });
    // Master Artwork library is untouched (a normalized reference is never an approved Master Artwork).
    expect((await rawQuery<{ n: string }>(`SELECT COUNT(*)::text AS n FROM "MasterArtwork"`))[0]!.n).toBe("0");
  });

  it("regions are immutable history; re-processing creates a new row; the display can switch back to the original", async () => {
    const { ref } = await photoReference();
    const first = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: ellipse });
    const r1 = await ctx.founder.from("ReferenceNormalization").update({ region: { method: "FLAT_COPY" } }).eq("id", first.id);
    expect(r1.error?.message).toMatch(/bất biến|không được sửa/);
    const del = await ctx.founder.from("ReferenceNormalization").delete().eq("id", first.id).select();
    expect(del.error !== null || (del.data ?? []).length === 0).toBe(true);
    await expect(processNormalization(ctx.founder, first.id)).rejects.toThrow(/đã được xử lý/);
    const second = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: { method: "RECT_CROP", rect: { x: 0.1, y: 0.3, w: 0.8, h: 0.6 } } });
    expect((await listNormalizations(ctx.founder, ref.id)).map((n) => n.id)).toEqual([second.id, first.id]);
    await setDisplayedNormalization(ctx.founder, ref.id, null);
    expect((await ctx.founder.from("ReferenceArtwork").select("normalizationId").eq("id", ref.id).single()).data!.normalizationId).toBeNull();
    await setDisplayedNormalization(ctx.founder, ref.id, first.id);
    const other = await photoReference();
    await expect(setDisplayedNormalization(ctx.founder, other.ref.id, first.id)).rejects.toThrow(/không hợp lệ/);
  });

  it("save region now, process later (batch); invalid regions and references without an image are refused", async () => {
    const { ref } = await photoReference();
    const row = await confirmRegion(ctx.founder, { referenceId: ref.id, region: { method: "POLYGON_MASK", points: [{ x: 0.2, y: 0.35 }, { x: 0.8, y: 0.35 }, { x: 0.8, y: 0.85 }, { x: 0.2, y: 0.85 }] } });
    expect(row.status).toBe("REGION_CONFIRMED");
    expect((await ctx.founder.from("ReferenceArtwork").select("normalizationId").eq("id", ref.id).single()).data!.normalizationId).toBeNull();
    const done = await processNormalization(ctx.founder, row.id);
    expect(done.status).toBe("PROCESSED");
    await expect(confirmRegion(ctx.founder, { referenceId: ref.id, region: { method: "RECT_CROP", rect: { x: 0.9, y: 0, w: 0.5, h: 0.5 } } })).rejects.toThrow(/ngoài ảnh/);
    await expect(confirmRegion(ctx.founder, { referenceId: ref.id, region: { method: "PERSPECTIVE_QUAD", corners: [{ x: 0.1, y: 0.1 }], outputAspect: 1 } })).rejects.toThrow(/chưa hợp lệ/);
    const empty = await createReference(ctx.founder, { title: "Chờ ảnh", productLineCode: "KIDS", classification: "GENERAL_REFERENCE" });
    await expect(confirmRegion(ctx.founder, { referenceId: empty.id, region: ellipse })).rejects.toThrow(/chưa có ảnh gốc/);
    // A region with no product pixels is refused instead of producing an empty image.
    const tiny = await confirmRegion(ctx.founder, { referenceId: ref.id, region: { method: "RECT_CROP", rect: { x: 0, y: 0, w: 0.001, h: 0.001 } } });
    await expect(processNormalization(ctx.founder, tiny.id)).rejects.toThrow(/quá nhỏ/);
  });

  it("smart colour: DNA palette is measured inside the product only once a normalization is displayed", async () => {
    const { ref } = await photoReference();
    const before = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "MOCK", requestKey: `dna-${randomUUID()}`, confirmPaid: false });
    expect((before.analysis.technical as { paletteSource: string }).paletteSource).toBe("ORIGINAL");
    expect((before.analysis.palette as { hex: string }[]).some((c) => c.hex === "#8C6E50" || c.hex === "#8D6E50" || c.hex.startsWith("#8C6") || c.hex.startsWith("#8D6"))).toBe(true);
    await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: ellipse });
    const after = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "MOCK", requestKey: `dna-${randomUUID()}`, confirmPaid: false });
    expect(after.cached).toBe(false);
    expect((after.analysis.technical as { paletteSource: string }).paletteSource).toBe("NORMALIZED_PRODUCT");
    const hexes = (after.analysis.palette as { hex: string; proportion: number }[]).map((c) => c.hex);
    expect(hexes.some((h) => h.startsWith("#8C6") || h.startsWith("#8D6") || h.startsWith("#FF6") || h.startsWith("#FE6"))).toBe(false);
  });
});

describe("Phase 05.1: AI region suggestion (optional, budget-controlled, never applied automatically)", () => {
  it("MOCK suggestion is stored, cached and does not create any region", async () => {
    const { ref } = await photoReference();
    const r = await runRegionDetection(ctx.founder, { referenceId: ref.id, providerId: "MOCK", requestKey: `region-${randomUUID()}`, confirmPaid: false });
    expect(r).toMatchObject({ cached: false, detection: { status: "COMPLETED", provider: "MOCK" } });
    expect(r.detection.result).toEqual(mockDetection());
    const again = await runRegionDetection(ctx.founder, { referenceId: ref.id, providerId: "MOCK", requestKey: `region-${randomUUID()}`, confirmPaid: false });
    expect(again).toMatchObject({ cached: true, detection: { id: r.detection.id } });
    expect(await listNormalizations(ctx.founder, ref.id)).toHaveLength(0);
  });

  it("paid provider: needs confirmation; invalid coordinates rejected and stored INCOMPLETE; usage recorded", async () => {
    const { ref } = await photoReference();
    await updateAiSettings(ctx.founder, { openai: { model: "fake", inputVndPer1M: 50_000, outputVndPer1M: 200_000, reasoningEffort: "low" }, gemini: { model: "", inputVndPer1M: null, outputVndPer1M: null }, maxOutputTokens: 8000, timeoutSeconds: 60 });
    let calls = 0;
    const fake = (text: string): VisionEvaluationProvider => ({ id: "OPENAI", model: "fake", isPaid: true, notConfiguredReason: null, evaluate: async () => { calls++; return { text, model: "fake", inputTokens: 3000, outputTokens: 400 }; } });
    const deps = (text: string) => ({ visionFactory: (id: "OPENAI" | "GEMINI" | "MOCK", s: never) => (id === "OPENAI" ? fake(text) : createVisionProvider(id, s)) });
    await expect(runRegionDetection(ctx.founder, { referenceId: ref.id, providerId: "OPENAI", requestKey: `region-${randomUUID()}`, confirmPaid: false }, deps(JSON.stringify(mockDetection())) as never)).rejects.toThrow(/xác nhận chi phí/);
    expect(calls).toBe(0);
    const bad = { ...mockDetection(), products: [{ ...mockDetection().products[0]!, bbox: { x: 1.4, y: 0, w: 0.5, h: 0.5 } }] };
    await expect(runRegionDetection(ctx.founder, { referenceId: ref.id, providerId: "OPENAI", requestKey: `region-${randomUUID()}`, confirmPaid: true }, deps(JSON.stringify(bad)) as never)).rejects.toThrow(/products\[0\]\.bbox\.x/);
    const ok = await runRegionDetection(ctx.founder, { referenceId: ref.id, providerId: "OPENAI", requestKey: `region-${randomUUID()}`, confirmPaid: true, force: true }, deps(JSON.stringify(mockDetection())) as never);
    expect(ok.detection.status).toBe("COMPLETED");
    const usage = await rawQuery<{ status: string; operation: string }>(`SELECT status, operation FROM "AiUsageLog" ORDER BY "createdAt"`);
    expect(usage.map((u) => u.status)).toEqual(["SUCCEEDED", "SUCCEEDED"]);
    expect(usage[0]!.operation).toMatch(/^REGION_DETECT:/);
    const rows = await rawQuery<{ status: string }>(`SELECT status FROM "ReferenceRegionDetection" ORDER BY "createdAt"`);
    expect(rows.map((r) => r.status)).toEqual(["INCOMPLETE", "COMPLETED"]);
  });
});

describe("Phase 05.1: authorization and RLS", () => {
  it("VIEWER and non-members cannot create regions or read them; anon sees nothing; no DELETE grants", async () => {
    const { ref } = await photoReference();
    const n = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: ellipse });
    await expect(confirmRegion(ctx.viewer, { referenceId: ref.id, region: ellipse })).rejects.toThrow();
    expect((await ctx.viewer.from("ReferenceNormalization").select("id")).data).toHaveLength(1);
    expect((await ctx.outsider.from("ReferenceNormalization").select("id")).data ?? []).toHaveLength(0);
    expect((await anonClient().from("ReferenceRegionDetection").select("id")).data ?? []).toHaveLength(0);
    const outsiderRead = await ctx.outsider.storage.from("homies-references").download(n.storageKey!);
    expect(outsiderRead.error).not.toBeNull();
    const rm = await ctx.founder.storage.from("homies-references").remove([n.storageKey!]);
    expect((await referenceStorage(ctx.founder).get(n.storageKey!)).length).toBeGreaterThan(0);
    void rm;
    const grants = await rawQuery<{ t: string; del: boolean; rls: boolean }>(
      `SELECT c.relname AS t, has_table_privilege('authenticated', c.oid, 'DELETE') AS del, c.relrowsecurity AS rls FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
        WHERE s.nspname = 'public' AND c.relname IN ('ReferenceNormalization', 'ReferenceRegionDetection') ORDER BY 1`,
    );
    expect(grants).toEqual([{ t: "ReferenceNormalization", del: false, rls: true }, { t: "ReferenceRegionDetection", del: false, rls: true }]);
  });
});
