import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { candidateStorage } from "@/lib/storage/supabase";
import { approveBrief, generatePrompts, runBrief, runConcepts, selectConcept } from "@/modules/creative/engine";
import { createProject, getWorkspace } from "@/modules/creative/projects";
import type { ProjectInput } from "@/modules/creative/schemas";
import { confirmArtworkContext, createGenerationJob, loadApprovedContext, runGenerationStep } from "@/modules/artwork/engine";
import { signatureDerivative } from "@/modules/artwork/versions";
import { DEFAULT_SIGNATURE } from "@/modules/artwork/typography";
import { archiveMaster, buildPackage, filterLibrary, getMasterDetail, listCollections, loadLibrary, packageZip, recordExport, setPrintStatus, updateMasterMetadata, type LibraryDeps } from "@/modules/library/library";
import { checkAgainstSpec, productionDerivative, savePrintSpecs, type PrintSpec } from "@/modules/library/print-spec";
import { readZip } from "@/modules/library/zip";
import { approveVersion, revokeApproval, saveFounderEvaluation, saveHumanCheck } from "@/modules/quality/review";
import { runTechnicalQc } from "@/modules/quality/technical-qc";
import { updateSettings } from "@/modules/settings/settings";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => randomUUID();
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const CONFIRMED = { exactText: true, format: true, brief: true, references: true };
const single: ProjectInput = {
  name: "Thảm Kho", productLineCode: "SEASONAL", collectionName: "Tết 2027", theme: "Dê con", productType: "SINGLE_MAT", artworkCount: 1,
  exactTexts: ["Dê mang lộc về"], shape: "RECTANGLE", widthCm: 60, heightCm: 40, aspectRatio: "3:2", qualityTarget: 95,
};
const combo3: ProjectInput = { ...single, name: "Combo 3 Kho", productType: "COMBO_3", artworkCount: 3, exactTexts: ["An khang", "Thịnh vượng", "Vạn sự như ý"] };

async function approvedProject(input: ProjectInput = single) {
  const p = await createProject(ctx.founder, input);
  await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
  await selectConcept(ctx.founder, (await getWorkspace(ctx.founder, p.id)).concepts[0]!.id, "Hợp");
  await runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
  await approveBrief(ctx.founder, (await getWorkspace(ctx.founder, p.id)).briefs[0]!.id);
  await generatePrompts(ctx.founder, p.id);
  return loadApprovedContext(ctx.founder, p.id);
}

/** Mock candidate → signature → QC → human checks → founder evaluation (ready for approval). Returns the version id. */
async function readyVersion(projectId: string, planId: string) {
  const conf = await confirmArtworkContext(ctx.founder, { projectId, planId, typographyMode: "AI_TEXT", referenceIds: [], referenceVersionIds: [], notes: null, confirmed: CONFIRMED });
  const job = await createGenerationJob(ctx.founder, { confirmationId: conf.id, mode: "SINGLE", counts: { MOCK: 1 }, requestKey: key(), confirmPaid: false, acknowledgeRatio: true });
  await runGenerationStep(ctx.founder, job.id);
  const { data: v1 } = await ctx.founder.from("ArtworkVersion").select("id").eq("artworkPlanId", planId).order("createdAt", { ascending: false }).limit(1).single();
  const r = await signatureDerivative(ctx.founder, { versionId: v1!.id, spec: DEFAULT_SIGNATURE, preview: false, confirmNoExisting: true, requestKey: key() });
  const vid = (r as { version: { id: string } }).version.id;
  await runTechnicalQc(ctx.founder, vid);
  for (const k of ["EXACT_TEXT", "VISUAL_DEFECTS"] as const) await saveHumanCheck(ctx.founder, { versionId: vid, checkKey: k, status: "PASS", note: null });
  await saveFounderEvaluation(ctx.founder, { versionId: vid, aestheticScore: 97, commercialScore: 96, confidence: "HIGH", firstImpression: "ghi chú riêng của nhà sáng lập", positiveSignals: [], negativeSignals: [], commercialRationale: null, recommendations: null, decision: "APPROVE", comments: "BÍ MẬT NỘI BỘ", aiScoresVisible: false });
  return vid;
}
const approve = (vid: string) => approveVersion(ctx.founder, { versionId: vid, requestKey: key(), notes: null, overrideReason: null, confirmed: true });
const approvedArtwork = async (projectId: string, planId: string) => approve(await readyVersion(projectId, planId));

describe("Master Artwork Library (derived from Phase 04 approvals)", () => {
  it("an approval creates a library record with a stable, database-assigned code; metadata edits keep the code", async () => {
    const a = await approvedProject();
    const ap = await approvedArtwork(a.project.id, a.plans[0]!.id);
    const lib = await loadLibrary(ctx.founder);
    expect(lib).toHaveLength(1);
    const m = lib[0]!;
    expect(m).toMatchObject({ code: "HM-SEASONAL-0001", status: "ACTIVE", currentApprovalId: ap.id, printStatus: "DIGITAL_QC_PASSED", collectionId: null });
    expect(m.approval!.founder).toMatchObject({ aestheticScore: 97, commercialScore: 96 });
    const up = await updateMasterMetadata(ctx.founder, { id: m.id, title: "Dê con mang lộc", style: "Hoạt hình", tags: ["Tết", "dê", "Tết"] });
    expect(up).toMatchObject({ code: "HM-SEASONAL-0001", title: "Dê con mang lộc" });
    expect([...up!.tags].sort()).toEqual(["dê", "Tết"].sort());
    expect((await ctx.founder.from("MasterArtwork").update({ code: "HM-X-0001" }).eq("id", m.id)).error).not.toBeNull();
    expect((await ctx.founder.from("MasterArtwork").delete().eq("id", m.id).select("id")).data ?? []).toHaveLength(0);
    // Search / filters.
    const all = await loadLibrary(ctx.founder);
    expect(filterLibrary(all, { q: "mang lộc" }).total).toBe(1);
    expect(filterLibrary(all, { line: "KIDS" }).total).toBe(0);
    expect(filterLibrary(all, { tag: "tết", minScore: 96 }).total).toBe(1);
    expect(filterLibrary(all, { minScore: 99 }).total).toBe(0);
  });

  it("identifiers are unique under concurrent approvals and per product line", async () => {
    const a = await approvedProject(combo3);
    const ready: string[] = [];
    for (const p of a.plans) ready.push(await readyVersion(a.project.id, p.id));
    await Promise.all(ready.map(approve));
    const codes = (await loadLibrary(ctx.founder)).map((m) => m.code).sort();
    expect(codes).toEqual(["HM-SEASONAL-0001", "HM-SEASONAL-0002", "HM-SEASONAL-0003"]);
    const cols = await listCollections(ctx.founder);
    expect(cols).toHaveLength(1);
    expect(cols[0]).toMatchObject({ code: "HM-CB-0001", expectedCount: 3, approved: 3, complete: true });
  });

  it("revocation clears the pointer (history kept); a new approved version re-uses the same code and resets print status", async () => {
    const a = await approvedProject();
    const ap1 = await approvedArtwork(a.project.id, a.plans[0]!.id);
    let m = (await loadLibrary(ctx.founder))[0]!;
    await setPrintStatus(ctx.founder, { id: m.id, status: "PRINT_SPEC_CHECKED", note: null });
    await expect(setPrintStatus(ctx.founder, { id: m.id, status: "PRINT_SAMPLE_APPROVED", note: "" })).rejects.toThrow(/bằng chứng/);
    await revokeApproval(ctx.founder, { approvalId: ap1.id, reason: "Sửa màu" });
    m = (await loadLibrary(ctx.founder))[0]!;
    expect(m).toMatchObject({ status: "REVOKED", currentApprovalId: null, statusReason: "Sửa màu" });
    await expect(recordExport(ctx.founder, { kind: "ORIGINAL", profile: "EXTERNAL", masterId: m.id, files: [], status: "COMPLETED" })).rejects.toThrow(/không ở trạng thái đã phê duyệt/);
    const ap2 = await approvedArtwork(a.project.id, a.plans[0]!.id);
    m = (await loadLibrary(ctx.founder))[0]!;
    expect(m).toMatchObject({ code: "HM-SEASONAL-0001", status: "ACTIVE", currentApprovalId: ap2.id, printStatus: "DIGITAL_QC_PASSED" });
    const d = await getMasterDetail(ctx.founder, m.code);
    expect(d!.approvals.map((x) => x.status).sort()).toEqual(["ACTIVE", "REVOKED"]);
    expect(d!.events.map((e) => e.action)).toEqual(expect.arrayContaining(["APPROVED", "REVOKED", "NEW_APPROVED_VERSION", "PRINT_STATUS"]));
    await archiveMaster(ctx.founder, { id: m.id, archive: true, reason: "Ngừng bán" });
    expect(filterLibrary(await loadLibrary(ctx.founder), {}).total).toBe(0);
    expect(filterLibrary(await loadLibrary(ctx.founder), { status: "ARCHIVED" }).total).toBe(1);
  });
});

describe("exports and handover packages", () => {
  it("collection package: blocked while incomplete, then files + manifest + checksums match; external profile has no private notes", async () => {
    const a = await approvedProject(combo3);
    await approvedArtwork(a.project.id, a.plans[0]!.id);
    await approvedArtwork(a.project.id, a.plans[1]!.id);
    await expect(buildPackage(ctx.founder, { collectionCode: "HM-CB-0001", profile: "EXTERNAL", kind: "COLLECTION_PACKAGE" })).rejects.toThrow(/2\/3/);
    const { data: failed } = await ctx.founder.from("ArtworkExportEvent").select("status, errorMessage").single();
    expect(failed).toMatchObject({ status: "FAILED" });
    await approvedArtwork(a.project.id, a.plans[2]!.id);
    const { zip, manifest } = await packageZip(ctx.founder, { collectionCode: "HM-CB-0001", profile: "EXTERNAL", kind: "HANDOVER" }, 50 * 1048576);
    const entries = readZip(zip);
    const art = entries.filter((e) => e.path.includes("/artworks/"));
    expect(art).toHaveLength(3);
    expect(manifest.approved_artwork_count).toBe(3);
    for (const m of manifest.artworks) {
      const f = entries.find((e) => e.path === `HM-CB-0001/${m.filename}`)!;
      expect(sha(f.data)).toBe(m.sha256);
      expect(f.data.length).toBe(m.file_size_bytes);
    }
    expect(manifest.artworks.map((x) => x.exact_text)).toEqual(["An khang", "Thịnh vượng", "Vạn sự như ý"]);
    const names = entries.map((e) => e.path);
    expect(names).toContain("HM-CB-0001/manifest.json");
    expect(names).toContain("HM-CB-0001/README.md");
    expect(names).not.toContain("HM-CB-0001/quality-summary.json");
    expect(zip.toString("utf8")).not.toContain("BÍ MẬT NỘI BỘ");
    const internal = await buildPackage(ctx.founder, { collectionCode: "HM-CB-0001", profile: "INTERNAL", kind: "COLLECTION_PACKAGE" });
    expect(internal.files.map((f) => f.path)).toContain("quality-summary.json");
    const { data: ev } = await ctx.founder.from("ArtworkExportEvent").select("status, kind").eq("status", "COMPLETED");
    expect(ev).toEqual([{ status: "COMPLETED", kind: "HANDOVER" }]);
  });

  it("refuses a package whose stored original no longer matches the approved checksum, and oversize ZIPs", async () => {
    const a = await approvedProject();
    await approvedArtwork(a.project.id, a.plans[0]!.id);
    const tampered: LibraryDeps = {
      candidateStorage: (c) => {
        const s = candidateStorage(c);
        s.get = async () => Buffer.from("tampered");
        return s;
      },
    };
    await expect(buildPackage(ctx.founder, { masterCode: "HM-SEASONAL-0001", profile: "EXTERNAL", kind: "HANDOVER" }, tampered)).rejects.toThrow(/Checksum/);
    await expect(packageZip(ctx.founder, { masterCode: "HM-SEASONAL-0001", profile: "EXTERNAL", kind: "HANDOVER" }, 10)).rejects.toThrow(/vượt giới hạn/);
  });

  it("print specification check and production derivative never upscale or stretch", async () => {
    const spec: PrintSpec = { id: "s1", name: "Nhà in A", material: "BALI", widthCm: 60, heightCm: 40, pixelWidth: 1200, pixelHeight: 800, targetDpi: 50, fileFormat: "PNG", colorProfile: "sRGB", safeMarginMm: 10, bleedMm: 0, maxFileMb: 30, notes: null };
    expect(checkAgainstSpec({ width: 1536, height: 1024, bytes: 1000, mime: "image/png" }, { widthCm: 60, heightCm: 40 }, spec).ok).toBe(true);
    expect(checkAgainstSpec({ width: 900, height: 600, bytes: 1000, mime: "image/png" }, { widthCm: 60, heightCm: 40 }, spec).ok).toBe(false);
    const big = await sharp({ create: { width: 1536, height: 1024, channels: 3, background: "#B3121B" } }).png().toBuffer();
    const out = await productionDerivative(big, spec);
    const meta = await sharp(out.data).metadata();
    expect([meta.width, meta.height, meta.density]).toEqual([1200, 800, 50]);
    const small = await sharp({ create: { width: 600, height: 400, channels: 3, background: "#000" } }).png().toBuffer();
    await expect(productionDerivative(small, spec)).rejects.toThrow(/Không phóng to/);
    await expect(productionDerivative(big, { ...spec, colorProfile: "CMYK" })).rejects.toThrow(/CMYK/);
    await savePrintSpecs(ctx.founder, [spec]);
    await expect(savePrintSpecs(ctx.editor, [spec])).rejects.toThrow();
  });
});

describe("roles (FOUNDER / EDITOR / VIEWER) and access control", () => {
  it("viewer reads but cannot write, consume budget, approve or export; staff cannot change protected settings", async () => {
    const a = await approvedProject();
    await approvedArtwork(a.project.id, a.plans[0]!.id);
    const m = (await loadLibrary(ctx.founder))[0]!;
    expect((await loadLibrary(ctx.viewer)).map((x) => x.code)).toEqual(["HM-SEASONAL-0001"]);
    await expect(createProject(ctx.viewer, { ...single, name: "Viewer" })).rejects.toThrow();
    const { error: budget } = await ctx.viewer.rpc("reserve_ai_usage", { p_provider: "MOCK", p_model: "", p_operation: "X", p_project_id: a.project.id, p_request_key: key(), p_estimated_cost_vnd: 0 });
    expect(budget).not.toBeNull();
    await expect(updateMasterMetadata(ctx.viewer, { id: m.id, title: "x", style: null, tags: [] })).rejects.toThrow();
    await expect(updateMasterMetadata(ctx.editor, { id: m.id, title: "x", style: null, tags: [] })).rejects.toThrow();
    await expect(recordExport(ctx.editor, { kind: "ORIGINAL", profile: "INTERNAL", masterId: m.id, files: [], status: "COMPLETED" })).rejects.toThrow();
    const up = await ctx.viewer.storage.from("homies-candidates").upload(`x/${key()}.png`, Buffer.from("x"), { contentType: "image/png" });
    expect(up.error).not.toBeNull();
    await expect(updateSettings(ctx.editor, { monthlyAiBudgetVnd: 1, qualityTargetScore: 1, maxImageOperationsPerProject: 1 })).rejects.toThrow();
    const { data: setting } = await ctx.founder.from("ApplicationSetting").select("value").eq("key", "monthlyAiBudgetVnd").single();
    expect(setting!.value).toBe(2000000);
    // Editor (staff) can still create design projects; only a founder confirms rules.
    expect((await createProject(ctx.editor, { ...single, name: "Staff project" })).name).toBe("Staff project");
    const { data: rule } = await ctx.editor.rpc("create_rule", { p_statement: "Quy tắc thử", p_rationale: "x" }).single();
    expect((await ctx.editor.rpc("set_rule_status", { p_rule_code: rule!.ruleCode, p_status: "CONFIRMED" })).error).not.toBeNull();
    // Unauthenticated users cannot read the library or images.
    expect(((await anonClient().from("MasterArtwork").select("id")).data ?? []).length).toBe(0);
    expect((await anonClient().storage.from("homies-candidates").download(m.approval!.version.storageKey)).error).not.toBeNull();
  });
});
