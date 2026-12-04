/**
 * Phase 05.3 — Smart Artwork Extractor V2.0 (server flow on the LOCAL stack). Synthetic, clearly identified fixtures;
 * no AI provider anywhere (verified: no usage rows).
 */
import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { referenceStorage } from "@/lib/storage/supabase";
import { createFounderEvaluation } from "@/modules/knowledge/evaluations";
import { createReference, displayThumbUrls } from "@/modules/knowledge/references";
import { conicOf, ellipseOfConic, fromPx, mapConic, mulAll, rotate, scale, translate } from "@/modules/normalize/ellipse";
import { confirmAndProcess, detectReferenceShape, listNormalizations } from "@/modules/normalize/normalize";
import type { QcReport } from "@/modules/normalize/qc";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const W = 1200;
const H = 1000;
// Tilted round rug: a design circle (r = 300) seen through a known affine map (rotated squash) on a floor + banner.
const G = mulAll(translate(600, 560), rotate(0.45), scale(1, 0.68), rotate(-0.45));
const outer = fromPx(ellipseOfConic(mapConic(conicOf({ cx: 0, cy: 0, a: 300, b: 300, angle: 0 }), G))!, W, H);
const ring = fromPx(ellipseOfConic(mapConic(conicOf({ cx: 0, cy: 0, a: 170, b: 170, angle: 0 }), G))!, W, H);
const m = (p: number[]) => `matrix(${p[0]} ${p[3]} ${p[1]} ${p[4]} ${p[2]} ${p[5]})`;

async function tiltedRoundRug(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#8C6E50"/>
    <rect width="${W}" height="110" fill="#FF6A00"/><text x="30" y="80" font-size="60" fill="#fff">FLASH SALE</text>
    <g transform="${m(G)}"><circle r="300" fill="#F4EFE6"/><circle r="170" fill="none" stroke="#1F4E3D" stroke-width="14"/>
    <rect x="60" y="-160" width="60" height="60" fill="#C8102E"/><rect x="-120" y="80" width="240" height="34" fill="#203A8F"/></g></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}
const RECT = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#8C6E50"/><polygon points="260,260 960,230 1040,780 190,820" fill="#1F5FA8"/><circle cx="600" cy="520" r="120" fill="#F2C14E"/></svg>`;

async function reference(img: Buffer, title: string) {
  return createReference(ctx.founder, { title, productLineCode: "SEASONAL", classification: "GOLDEN_REFERENCE", tags: ["noel"], collection: "Bộ test V2" }, { data: img, filename: "p.jpg" });
}
const round = (mode: "CROP_ONLY" | "AFFINE" | "PERSPECTIVE", inner: typeof ring | null = null) => ({ method: "ELLIPSE_RECTIFY", shape: "ROUND", mode, outer, inner, rotation: 0, inset: 0.01 });

describe("Smart Artwork Extractor V2.0 — one confirmation, QC gates, versioning", () => {
  it("health reports the V1.3.5 schema", async () => {
    expect(((await anonClient().rpc("app_health")).data as { v135?: boolean }).v135).toBe(true);
  });

  it("TEST B: tilted round rug — banner / floor excluded, square canvas, affine needs accepted limitations, then saved as a new displayed version with product palette and shape", async () => {
    const img = await tiltedRoundRug();
    const ref = await reference(img, "Merry Christmas – Đàn hươu giữa vòng tuyết (fixture)");
    const ev = await createFounderEvaluation(ctx.founder, { referenceArtworkId: ref.id, aestheticScore: 90, commercialScore: 92, confidence: "HIGH", comment: "Không đổi" });

    // Local detection finds a rotated ellipse (never the photo frame, never the banner).
    const d = await detectReferenceShape(ctx.founder, ref.id);
    expect(d.region.method).toBe("ELLIPSE_RECTIFY");

    // AFFINE without an internal constraint = INSUFFICIENT_EVIDENCE: refused unless the user accepts the limitation.
    await expect(confirmAndProcess(ctx.founder, { referenceId: ref.id, region: round("AFFINE"), profile: { productShape: "ROUND", imageType: "COMMERCIAL_PHOTO" } })).rejects.toThrow(/chấp nhận giới hạn/);
    expect(await listNormalizations(ctx.founder, ref.id)).toHaveLength(0); // nothing written before acceptance

    const n = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: round("AFFINE"), profile: { productShape: "ROUND", imageType: "COMMERCIAL_PHOTO", acceptLimitations: true } });
    const qc = n.qcReport as unknown as QcReport;
    expect(n).toMatchObject({ method: "ELLIPSE_RECTIFY", status: "PROCESSED", productShape: "ROUND", reviewStatus: "NEEDS_REVIEW" });
    expect(qc).toMatchObject({ version: "qc-2.0", status: "INSUFFICIENT_EVIDENCE", userAccepted: true, processing: { version: "extractor-2.0", mode: "AFFINE", modeUsed: "AFFINE" } });
    expect(qc.processing!.matrix).toHaveLength(9);
    expect(qc.limitations!.join(" ")).toMatch(/xấp xỉ/);
    expect(n.width).toBe(n.height); // square 1:1 canvas
    expect(n.sourceSha256).toBe(sha(img));

    const png = await referenceStorage(ctx.founder).get(n.storageKey!);
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0); // outside the product: transparent
    // Product palette: product pixels only (no floor brown, no banner orange).
    const pal = n.palette as { hex: string }[];
    const near = (hex: string, t: [number, number, number]) => {
      const v = parseInt(hex.slice(1), 16);
      return Math.abs((v >> 16) - t[0]) + Math.abs(((v >> 8) & 255) - t[1]) + Math.abs((v & 255) - t[2]) < 60;
    };
    expect(pal.some((c) => near(c.hex, [0x8c, 0x6e, 0x50]))).toBe(false);
    expect(pal.some((c) => near(c.hex, [0xff, 0x6a, 0x00]))).toBe(false);
    expect(info.width).toBe(info.height);

    // Post-normalization: displayed version, thumbnail, confirmed shape; original / scores untouched.
    const after = (await ctx.founder.from("ReferenceArtwork").select("*").eq("id", ref.id).single()).data!;
    expect(after).toMatchObject({ normalizationId: n.id, productShape: "ROUND", imageType: "COMMERCIAL_PHOTO", profileSource: "USER" });
    expect((await displayThumbUrls(ctx.founder, [after])).normalized.has(ref.id)).toBe(true);
    expect(sha(await referenceStorage(ctx.founder).get(ref.storageKey!))).toBe(sha(img));
    expect((await ctx.founder.from("ExpertEvaluation").select("aestheticScore, comment").eq("id", ev.id).single()).data).toEqual({ aestheticScore: 90, comment: "Không đổi" });

    // With the concentric ring as evidence the same rug passes QC without any acceptance; it is a NEW version.
    const n2 = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: round("AFFINE", ring), profile: { productShape: "ROUND", imageType: "COMMERCIAL_PHOTO" } });
    expect((n2.qcReport as unknown as QcReport).status).toBe("PASS");
    expect(n2.reviewStatus).toBe("CONFIRMED");
    const versions = await listNormalizations(ctx.founder, ref.id);
    expect(versions.map((v) => v.id).sort()).toEqual([n.id, n2.id].sort()); // history kept, nothing overwritten
    expect(await rawQuery(`SELECT 1 FROM "AiUsageLog"`)).toHaveLength(0);
  });

  it("INVALID results are never saved (boundary outside the photo)", async () => {
    const ref = await reference(await tiltedRoundRug(), "Biên ngoài ảnh (fixture)");
    await expect(
      confirmAndProcess(ctx.founder, { referenceId: ref.id, region: { ...round("CROP_ONLY"), outer: { ...outer, cx: 0.01 } }, profile: { productShape: "ROUND", acceptLimitations: true } }),
    ).rejects.toThrow(/không hợp lệ/);
    expect(await listNormalizations(ctx.founder, ref.id)).toHaveLength(0);
  });

  it("TEST A regression: the rectangular four-point pipeline is unchanged (3:2 output, PASS)", async () => {
    const ref = await reference(await sharp(Buffer.from(RECT)).jpeg({ quality: 92 }).toBuffer(), "Xuân Phú Quý 2027 – Kim dê hoa văn (fixture)");
    const d = await detectReferenceShape(ctx.founder, ref.id);
    expect(d.region.method).toBe("PERSPECTIVE_QUAD");
    if (d.region.method !== "PERSPECTIVE_QUAD") return;
    const n = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: { ...d.region, outputAspect: 1.5 }, profile: { productShape: "RECTANGLE", imageType: "COMMERCIAL_PHOTO" } });
    expect(n).toMatchObject({ variant: "PERSPECTIVE_CORRECTED", reviewStatus: "CONFIRMED" });
    expect(Math.abs(n.width! / n.height! - 1.5)).toBeLessThan(0.01);
    expect((n.qcReport as unknown as QcReport).status).toBe("PASS");
  });

  it("TEST F: an occluded product is never reconstructed; it needs an accepted limitation and the original stays", async () => {
    const img = await tiltedRoundRug();
    const ref = await reference(img, "Thảm bị che (fixture)");
    await expect(confirmAndProcess(ctx.founder, { referenceId: ref.id, region: round("AFFINE", ring), profile: { productShape: "ROUND", incomplete: true } })).rejects.toThrow(/chấp nhận giới hạn/);
    const n = await confirmAndProcess(ctx.founder, { referenceId: ref.id, region: round("AFFINE", ring), profile: { productShape: "ROUND", incomplete: true, acceptLimitations: true } });
    expect(n).toMatchObject({ incomplete: true, reviewStatus: "NEEDS_REVIEW" });
    expect((n.qcReport as unknown as QcReport).limitations!.join(" ")).toMatch(/không phục dựng/);
    expect(sha(await referenceStorage(ctx.founder).get(ref.storageKey!))).toBe(sha(img));
  });
});
