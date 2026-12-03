/**
 * V1.1 LEAN analysis (compact DNA + HOMIES Smart Score in ONE request). Fake providers only: never the network.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { updateAiSettings } from "@/modules/creative/ai-settings";
import { ProviderError } from "@/modules/creative/providers/types";
import { estimateDna, importManualDna, listAnalyses, manualDnaPackage, runDnaAnalysis, type DnaDeps } from "@/modules/dna/analyze";
import { mockLean, LEAN_PROMPT_VERSION } from "@/modules/dna/lean";
import { updateDnaSettings } from "@/modules/dna/settings";
import { SMART_RUBRIC_VERSION } from "@/modules/dna/smart-score";
import { toDnaView } from "@/modules/dna/view";
import { createFounderEvaluation } from "@/modules/knowledge/evaluations";
import { createReference } from "@/modules/knowledge/references";
import { latestScores } from "@/modules/knowledge/scores";
import { createVisionProvider, type VisionEvaluationProvider, type VisionRequest } from "@/modules/quality/providers";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => `lean-${randomUUID()}`;

/** Fake PAID provider (counts every request; behaviour per test). */
function fakePaid(behaviour: (req: VisionRequest) => Promise<string> | string, calls: VisionRequest[] = [], model = "fake-vision-1"): DnaDeps {
  const provider: VisionEvaluationProvider = {
    id: "OPENAI",
    model,
    isPaid: true,
    notConfiguredReason: null,
    async evaluate(req) {
      calls.push(req);
      return { text: await behaviour(req), model, inputTokens: 3000, outputTokens: 800, reasoningTokens: 200, requestId: "req_fake_lean" };
    },
  };
  return { visionFactory: (id, s) => (id === "OPENAI" ? provider : createVisionProvider(id, s)) };
}
const leanJson = (over: Record<string, unknown> = {}) => JSON.stringify({ ...mockLean(), suggestedTitle: "Dê mang lộc", ...over });

async function priced() {
  await updateAiSettings(ctx.founder, { openai: { model: "fake-vision-1", inputVndPer1M: 50_000, outputVndPer1M: 200_000, reasoningEffort: "low" }, gemini: { model: "", inputVndPer1M: null, outputVndPer1M: null }, maxOutputTokens: 12000, timeoutSeconds: 60 });
}

async function reference(classification: "GOLDEN_REFERENCE" | "GENERAL_REFERENCE" = "GENERAL_REFERENCE") {
  const img = await makeImage({ width: 900, height: 600 });
  const ref = await createReference(ctx.founder, { title: "Tham chiếu LEAN", productLineCode: "SEASONAL", classification, tags: ["tết"] }, { data: img, filename: "lean.png" });
  return { ref, img };
}

describe("LEAN: one request, computed score, cache", () => {
  it("1. LEAN uses exactly ONE provider request; total = sum of criteria (computed); rank stored; cost metadata recorded", async () => {
    await priced();
    const { ref } = await reference();
    const calls: VisionRequest[] = [];
    const r = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, fakePaid(() => leanJson(), calls));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.schemaName).toBe("homies_lean_dna_smart_score");
    expect(r.analysis).toMatchObject({
      analysisMode: "LEAN",
      status: "COMPLETED",
      promptVersion: LEAN_PROMPT_VERSION,
      rubricVersion: SMART_RUBRIC_VERSION,
      smartTotal: 82,
      smartAvailable: 82,
      smartRank: "B",
      learningValue: null,
      confidence: "LOW",
      imageSource: "ORIGINAL",
      providerRequestId: "req_fake_lean",
      reasoningTokens: 200,
    });
    expect(Number(r.analysis.smartCoverage)).toBe(1);
    expect(r.analysis.pricingSnapshot).toMatchObject({ inputVndPer1M: 50_000, outputVndPer1M: 200_000, costBasis: "REPORTED_TOKENS" });
    const view = toDnaView(r.analysis, false);
    expect(view.lean!.smart.total).toBe(82);
    expect(view.lean!.commercialVerification).toBe("UNVERIFIED");
    expect(view.lean!.commercialEvidence).toBe("AI_HYPOTHESIS");
    expect(view.proposed).toMatchObject({ title: "Dê mang lộc", productLineCode: "SEASONAL", style: "kawaii" });
    const usage = await rawQuery<{ operation: string; status: string; actualCostVnd: string }>(`SELECT operation, status, "actualCostVnd"::text FROM "AiUsageLog" WHERE id = '${r.analysis.usageLogId}'`);
    expect(usage[0]!.operation).toMatch(/^DNA_LEAN:/);
    expect(usage[0]!.status).toBe("SUCCEEDED");
    expect(Number(usage[0]!.actualCostVnd)).toBeGreaterThan(0);
  });

  it("3–5. the cache prevents a duplicate call; a changed image or an older rubric/prompt version is never reused", async () => {
    await priced();
    const { ref } = await reference();
    const calls: VisionRequest[] = [];
    const deps = fakePaid(() => leanJson(), calls);
    const first = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, deps);
    const again = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, deps);
    expect(again).toMatchObject({ cached: true, analysis: { id: first.analysis.id } });
    expect(calls).toHaveLength(1);
    // A DEEP request for the same image is a different configuration (not served from the LEAN cache).
    const deep = await estimateDna(ctx.founder, { referenceId: ref.id }, "OPENAI", deps, "DEEP");
    expect(deep.cached).toBeNull();
    // Changed image: a different upload → new request.
    await runDnaAnalysis(ctx.founder, { source: { upload: await makeImage({ width: 800, height: 800 }) }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, deps);
    expect(calls).toHaveLength(2);
    // Older rubric version cached for this image: not reused.
    const { ref: ref2, img } = await reference();
    const { createHash } = await import("node:crypto");
    const sha = createHash("sha256").update(img).digest("hex");
    await rawQuery(
      `INSERT INTO "ReferenceArtworkAnalysis" ("referenceArtworkId","sourceSha256","mode","provider","model","promptVersion","configKey","status","analysisMode","rubricVersion","smartTotal","smartAvailable","smartCoverage","smartRank")
       VALUES ('${ref2.id}','${sha}','AI_STANDARD','OPENAI','fake-vision-1','lean-0.9','OPENAI:fake-vision-1:lean-0.9:smart-0.9:re-low','COMPLETED','LEAN','smart-0.9',90,90,1,'A')`,
    );
    const fresh = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref2.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, deps);
    expect(fresh.cached).toBe(false);
    expect(calls).toHaveLength(3);
  });

  it("2. DEEP is never automatic: an uncertain or partial LEAN result makes no second (DEEP) request", async () => {
    await priced();
    const { ref } = await reference();
    const calls: VisionRequest[] = [];
    const partial = { ...mockLean().smartScore, commercialPotential: { score: null, reason: "Không đánh giá được từ ảnh" } };
    const r = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, fakePaid(() => leanJson({ smartScore: partial, confidence: "LOW" }), calls));
    expect(calls).toHaveLength(1);
    expect(r.analysis).toMatchObject({ smartTotal: null, smartAvailable: 58, smartRank: null });
    expect(Number(r.analysis.smartCoverage)).toBe(0.7);
    expect((await listAnalyses(ctx.founder, ref.id)).map((a) => a.analysisMode)).toEqual(["LEAN"]);
  });

  it("an out-of-range score is rejected (INCOMPLETE, no score summary), never clipped", async () => {
    await priced();
    const { ref } = await reference();
    const bad = { ...mockLean().smartScore, visualImpact: { score: 31, reason: "quá điểm" } };
    await expect(runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, fakePaid(() => leanJson({ smartScore: bad })))).rejects.toThrow(/CHƯA HOÀN TẤT/);
    const rows = await listAnalyses(ctx.founder, ref.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "INCOMPLETE", analysisMode: "LEAN", smartTotal: null, smartRank: null });
    expect(rows[0]!.rawRejected).toContain("31");
  });
});

describe("LEAN: cost and safety controls", () => {
  it("6. no call without cost approval; 8. per-image ceiling enforced", async () => {
    await priced();
    const { ref } = await reference();
    const calls: VisionRequest[] = [];
    await expect(runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: false, analysisMode: "LEAN" }, fakePaid(() => leanJson(), calls))).rejects.toThrow(/xác nhận chi phí/);
    await updateDnaSettings(ctx.founder, { maxCostPerImageVnd: 1 });
    await expect(runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, fakePaid(() => leanJson(), calls))).rejects.toThrow(/vượt trần/);
    await updateDnaSettings(ctx.founder, { maxCostPerImageVnd: 5000 });
    expect(calls).toHaveLength(0);
  });

  it("7. a duplicate submission (same request key) is refused: one provider call", async () => {
    await priced();
    const { ref } = await reference();
    const calls: VisionRequest[] = [];
    const k = key();
    await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: k, confirmPaid: true, analysisMode: "LEAN", force: true }, fakePaid(() => leanJson(), calls));
    await expect(runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: k, confirmPaid: true, analysisMode: "LEAN", force: true }, fakePaid(() => leanJson(), calls))).rejects.toThrow(/đã được gửi/);
    expect(calls).toHaveLength(1);
  });

  it("8. an approved batch budget is never exceeded, and cannot be above the configured batch limit", async () => {
    await priced();
    await updateDnaSettings(ctx.founder, { maxBatchBudgetVnd: 20000 });
    const a = await reference();
    const b = await reference();
    const calls: VisionRequest[] = [];
    const deps = fakePaid(() => leanJson(), calls);
    const batchKey = `batch-${randomUUID()}`;
    const est = await estimateDna(ctx.founder, { referenceId: a.ref.id }, "OPENAI", deps, "LEAN");
    expect(est.requestCount).toBe(1);
    expect(est.budget.remainingVnd).toBeGreaterThan(0);
    const approved = est.costVnd!; // exactly one image estimate: the second image cannot fit
    await runDnaAnalysis(ctx.founder, { source: { referenceId: a.ref.id }, providerId: "OPENAI", requestKey: `${batchKey}#1`, confirmPaid: true, analysisMode: "LEAN", batch: { key: batchKey, approvedVnd: approved } }, deps);
    await expect(
      runDnaAnalysis(ctx.founder, { source: { referenceId: b.ref.id }, providerId: "OPENAI", requestKey: `${batchKey}#2`, confirmPaid: true, analysisMode: "LEAN", batch: { key: batchKey, approvedVnd: approved } }, deps),
    ).rejects.toThrow(/vượt ngân sách lô/);
    await expect(
      runDnaAnalysis(ctx.founder, { source: { referenceId: b.ref.id }, providerId: "OPENAI", requestKey: `${batchKey}x#3`, confirmPaid: true, analysisMode: "LEAN", batch: { key: `${batchKey}x`, approvedVnd: 999_999 } }, deps),
    ).rejects.toThrow(/vượt giới hạn/);
    expect(calls).toHaveLength(1);
  });

  it("11. timeout: unknown billing stays PENDING (never a confirmed zero), INCOMPLETE row kept, no automatic retry", async () => {
    await priced();
    const { ref } = await reference();
    const calls: VisionRequest[] = [];
    await expect(
      runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, fakePaid(() => { throw new ProviderError("TIMEOUT", "slow"); }, calls)),
    ).rejects.toThrow(/có thể đã tính phí/);
    expect(calls).toHaveLength(1);
    const u = await rawQuery<{ status: string; actualCostVnd: string | null; costStatus: string }>(`SELECT status, "actualCostVnd"::text, "costStatus"::text FROM "AiUsageLog" WHERE operation LIKE 'DNA_LEAN:%' AND "errorCode" = 'UNKNOWN_OUTCOME'`);
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ status: "PENDING", actualCostVnd: null, costStatus: "ESTIMATED" });
    const rows = await listAnalyses(ctx.founder, ref.id);
    expect(rows.map((r) => r.status)).toEqual(["INCOMPLETE"]);
  });

  it("9. manual LEAN mode never calls a paid API; invalid JSON is rejected with the exact path and nothing is saved", async () => {
    const { ref } = await reference();
    let factoryCalls = 0;
    const deps: DnaDeps = { visionFactory: (id, s) => { factoryCalls++; return createVisionProvider(id, s); } };
    const pkg = await manualDnaPackage(ctx.founder, { referenceId: ref.id }, deps, "LEAN");
    expect(pkg.prompt).toContain("smartScore");
    expect(pkg.prompt).toContain('"maximum":30');
    await expect(importManualDna(ctx.founder, { source: { referenceId: ref.id }, rawJson: leanJson({ smartScore: { ...mockLean().smartScore, commercialPotential: { score: 32, reason: "x" } } }), model: null, externalSource: "ChatGPT", attestImageAttached: true, analysisMode: "LEAN" }, deps)).rejects.toThrow(/smartScore\.commercialPotential\.score/);
    expect(await listAnalyses(ctx.founder, ref.id)).toHaveLength(0);
    const row = await importManualDna(ctx.founder, { source: { referenceId: ref.id }, rawJson: "```json\n" + leanJson() + "\n```", model: "gpt-x", externalSource: "ChatGPT", attestImageAttached: true, analysisMode: "LEAN" }, deps);
    expect(row).toMatchObject({ provider: "MANUAL", mode: "MANUAL_IMPORT", analysisMode: "LEAN", smartTotal: 82, smartRank: "B" });
    expect(factoryCalls).toBe(0);
  });
});

describe("LEAN: independence, normalized input, library, database rules", () => {
  it("7. founder scores, Golden classification and previous evaluations are not sent; founder evaluations unchanged", async () => {
    await priced();
    const { ref } = await reference("GOLDEN_REFERENCE");
    const ev = await createFounderEvaluation(ctx.founder, { referenceArtworkId: ref.id, aestheticScore: 97, commercialScore: 99, confidence: "VERY_HIGH", comment: "Nhận xét bí mật của nhà sáng lập" });
    const calls: VisionRequest[] = [];
    await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, fakePaid(() => leanJson(), calls));
    const sent = `${calls[0]!.system}\n${calls[0]!.user}`;
    for (const leak of ["GOLDEN_REFERENCE", "HM-GOLDEN", "Nhận xét bí mật", "97", "99", "aestheticScore", "commercialScore"]) expect(sent).not.toContain(leak);
    const after = (await ctx.founder.from("ExpertEvaluation").select("*").eq("id", ev.id).single()).data!;
    expect(after).toMatchObject({ aestheticScore: 97, commercialScore: 99, comment: "Nhận xét bí mật của nhà sáng lập" });
    // 8. No market score anywhere.
    const cols = await rawQuery<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name = 'ReferenceArtworkAnalysis' AND column_name ILIKE '%market%'`);
    expect(cols).toEqual([]);
  });

  it("an unsaved upload with a confirmed product region: the region is analysed (UPLOAD_REGION) and is part of the cache key", async () => {
    await priced();
    const upload = await makeImage({ width: 1000, height: 700 });
    const calls: VisionRequest[] = [];
    const deps = fakePaid(() => leanJson(), calls);
    const region = { method: "RECT_CROP" as const, rect: { x: 0.1, y: 0.1, w: 0.6, h: 0.6 } };
    const r1 = await runDnaAnalysis(ctx.founder, { source: { upload, region }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, deps);
    expect(r1.analysis.imageSource).toBe("UPLOAD_REGION");
    expect(r1.analysis.configKey).toMatch(/:region:[0-9a-f]{12}$/);
    const r2 = await runDnaAnalysis(ctx.founder, { source: { upload }, providerId: "OPENAI", requestKey: key(), confirmPaid: true, analysisMode: "LEAN" }, deps);
    expect(r2.cached).toBe(false);
    expect(r2.analysis.imageSource).toBe("ORIGINAL");
    expect(calls).toHaveLength(2);
  });

  it("9. library scores: latest LEAN for the CURRENT image; old DEEP records stay readable; unscored = no entry", async () => {
    const { ref } = await reference();
    const deep = await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "MOCK", requestKey: key(), confirmPaid: false });
    expect(deep.analysis.analysisMode).toBe("DEEP");
    expect(toDnaView(deep.analysis, false).result).not.toBeNull();
    const plain = await reference();
    let scores = await latestScores(ctx.founder, [ref, plain.ref]);
    expect(scores.size).toBe(0);
    await runDnaAnalysis(ctx.founder, { source: { referenceId: ref.id }, providerId: "MOCK", requestKey: key(), confirmPaid: false, analysisMode: "LEAN" });
    scores = await latestScores(ctx.founder, [ref, plain.ref]);
    expect(scores.get(ref.id)).toMatchObject({ total: 82, rank: "B", coverage: 1, learningValue: null, rubricVersion: "smart-3.0" });
    expect(scores.has(plain.ref.id)).toBe(false);
  });

  it("database rules: no rank without a complete total, rank follows the band, DEEP rows cannot carry a score", async () => {
    const sha = "b".repeat(64);
    const insert = (cols: string) =>
      ctx.founder.from("ReferenceArtworkAnalysis").insert({ sourceSha256: sha, mode: "AI_STANDARD", provider: "MOCK", promptVersion: "x", configKey: `x-${randomUUID()}`, status: "COMPLETED", ...JSON.parse(cols) });
    expect((await insert('{"analysisMode":"LEAN","rubricVersion":"smart-1.0","smartTotal":90,"smartAvailable":90,"smartCoverage":1,"smartRank":"S"}')).error).not.toBeNull();
    expect((await insert('{"analysisMode":"LEAN","rubricVersion":"smart-1.0","smartTotal":60,"smartAvailable":60,"smartCoverage":0.7,"smartRank":"D"}')).error).not.toBeNull();
    expect((await insert('{"analysisMode":"LEAN","rubricVersion":"smart-1.0","smartTotal":90,"smartAvailable":80,"smartCoverage":1,"smartRank":"A"}')).error).not.toBeNull();
    expect((await insert('{"analysisMode":"DEEP","smartTotal":90,"smartAvailable":90,"smartCoverage":1,"smartRank":"A"}')).error).not.toBeNull();
    expect((await insert('{"analysisMode":"LEAN"}')).error).not.toBeNull();
    expect((await insert('{"analysisMode":"LEAN","rubricVersion":"smart-1.0","smartTotal":null,"smartAvailable":40,"smartCoverage":0.55,"smartRank":null}')).error).toBeNull();
    expect((await insert('{"analysisMode":"LEAN","rubricVersion":"smart-1.0","smartTotal":90,"smartAvailable":90,"smartCoverage":1,"smartRank":"A"}')).error).toBeNull();
  });
});
