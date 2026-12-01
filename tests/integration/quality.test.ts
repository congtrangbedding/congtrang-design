import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { candidateStorage } from "@/lib/storage/supabase";
import type { HomiesClient } from "@/lib/supabase/types";
import { approveBrief, generatePrompts, runBrief, runConcepts, selectConcept } from "@/modules/creative/engine";
import { createProject, getWorkspace } from "@/modules/creative/projects";
import type { ProjectInput } from "@/modules/creative/schemas";
import { updateAiSettings } from "@/modules/creative/ai-settings";
import { confirmArtworkContext, createGenerationJob, loadApprovedContext, runGenerationStep, type EngineDeps } from "@/modules/artwork/engine";
import { candidateAction, importManualImage, signatureDerivative, textLayerDerivative } from "@/modules/artwork/versions";
import { DEFAULT_SIGNATURE } from "@/modules/artwork/typography";
import { compareEvaluations } from "@/modules/quality/analysis";
import { importManualEvaluation, mockEvaluation, runAiEvaluation, runCrossCheck, type EvalDeps } from "@/modules/quality/evaluate";
import { advanceQualityLoop, startQualityLoop } from "@/modules/quality/loop";
import { loadAlignment } from "@/modules/quality/metrics";
import type { VisionEvaluationProvider, VisionRequest } from "@/modules/quality/providers";
import {
  approvalGate,
  approveCollection,
  approveVersion,
  promoteToGolden,
  revokeApproval,
  saveFounderEvaluation,
  saveHumanCheck,
  savePairwisePreference,
} from "@/modules/quality/review";
import { createRubricVersion, setRubricStatus } from "@/modules/quality/rubric";
import { proposeRulesFromArtworkEvaluations } from "@/modules/quality/rules";
import { updateQualitySettings, DEFAULT_QUALITY_SETTINGS } from "@/modules/quality/settings";
import { runTechnicalQc } from "@/modules/quality/technical-qc";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { adminClient, rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => randomUUID();
const CONFIRMED = { exactText: true, format: true, brief: true, references: true };

const single: ProjectInput = {
  name: "Thảm Tết QC",
  productLineCode: "SEASONAL",
  collectionName: "Tết Đinh Mùi 2027",
  theme: "Dê con mang lộc",
  productType: "SINGLE_MAT",
  artworkCount: 1,
  exactTexts: ["Dê mang lộc về"],
  shape: "RECTANGLE",
  widthCm: 60,
  heightCm: 40,
  aspectRatio: "3:2",
  qualityTarget: 95,
};
const combo: ProjectInput = { ...single, name: "Combo 2 QC", productType: "COMBO_2", artworkCount: 2, exactTexts: ["An khang thịnh vượng", "Vạn sự như ý"] };

async function approvedProject(input: ProjectInput = single) {
  const p = await createProject(ctx.founder, input);
  await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
  await selectConcept(ctx.founder, (await getWorkspace(ctx.founder, p.id)).concepts[0]!.id, "Hợp mùa Tết");
  await runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
  await approveBrief(ctx.founder, (await getWorkspace(ctx.founder, p.id)).briefs[0]!.id);
  await generatePrompts(ctx.founder, p.id);
  return loadApprovedContext(ctx.founder, p.id);
}

/** Real stored MOCK candidate (1536×1024 PNG) for one artwork plan; returns its version row. */
async function mockVersion(projectId: string, planId: string, deps: EngineDeps = {}) {
  const conf = await confirmArtworkContext(ctx.founder, { projectId, planId, typographyMode: "AI_TEXT", referenceIds: [], referenceVersionIds: [], notes: null, confirmed: CONFIRMED });
  const job = await createGenerationJob(ctx.founder, { confirmationId: conf.id, mode: "SINGLE", counts: { MOCK: 1 }, requestKey: key(), confirmPaid: false, acknowledgeRatio: true }, deps);
  await runGenerationStep(ctx.founder, job.id, deps);
  const { data } = await ctx.founder.from("ArtworkVersion").select("*").eq("artworkPlanId", planId).order("createdAt", { ascending: false }).limit(1).single();
  return data!;
}

async function withSignature(versionId: string) {
  const r = await signatureDerivative(ctx.founder, { versionId, spec: DEFAULT_SIGNATURE, preview: false, confirmNoExisting: true, requestKey: key() });
  return (r as { version: { id: string } }).version.id;
}

async function confirmHuman(versionId: string) {
  await saveHumanCheck(ctx.founder, { versionId, checkKey: "EXACT_TEXT", status: "PASS", note: null });
  await saveHumanCheck(ctx.founder, { versionId, checkKey: "VISUAL_DEFECTS", status: "PASS", note: null });
}

const founderEval = (versionId: string, over: Partial<Parameters<typeof saveFounderEvaluation>[1]> = {}) =>
  saveFounderEvaluation(ctx.founder, {
    versionId,
    aestheticScore: 97,
    commercialScore: 96,
    confidence: "VERY_HIGH",
    firstImpression: "màu sắc bắt mắt ngay cái nhìn đầu tiên",
    positiveSignals: ["Eye-catching colors"],
    negativeSignals: [],
    commercialRationale: "Hợp mùa Tết",
    recommendations: null,
    decision: "APPROVE",
    comments: "nhân vật dễ thương, chữ rõ",
    aiScoresVisible: false,
    ...over,
  });

/** Version that satisfies every gate condition (QC + human checks + founder approval decision). */
async function readyVersion(projectId?: string, planId?: string) {
  const a = projectId ? null : await approvedProject();
  const pid = projectId ?? a!.project.id;
  const plid = planId ?? a!.plans[0]!.id;
  const v1 = await mockVersion(pid, plid);
  const vid = await withSignature(v1.id);
  await runTechnicalQc(ctx.founder, vid);
  await confirmHuman(vid);
  await founderEval(vid);
  return { versionId: vid, projectId: pid, planId: plid, firstVersionId: v1.id };
}

/** Fake vision provider with a scripted output; records requests. Never touches the network. */
function scriptedVision(id: "OPENAI" | "GEMINI" | "MOCK", output: (req: VisionRequest) => unknown, opts: { paid?: boolean; text?: string } = {}) {
  const requests: VisionRequest[] = [];
  const p: VisionEvaluationProvider = {
    id,
    model: `${id.toLowerCase()}-fake-vision`,
    isPaid: opts.paid ?? id !== "MOCK",
    notConfiguredReason: null,
    async evaluate(req) {
      requests.push(req);
      return { text: opts.text ?? JSON.stringify(output(req)), model: `${id.toLowerCase()}-fake-vision`, inputTokens: 2000, outputTokens: 800 };
    },
  };
  return { p, requests };
}

async function pricedProviders() {
  await updateAiSettings(ctx.founder, { openai: { model: "fake-o", inputVndPer1M: 50_000, outputVndPer1M: 200_000 }, gemini: { model: "fake-g", inputVndPer1M: 40_000, outputVndPer1M: 150_000 } });
}

const versionRow = async (id: string) => (await ctx.founder.from("ArtworkVersion").select("*").eq("id", id).single()).data!;

// ---------------------------------------------------------------------------
describe("deterministic technical QC on actual stored images", () => {
  it("measures the real file: mandatory checks pass, text needs a human, print stays NOT_CHECKED", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const r = await runTechnicalQc(ctx.founder, v.id);
    const items = r.checks as { key: string; status: string; actual: string | null }[];
    const st = (k: string) => items.find((i) => i.key === k)?.status;
    for (const k of ["file_exists", "file_integrity", "decode", "mime_type", "format", "file_size", "dimensions", "aspect_ratio", "orientation", "artwork_identifier", "brief_linkage", "version_integrity", "storage", "expected_count"]) expect(st(k), k).toBe("PASS");
    expect(st("exact_text")).toBe("REQUIRES_HUMAN_REVIEW");
    expect(st("homies_signature")).toBe("REQUIRES_HUMAN_REVIEW");
    expect(st("print_physical")).toBe("NOT_CHECKED");
    expect(r.status).toBe("REQUIRES_HUMAN_REVIEW");
    expect(r.sha256).toBe(v.sha256);
    expect(items.find((i) => i.key === "dimensions")!.actual).toBe(`${v.width}×${v.height} px`);
  });

  it("fails a wrong aspect ratio without resizing the image", async () => {
    const a = await approvedProject();
    await confirmArtworkContext(ctx.founder, { projectId: a.project.id, planId: a.plans[0]!.id, typographyMode: "AI_TEXT", referenceIds: [], referenceVersionIds: [], notes: null, confirmed: CONFIRMED });
    const square = await sharp({ create: { width: 1200, height: 1200, channels: 3, background: { r: 200, g: 30, b: 40 } } }).png().toBuffer();
    const { version } = await importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: square, externalSource: "ChatGPT", model: null, notes: null });
    const r = await runTechnicalQc(ctx.founder, version.id);
    const items = r.checks as { key: string; status: string }[];
    expect(items.find((i) => i.key === "aspect_ratio")!.status).toBe("FAIL");
    expect(r.status).toBe("FAIL");
    expect((await versionRow(version.id)).width).toBe(1200);
  });

  it("handles a missing original: FAIL + NOT_CHECKED, and AI evaluation is INCOMPLETE without any request", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const broken: EvalDeps = {
      candidateStorage: (c) => {
        const s = candidateStorage(c);
        s.get = async () => {
          throw new Error("object not found");
        };
        return s;
      },
    };
    const r = await runTechnicalQc(ctx.founder, v.id, broken);
    const items = r.checks as { key: string; status: string }[];
    expect(items.find((i) => i.key === "file_exists")!.status).toBe("FAIL");
    expect(items.find((i) => i.key === "decode")!.status).toBe("NOT_CHECKED");
    expect(r.status).toBe("FAIL");
    const { p, requests } = scriptedVision("MOCK", () => ({}));
    await expect(runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "MOCK", requestKey: key(), confirmPaid: false }, { ...broken, visionFactory: () => p })).rejects.toThrow(/CHƯA HOÀN TẤT/);
    expect(requests).toHaveLength(0);
    const { data: ev } = await ctx.founder.from("ArtworkAiEvaluation").select("status, aestheticScore, incompleteReason").eq("versionId", v.id).single();
    expect(ev).toMatchObject({ status: "INCOMPLETE", aestheticScore: null });
    const { data: usage } = await ctx.founder.from("AiUsageLog").select("id").like("operation", "QUALITY_EVAL%");
    expect(usage).toHaveLength(0);
  });

  it("text layer + signature: metadata matches (still needs eyes), signature PASS deterministically", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const t = await textLayerDerivative(ctx.founder, { versionId: v.id, preview: false, requestKey: key(), spec: { text: "Dê mang lộc về", fontId: "lobster", sizePct: 10, color: "#FFFFFF", align: "centre", xPct: 50, yPct: 20, lineSpacingPct: 0, maxWidthPct: 80, outlineColor: null, outlinePx: 0 } });
    const sig = await withSignature((t as { version: { id: string } }).version.id);
    const r = await runTechnicalQc(ctx.founder, sig);
    const items = r.checks as { key: string; status: string; actual: string | null }[];
    expect(r.textMethod).toBe("TEXT_LAYER");
    expect(items.find((i) => i.key === "exact_text")).toMatchObject({ status: "REQUIRES_HUMAN_REVIEW", actual: "Dê mang lộc về" });
    expect(items.find((i) => i.key === "homies_signature")!.status).toBe("PASS");
  });
});

// ---------------------------------------------------------------------------
describe("AI visual evaluation (mock + simulated paid providers; no network)", () => {
  it("evaluates the actual image with the Seasonal rubric and records the exact knowledge context", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const { p, requests } = scriptedVision("MOCK", (req) => req.mock!());
    const e = await runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "MOCK", requestKey: key(), confirmPaid: false }, { visionFactory: () => p });
    expect(e.status).toBe("COMPLETED");
    expect(e.provider).toBe("MOCK");
    expect(e.rubricVersion).toBe("v0.1");
    const crit = e.criteria as { key: string; score: number; max: number }[];
    expect(crit).toHaveLength(9);
    expect(e.rubricTotal).toBe(crit.reduce((s, c) => s + c.score, 0));
    for (const c of crit) expect(c.score).toBeLessThanOrEqual(c.max);
    const kc = e.knowledgeContext as { references: { goldenCode: string | null; imageProvided: boolean }[]; missingReferenceImages: { title: string }[] };
    expect(kc.references.some((r) => r.goldenCode === "HM-GOLDEN-SEASONAL-001")).toBe(true);
    expect(kc.missingReferenceImages.map((m) => m.title)).toContain("Dê mang lộc về");
    // The real candidate image is sent first; no founder or other AI score leaks into the first assessment.
    expect(requests[0]!.images[0]!.role).toBe("CANDIDATE");
    expect(Buffer.from(requests[0]!.images[0]!.base64, "base64").subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(requests[0]!.user).not.toMatch(/qualityTarget|targetScore|95\/100/);
  });

  it("rejects an invalid provider response (saved as INCOMPLETE, no scores) and criterion scores above the maximum", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const bad = scriptedVision("MOCK", () => ({}), { text: "not json" });
    await expect(runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "MOCK", requestKey: key(), confirmPaid: false }, { visionFactory: () => bad.p })).rejects.toThrow(/JSON/);
    const over = scriptedVision("MOCK", () => {
      const m = mockEvaluation(v, { id: "x", version: "v0.1", status: "PROPOSED", notes: null, criteria: [{ key: "firstImpression", label: "First impression", weight: 20 }] });
      return { ...m, criteria: [{ key: "firstImpression", score: 25, evidence: "x" }] };
    });
    await expect(runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "MOCK", requestKey: key(), confirmPaid: false }, { visionFactory: () => over.p })).rejects.toThrow(/0 đến 20|đúng 1 điểm/);
    const { data } = await ctx.founder.from("ArtworkAiEvaluation").select("status, aestheticScore").eq("versionId", v.id);
    expect(data!.every((d) => d.status === "INCOMPLETE" && d.aestheticScore === null)).toBe(true);
  });

  it("paid evaluation requires configured prices and explicit confirmation before any reservation", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const paid = scriptedVision("OPENAI", (req) => req.mock!());
    await expect(runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, { visionFactory: () => paid.p })).rejects.toThrow(/giá/);
    await pricedProviders();
    await expect(runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "OPENAI", requestKey: key(), confirmPaid: false }, { visionFactory: () => paid.p })).rejects.toThrow(/tích xác nhận/);
    expect(paid.requests).toHaveLength(0);
    const e = await runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, { visionFactory: () => paid.p });
    const { data: u } = await ctx.founder.from("AiUsageLog").select("*").eq("id", e.usageLogId!).single();
    expect(u).toMatchObject({ status: "SUCCEEDED", costStatus: "ACTUAL", operation: "QUALITY_EVAL_OPENAI" });
    expect(u!.actualCostVnd).toBe(Math.ceil((2000 * 50_000 + 800 * 200_000) / 1_000_000));
  });

  it("an ambiguous (timeout) outcome is recorded as possibly charged and never retried", async () => {
    await pricedProviders();
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    let calls = 0;
    const timeout: VisionEvaluationProvider = { id: "GEMINI", model: "fake-g", isPaid: true, notConfiguredReason: null, evaluate: async () => { calls++; throw Object.assign(new Error("Request timed out."), { name: "APIConnectionTimeoutError" }); } };
    await expect(runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "GEMINI", requestKey: key(), confirmPaid: true }, { visionFactory: () => timeout })).rejects.toThrow(/không tự gửi lại/i);
    expect(calls).toBe(1);
    const { data } = await ctx.founder.from("AiUsageLog").select("status, chargeAssumed, errorCode").eq("operation", "QUALITY_EVAL_GEMINI").single();
    // Hotfix: unknown outcome stays PENDING (estimate counted in the budget) until a founder reconciles it.
    expect(data).toMatchObject({ status: "PENDING", chargeAssumed: false, errorCode: "UNKNOWN_OUTCOME" });
  });

  it("premium cross-check: two independent evaluations, disagreement flagged (no averaging)", async () => {
    await pricedProviders();
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const o = scriptedVision("OPENAI", (req) => ({ ...(req.mock!() as object), aestheticScore: 90, commercialScore: 88 }));
    const g = scriptedVision("GEMINI", (req) => ({ ...(req.mock!() as object), aestheticScore: 78, commercialScore: 85 }));
    const r = await runCrossCheck(ctx.founder, { versionId: v.id, providers: ["OPENAI", "GEMINI"], requestKey: key(), confirmPaid: true }, { visionFactory: (id) => (id === "OPENAI" ? o.p : g.p) });
    expect(r.evaluations.map((e) => e.mode)).toEqual(["PREMIUM", "PREMIUM"]);
    expect(new Set(r.evaluations.map((e) => e.crossCheckKey)).size).toBe(1);
    // Same context for both; the second request does not contain the first assessment.
    expect(g.requests[0]!.user).toBe(o.requests[0]!.user);
    expect(g.requests[0]!.user).not.toMatch(/aestheticScore|commercialScore|aesthetic 90/);
    const cmp = compareEvaluations(r.evaluations[0]!, r.evaluations[1]!, 8);
    expect(cmp.aestheticDiff).toBe(12);
    expect(cmp.flagged).toBe(true);
    expect(r.evaluations.map((e) => e.aestheticScore)).toEqual([90, 78]);
  });

  it("atomic budget: a project cost ceiling blocks the reservation before any call", async () => {
    await pricedProviders();
    await updateQualitySettings(ctx.founder, { ...DEFAULT_QUALITY_SETTINGS, maxCostPerProjectVnd: 1 });
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const paid = scriptedVision("OPENAI", (req) => req.mock!());
    await expect(runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, { visionFactory: () => paid.p })).rejects.toThrow(/trần chi phí/);
    expect(paid.requests).toHaveLength(0);
    const { data } = await ctx.founder.from("AiUsageLog").select("status, errorCode").eq("operation", "QUALITY_EVAL_OPENAI").single();
    expect(data).toMatchObject({ status: "BLOCKED", errorCode: "PROJECT_COST_LIMIT" });
  });

  it("concurrent paid evaluations cannot overspend the shared monthly budget", async () => {
    await pricedProviders();
    await ctx.founder.from("ApplicationSetting").upsert({ key: "monthlyAiBudgetVnd", value: 1500 }, { onConflict: "key" });
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const o = scriptedVision("OPENAI", (req) => req.mock!());
    const g = scriptedVision("GEMINI", (req) => req.mock!());
    const results = await Promise.allSettled([
      runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, { visionFactory: () => o.p }),
      runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "GEMINI", requestKey: key(), confirmPaid: true }, { visionFactory: () => g.p }),
    ]);
    const { data } = await ctx.founder.from("AiUsageLog").select("status, estimatedCostVnd").like("operation", "QUALITY_EVAL%");
    const reserved = data!.filter((d) => d.status !== "BLOCKED").reduce((s, d) => s + d.estimatedCostVnd, 0);
    expect(reserved).toBeLessThanOrEqual(1500);
    expect(results.some((r) => r.status === "rejected")).toBe(true);
  });

  it("manual import: validated like an API result and requires an attestation that the real image was attached", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const rubric = { id: "r", version: "v0.1", status: "PROPOSED", notes: null, criteria: [
      { key: "firstImpression", label: "", weight: 20 }, { key: "designDifferentiation", label: "", weight: 15 }, { key: "eyeCatchingColors", label: "", weight: 15 },
      { key: "marketTiming", label: "", weight: 15 }, { key: "composition", label: "", weight: 10 }, { key: "vietnamMarketFit", label: "", weight: 10 },
      { key: "artisticTypography", label: "", weight: 5 }, { key: "characterEmotion", label: "", weight: 5 }, { key: "commercialMessage", label: "", weight: 5 },
    ] };
    const json = JSON.stringify({ ...mockEvaluation(v, rubric), textCheck: { ...mockEvaluation(v, null).textCheck, detectedText: "Dê mang lộc vê", confidence: "MEDIUM" } });
    await expect(importManualEvaluation(ctx.founder, { versionId: v.id, rawJson: json, model: "gpt-x", externalSource: "ChatGPT", attestCandidateAttached: false })).rejects.toThrow(/đính kèm/);
    const e = await importManualEvaluation(ctx.founder, { versionId: v.id, rawJson: json, model: "gpt-x", externalSource: "ChatGPT", attestCandidateAttached: true });
    expect(e).toMatchObject({ provider: "MANUAL", mode: "MANUAL_IMPORT", status: "COMPLETED", usageLogId: null });
    const tc = (e.result as { textComparison: { matches: boolean; wrongDiacritics: { expected: string; actual: string }[] } }).textComparison;
    expect(tc.matches).toBe(false);
    expect(tc.wrongDiacritics[0]).toMatchObject({ expected: "ề", actual: "ê" });
  });
});

// ---------------------------------------------------------------------------
describe("founder evaluation, comparison and alignment", () => {
  it("requires explicit founder scores, persists them and never touches AI scores", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const ai = await runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "MOCK", requestKey: key(), confirmPaid: false });
    await expect(saveFounderEvaluation(ctx.founder, { versionId: v.id, confidence: "HIGH", positiveSignals: [], negativeSignals: [], decision: "UNDECIDED", aiScoresVisible: false, firstImpression: null, commercialRationale: null, recommendations: null, comments: null } as never)).rejects.toThrow(/chưa hợp lệ/);
    const f = await founderEval(v.id, { aestheticScore: 70, commercialScore: 72, positiveSignals: ["Eye-catching colors", "Màu Tết rực rỡ"] });
    expect(f).toMatchObject({ aestheticScore: 70, commercialScore: 72, sha256: v.sha256 });
    expect(f.positiveSignals).toContain("Màu Tết rực rỡ");
    const { data: again } = await ctx.founder.from("ArtworkAiEvaluation").select("aestheticScore").eq("id", ai.id).single();
    expect(again!.aestheticScore).toBe(ai.aestheticScore);
    const { error } = await ctx.founder.from("FounderArtworkEvaluation").update({ aestheticScore: 100 }).eq("id", f.id);
    expect(error).not.toBeNull();
  });

  it("blind pairwise preferences are stored with reasons; alignment reports insufficient data honestly", async () => {
    const a = await approvedProject();
    const v1 = await mockVersion(a.project.id, a.plans[0]!.id);
    const v2 = await mockVersion(a.project.id, a.plans[0]!.id);
    await expect(savePairwisePreference(ctx.founder, { versionAId: v1.id, versionBId: v2.id, preference: "A", reason: " ", blind: true })).rejects.toThrow(/lý do/);
    const p = await savePairwisePreference(ctx.founder, { versionAId: v1.id, versionBId: v2.id, preference: "A", reason: "Màu tươi hơn", blind: true });
    expect(p).toMatchObject({ preference: "A", blind: true });
    const al = await loadAlignment(ctx.founder);
    expect(al.enoughData).toBe(false);
    expect(al.overall.n).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe("final quality gate and approval", () => {
  it("lists blockers until every mandatory check is complete, then approves exactly that version", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    let g = await approvalGate(ctx.founder, v.id);
    expect(g.eligible).toBe(false);
    expect(g.blockers.join(" ")).toMatch(/Chưa chạy kiểm tra kỹ thuật/);
    expect(g.blockers.join(" ")).toMatch(/Chưa có đánh giá của nhà sáng lập/);
    await expect(approveVersion(ctx.founder, { versionId: v.id, requestKey: key(), notes: null, overrideReason: null, confirmed: true })).rejects.toThrow(/Chưa đủ điều kiện/);

    const ready = await readyVersion(a.project.id, a.plans[0]!.id);
    g = await approvalGate(ctx.founder, ready.versionId);
    expect(g).toMatchObject({ eligible: true, blockers: [], needsOverride: false });
    const rk = key();
    await expect(approveVersion(ctx.founder, { versionId: ready.versionId, requestKey: rk, notes: null, overrideReason: null, confirmed: false })).rejects.toThrow(/xác nhận/);
    const ap = await approveVersion(ctx.founder, { versionId: ready.versionId, requestKey: rk, notes: "Đẹp", overrideReason: null, confirmed: true });
    const ver = await versionRow(ready.versionId);
    expect(ap).toMatchObject({ versionId: ready.versionId, sha256: ver.sha256, storageKey: ver.storageKey, status: "ACTIVE", printValidation: "PENDING", qcReportId: g.qcReportId, founderEvaluationId: g.founderEvaluationId });
    expect(ap.humanCheckIds.length).toBeGreaterThanOrEqual(2);
    // Duplicate submission and a second approval for the same artwork are refused.
    await expect(approveVersion(ctx.founder, { versionId: ready.versionId, requestKey: rk, notes: null, overrideReason: null, confirmed: true })).rejects.toThrow(/đã được gửi/);
    await expect(approveVersion(ctx.founder, { versionId: ready.versionId, requestKey: key(), notes: null, overrideReason: null, confirmed: true })).rejects.toThrow(/đã có một phiên bản được phê duyệt/);
  });

  it("QC does not transfer to a new version: changing pixels makes the new version ineligible", async () => {
    const r = await readyVersion();
    expect((await approvalGate(ctx.founder, r.versionId)).eligible).toBe(true);
    const crop = await (await import("@/modules/artwork/versions")).cropPadDerivative(ctx.founder, { versionId: r.versionId, spec: { mode: "PAD", targetRatio: "3:2", gravity: "center", background: "#FFFFFF" }, preview: false, requestKey: key() });
    const v2 = (crop as { version: { id: string } }).version.id;
    const g2 = await approvalGate(ctx.founder, v2);
    expect(g2.eligible).toBe(false);
    expect(g2.blockers.join(" ")).toMatch(/Chưa chạy kiểm tra kỹ thuật/);
    expect(g2.blockers.join(" ")).toMatch(/Chưa có đánh giá của nhà sáng lập/);
  });

  it("blocks on confirmed wrong text, on a refinement decision, and when AI found a blocking defect after the visual check", async () => {
    const r = await readyVersion();
    await saveHumanCheck(ctx.founder, { versionId: r.versionId, checkKey: "EXACT_TEXT", status: "FAIL", note: "Thiếu dấu huyền ở “về”", observedText: "Dê mang lộc ve" });
    expect((await approvalGate(ctx.founder, r.versionId)).blockers.join(" ")).toMatch(/xác nhận là SAI/);
    await saveHumanCheck(ctx.founder, { versionId: r.versionId, checkKey: "EXACT_TEXT", status: "PASS", note: null });
    await founderEval(r.versionId, { decision: "NEEDS_REFINEMENT" });
    expect((await approvalGate(ctx.founder, r.versionId)).blockers.join(" ")).toMatch(/cần chỉnh sửa/);
    await founderEval(r.versionId);
    const v = await versionRow(r.versionId);
    const blocking = scriptedVision("MOCK", () => ({ ...mockEvaluation(v, null), technicalIssues: [{ issue: "Chữ bị cắt ở mép phải", severity: "BLOCKING", location: "mép phải" }] }));
    // Rubric criteria are required for SEASONAL: build them from the request's mock (valid) and add the blocking issue.
    blocking.p.evaluate = async (req) => ({ text: JSON.stringify({ ...(req.mock!() as object), technicalIssues: [{ issue: "Chữ bị cắt ở mép phải", severity: "BLOCKING", location: "mép phải" }] }), model: "m", inputTokens: null, outputTokens: null });
    await runAiEvaluation(ctx.founder, { versionId: r.versionId, providerId: "MOCK", requestKey: key(), confirmPaid: false }, { visionFactory: () => blocking.p });
    expect((await approvalGate(ctx.founder, r.versionId)).blockers.join(" ")).toMatch(/lỗi nghiêm trọng/);
    await saveHumanCheck(ctx.founder, { versionId: r.versionId, checkKey: "VISUAL_DEFECTS", status: "PASS", note: "Đã xem: chữ không bị cắt" });
    expect((await approvalGate(ctx.founder, r.versionId)).eligible).toBe(true);
  });

  it("founder may approve below the target only with a recorded override reason (AI score never required)", async () => {
    const a = await approvedProject();
    const v1 = await mockVersion(a.project.id, a.plans[0]!.id);
    const vid = await withSignature(v1.id);
    await runTechnicalQc(ctx.founder, vid);
    await confirmHuman(vid);
    await founderEval(vid, { aestheticScore: 88, commercialScore: 90 });
    const g = await approvalGate(ctx.founder, vid);
    expect(g).toMatchObject({ eligible: true, needsOverride: true });
    await expect(approveVersion(ctx.founder, { versionId: vid, requestKey: key(), notes: null, overrideReason: null, confirmed: true })).rejects.toThrow(/lý do phê duyệt vượt mục tiêu/);
    const ap = await approveVersion(ctx.founder, { versionId: vid, requestKey: key(), notes: null, overrideReason: "Mẫu thử thị trường", confirmed: true });
    expect(ap).toMatchObject({ overrideReason: "Mẫu thử thị trường", qualityTarget: 95 });
  });

  it("refuses unauthorised approval (editor, non-member) and direct-insert bypass of the gate", async () => {
    const r = await readyVersion();
    await expect(approveVersion(ctx.editor, { versionId: r.versionId, requestKey: key(), notes: null, overrideReason: null, confirmed: true })).rejects.toThrow();
    await expect(approveVersion(ctx.outsider, { versionId: r.versionId, requestKey: key(), notes: null, overrideReason: null, confirmed: true })).rejects.toThrow();
    // Direct insert of an approval for a version that is NOT ready (v1 has no QC/founder evaluation) is refused by the trigger.
    const v1 = await versionRow(r.firstVersionId);
    const { data: rep } = await ctx.founder.from("ArtworkQcReport").select("id").eq("versionId", r.versionId).single();
    const { data: fe } = await ctx.founder.from("FounderArtworkEvaluation").select("id").eq("versionId", r.versionId).limit(1).single();
    const { error } = await ctx.founder.from("ArtworkApproval").insert({
      versionId: v1.id, candidateId: v1.candidateId, artworkPlanId: v1.artworkPlanId, projectId: v1.projectId, briefId: (await ctx.founder.from("ArtworkPlan").select("briefId").eq("id", v1.artworkPlanId).single()).data!.briefId,
      sha256: v1.sha256, storageKey: v1.storageKey, qcReportId: rep!.id, founderEvaluationId: fe!.id, qualityTarget: 0, requestKey: key(),
    });
    expect(error?.message).toMatch(/Chưa đủ điều kiện/);
    expect((await ctx.founder.from("ArtworkApproval").select("id")).data).toHaveLength(0);
  });

  it("approved originals and approvals are protected; revocation needs a reason and is audited", async () => {
    const r = await readyVersion();
    const ap = await approveVersion(ctx.founder, { versionId: r.versionId, requestKey: key(), notes: null, overrideReason: null, confirmed: true });
    const v = await versionRow(r.versionId);
    expect((await ctx.founder.from("ArtworkApproval").update({ sha256: "0".repeat(64) }).eq("id", ap.id)).error).not.toBeNull();
    expect((await ctx.founder.from("ArtworkApproval").delete().eq("id", ap.id).select("id")).data ?? []).toHaveLength(0);
    expect((await ctx.founder.from("ArtworkVersion").delete().eq("id", v.id).select("id")).data ?? []).toHaveLength(0);
    await expect(candidateAction(ctx.founder, { candidateId: v.candidateId, action: "REJECT", reason: "thử" })).rejects.toThrow(/thu hồi phê duyệt/);
    await ctx.founder.storage.from("homies-candidates").remove([v.storageKey]);
    const still = await candidateStorage(ctx.founder).get(v.storageKey);
    expect(still.length).toBe(v.fileSizeBytes);
    await expect(revokeApproval(ctx.founder, { approvalId: ap.id, reason: " " })).rejects.toThrow(/lý do/);
    await expect(revokeApproval(ctx.editor, { approvalId: ap.id, reason: "x" })).rejects.toThrow();
    const rv = await revokeApproval(ctx.founder, { approvalId: ap.id, reason: "Phát hiện lỗi in thử" });
    expect(rv).toMatchObject({ status: "REVOKED", revokeReason: "Phát hiện lỗi in thử" });
    expect(rv.revokedAt).not.toBeNull();
    const again = await approveVersion(ctx.founder, { versionId: r.versionId, requestKey: key(), notes: null, overrideReason: null, confirmed: true });
    expect(again.id).not.toBe(ap.id);
    expect((await ctx.founder.from("ArtworkApproval").select("status")).data!.map((x) => x.status).sort()).toEqual(["ACTIVE", "REVOKED"]);
  });

  it("collection approval requires every artwork approved individually plus the consistency checklist", async () => {
    const a = await approvedProject(combo);
    expect(a.plans).toHaveLength(2);
    const checks = Object.fromEntries(["exactMessages", "characterConsistency", "paletteConsistency", "typographyConsistency", "decorativeConsistency", "brandConsistency", "individualVariation", "collectionIdentity"].map((k) => [k, "PASS" as const]));
    const r1 = await readyVersion(a.project.id, a.plans[0]!.id);
    const ap1 = await approveVersion(ctx.founder, { versionId: r1.versionId, requestKey: key(), notes: null, overrideReason: null, confirmed: true });
    await expect(approveCollection(ctx.founder, { briefId: a.brief.id, requestKey: key(), checks, notes: null })).rejects.toThrow(/chưa đầy đủ: 1\/2/);
    const r2 = await readyVersion(a.project.id, a.plans[1]!.id);
    await approveVersion(ctx.founder, { versionId: r2.versionId, requestKey: key(), notes: null, overrideReason: null, confirmed: true });
    await expect(approveCollection(ctx.founder, { briefId: a.brief.id, requestKey: key(), checks: { ...checks, paletteConsistency: "FAIL" }, notes: null })).rejects.toThrow(/paletteConsistency/);
    const col = await approveCollection(ctx.founder, { briefId: a.brief.id, requestKey: key(), checks, notes: null });
    expect(col.approvalIds).toHaveLength(2);
    await revokeApproval(ctx.founder, { approvalId: ap1.id, reason: "Sửa lại artwork 1" });
    const { data } = await ctx.founder.from("CollectionApproval").select("status").eq("id", col.id).single();
    expect(data!.status).toBe("REVOKED");
  });

  it("golden promotion: explicit, approved versions only, re-uses the original, records the founder evaluation", async () => {
    const r = await readyVersion();
    const suggestion = { aesthetic: 95, commercial: 95, minConfidence: "HIGH" as const };
    await expect(promoteToGolden(ctx.founder, { versionId: r.versionId, title: "Dê con", style: null, reason: "Đẹp", confirmed: true, suggestion })).rejects.toThrow(/đang được phê duyệt/);
    await approveVersion(ctx.founder, { versionId: r.versionId, requestKey: key(), notes: null, overrideReason: null, confirmed: true });
    await expect(promoteToGolden(ctx.founder, { versionId: r.versionId, title: "Dê con", style: null, reason: "Đẹp", confirmed: false, suggestion })).rejects.toThrow(/xác nhận/);
    const g = await promoteToGolden(ctx.founder, { versionId: r.versionId, title: "Dê con mang lộc", style: "Hoạt hình", reason: "Ấn tượng đầu tiên mạnh", confirmed: true, suggestion });
    expect(g).toMatchObject({ meetsSuggestion: true, productLineCode: "SEASONAL" });
    const v = await versionRow(r.versionId);
    const { data: ref } = await ctx.founder.from("ReferenceArtwork").select("*, evaluations:ExpertEvaluation(*)").eq("id", g.referenceId).single();
    expect(ref).toMatchObject({ classification: "GOLDEN_REFERENCE", goldenCode: "HM-GOLDEN-SEASONAL-002", storageKey: v.storageKey, sha256: v.sha256, sourceArtworkVersionId: v.id, imageStatus: "UPLOADED" });
    expect(ref!.evaluations[0]).toMatchObject({ evaluatorType: "FOUNDER", aestheticScore: 97, commercialScore: 96 });
    await expect(promoteToGolden(ctx.founder, { versionId: r.versionId, title: "x", style: null, reason: "x", confirmed: true, suggestion })).rejects.toThrow();
    const { data: original } = await ctx.founder.from("ReferenceArtwork").select("goldenCode").eq("goldenCode", "HM-GOLDEN-SEASONAL-001").single();
    expect(original).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe("rubric versions, expert rules and the bounded quality loop", () => {
  it("creates DRAFT rubric versions with validated weights; activation is founder-only and preserves history", async () => {
    const criteria = [{ key: "warmth", label: "Ấm áp", weight: 60 }, { key: "practical", label: "Thực dụng", weight: 40 }];
    await expect(createRubricVersion(ctx.founder, { productLineCode: "FAMILY", version: "v0.1", criteria: [{ ...criteria[0]!, weight: 50 }, criteria[1]!], notes: null })).rejects.toThrow(/100/);
    const r1 = await createRubricVersion(ctx.founder, { productLineCode: "FAMILY", version: "v0.1", criteria, notes: "Nháp" });
    expect(r1.status).toBe("PROPOSED");
    await expect(setRubricStatus(ctx.editor, r1.id, "ACTIVE")).rejects.toThrow();
    await setRubricStatus(ctx.founder, r1.id, "ACTIVE");
    const r2 = await createRubricVersion(ctx.founder, { productLineCode: "FAMILY", version: "v0.2", criteria, notes: null });
    await setRubricStatus(ctx.founder, r2.id, "ACTIVE");
    const { data } = await ctx.founder.from("EvaluationRubric").select("version, status").eq("productLineId", r1.productLineId).order("version");
    expect(data).toEqual([{ version: "v0.1", status: "RETIRED" }, { version: "v0.2", status: "ACTIVE" }]);
    expect((await ctx.founder.from("EvaluationRubric").update({ criteria: [] }).eq("id", r2.id)).error).not.toBeNull();
    const { data: seasonal } = await ctx.founder.from("EvaluationRubric").select("version, status, criteria").eq("version", "v0.1").neq("productLineId", r1.productLineId).single();
    expect(seasonal!.status).toBe("PROPOSED");
    expect((seasonal!.criteria as unknown[]).length).toBe(9);
  });

  it("AI rule extraction from artwork evaluations creates PROPOSED rules only; the founder confirms them", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    const f = await founderEval(v.id);
    const props = await proposeRulesFromArtworkEvaluations(ctx.founder, { evaluationIds: [f.id], providerId: "MOCK", requestKey: key(), confirmPaid: false });
    expect(props).toHaveLength(1);
    expect(props[0]!.sourceArtworkEvaluationIds).toEqual([f.id]);
    expect(props[0]!.supportingComments[0]).toBe("nhân vật dễ thương, chữ rõ");
    const { data: rule } = await ctx.founder.from("ExpertRule").select("status").eq("ruleCode", props[0]!.ruleCode).eq("isCurrent", true).single();
    expect(rule!.status).toBe("PROPOSED");
    const { error } = await ctx.founder.rpc("set_rule_status", { p_rule_code: props[0]!.ruleCode, p_status: "CONFIRMED" });
    expect(error).toBeNull();
    await expect(ctx.founder.rpc("save_artwork_rule_proposals", { p_provider: "MOCK", p_model: "x", p_usage_log_id: null as unknown as string, p_output: {}, p_rules: [{ title: "x", description: "x", reasoning: "x", confidence: "LOW", sourceEvaluationIds: ["nope"], productLineCodes: [] }] as never }).then((r) => { if (r.error) throw r.error; })).rejects.toBeTruthy();
  });

  it("automatic refinement is opt-in and bounded (≤ 2 cycles, stops on its own, never approves)", async () => {
    const a = await approvedProject();
    const v = await mockVersion(a.project.id, a.plans[0]!.id);
    await runTechnicalQc(ctx.founder, v.id);
    const args = { versionId: v.id, imageProvider: "MOCK" as const, visionProvider: "MOCK" as const, maxCycles: 2, costCeilingVnd: 0, requestKey: key(), optIn: true };
    await expect(startQualityLoop(ctx.founder, args)).rejects.toThrow(/TẮT/);
    await updateQualitySettings(ctx.founder, { ...DEFAULT_QUALITY_SETTINGS, autoRefinementEnabled: true, autoLoopCostCeilingVnd: 0 });
    await expect(startQualityLoop(ctx.founder, { ...args, optIn: false })).rejects.toThrow(/xác nhận/);
    await expect(startQualityLoop(ctx.founder, args)).rejects.toThrow(/AI đánh giá/);
    await runAiEvaluation(ctx.founder, { versionId: v.id, providerId: "MOCK", requestKey: key(), confirmPaid: false });
    const run = await startQualityLoop(ctx.founder, args);
    let step;
    for (let i = 0; i < 12; i++) {
      step = await advanceQualityLoop(ctx.founder, run.id);
      if (step.status !== "RUNNING") break;
    }
    expect(step!.status).not.toBe("RUNNING");
    const { data: final } = await ctx.founder.from("QualityLoopRun").select("*").eq("id", run.id).single();
    const cycles = final!.cycles as { newVersionId?: string; improvement?: number }[];
    expect(cycles.length).toBeGreaterThanOrEqual(1);
    expect(cycles.length).toBeLessThanOrEqual(2);
    expect(cycles[0]!.newVersionId).toBeTruthy();
    expect(final!.stopReason).toBeTruthy();
    expect((await ctx.founder.from("ArtworkApproval").select("id")).data).toHaveLength(0);
    // The new version was evaluated on its own image (no transfer of scores).
    const { data: evs } = await ctx.founder.from("ArtworkAiEvaluation").select("versionId").eq("versionId", cycles[0]!.newVersionId!);
    expect(evs!.length).toBe(1);
    // DB refuses more than 2 cycles.
    const { error } = await ctx.founder.from("QualityLoopRun").insert({ candidateId: v.candidateId, projectId: v.projectId, startVersionId: v.id, imageProvider: "MOCK", visionProvider: "MOCK", maxCycles: 3, costCeilingVnd: 0, requestKey: key() });
    expect(error).not.toBeNull();
  });
});

describe("Supabase RLS (Phase 04 tables)", () => {
  it("non-members and anonymous users read nothing and cannot write; editors cannot record founder decisions", async () => {
    const r = await readyVersion();
    const { anonClient } = await import("../helpers/supabase-test");
    const tables = ["ArtworkQcReport", "ArtworkHumanCheck", "FounderArtworkEvaluation", "ArtworkAiEvaluation", "ArtworkPairwisePreference", "QualityLoopRun", "ArtworkApproval", "CollectionApproval", "GoldenPromotion"] as const;
    for (const c of [anonClient(), ctx.outsider] as HomiesClient[]) {
      for (const t of tables) expect(((await c.from(t).select("*").limit(3)).data ?? []).length, t).toBe(0);
      expect((await c.from("ArtworkHumanCheck").insert({ versionId: r.versionId, checkKey: "VISUAL_DEFECTS", status: "PASS" })).error).not.toBeNull();
    }
    const v = await versionRow(r.versionId);
    const { error } = await ctx.editor.from("FounderArtworkEvaluation").insert({ versionId: v.id, projectId: v.projectId, artworkPlanId: v.artworkPlanId, sha256: v.sha256, aestheticScore: 100, commercialScore: 100, confidence: "HIGH", decision: "APPROVE", aiScoresVisible: false });
    expect(error).not.toBeNull();
    expect((await ctx.editor.from("ArtworkHumanCheck").insert({ versionId: v.id, checkKey: "VISUAL_DEFECTS", status: "PASS" })).error).toBeNull();
    expect((await rawQuery<{ n: string }>('SELECT COUNT(*)::text AS n FROM "FounderArtworkEvaluation"'))[0]!.n).toBe("1");
    void adminClient;
  });
});
