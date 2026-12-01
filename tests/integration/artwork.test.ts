import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { candidateStorage } from "@/lib/storage/supabase";
import type { SignedUrlStorage } from "@/lib/storage/types";
import type { HomiesClient } from "@/lib/supabase/types";
import { approveBrief, generatePrompts, runBrief, runConcepts, selectConcept } from "@/modules/creative/engine";
import { createProject, getWorkspace } from "@/modules/creative/projects";
import type { ProjectInput } from "@/modules/creative/schemas";
import {
  confirmArtworkContext,
  createGenerationJob,
  createRefinementJob,
  estimateGeneration,
  loadApprovedContext,
  reconcileAttempt,
  recoverAttempt,
  retryFailedAttempts,
  runGenerationStep,
  cancelJob,
  type EngineDeps,
  type ProviderCounts,
} from "@/modules/artwork/engine";
import { DEFAULT_IMAGE_SETTINGS, updateImageSettings } from "@/modules/artwork/image-settings";
import { openaiCapabilities, geminiCapabilities } from "@/modules/artwork/providers/capabilities";
import { MockImageProvider } from "@/modules/artwork/providers/mock";
import { ImageProviderError, type ImageProvider } from "@/modules/artwork/providers/types";
import { createImageProvider } from "@/modules/artwork/providers/registry";
import { readRecoveryCopy } from "@/modules/artwork/storage";
import {
  candidateAction,
  cropPadDerivative,
  getStudioWorkspace,
  importManualImage,
  importManualRevision,
  signatureDerivative,
  textLayerDerivative,
} from "@/modules/artwork/versions";
import { DEFAULT_SIGNATURE } from "@/modules/artwork/typography";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { adminClient, anonClient } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => randomUUID();
const CONFIRMED = { exactText: true, format: true, brief: true, references: true };

let recoveryDir = "";
beforeAll(() => {
  recoveryDir = mkdtempSync(path.join(tmpdir(), "homies-recovery-test-"));
  process.env.HOMIES_RECOVERY_DIR = recoveryDir;
});
afterAll(() => rmSync(recoveryDir, { recursive: true, force: true }));

const single: ProjectInput = {
  name: "Thảm Tết đơn",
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
const combo: ProjectInput = { ...single, name: "Combo 3 Tết", productType: "COMBO_3", artworkCount: 3, exactTexts: ["An khang thịnh vượng", "Vạn sự như ý", "Tấn tài tấn lộc"] };

async function approvedProject(input: ProjectInput = single) {
  const p = await createProject(ctx.founder, input);
  await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
  const ws = await getWorkspace(ctx.founder, p.id);
  await selectConcept(ctx.founder, ws.concepts[0]!.id, "Hợp mùa Tết");
  await runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
  const ws2 = await getWorkspace(ctx.founder, p.id);
  await approveBrief(ctx.founder, ws2.briefs[0]!.id);
  await generatePrompts(ctx.founder, p.id);
  return loadApprovedContext(ctx.founder, p.id);
}

async function confirm(projectId: string, planId: string, extra: Partial<Parameters<typeof confirmArtworkContext>[1]> = {}) {
  return confirmArtworkContext(ctx.founder, { projectId, planId, typographyMode: "AI_TEXT", referenceIds: [], referenceVersionIds: [], notes: null, confirmed: CONFIRMED, ...extra });
}

async function generate(confirmationId: string, counts: ProviderCounts, deps: EngineDeps = {}, mode: "SINGLE" | "PREMIUM" = "SINGLE") {
  const job = await createGenerationJob(ctx.founder, { confirmationId, mode, counts, requestKey: key(), confirmPaid: true, acknowledgeRatio: true }, deps);
  for (let i = 0; i < 10; i++) {
    const r = await runGenerationStep(ctx.founder, job.id, deps);
    if (r.remaining === 0) break;
  }
  return job;
}

const png = (w: number, h: number, seed = 40) => sharp({ create: { width: w, height: h, channels: 3, background: { r: seed, g: 120, b: 90 } } }).png().toBuffer();
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Fake PAID image provider (no network) with scripted outcomes per call. */
function fakePaid(script: ("ok" | "server" | "timeout" | "empty" | "safety")[] = ["ok"], id: "OPENAI" | "GEMINI" = "OPENAI") {
  const calls: { kind: "generate" | "edit"; refs: number }[] = [];
  const mock = new MockImageProvider();
  const make = (kind: "generate" | "edit"): ImageProvider["generate"] =>
    async (req) => {
      calls.push({ kind, refs: req.references.length });
      const step = script[Math.min(calls.length - 1, script.length - 1)];
      if (step === "server") throw new ImageProviderError("SERVER", "simulated 500");
      if (step === "timeout") throw new ImageProviderError("UNKNOWN_OUTCOME", "simulated timeout");
      if (step === "safety") throw new ImageProviderError("SAFETY", "simulated moderation");
      if (step === "empty") return { data: Buffer.from("garbage"), mimeType: "image/png", model: "fake", requestId: "req_empty", usage: null, sentParams: {} };
      const r = await mock.generate(req);
      return { ...r, model: id === "OPENAI" ? "gpt-image-2.6-sunburst" : "gemini-3.1-flash-image", requestId: `req_${calls.length}`, usage: { inputTokens: 1000, outputTokens: 4000, inputTextTokens: 1000, inputImageTokens: 0, outputImageTokens: 4000 } };
    };
  const provider = (pid: "OPENAI" | "GEMINI"): ImageProvider => ({
    id: pid,
    model: pid === "OPENAI" ? "gpt-image-2.6-sunburst" : "gemini-3.1-flash-image",
    isPaid: true,
    notConfiguredReason: null,
    capabilities: pid === "OPENAI" ? openaiCapabilities("gpt-image-2.6-sunburst") : geminiCapabilities("gemini-3.1-flash-image"),
    generate: make("generate"),
    edit: make("edit") as ImageProvider["edit"],
  });
  const deps: EngineDeps = { providerFactory: (pid, s) => (pid === "MOCK" ? createImageProvider("MOCK", s) : provider(pid)) };
  return { deps, calls };
}

async function priceImages(maxVndPerImage = 10_000) {
  await updateImageSettings(ctx.founder, {
    ...DEFAULT_IMAGE_SETTINGS,
    openai: { ...DEFAULT_IMAGE_SETTINGS.openai, model: "gpt-image-2.6-sunburst", maxVndPerImage, textInputVndPer1M: 130_000, imageInputVndPer1M: 210_000, imageOutputVndPer1M: 790_000 },
    gemini: { ...DEFAULT_IMAGE_SETTINGS.gemini, model: "gemini-3.1-flash-image", maxVndPerImage },
  });
}

async function setSetting(k: string, v: unknown) {
  const { error } = await ctx.founder.from("ApplicationSetting").upsert({ key: k, value: v as never }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
describe("approved brief integration", () => {
  it("refuses an unapproved brief and snapshots exactly what was approved", async () => {
    const p = await createProject(ctx.founder, single);
    await expect(confirm(p.id, "nope")).rejects.toThrow(/chưa có Master Design Brief được duyệt/);
    const a = await approvedProject();
    await expect(confirm(a.project.id, a.plans[0]!.id, { confirmed: { ...CONFIRMED, exactText: false } })).rejects.toThrow(/xác nhận đủ/);
    const c = await confirm(a.project.id, a.plans[0]!.id);
    const snap = c.snapshot as Record<string, unknown>;
    expect(snap).toMatchObject({ exactText: "Dê mang lộc về", aspectRatio: "3:2", widthCm: 60, heightCm: 40, designCode: `${a.project.code}-A01`, briefVersion: 1 });
    expect((snap.prompts as Record<string, string>).OPENAI_IMAGE).toContain("Dê mang lộc về");
    // Immutable.
    const { error } = await ctx.founder.from("ArtworkContextConfirmation").update({ typographyMode: "TEXT_LAYER" }).eq("id", c.id);
    expect(error).not.toBeNull();
  });

  it("a reference image that has not been uploaded cannot be sent to a provider", async () => {
    const a = await approvedProject();
    const { data: golden } = await ctx.founder.from("ReferenceArtwork").select("id").eq("goldenCode", "HM-GOLDEN-SEASONAL-001").single();
    await expect(confirm(a.project.id, a.plans[0]!.id, { referenceIds: [golden!.id] })).rejects.toThrow(/chưa được tải lên/);
  });
});

describe("authorization", () => {
  it("non-members and anonymous users cannot confirm, generate, read or upload", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await expect(confirmArtworkContext(ctx.outsider, { projectId: a.project.id, planId: a.plans[0]!.id, typographyMode: "AI_TEXT", referenceIds: [], referenceVersionIds: [], notes: null, confirmed: CONFIRMED })).rejects.toThrow();
    const { error: jobErr } = await ctx.outsider.rpc("create_artwork_job", { p_confirmation_id: c.id, p_mode: "SINGLE", p_request_key: key(), p_slots: [{ provider: "MOCK", prompt: "x" }] as never, p_settings: {} as never });
    expect(jobErr).not.toBeNull();
    const job = await generate(c.id, { MOCK: 1 });
    for (const t of ["ArtworkGenerationJob", "ArtworkGenerationAttempt", "ArtworkCandidate", "ArtworkVersion", "ArtworkTechnicalCheck", "ArtworkContextConfirmation"] as const) {
      const { data } = await ctx.outsider.from(t).select("id");
      expect(data ?? []).toHaveLength(0);
      const { data: anon } = await anonClient().from(t).select("id");
      expect(anon ?? []).toHaveLength(0);
    }
    const { data: v } = await ctx.founder.from("ArtworkVersion").select("storageKey").limit(1).single();
    const dl = await ctx.outsider.storage.from("homies-candidates").download(v!.storageKey);
    expect(dl.error).not.toBeNull();
    const up = await ctx.outsider.storage.from("homies-candidates").upload(`${a.project.id}/x/y/original.png`, await png(600, 400), { contentType: "image/png" });
    expect(up.error).not.toBeNull();
    const { error: stepErr } = await ctx.outsider.rpc("start_artwork_attempt", { p_attempt_id: (await ctx.founder.from("ArtworkGenerationAttempt").select("id").eq("jobId", job.id).limit(1).single()).data!.id });
    expect(stepErr).not.toBeNull();
  });
});

describe("manual provider", () => {
  it("imports an external image as a candidate with 0 VND API cost and technical checks", async () => {
    const a = await approvedProject();
    await confirm(a.project.id, a.plans[0]!.id);
    const file = await png(1536, 1024);
    const k = key();
    const r = await importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: k, data: file, externalSource: "ChatGPT", model: "GPT Image (ChatGPT)", notes: "Tạo bằng ChatGPT Plus" });
    expect(r.report.status).toBe("PASSED");
    const ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.candidates).toHaveLength(1);
    expect(ws.candidates[0]).toMatchObject({ code: `${a.project.code}-A01-C01`, sourceProvider: "MANUAL", status: "ACTIVE" });
    expect(ws.versions[0]).toMatchObject({ kind: "MANUAL_IMPORT", versionNumber: 1, externalSource: "ChatGPT", width: 1536, height: 1024, sha256: sha(file) });
    expect(ws.usage.filter((u) => u.operation.startsWith("IMAGE"))).toHaveLength(0); // no API call, no cost row
    // Original stored byte-for-byte.
    const stored = await candidateStorage(ctx.founder).get(ws.versions[0]!.storageKey);
    expect(sha(stored)).toBe(sha(file));
    // Same request twice → refused (idempotency).
    await expect(importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: k, data: file, externalSource: "ChatGPT", model: null, notes: null })).rejects.toThrow(/gửi lặp lại/);
  });

  it("rejects invalid files and flags a wrong ratio", async () => {
    const a = await approvedProject();
    await confirm(a.project.id, a.plans[0]!.id);
    await expect(importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: Buffer.from("<svg/>"), externalSource: "Khác", model: null, notes: null })).rejects.toThrow();
    const truncated = (await png(1536, 1024)).subarray(0, 300);
    await expect(importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: truncated, externalSource: "Khác", model: null, notes: null })).rejects.toThrow();
    const square = await importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: await png(1024, 1024), externalSource: "Gemini", model: null, notes: null });
    expect(square.report.status).toBe("FAILED");
    const portrait = await importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: await png(1024, 1536), externalSource: "Gemini", model: null, notes: null });
    expect(portrait.report.items.find((i) => i.key === "orientation")?.status).toBe("FAILED");
    const near = await importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: await png(1600, 1024), externalSource: "Gemini", model: null, notes: null });
    expect(near.report.status).toBe("WARNING");
  });
});

describe("mock generation, jobs and limits", () => {
  it("generates independent candidates with at most 2 concurrent requests and persists the job", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    const job = await createGenerationJob(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { MOCK: 3 }, requestKey: key(), confirmPaid: false, acknowledgeRatio: false });
    const first = await runGenerationStep(ctx.founder, job.id);
    expect(first).toMatchObject({ started: 2, succeeded: 2, remaining: 1 });
    const second = await runGenerationStep(ctx.founder, job.id);
    expect(second).toMatchObject({ started: 1, succeeded: 1, remaining: 0 });
    const ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.jobs[0]!.status).toBe("SUCCEEDED");
    expect(ws.candidates.map((x) => x.code)).toEqual([1, 2, 3].map((n) => `${a.project.code}-A01-C0${n}`));
    expect(ws.versions.every((v) => v.kind === "GENERATED" && v.provider === "MOCK" && v.width === 1536 && v.height === 1024)).toBe(true);
    expect(ws.attempts.every((x) => x.promptSnapshot.includes("Dê mang lộc về") && x.promptSnapshot.includes("exactly one single artwork"))).toBe(true);
    expect(ws.usage.filter((u) => u.operation === "IMAGE_GENERATE")).toHaveLength(3);
    expect(ws.usage.every((u) => u.estimatedCostVnd === 0)).toBe(true);
  });

  it("rejects a duplicate request key and enforces the project operation limit", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    const k = key();
    await createGenerationJob(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { MOCK: 1 }, requestKey: k, confirmPaid: false, acknowledgeRatio: false });
    await expect(createGenerationJob(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { MOCK: 1 }, requestKey: k, confirmPaid: false, acknowledgeRatio: false })).rejects.toThrow(/đã được gửi/);
    await setSetting("maxImageOperationsPerProject", 3);
    const est = await estimateGeneration(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { MOCK: 3 } });
    expect(est.ops).toMatchObject({ used: 0, pending: 1, limit: 3, remaining: 2 });
    expect(est.blockers.join(" ")).toMatch(/giới hạn 3 lượt/);
    // The database enforces it too (direct RPC bypassing the app check).
    const { error } = await ctx.founder.rpc("create_artwork_job", {
      p_confirmation_id: c.id, p_mode: "SINGLE", p_request_key: key(),
      p_slots: [1, 2, 3].map(() => ({ provider: "MOCK", prompt: "x", estimatedCostVnd: 0 })) as never, p_settings: {} as never,
    });
    expect(error?.message).toMatch(/Vượt giới hạn 3 lượt/);
  });

  it("supports early stopping: cancelling leaves completed results and never sends pending ones", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    const job = await createGenerationJob(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { MOCK: 3 }, requestKey: key(), confirmPaid: false, acknowledgeRatio: false });
    await runGenerationStep(ctx.founder, job.id);
    expect(await cancelJob(ctx.founder, job.id)).toBe(1);
    const ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.jobs[0]!.status).toBe("PARTIALLY_SUCCEEDED");
    expect(ws.candidates).toHaveLength(2);
    expect(ws.attempts.filter((x) => x.status === "CANCELLED")).toHaveLength(1);
  });
});

describe("paid providers: budget, reservation, reconciliation", () => {
  it("refuses paid execution without a configured price or without explicit confirmation", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    const { deps } = fakePaid();
    const est = await estimateGeneration(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { OPENAI: 2 } }, deps);
    expect(est.blockers.join(" ")).toMatch(/Chưa cấu hình chi phí tối đa/);
    await priceImages();
    await expect(createGenerationJob(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { OPENAI: 2 }, requestKey: key(), confirmPaid: false, acknowledgeRatio: false }, deps)).rejects.toThrow(/tích xác nhận/);
    const ok = await estimateGeneration(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { OPENAI: 2 } }, deps);
    expect(ok).toMatchObject({ totalVnd: 20_000, isPaid: true, needsRatioAck: false, blockers: [] });
    expect(ok.lines[0]!.size).toMatchObject({ providerValue: "1536x1024", exact: true });
    expect(ok.monthly).toMatchObject({ budgetVnd: 2_000_000, remainingVnd: 2_000_000 });
  });

  it("reserves before calling, reconciles actual cost from usage, and blocks when the monthly budget would be exceeded", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await priceImages(10_000);
    const { deps, calls } = fakePaid(["ok"]);
    await generate(c.id, { OPENAI: 1 }, deps);
    const ws = await getStudioWorkspace(ctx.founder, a.project.id);
    const u = ws.usage.find((x) => x.operation === "IMAGE_GENERATE")!;
    // 1000 × 130,000/1M + 0 + 4000 × 790,000/1M = 130 + 3160 = 3290 VND
    expect(u).toMatchObject({ provider: "OPENAI", status: "SUCCEEDED", estimatedCostVnd: 10_000, actualCostVnd: 3290, costStatus: "ACTUAL", inputTokens: 1000, outputTokens: 4000 });
    expect(ws.attempts[0]).toMatchObject({ status: "SUCCEEDED", providerRequestId: "req_1" });
    expect(calls).toHaveLength(1);

    await setSetting("monthlyAiBudgetVnd", 15_000);
    const est = await estimateGeneration(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { OPENAI: 2 } }, deps);
    expect(est.blockers.join(" ")).toMatch(/Vượt ngân sách tháng/);
    // Concurrent starts: two pending attempts of 10,000 VND each with ~11,700 VND left → only one may run.
    await setSetting("monthlyAiBudgetVnd", 25_000);
    const job = await createGenerationJob(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { OPENAI: 2 }, requestKey: key(), confirmPaid: true, acknowledgeRatio: false }, deps);
    await setSetting("monthlyAiBudgetVnd", 15_000);
    const pending = (await ctx.founder.from("ArtworkGenerationAttempt").select("id").eq("jobId", job.id)).data!;
    const started = await Promise.all(pending.map((p) => ctx.founder.rpc("start_artwork_attempt", { p_attempt_id: p.id }).single()));
    const statuses = started.map((s) => (s.data as { status: string; errorCode: string | null }));
    expect(statuses.filter((s) => s.status === "RUNNING")).toHaveLength(1);
    expect(statuses.filter((s) => s.status === "FAILED" && s.errorCode === "BUDGET_EXCEEDED")).toHaveLength(1);
    const blocked = (await ctx.founder.from("AiUsageLog").select("status").eq("status", "BLOCKED")).data!;
    expect(blocked).toHaveLength(1);
  });

  it("an unknown outcome keeps its reservation, is never retried automatically, and needs reconciliation", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await priceImages(10_000);
    const { deps, calls } = fakePaid(["timeout"]);
    const job = await generate(c.id, { OPENAI: 1 }, deps);
    let ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.jobs[0]!.status).toBe("UNKNOWN_PROVIDER_STATUS");
    expect(ws.attempts[0]).toMatchObject({ status: "UNKNOWN_PROVIDER_STATUS", possiblyCharged: true });
    expect(ws.usage[0]).toMatchObject({ status: "PENDING", estimatedCostVnd: 10_000 });
    const { data: month } = await ctx.founder.rpc("ai_usage_month");
    expect((month as { spentVnd: number }).spentVnd).toBe(10_000);
    expect(await retryFailedAttempts(ctx.founder, job.id, true)).toBe(0);
    expect(calls).toHaveLength(1);
    await expect(reconcileAttempt(ctx.founder, { attemptId: ws.attempts[0]!.id, charged: true, actualCostVnd: 8_000, note: "" })).rejects.toThrow(/ghi chú/);
    await reconcileAttempt(ctx.founder, { attemptId: ws.attempts[0]!.id, charged: true, actualCostVnd: 8_000, note: "Dashboard OpenAI ghi nhận 1 ảnh, không có tệp." });
    ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.usage[0]).toMatchObject({ status: "FAILED", chargeAssumed: true, actualCostVnd: 8_000, costStatus: "ACTUAL" });
    expect((await ctx.founder.rpc("ai_usage_month")).data).toMatchObject({ spentVnd: 8_000 });
  });

  it("retries only failed attempts and preserves completed results; server errors still count against the budget", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await priceImages(10_000);
    const { deps, calls } = fakePaid(["ok", "server", "ok"]);
    const job = await createGenerationJob(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { OPENAI: 2 }, requestKey: key(), confirmPaid: true, acknowledgeRatio: false }, deps);
    await setSetting("imageConcurrencyLimit", 1);
    await runGenerationStep(ctx.founder, job.id, deps);
    await runGenerationStep(ctx.founder, job.id, deps);
    let ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.jobs[0]!.status).toBe("PARTIALLY_SUCCEEDED");
    const failed = ws.attempts.find((x) => x.status === "FAILED")!;
    expect(failed).toMatchObject({ errorCode: "SERVER", possiblyCharged: true });
    expect(ws.usage.find((u) => u.status === "FAILED")).toMatchObject({ chargeAssumed: true });
    expect((await ctx.founder.rpc("ai_usage_month")).data).toMatchObject({ spentVnd: 3290 + 10_000 });
    await expect(retryFailedAttempts(ctx.founder, job.id, false)).rejects.toThrow(/tích xác nhận/);
    expect(await retryFailedAttempts(ctx.founder, job.id, true)).toBe(1);
    expect(await retryFailedAttempts(ctx.founder, job.id, true)).toBe(0);
    await runGenerationStep(ctx.founder, job.id, deps);
    ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.candidates).toHaveLength(2);
    expect(ws.attempts.find((x) => x.retryOfAttemptId === failed.id)?.status).toBe("SUCCEEDED");
    expect(ws.jobs[0]!.status).toBe("SUCCEEDED");
    expect(calls).toHaveLength(3);
  });

  it("an invalid image from the provider is recorded as a possibly charged failure, never as a candidate", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await priceImages();
    const { deps } = fakePaid(["empty"]);
    await generate(c.id, { OPENAI: 1 }, deps);
    const ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.attempts[0]).toMatchObject({ status: "FAILED", errorCode: "INVALID_OUTPUT", possiblyCharged: true });
    expect(ws.candidates).toHaveLength(0);
  });

  it("premium competition sends the same requirements to both providers", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await priceImages();
    const { deps } = fakePaid(["ok"]);
    await generate(c.id, { OPENAI: 2, GEMINI: 2 }, deps, "PREMIUM");
    const ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.candidates.map((x) => x.sourceProvider).sort()).toEqual(["GEMINI", "GEMINI", "OPENAI", "OPENAI"]);
    const gem = ws.attempts.find((x) => x.provider === "GEMINI")!;
    const oai = ws.attempts.find((x) => x.provider === "OPENAI")!;
    expect(gem.params).toMatchObject({ size: "3:2", quality: "2K" });
    expect(oai.params).toMatchObject({ size: "1536x1024", quality: "high" });
    const req = (p: string) => p.slice(p.indexOf("ARTWORK "));
    expect(req(gem.promptSnapshot)).toBe(req(oai.promptSnapshot));
    await expect(createGenerationJob(ctx.founder, { confirmationId: c.id, mode: "PREMIUM", counts: { OPENAI: 2 }, requestKey: key(), confirmPaid: true, acknowledgeRatio: false }, deps)).rejects.toThrow(/cả OpenAI và Gemini/);
  });
});

describe("combo artworks", () => {
  it("handles three independent plans, tracks missing artworks and uses one artwork as a collection reference", async () => {
    const a = await approvedProject(combo);
    expect(a.plans.map((p) => p.exactText)).toEqual(combo.exactTexts);
    const c1 = await confirm(a.project.id, a.plans[0]!.id);
    await generate(c1.id, { MOCK: 1 });
    const c3 = await confirm(a.project.id, a.plans[2]!.id);
    await generate(c3.id, { MOCK: 1 });
    let ws = await getStudioWorkspace(ctx.founder, a.project.id);
    const covered = new Set(ws.candidates.map((x) => x.artworkPlanId));
    expect(a.plans.filter((p) => !covered.has(p.id)).map((p) => p.designCode)).toEqual([`${a.project.code}-A02`]);
    const v1 = ws.versions.find((v) => v.artworkPlanId === a.plans[0]!.id)!;
    const c2 = await confirm(a.project.id, a.plans[1]!.id, { referenceVersionIds: [v1.id] });
    expect((c2.snapshot as { referenceVersions: { code: string }[] }).referenceVersions[0]!.code).toBe(`${a.project.code}-A01-C01`);
    // A version of the same plan is not a collection reference.
    await expect(confirm(a.project.id, a.plans[0]!.id, { referenceVersionIds: [v1.id] })).rejects.toThrow(/artwork khác/);
    await generate(c2.id, { MOCK: 1 });
    ws = await getStudioWorkspace(ctx.founder, a.project.id);
    const a2 = ws.attempts.find((x) => x.artworkPlanId === a.plans[1]!.id)!;
    expect(a2.referenceIds).toEqual([`ver:${v1.id}`]);
    expect(a2.promptSnapshot).toContain("Vạn sự như ý");
    expect(a2.promptSnapshot).toContain("Do not make a collage");
    expect(new Set(ws.candidates.map((x) => x.artworkPlanId)).size).toBe(3);
    expect(ws.candidates.map((x) => x.code).sort()).toEqual(["A01", "A02", "A03"].map((s) => `${a.project.code}-${s}-C01`));
  });
});

describe("versions, refinement and derivatives", () => {
  it("refinement creates a new version with lineage; originals stay byte-identical and cannot be overwritten", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await generate(c.id, { MOCK: 1 });
    let ws = await getStudioWorkspace(ctx.founder, a.project.id);
    const v1 = ws.versions[0]!;
    const before = sha(await candidateStorage(ctx.founder).get(v1.storageKey));
    expect(before).toBe(v1.sha256);
    const { job } = await createRefinementJob(ctx.founder, { versionId: v1.id, instructions: "Màu sắc nổi bật hơn. Giữ nguyên nhân vật.", provider: "MOCK", requestKey: key(), confirmPaid: false, acknowledgeRatio: false });
    await runGenerationStep(ctx.founder, job.id);
    ws = await getStudioWorkspace(ctx.founder, a.project.id);
    const v2 = ws.versions.find((v) => v.versionNumber === 2)!;
    expect(v2).toMatchObject({ kind: "PROVIDER_EDIT", parentVersionId: v1.id, candidateId: v1.candidateId, instructions: "Màu sắc nổi bật hơn. Giữ nguyên nhân vật." });
    expect(ws.refinements[0]).toMatchObject({ status: "COMPLETED", resultVersionId: v2.id, method: "PROVIDER_EDIT" });
    expect(ws.candidates[0]!.currentVersionId).toBe(v2.id);
    const v3 = (await importManualRevision(ctx.founder, { versionId: v2.id, requestKey: key(), data: await png(1536, 1024, 200), instructions: "Giảm họa tiết phụ", externalSource: "Gemini", model: null, notes: null })).version;
    expect(v3).toMatchObject({ kind: "MANUAL_REVISION", versionNumber: 3, parentVersionId: v2.id });
    // Select an older version without deleting newer ones.
    await candidateAction(ctx.founder, { candidateId: v1.candidateId, action: "SELECT_VERSION", reason: "Bản gốc đẹp hơn", versionId: v1.id });
    ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.candidates[0]!.currentVersionId).toBe(v1.id);
    expect(ws.versions).toHaveLength(3);
    // Original preserved; storage refuses overwrite; DB refuses edits/deletes.
    expect(sha(await candidateStorage(ctx.founder).get(v1.storageKey))).toBe(before);
    await expect(candidateStorage(ctx.founder).put(v1.storageKey, await png(600, 400), "image/png")).rejects.toThrow();
    const del = await ctx.founder.storage.from("homies-candidates").remove([v1.storageKey]);
    expect(del.data ?? []).toHaveLength(0);
    expect(sha(await candidateStorage(ctx.founder).get(v1.storageKey))).toBe(before);
    expect((await ctx.founder.from("ArtworkVersion").update({ width: 1 }).eq("id", v1.id)).error).not.toBeNull();
    expect((await adminClient().from("ArtworkVersion").delete().eq("id", v1.id)).error).not.toBeNull();
  });

  it("text layer keeps the exact Vietnamese wording; signature is applied once; crop/pad never stretches", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id, { typographyMode: "TEXT_LAYER" });
    expect(c.typographyMode).toBe("TEXT_LAYER");
    await generate(c.id, { MOCK: 1 });
    let ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.attempts[0]!.promptSnapshot).toContain("Do NOT draw any letters");
    const v1 = ws.versions[0]!;
    const spec = { text: "Dê mang\nlộc về", fontId: "be-vietnam-pro-extrabold" as const, sizePct: 9, color: "#FFF4D6", align: "centre" as const, xPct: 65, yPct: 40, lineSpacingPct: 10, maxWidthPct: 50, outlineColor: "#7A1F2B", outlinePx: 3 };
    await expect(textLayerDerivative(ctx.founder, { versionId: v1.id, spec: { ...spec, text: "De mang loc ve" }, preview: true })).rejects.toThrow(/đúng nguyên văn/);
    const prev = await textLayerDerivative(ctx.founder, { versionId: v1.id, spec, preview: true });
    expect("previewUrl" in prev && prev.previewUrl.startsWith("data:image/webp;base64,")).toBe(true);
    ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.versions).toHaveLength(1); // preview stores nothing
    const t = await textLayerDerivative(ctx.founder, { versionId: v1.id, spec, preview: false, requestKey: key() });
    if (!("version" in t)) throw new Error("expected version");
    expect(t.version).toMatchObject({ kind: "TEXT_LAYER", parentVersionId: v1.id });
    expect((t.version.derivation as { spec: { text: string } }).spec.text).toBe("Dê mang\nlộc về".normalize("NFC"));
    await expect(signatureDerivative(ctx.founder, { versionId: t.version.id, spec: DEFAULT_SIGNATURE, preview: false, confirmNoExisting: false, requestKey: key() })).rejects.toThrow(/chưa có chữ HOMIES/);
    const s = await signatureDerivative(ctx.founder, { versionId: t.version.id, spec: DEFAULT_SIGNATURE, preview: false, confirmNoExisting: true, requestKey: key() });
    if (!("version" in s)) throw new Error("expected version");
    expect(s.version).toMatchObject({ kind: "SIGNATURE", versionNumber: 3 });
    await expect(signatureDerivative(ctx.founder, { versionId: s.version.id, spec: DEFAULT_SIGNATURE, preview: false, confirmNoExisting: true, requestKey: key() })).rejects.toThrow(/đã có chữ ký HOMIES/);
    // Original untouched.
    expect(sha(await candidateStorage(ctx.founder).get(v1.storageKey))).toBe(v1.sha256);

    const sq = (await importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: await png(1200, 1200), externalSource: "Khác", model: null, notes: null })).version;
    const pad = await cropPadDerivative(ctx.founder, { versionId: sq.id, spec: { mode: "PAD", targetRatio: "3:2", gravity: "center", background: "#B3121B" }, preview: false, requestKey: key() });
    if (!("version" in pad)) throw new Error("expected version");
    expect(pad.version).toMatchObject({ kind: "CROP_PAD", width: 1800, height: 1200 });
    expect(pad.report.status).not.toBe("FAILED");
    const crop = await cropPadDerivative(ctx.founder, { versionId: sq.id, spec: { mode: "CROP", targetRatio: "3:2", gravity: "center", background: "#000000" }, preview: false, requestKey: key() });
    if (!("version" in crop)) throw new Error("expected version");
    expect(crop.version).toMatchObject({ width: 1200, height: 800 });
  });
});

describe("comparison decisions", () => {
  it("records favourite / shortlist / reject / review selection with reasons; one review candidate per artwork; failed checks blocked", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await generate(c.id, { MOCK: 2 });
    const bad = (await importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: await png(1024, 1536), externalSource: "Khác", model: null, notes: null })).version;
    let ws = await getStudioWorkspace(ctx.founder, a.project.id);
    const [x, y] = ws.candidates;
    await candidateAction(ctx.founder, { candidateId: x!.id, action: "FAVORITE", reason: null, blind: true });
    await candidateAction(ctx.founder, { candidateId: x!.id, action: "SHORTLIST", reason: "Màu nổi bật", blind: true });
    await expect(candidateAction(ctx.founder, { candidateId: y!.id, action: "REJECT", reason: "" })).rejects.toThrow(/lý do/);
    await candidateAction(ctx.founder, { candidateId: y!.id, action: "REJECT", reason: "Nhân vật kém dễ thương" });
    await expect(candidateAction(ctx.founder, { candidateId: y!.id, action: "SELECT_FOR_REVIEW", reason: "x" })).rejects.toThrow(/bị loại/);
    await candidateAction(ctx.founder, { candidateId: x!.id, action: "SELECT_FOR_REVIEW", reason: "Đẹp nhất, đúng chữ" });
    await expect(candidateAction(ctx.founder, { candidateId: bad.candidateId, action: "SELECT_FOR_REVIEW", reason: "x" })).rejects.toThrow();
    await candidateAction(ctx.founder, { candidateId: y!.id, action: "ARCHIVE", reason: "Lưu trữ" });
    ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.candidates.find((k) => k.id === x!.id)).toMatchObject({ status: "SELECTED_FOR_REVIEW", favorite: true });
    expect(ws.candidates.find((k) => k.id === y!.id)?.status).toBe("ARCHIVED");
    expect(ws.events.map((e) => e.action).sort()).toEqual(["ARCHIVE", "FAVORITE", "REJECT", "SELECT_FOR_REVIEW", "SHORTLIST"]);
    expect(ws.events.find((e) => e.action === "SHORTLIST")).toMatchObject({ blind: true, reason: "Màu nổi bật" });
    // Direct mutation of identity fields is refused; nothing is ever an approved Master Artwork here.
    expect((await ctx.founder.from("ArtworkCandidate").update({ code: "X" }).eq("id", x!.id)).error).not.toBeNull();
    expect((await ctx.founder.from("ArtworkSelectionEvent").delete().eq("candidateId", x!.id)).data ?? []).toHaveLength(0);
  });
});

describe("storage quota and upload failure recovery", () => {
  it("blocks uploads and generation when the configured quota would be exceeded", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await setSetting("storageQuotaMb", 1);
    await expect(importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: await png(1536, 1024), externalSource: "Khác", model: null, notes: null })).resolves.toBeTruthy();
    const est = await estimateGeneration(ctx.founder, { confirmationId: c.id, mode: "SINGLE", counts: { MOCK: 1 } });
    expect(est.blockers.join(" ")).toMatch(/Không đủ dung lượng/);
    const noisy = await sharp(randomBytes(1536 * 1024 * 3), { raw: { width: 1536, height: 1024, channels: 3 } }).png().toBuffer();
    await expect(importManualImage(ctx.founder, { planId: a.plans[0]!.id, requestKey: key(), data: noisy, externalSource: "Khác", model: null, notes: null })).rejects.toThrow(/Không đủ dung lượng/);
  });

  it("a paid result whose upload fails is kept locally and recovered without calling the API again", async () => {
    const a = await approvedProject();
    const c = await confirm(a.project.id, a.plans[0]!.id);
    await priceImages();
    const { deps, calls } = fakePaid(["ok"]);
    const failing = (client: HomiesClient): SignedUrlStorage => {
      const real = candidateStorage(client);
      return Object.assign(Object.create(Object.getPrototypeOf(real)), real, { put: async () => { throw new Error("simulated storage outage"); } });
    };
    await generate(c.id, { OPENAI: 1 }, { ...deps, candidateStorage: failing });
    let ws = await getStudioWorkspace(ctx.founder, a.project.id);
    const att = ws.attempts[0]!;
    expect(att).toMatchObject({ status: "RECOVERY_PENDING", errorCode: "STORE_FAILED", recoveryRef: `local:${att.id}` });
    expect(ws.usage[0]).toMatchObject({ status: "SUCCEEDED" }); // the provider charged for it
    expect(ws.candidates).toHaveLength(0);
    expect(await readRecoveryCopy(att.id)).not.toBeNull();
    await recoverAttempt(ctx.founder, att.id, deps);
    ws = await getStudioWorkspace(ctx.founder, a.project.id);
    expect(ws.attempts[0]).toMatchObject({ status: "SUCCEEDED", resultVersionId: ws.versions[0]!.id });
    expect(ws.candidates).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(await readRecoveryCopy(att.id)).toBeNull();
    expect(ws.jobs[0]!.status).toBe("SUCCEEDED");
  });
});
