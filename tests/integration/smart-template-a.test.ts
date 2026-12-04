/**
 * Phase 06 — Smart Template V1.3 FINAL, step ST-A (LOCAL stack). Commercial projects without Master Artwork, product
 * designs vs. images, material library foundation, RLS / storage / immutability. No AI provider is called here.
 */
import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { commercialStorage } from "@/lib/storage/supabase";
import { confirmArtworkContext, createGenerationJob, loadApprovedContext, runGenerationStep } from "@/modules/artwork/engine";
import { DEFAULT_SIGNATURE } from "@/modules/artwork/typography";
import { signatureDerivative } from "@/modules/artwork/versions";
import { collectionEntries } from "@/modules/commercial/grouping";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  addMaterialClaim,
  applyMaterialImport,
  previewMaterialImport,
  addMaterialImage,
  approveMaterialProfile,
  getMaterial,
  listMaterials,
  reviewMaterialImage,
  setMaterialClaimStatus,
  updateMaterialProfile,
} from "@/modules/commercial/materials";
import {
  addFromLibrary,
  addSourceImage,
  approvedMaterialSizes,
  archiveProductDesign,
  createDesignPerImage,
  listLibraryAssets,
  setInputMode,
  archiveSourceAsset,
  createCommercialProject,
  createProductDesign,
  getCommercialWorkspace,
  linkMasterArtwork,
  listCommercialProjects,
  listLinkableMasterArtworks,
  reorderProductDesigns,
  replaceSourceImage,
  setRepresentative,
  updateCommercialProject,
  updateSourceAsset,
} from "@/modules/commercial/projects";
import { approveBrief, generatePrompts, runBrief, runConcepts, selectConcept } from "@/modules/creative/engine";
import { createProject, getWorkspace } from "@/modules/creative/projects";
import { approveVersion, saveFounderEvaluation, saveHumanCheck } from "@/modules/quality/review";
import { runTechnicalQc } from "@/modules/quality/technical-qc";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const file = async (name: string) => ({ data: await makeImage({ format: "jpeg" }), filename: name });
const count = async (table: string) => Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "${table}"`))[0]!.n);

async function projectWithSixImagesThreeDesigns() {
  const p = await createCommercialProject(ctx.editor, { collectionName: "Giáng Sinh 2026", theme: "Giáng Sinh", materialCodes: ["BALI", "CUU"] });
  const imgs = [];
  for (let i = 0; i < 6; i++) imgs.push(await addSourceImage(ctx.editor, { projectId: p.id, sourceType: i % 2 ? "LIFESTYLE_IMAGE" : "COMMERCIAL_IMAGE" }, await file(`anh-${i}.jpg`)));
  const a = await createProductDesign(ctx.editor, p.id, { sampleName: "Tuần lộc", sampleCode: "M01" }, [imgs[0]!.id, imgs[1]!.id, imgs[2]!.id]);
  const b = await createProductDesign(ctx.editor, p.id, { sampleName: "Cây thông", sampleCode: "M02" }, [imgs[3]!.id, imgs[4]!.id]);
  const c = await createProductDesign(ctx.editor, p.id, { sampleName: "Ông già Noel", sampleCode: "M03" }, [imgs[5]!.id]);
  return { p, imgs, designs: [a, b, c] };
}

describe("Smart Template ST-A — commercial projects without Master Artwork", () => {
  it("health reports the ST-A schema; three material profiles exist with names only (nothing invented)", async () => {
    expect(((await anonClient().rpc("app_health")).data as { smartTemplateA?: boolean }).smartTemplateA).toBe(true);
    const rows = await rawQuery<Record<string, unknown>>(`SELECT * FROM "MaterialProfile" ORDER BY code`);
    expect(rows.map((r) => [r.code, r.displayName])).toEqual([["BALI", "Nỉ"], ["CUU", "Lông / Cừu"], ["SILICON", "Cao su"]]);
    for (const r of rows) {
      expect(r).toMatchObject({ description: null, surfaceDescription: null, edgeDescription: null, backingDescription: null, careInstructions: null, availableSizes: [], approvalStatus: "DRAFT" });
    }
    expect(await count("MaterialImage")).toBe(0);
    expect(await count("MaterialClaim")).toBe(0);
  });

  it("6 images → 3 designs (never 6); saved, reloaded; zero Master Artwork, no fake artwork / reference rows; originals byte-identical", async () => {
    const refsBefore = await count("ReferenceArtwork"); // the seed contains founder references; none may be added
    const { p, imgs, designs } = await projectWithSixImagesThreeDesigns();
    expect(p.inputMode).toBe("COMMERCIAL"); // default for new projects
    const ws = await getCommercialWorkspace(ctx.founder, p.id); // reload as another member
    expect(ws.grouping.stats).toMatchObject({ designCount: 3, imageCount: 6, groupedImageCount: 6, ungroupedCount: 0 });
    expect(ws.grouping.groups.map((g) => [g.design.sampleCode, g.images.length])).toEqual([["M01", 3], ["M02", 2], ["M03", 1]]);
    // Representative defaults to the first image of each design; M08 input = one entry per design.
    expect(ws.grouping.groups.map((g) => g.representative!.id)).toEqual([imgs[0]!.id, imgs[3]!.id, imgs[5]!.id]);
    expect(collectionEntries(ws.designs, ws.assets)).toHaveLength(3);
    expect(ws.assets.every((a) => a.thumbUrl && a.previewUrl)).toBe(true);
    expect((await listCommercialProjects(ctx.founder))[0]).toMatchObject({ id: p.id, designCount: 3, imageCount: 6 });

    expect(await count("MasterArtwork")).toBe(0);
    expect(await count("ReferenceArtwork")).toBe(refsBefore);
    expect(await count("ArtworkVersion")).toBe(0);
    expect(await count("AiUsageLog")).toBe(0);
    // Stored original = uploaded bytes.
    const stored = await commercialStorage(ctx.founder).get(imgs[0]!.storageKey);
    expect(sha(stored)).toBe(imgs[0]!.sha256);
    void designs;
  });

  it("duplicate file refused; representative must belong to the design; moving / archiving keeps the representative consistent", async () => {
    const { p, imgs, designs } = await projectWithSixImagesThreeDesigns();
    const again = { data: await commercialStorage(ctx.founder).get(imgs[0]!.storageKey), filename: "trung.jpg" };
    await expect(addSourceImage(ctx.editor, { projectId: p.id, sourceType: "COMMERCIAL_IMAGE" }, again)).rejects.toThrow(/đã có trong dự án/);

    await setRepresentative(ctx.editor, designs[0]!.id, imgs[2]!.id);
    await expect(setRepresentative(ctx.editor, designs[0]!.id, imgs[3]!.id)).rejects.toThrow(/chính mẫu này/);
    // Moving the representative to another design clears it on the old one (display falls back to the first image).
    await updateSourceAsset(ctx.editor, imgs[2]!.id, { designId: designs[1]!.id });
    let d = (await ctx.founder.from("ProductDesign").select("representativeAssetId").eq("id", designs[0]!.id).single()).data!;
    expect(d.representativeAssetId).toBeNull();
    await archiveSourceAsset(ctx.editor, imgs[5]!.id); // design C loses its only image
    d = (await ctx.founder.from("ProductDesign").select("representativeAssetId").eq("id", designs[2]!.id).single()).data!;
    expect(d.representativeAssetId).toBeNull();
    const ws = await getCommercialWorkspace(ctx.founder, p.id);
    expect(ws.grouping.stats).toMatchObject({ designCount: 3, imageCount: 5, designsWithoutImage: 1 });
    expect(collectionEntries(ws.designs, ws.assets)).toHaveLength(2); // a design without image is never padded
    expect(ws.history.map((h) => h.id)).toEqual([imgs[5]!.id]); // archived, not deleted
    // A design of another project is refused.
    const other = await createCommercialProject(ctx.editor, { collectionName: "Khác" });
    const od = await createProductDesign(ctx.editor, other.id, { sampleName: "X" });
    await expect(updateSourceAsset(ctx.editor, imgs[0]!.id, { designId: od.id })).rejects.toThrow(/không thuộc dự án/);
  });

  it("replace keeps history: new row inherits design / representative, old row superseded; file fields immutable; nothing deletable", async () => {
    const { p, imgs, designs } = await projectWithSixImagesThreeDesigns();
    const next = await replaceSourceImage(ctx.editor, imgs[0]!.id, await file("moi.jpg"));
    expect(next).toMatchObject({ designId: designs[0]!.id, replacesAssetId: imgs[0]!.id, sourceType: "COMMERCIAL_IMAGE" });
    const d = (await ctx.founder.from("ProductDesign").select("representativeAssetId").eq("id", designs[0]!.id).single()).data!;
    expect(d.representativeAssetId).toBe(next.id);
    const old = (await ctx.founder.from("SourceAsset").select("*").eq("id", imgs[0]!.id).single()).data!;
    expect(old.supersededAt).not.toBeNull();
    expect(await commercialStorage(ctx.founder).exists(old.storageKey)).toBe(true); // old file kept
    // Re-activating a superseded image / changing file fields / deleting rows is refused or has no effect.
    expect((await ctx.founder.from("SourceAsset").update({ supersededAt: null }).eq("id", old.id)).error).not.toBeNull();
    expect((await ctx.founder.from("SourceAsset").update({ sha256: "0".repeat(64) }).eq("id", next.id)).error).not.toBeNull();
    expect((await ctx.founder.from("SourceAsset").update({ storageKey: "commercial/x/y.png" }).eq("id", next.id)).error).not.toBeNull();
    await ctx.founder.from("SourceAsset").delete().eq("id", next.id);
    await ctx.founder.from("CommercialProject").delete().eq("id", p.id);
    expect(await count("SourceAsset")).toBe(7);
    expect(await count("CommercialProject")).toBe(1);
    // Storage: a referenced original can never be removed.
    await ctx.founder.storage.from("homies-commercial").remove([next.storageKey]);
    expect(await commercialStorage(ctx.founder).exists(next.storageKey)).toBe(true);
    const ws = await getCommercialWorkspace(ctx.founder, p.id);
    expect(ws.grouping.stats.imageCount).toBe(6);
    expect(ws.history.map((h) => h.id)).toEqual([imgs[0]!.id]);
  });

  it("reorder designs; archive a design ungroups its images (kept); sample codes unique per project (case-insensitive)", async () => {
    const { p, designs } = await projectWithSixImagesThreeDesigns();
    await reorderProductDesigns(ctx.editor, p.id, [designs[2]!.id, designs[0]!.id, designs[1]!.id]);
    let ws = await getCommercialWorkspace(ctx.founder, p.id);
    expect(ws.grouping.groups.map((g) => g.design.sampleCode)).toEqual(["M03", "M01", "M02"]);
    await expect(reorderProductDesigns(ctx.editor, p.id, [designs[0]!.id])).rejects.toThrow(/không khớp/);
    await expect(createProductDesign(ctx.editor, p.id, { sampleName: "Trùng", sampleCode: "m01" })).rejects.toThrow(/trùng/i);
    await archiveProductDesign(ctx.editor, designs[1]!.id);
    ws = await getCommercialWorkspace(ctx.founder, p.id);
    expect(ws.grouping.stats).toMatchObject({ designCount: 2, imageCount: 6, ungroupedCount: 2 });
    // The archived design's code becomes free again.
    await createProductDesign(ctx.editor, p.id, { sampleName: "Cây thông mới", sampleCode: "M02" });
  });

  it("project info saves (theme, materials, confirmed size, shape, status); a stale revision is refused", async () => {
    const p = await createCommercialProject(ctx.editor, { collectionName: "Tết 2027" });
    expect(p).toMatchObject({ revision: 1, widthCm: null, materialCodes: [] });
    const up = await updateCommercialProject(ctx.editor, p.id, { collectionName: "Tết 2027", theme: "Tết Nguyên Đán", materialCodes: ["SILICON"], productShape: "ROUND", widthCm: "100", heightCm: 100, status: "IN_PRODUCTION" }, 1);
    expect(up).toMatchObject({ revision: 2, theme: "Tết Nguyên Đán", materialCodes: ["SILICON"], productShape: "ROUND", widthCm: 100, status: "IN_PRODUCTION" });
    await expect(updateCommercialProject(ctx.founder, p.id, { collectionName: "Ghi đè" }, 1)).rejects.toThrow(/nơi khác/);
    await expect(createCommercialProject(ctx.editor, { collectionName: "  " })).rejects.toThrow(/chưa hợp lệ/);
    await expect(createCommercialProject(ctx.editor, { collectionName: "X", widthCm: "-5" })).rejects.toThrow(/chưa hợp lệ/);
    expect((await ctx.founder.from("CommercialProject").update({ materialCodes: ["WOOL"] }).eq("id", p.id)).error).not.toBeNull();
  });

  it("upload types: ORIGINAL_ARTWORK only via an approved Master Artwork; invalid files refused; nothing stored on failure", async () => {
    const p = await createCommercialProject(ctx.editor, { collectionName: "Kiểm tra" });
    await expect(addSourceImage(ctx.editor, { projectId: p.id, sourceType: "ORIGINAL_ARTWORK" }, await file("a.jpg"))).rejects.toThrow(/không hợp lệ/);
    await expect(addSourceImage(ctx.editor, { projectId: p.id, sourceType: "COMMERCIAL_IMAGE" }, { data: Buffer.from("not an image"), filename: "x.jpg" })).rejects.toThrow();
    await expect(linkMasterArtwork(ctx.editor, { projectId: p.id, masterArtworkId: randomUUID() })).rejects.toThrow();
    expect((await ctx.founder.from("SourceAsset").insert({ projectId: p.id, sourceType: "ORIGINAL_ARTWORK", storageBucket: "homies-candidates", storageKey: "x/y.png", mimeType: "image/png", width: 1, height: 1, fileSizeBytes: 1, sha256: "a".repeat(64), masterArtworkId: randomUUID() })).error).not.toBeNull();
    expect(await count("SourceAsset")).toBe(0);
    const objects = await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM storage.objects WHERE bucket_id = 'homies-commercial'`);
    expect(objects[0]!.n).toBe("0");
  });
});

describe("Smart Template ST-A — Artwork Mode (optional approved Master Artwork)", () => {
  const key = () => randomUUID();
  it("links an approved Master Artwork by re-using its approved file (no copy, no new artwork row)", async () => {
    const proj = await createProject(ctx.founder, {
      name: "Thảm Noel", productLineCode: "SEASONAL", collectionName: "Noel", theme: "Noel", productType: "SINGLE_MAT", artworkCount: 1,
      exactTexts: ["Merry Christmas"], shape: "RECTANGLE", widthCm: 60, heightCm: 40, aspectRatio: "3:2", qualityTarget: 95,
    });
    await runConcepts(ctx.founder, { projectId: proj.id, providerId: "MOCK", requestKey: key() });
    await selectConcept(ctx.founder, (await getWorkspace(ctx.founder, proj.id)).concepts[0]!.id, "Hợp");
    await runBrief(ctx.founder, { projectId: proj.id, providerId: "MOCK", requestKey: key() });
    await approveBrief(ctx.founder, (await getWorkspace(ctx.founder, proj.id)).briefs[0]!.id);
    await generatePrompts(ctx.founder, proj.id);
    const a = await loadApprovedContext(ctx.founder, proj.id);
    const planId = a.plans[0]!.id;
    const conf = await confirmArtworkContext(ctx.founder, { projectId: proj.id, planId, typographyMode: "AI_TEXT", referenceIds: [], referenceVersionIds: [], notes: null, confirmed: { exactText: true, format: true, brief: true, references: true } });
    const job = await createGenerationJob(ctx.founder, { confirmationId: conf.id, mode: "SINGLE", counts: { MOCK: 1 }, requestKey: key(), confirmPaid: false, acknowledgeRatio: true });
    await runGenerationStep(ctx.founder, job.id);
    const { data: v1 } = await ctx.founder.from("ArtworkVersion").select("id").eq("artworkPlanId", planId).order("createdAt", { ascending: false }).limit(1).single();
    const r = await signatureDerivative(ctx.founder, { versionId: v1!.id, spec: DEFAULT_SIGNATURE, preview: false, confirmNoExisting: true, requestKey: key() });
    const vid = (r as { version: { id: string } }).version.id;
    await runTechnicalQc(ctx.founder, vid);
    for (const k of ["EXACT_TEXT", "VISUAL_DEFECTS"] as const) await saveHumanCheck(ctx.founder, { versionId: vid, checkKey: k, status: "PASS", note: null });
    await saveFounderEvaluation(ctx.founder, { versionId: vid, aestheticScore: 97, commercialScore: 96, confidence: "HIGH", firstImpression: "ok", positiveSignals: [], negativeSignals: [], commercialRationale: null, recommendations: null, decision: "APPROVE", comments: "ok", aiScoresVisible: false });
    const ap = await approveVersion(ctx.founder, { versionId: vid, requestKey: key(), notes: null, overrideReason: null, confirmed: true });

    const masters = await listLinkableMasterArtworks(ctx.editor);
    expect(masters).toHaveLength(1);
    const before = { masters: await count("MasterArtwork"), versions: await count("ArtworkVersion") };
    const p = await createCommercialProject(ctx.editor, { collectionName: "Noel có artwork", inputMode: "ARTWORK" });
    const d = await createProductDesign(ctx.editor, p.id, { sampleName: "Merry Christmas", sampleCode: "HM01" });
    const linked = await linkMasterArtwork(ctx.editor, { projectId: p.id, masterArtworkId: masters[0]!.id, designId: d.id });
    expect(linked).toMatchObject({ sourceType: "ORIGINAL_ARTWORK", storageBucket: "homies-candidates", storageKey: ap.storageKey, sha256: ap.sha256, masterArtworkId: masters[0]!.id });
    expect({ masters: await count("MasterArtwork"), versions: await count("ArtworkVersion") }).toEqual(before);
    const ws = await getCommercialWorkspace(ctx.founder, p.id);
    expect(ws.grouping.groups[0]!.representative!.id).toBe(linked.id);
    expect(ws.assets[0]!.thumbUrl).toBeTruthy();
    // Linking the same artwork twice is refused; a linked artwork cannot be "replaced" by an upload.
    await expect(linkMasterArtwork(ctx.editor, { projectId: p.id, masterArtworkId: masters[0]!.id })).rejects.toThrow(/trùng/i);
    await expect(replaceSourceImage(ctx.editor, linked.id, await file("x.jpg"))).rejects.toThrow(/Master Artwork/);
  });
});

describe("Smart Template ST-A — material library foundation", () => {
  it("each material loads only its own data; edits by writers; approval by the founder only; edit returns to DRAFT; history logged", async () => {
    const saved = await updateMaterialProfile(ctx.editor, "BALI", { displayName: "Nỉ", surfaceDescription: "Bề mặt nỉ mịn (nội dung đã kiểm chứng)", availableSizes: [{ label: "60 × 90 cm", widthCm: 60, heightCm: 90, shape: "RECTANGLE" }] });
    expect(saved).toMatchObject({ approvalStatus: "DRAFT", revision: 2 });
    await expect(approveMaterialProfile(ctx.editor, "BALI")).rejects.toThrow(/nhà sáng lập/);
    const ok = await approveMaterialProfile(ctx.founder, "BALI");
    expect(ok).toMatchObject({ approvalStatus: "APPROVED" });
    expect(ok.approvedBy).toBeTruthy();
    const edited = await updateMaterialProfile(ctx.editor, "BALI", { displayName: "Nỉ", surfaceDescription: "Sửa lại", availableSizes: [] });
    expect(edited).toMatchObject({ approvalStatus: "DRAFT", approvedBy: null });
    await expect(updateMaterialProfile(ctx.founder, "BALI", { displayName: "Nỉ" }, 1)).rejects.toThrow(/nơi khác/);
    const events = await rawQuery<{ action: string }>(`SELECT action FROM "MaterialProfileEvent" WHERE "materialCode" = 'BALI' ORDER BY "createdAt"`);
    expect(events.map((e) => e.action)).toEqual(["EDITED", "APPROVED", "EDITED"]);
    expect((await ctx.founder.from("MaterialProfileEvent").update({ action: "APPROVED" }).eq("materialCode", "BALI")).error).not.toBeNull();

    const img = await addMaterialImage(ctx.editor, { materialCode: "BALI", category: "SURFACE" }, await file("be-mat.jpg"));
    expect(img.approvalStatus).toBe("PENDING");
    await expect(reviewMaterialImage(ctx.editor, img.id, "APPROVED")).rejects.toThrow(/nhà sáng lập/);
    expect(await reviewMaterialImage(ctx.founder, img.id, "APPROVED")).toMatchObject({ approvalStatus: "APPROVED" });
    expect((await ctx.founder.from("MaterialImage").update({ sha256: "0".repeat(64) }).eq("id", img.id)).error).not.toBeNull();
    const claim = await addMaterialClaim(ctx.editor, { materialCode: "BALI", kind: "HEADLINE", text: "Thảm nỉ HOMIES" });
    await expect(setMaterialClaimStatus(ctx.editor, claim.id, "APPROVED")).rejects.toThrow(/nhà sáng lập/);
    await setMaterialClaimStatus(ctx.founder, claim.id, "APPROVED");
    expect((await ctx.founder.from("MaterialClaim").update({ text: "Đổi chữ" }).eq("id", claim.id)).error).not.toBeNull();

    // No fallback: CUU and SILICON show none of BALI's content.
    const cuu = await getMaterial(ctx.founder, "CUU");
    expect(cuu.images).toHaveLength(0);
    expect(cuu.claims).toHaveLength(0);
    expect(cuu.profile.surfaceDescription).toBeNull();
    expect(cuu.missing).toContain("Ảnh bề mặt đã duyệt");
    const bali = await getMaterial(ctx.founder, "BALI");
    expect(bali.images.map((i) => i.id)).toEqual([img.id]);
    expect(bali.missing).not.toContain("Ảnh bề mặt đã duyệt");
    expect((await listMaterials(ctx.founder)).map((m) => m.profile.code)).toEqual(["BALI", "CUU", "SILICON"]);
    await expect(getMaterial(ctx.founder, "WOOL")).rejects.toThrow(/Không tìm thấy/);
  });
});

describe("Smart Template ST-A — security", () => {
  it("RLS on all 7 tables; member read / writer write; no DELETE grant; anon and non-members see nothing; VIEWER read-only", async () => {
    const tables = ["CommercialProject", "ProductDesign", "SourceAsset", "MaterialProfile", "MaterialProfileEvent", "MaterialImage", "MaterialClaim"];
    const rows = await rawQuery<{ t: string; rls: boolean; policies: string; del: boolean; anonSel: boolean }>(
      `SELECT c.relname AS t, c.relrowsecurity AS rls, (SELECT string_agg(policyname || ':' || cmd, ',' ORDER BY policyname) FROM pg_policies p WHERE p.tablename = c.relname) AS policies,
              has_table_privilege('authenticated', c.oid, 'DELETE') AS del, has_table_privilege('anon', c.oid, 'SELECT') AS "anonSel"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = ANY($1) ORDER BY 1`,
      [tables],
    );
    expect(rows).toHaveLength(7);
    for (const r of rows) expect(r, r.t).toMatchObject({ rls: true, del: false, anonSel: false });
    expect(rows.find((r) => r.t === "MaterialProfile")!.policies).toBe("members read:SELECT,writers update:UPDATE");

    const p = await createCommercialProject(ctx.editor, { collectionName: "Bảo mật" });
    const img = await addSourceImage(ctx.editor, { projectId: p.id, sourceType: "PRODUCT_PHOTO" }, await file("a.jpg"));
    for (const c of [anonClient(), ctx.outsider]) {
      for (const t of tables) expect((await c.from(t as "CommercialProject").select("*").limit(5)).data ?? [], t).toHaveLength(0);
      expect((await c.from("CommercialProject").insert({ collectionName: "Xâm nhập" })).error).not.toBeNull();
      const dl = await c.storage.from("homies-commercial").download(img.storageKey);
      expect(dl.data).toBeNull();
      const up = await c.storage.from("homies-commercial").upload(`commercial/x/${randomUUID()}.png`, await makeImage(), { contentType: "image/png" });
      expect(up.error).not.toBeNull();
    }
    expect((await ctx.viewer.from("CommercialProject").select("id")).data).toHaveLength(1);
    expect((await ctx.viewer.from("CommercialProject").insert({ collectionName: "Viewer" })).error).not.toBeNull();
    expect((await ctx.viewer.from("CommercialProject").update({ collectionName: "Viewer" }).eq("id", p.id).select("id")).data ?? []).toHaveLength(0);
    const vu = await ctx.viewer.storage.from("homies-commercial").upload(`commercial/x/${randomUUID()}.png`, await makeImage(), { contentType: "image/png" });
    expect(vu.error).not.toBeNull();
    // Bucket private; no public URL works.
    const b = await rawQuery<{ public: boolean }>(`SELECT public FROM storage.buckets WHERE id = 'homies-commercial'`);
    expect(b[0]!.public).toBe(false);
    for (const fn of ["replace_source_asset", "archive_product_design", "reorder_product_designs"]) {
      const g = await rawQuery<{ ok: boolean }>(`SELECT has_function_privilege('anon', p.oid, 'EXECUTE') AS ok FROM pg_proc p WHERE proname = $1`, [fn]);
      expect(g[0]!.ok, fn).toBe(false);
    }
  });
});

describe("Smart Template ST-A.1 — sizes, grouping method A, asset library, input mode", () => {
  it("several sizes saved and reloaded (round = diameter); first size mirrored to width / height; existing projects untouched", async () => {
    expect(((await anonClient().rpc("app_health")).data as { smartTemplateA1?: boolean }).smartTemplateA1).toBe(true);
    const p = await createCommercialProject(ctx.editor, { collectionName: "Nhiều size", widthCm: 50, heightCm: 70 });
    expect(p).toMatchObject({ sizes: [], widthCm: 50, heightCm: 70 }); // old-style values kept as they are
    const up = await updateCommercialProject(ctx.editor, p.id, {
      collectionName: "Nhiều size",
      sizes: [
        { shape: "ROUND", diameterCm: 100, source: "CUSTOM" },
        { shape: "RECTANGLE", widthCm: 60, heightCm: 90, source: "CUSTOM" },
      ],
    });
    expect((up.sizes as { label: string }[]).map((s) => s.label)).toEqual(["Ø100 cm", "60 × 90 cm"]);
    expect(up).toMatchObject({ widthCm: 100, heightCm: 100 });
    const cleared = await updateCommercialProject(ctx.editor, p.id, { collectionName: "Nhiều size", sizes: [] });
    expect(cleared).toMatchObject({ sizes: [], widthCm: null, heightCm: null });
    expect((await ctx.founder.from("CommercialProject").update({ sizes: { a: 1 } }).eq("id", p.id)).error).not.toBeNull(); // must be an array
  });

  it("approved Material Library sizes only: a DRAFT profile offers nothing (no invented specification)", async () => {
    await updateMaterialProfile(ctx.editor, "BALI", { displayName: "Nỉ", availableSizes: [{ label: "60 × 90 cm", widthCm: 60, heightCm: 90, shape: "RECTANGLE" }] });
    let offer = await approvedMaterialSizes(ctx.founder, ["BALI", "CUU"]);
    expect(offer.every((m) => m.sizes.length === 0)).toBe(true);
    await approveMaterialProfile(ctx.founder, "BALI");
    offer = await approvedMaterialSizes(ctx.founder, ["BALI", "CUU"]);
    expect(offer.find((m) => m.code === "BALI")!.sizes.map((s) => s.label)).toEqual(["60 × 90 cm"]);
    expect(offer.find((m) => m.code === "CUU")!.sizes).toEqual([]);
  });

  it("method A: each selected image becomes its own design; nothing is grouped automatically", async () => {
    const p = await createCommercialProject(ctx.editor, { collectionName: "Mỗi ảnh một mẫu" });
    const a = await addSourceImage(ctx.editor, { projectId: p.id, sourceType: "COMMERCIAL_IMAGE" }, await file("tuan-loc.jpg"));
    const b = await addSourceImage(ctx.editor, { projectId: p.id, sourceType: "LIFESTYLE_IMAGE" }, await file("cay_thong.jpg"));
    const c = await addSourceImage(ctx.editor, { projectId: p.id, sourceType: "COMMERCIAL_IMAGE" }, await file("x.jpg"));
    const ds = await createDesignPerImage(ctx.editor, p.id, [a.id, b.id]);
    expect(ds.map((d) => [d.sampleCode, d.sampleName])).toEqual([["M01", "Tuan loc"], ["M02", "Cay thong"]]);
    const ws = await getCommercialWorkspace(ctx.founder, p.id);
    expect(ws.grouping.stats).toMatchObject({ designCount: 2, imageCount: 3, ungroupedCount: 1 });
    expect(ws.grouping.ungrouped.map((u) => u.id)).toEqual([c.id]);
  });

  it("asset library: re-uses the stored file of another project (no copy, no change to the other project); duplicates skipped", async () => {
    const p1 = await createCommercialProject(ctx.editor, { collectionName: "Nguồn" });
    const img = await addSourceImage(ctx.editor, { projectId: p1.id, sourceType: "PRODUCT_PHOTO" }, await file("goc.jpg"));
    const p2 = await createCommercialProject(ctx.editor, { collectionName: "Đích" });
    const lib = await listLibraryAssets(ctx.editor, p2.id);
    expect(lib.map((l) => l.id)).toEqual([img.id]);
    expect(lib[0]).toMatchObject({ projectName: "Nguồn" });
    const objectsBefore = (await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM storage.objects WHERE bucket_id = 'homies-commercial'`))[0]!.n;
    const [linked] = await addFromLibrary(ctx.editor, p2.id, [img.id]);
    expect(linked).toMatchObject({ projectId: p2.id, storageKey: img.storageKey, sha256: img.sha256, sourceType: "PRODUCT_PHOTO" });
    expect((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM storage.objects WHERE bucket_id = 'homies-commercial'`))[0]!.n).toBe(objectsBefore);
    expect(await addFromLibrary(ctx.editor, p2.id, [img.id])).toHaveLength(0); // already in the project
    expect(await listLibraryAssets(ctx.editor, p2.id)).toHaveLength(0);
    // Unlinking from p2 keeps p1 and the file intact.
    await archiveSourceAsset(ctx.editor, linked!.id);
    expect((await getCommercialWorkspace(ctx.founder, p1.id)).grouping.stats.imageCount).toBe(1);
    expect(await commercialStorage(ctx.founder).exists(img.storageKey)).toBe(true);
    await expect(addFromLibrary(ctx.editor, p2.id, [randomUUID()])).rejects.toThrow(/không còn trong kho/);
  });

  it("input mode changes only by an explicit action; other fields untouched", async () => {
    const p = await createCommercialProject(ctx.editor, { collectionName: "Chế độ", theme: "Tết Nguyên Đán" });
    const m = await setInputMode(ctx.editor, p.id, "ARTWORK");
    expect(m).toMatchObject({ inputMode: "ARTWORK", revision: 2 });
    const row = (await ctx.founder.from("CommercialProject").select("*").eq("id", p.id).single()).data!;
    expect(row).toMatchObject({ theme: "Tết Nguyên Đán", collectionName: "Chế độ" });
    await expect(setInputMode(ctx.editor, p.id, "X" as never)).rejects.toThrow(/không hợp lệ/);
  });
});

describe("Smart Template ST-A.1 — Material Library JSON import (founder file 1.0)", () => {
  const FIXTURE = readFileSync(path.resolve(import.meta.dirname, "../fixtures/material-library-v1.json"), "utf8");

  it("imports as DRAFT (15 texts, 18 sectioned headlines); sizes / names / images untouched; idempotent; approval stays founder-only", async () => {
    await updateMaterialProfile(ctx.editor, "CUU", { displayName: "Lông / Cừu", availableSizes: [{ label: "Ø100 cm", widthCm: 100, heightCm: 100, shape: "ROUND" }], supportedShapes: ["ROUND"] });
    await approveMaterialProfile(ctx.founder, "CUU");
    const preview = await previewMaterialImport(ctx.editor, FIXTURE);
    expect(preview.ok && preview.plan.find((m) => m.code === "CUU")!.warnings.join(" ")).toMatch(/về Nháp/);

    const r = await applyMaterialImport(ctx.editor, FIXTURE);
    expect([r.fields, r.claims]).toEqual([15, 18]);
    const rows = await rawQuery<Record<string, unknown>>(`SELECT * FROM "MaterialProfile" ORDER BY code`);
    expect(rows.map((x) => [x.code, x.displayName, x.approvalStatus])).toEqual([["BALI", "Nỉ", "DRAFT"], ["CUU", "Lông / Cừu", "DRAFT"], ["SILICON", "Cao su", "DRAFT"]]);
    expect(rows.find((x) => x.code === "CUU")).toMatchObject({ availableSizes: [{ label: "Ø100 cm", widthCm: 100, heightCm: 100, shape: "ROUND" }], supportedShapes: ["ROUND"] });
    expect(rows.find((x) => x.code === "SILICON")!.careInstructions).toBe("Sử dụng khăn mềm ẩm để làm sạch. Để khô tự nhiên và tránh nguồn nhiệt cao.");
    const claims = await rawQuery<{ materialCode: string; section: string; status: string; kind: string }>(`SELECT * FROM "MaterialClaim"`);
    expect(claims).toHaveLength(18);
    expect(claims.every((c) => c.status === "DRAFT" && c.kind === "HEADLINE" && c.section)).toBe(true);
    expect(claims.filter((c) => c.materialCode === "BALI").map((c) => c.section).sort()).toEqual(["BACKING", "CLEANING", "EDGE", "FEATURES", "SURFACE", "TAGLINE"]);
    expect(await count("MaterialImage")).toBe(0);
    // History: every changed profile logged.
    expect(await count("MaterialProfileEvent")).toBeGreaterThanOrEqual(3);

    // Second import: nothing new.
    expect(await applyMaterialImport(ctx.editor, FIXTURE)).toMatchObject({ fields: 0, claims: 0 });
    expect(await count("MaterialClaim")).toBe(18);
    // Viewer cannot write; section is immutable like the text.
    await expect(applyMaterialImport(ctx.viewer, FIXTURE.replace("Gọn nhẹ - Đa dụng - Tinh tế", "Khác"))).rejects.toThrow();
    const one = (await ctx.founder.from("MaterialClaim").select("id").eq("section", "SURFACE").eq("materialCode", "BALI").single()).data!;
    expect((await ctx.founder.from("MaterialClaim").update({ section: "EDGE" }).eq("id", one.id)).error).not.toBeNull();
    await expect(setMaterialClaimStatus(ctx.editor, one.id, "APPROVED")).rejects.toThrow(/nhà sáng lập/);
    expect(await setMaterialClaimStatus(ctx.founder, one.id, "APPROVED")).toMatchObject({ status: "APPROVED" });
    await expect(applyMaterialImport(ctx.editor, "{ sai")).rejects.toThrow(/cú pháp/);
  });
});
