/**
 * V1.4 PT-01.1 — Artwork from the existing Kho Artwork (LOCAL stack; mock providers only, no paid call).
 * The approved file is read in place (same bucket / key, no copy); revoked artworks cannot be used.
 */
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { confirmArtworkContext, createGenerationJob, loadApprovedContext, runGenerationStep } from "@/modules/artwork/engine";
import { DEFAULT_SIGNATURE } from "@/modules/artwork/typography";
import { signatureDerivative } from "@/modules/artwork/versions";
import { listArtworkChoices, loadLibraryArtwork } from "@/modules/commercial/artwork-source";
import { createImagePack, uploadImagePackImage } from "@/modules/commercial/image-pack-service";
import { defaultTemplate } from "@/modules/commercial/pack-template";
import { previewTemplate } from "@/modules/commercial/pack-template-service";
import { approveBrief, generatePrompts, runBrief, runConcepts, selectConcept } from "@/modules/creative/engine";
import { createProject, getWorkspace } from "@/modules/creative/projects";
import type { ProjectInput } from "@/modules/creative/schemas";
import { approveVersion, revokeApproval, saveFounderEvaluation, saveHumanCheck } from "@/modules/quality/review";
import { runTechnicalQc } from "@/modules/quality/technical-qc";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => randomUUID();
const CONFIRMED = { exactText: true, format: true, brief: true, references: true };
const input: ProjectInput = {
  name: "Thảm Kho PT01", productLineCode: "SEASONAL", collectionName: "Tết 2027", theme: "Xuân", productType: "SINGLE_MAT", artworkCount: 1,
  exactTexts: ["Xuân Phú Quý"], shape: "RECTANGLE", widthCm: 60, heightCm: 40, aspectRatio: "3:2", qualityTarget: 95,
};

async function approvedMaster() {
  const p = await createProject(ctx.founder, input);
  await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
  await selectConcept(ctx.founder, (await getWorkspace(ctx.founder, p.id)).concepts[0]!.id, "Hợp");
  await runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
  await approveBrief(ctx.founder, (await getWorkspace(ctx.founder, p.id)).briefs[0]!.id);
  await generatePrompts(ctx.founder, p.id);
  const a = await loadApprovedContext(ctx.founder, p.id);
  const planId = a.plans[0]!.id;
  const conf = await confirmArtworkContext(ctx.founder, { projectId: p.id, planId, typographyMode: "AI_TEXT", referenceIds: [], referenceVersionIds: [], notes: null, confirmed: CONFIRMED });
  const job = await createGenerationJob(ctx.founder, { confirmationId: conf.id, mode: "SINGLE", counts: { MOCK: 1 }, requestKey: key(), confirmPaid: false, acknowledgeRatio: true });
  await runGenerationStep(ctx.founder, job.id);
  const { data: v1 } = await ctx.founder.from("ArtworkVersion").select("id").eq("artworkPlanId", planId).order("createdAt", { ascending: false }).limit(1).single();
  const r = await signatureDerivative(ctx.founder, { versionId: v1!.id, spec: DEFAULT_SIGNATURE, preview: false, confirmNoExisting: true, requestKey: key() });
  const vid = (r as { version: { id: string } }).version.id;
  await runTechnicalQc(ctx.founder, vid);
  for (const k of ["EXACT_TEXT", "VISUAL_DEFECTS"] as const) await saveHumanCheck(ctx.founder, { versionId: vid, checkKey: k, status: "PASS", note: null });
  await saveFounderEvaluation(ctx.founder, { versionId: vid, aestheticScore: 97, commercialScore: 96, confidence: "HIGH", firstImpression: "ok", positiveSignals: [], negativeSignals: [], commercialRationale: null, recommendations: null, decision: "APPROVE", comments: null, aiScoresVisible: false });
  return approveVersion(ctx.founder, { versionId: vid, requestKey: key(), notes: null, overrideReason: null, confirmed: true });
}

describe("PT-01.1 — Kho Artwork as artwork source", () => {
  it("lists approved artworks with status / size / stored shape, searches by name, reads the approved file in place; revoked = not usable", async () => {
    const usage = Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "AiUsageLog" WHERE provider::text <> 'MOCK'`))[0]!.n);
    const ap = await approvedMaster();
    const objectsBefore = Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM storage.objects`))[0]!.n);

    const all = await listArtworkChoices(ctx.viewer, null);
    expect(all).toHaveLength(1);
    const c = all[0]!;
    expect(c).toMatchObject({ status: "ACTIVE", statusLabel: "Đã phê duyệt", selectable: true, shape: "RECTANGLE", planAspect: "3:2" });
    expect(c.width).toBeGreaterThan(0);
    expect(c.thumbUrl).toMatch(/^http/);
    expect(await listArtworkChoices(ctx.viewer, "phú quý")).toHaveLength(1);
    expect(await listArtworkChoices(ctx.viewer, "không có")).toHaveLength(0);

    const bytes = await loadLibraryArtwork(ctx.viewer, c.id);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(ap.sha256);

    // Used directly for a Template preview (no copy stored anywhere).
    const pack = await createImagePack(ctx.editor, { materialCode: "SILICON", themeCode: "NEUTRAL", name: "Kho source" });
    const photo = await sharp({ create: { width: 800, height: 800, channels: 3, background: { r: 230, g: 220, b: 205 } } }).png().toBuffer();
    const { image } = await uploadImagePackImage(ctx.editor, { packId: pack.id, slotCode: "F06" }, { data: photo, filename: "S06.png" });
    const objectsMid = Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM storage.objects`))[0]!.n);
    const pv = await previewTemplate(ctx.editor, image.id, { ...defaultTemplate(), productAspect: 1.5 }, { fit: "COVER" }, bytes);
    expect(pv.stats.changedOutside).toBe(0);
    expect(Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM storage.objects`))[0]!.n)).toBe(objectsMid); // preview stores nothing
    expect(objectsMid).toBeGreaterThan(objectsBefore); // only the pack image upload itself

    await revokeApproval(ctx.founder, { approvalId: ap.id, reason: "Thử thu hồi" });
    const after = await listArtworkChoices(ctx.viewer, null);
    expect(after[0]).toMatchObject({ selectable: false });
    await expect(loadLibraryArtwork(ctx.viewer, c.id)).rejects.toThrow(/thu hồi|chưa được phê duyệt/);
    expect(Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "AiUsageLog" WHERE provider::text <> 'MOCK'`))[0]!.n)).toBe(usage);
  });
});
