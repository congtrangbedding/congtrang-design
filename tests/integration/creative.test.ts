import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { updateAiSettings, DEFAULT_AI_SETTINGS } from "@/modules/creative/ai-settings";
import { buildContext, suggestContext } from "@/modules/creative/context";
import {
  approveBrief,
  editConcept,
  generatePrompts,
  importManualConcepts,
  rejectAllConcepts,
  runBrief,
  runConcepts,
  runRuleExtraction,
  saveBriefEdit,
  selectConcept,
  type EngineDeps,
} from "@/modules/creative/engine";
import { mockConcepts } from "@/modules/creative/mock-data";
import { createProject, getProject, getWorkspace, saveContextSelection } from "@/modules/creative/projects";
import { ProviderError, type CreativeProvider } from "@/modules/creative/providers/types";
import type { ProjectInput } from "@/modules/creative/schemas";
import { approveRule } from "@/modules/knowledge/rules";
import { updateSettings } from "@/modules/settings/settings";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => randomUUID();

const seasonal: ProjectInput = {
  name: "Tết Đinh Mùi — thảm đơn",
  productLineCode: "SEASONAL",
  collectionName: "Tết Đinh Mùi 2027",
  theme: "Tết con dê mang lộc",
  productType: "SINGLE_MAT",
  artworkCount: 1,
  exactTexts: ["Lộc về nhà"],
  shape: "RECTANGLE",
  widthCm: 60,
  heightCm: 40,
  aspectRatio: "3:2",
  qualityTarget: 95,
};
const combo: ProjectInput = {
  ...seasonal,
  name: "Combo 3 Tết",
  collectionName: "CB-HOMIES-001",
  productType: "COMBO_3",
  artworkCount: 3,
  exactTexts: ["An khang thịnh vượng", "Vạn sự như ý", "Tấn tài tấn lộc"],
};

/** Fake PAID provider (no network). Lets us test budget, duplicates and failures safely. */
function fakePaid(behaviour: "ok" | "timeout" | "garbage"): EngineDeps {
  const provider: CreativeProvider = {
    id: "OPENAI",
    model: "test-model",
    supportsImages: true,
    isPaid: true,
    notConfiguredReason: null,
    async generate(req) {
      if (behaviour === "timeout") throw new ProviderError("TIMEOUT", "simulated");
      if (behaviour === "garbage") return { text: "not json", model: "test-model", inputTokens: 10, outputTokens: 5 };
      return { text: JSON.stringify(req.mock!()), model: "test-model", inputTokens: 4000, outputTokens: 6000 };
    },
  };
  return { providerFactory: () => provider };
}

async function pricing() {
  await updateAiSettings(ctx.founder, { ...DEFAULT_AI_SETTINGS, maxOutputTokens: 10000, openai: { model: "test-model", inputVndPer1M: 50_000, outputVndPer1M: 200_000 } });
}

describe("design project", () => {
  it("creates a project with a HM-PRJ code, defaults and the real product line", async () => {
    const p = await createProject(ctx.founder, seasonal);
    expect(p).toMatchObject({ code: "HM-PRJ-0001", widthCm: 60, heightCm: 40, aspectRatio: "3:2", status: "DRAFT", exactTexts: ["Lộc về nhà"] });
    const full = await getProject(ctx.founder, p.id);
    expect(full?.productLine.code).toBe("SEASONAL");
    const { count } = await ctx.founder.from("ProductLine").select("id", { count: "exact", head: true });
    expect(count).toBe(6);
  });

  it("database also refuses a combo whose text count does not match", async () => {
    const { data: line } = await ctx.founder.from("ProductLine").select("id").eq("code", "SEASONAL").single();
    const { error } = await ctx.founder.from("DesignProject").insert({
      name: "x", productLineId: line!.id, theme: "x", productType: "COMBO_3", artworkCount: 3, exactTexts: ["a", "b"],
    });
    expect(error).not.toBeNull();
  });
});

describe("knowledge retrieval and context preview", () => {
  it("a seasonal project retrieves HM-GOLDEN-SEASONAL-001 and flags the missing original image", async () => {
    const p = (await getProject(ctx.founder, (await createProject(ctx.founder, seasonal)).id))!;
    const s = await suggestContext(ctx.founder, p);
    expect(s.golden.map((g) => g.goldenCode)).toEqual(["HM-GOLDEN-SEASONAL-001"]);
    const { payload, images } = await buildContext(ctx.founder, p, { withImages: true });
    expect(images).toHaveLength(0);
    expect(payload.limitations.join(" ")).toMatch(/Dê mang lộc về.*chưa được tải lên/);
    expect(payload.references[0]).toMatchObject({ imageAvailable: false, imageProvidedToModel: false });
    expect(payload.references[0]!.founderEvaluations[0]).toMatchObject({ code: "HM-EXP-0001", aestheticScore: 100, commercialScore: 100, confidence: "VERY_HIGH" });
    expect(payload.rubric?.version).toBe("v0.1");
  });

  it("a KIDS project gets neither the seasonal golden reference nor the seasonal rubric", async () => {
    const p = (await getProject(ctx.founder, (await createProject(ctx.founder, { ...seasonal, productLineCode: "KIDS", collectionName: undefined, theme: "Gấu con" })).id))!;
    const { payload } = await buildContext(ctx.founder, p, { withImages: false });
    expect(payload.references).toHaveLength(0);
    expect(payload.rubric).toBeNull();
  });

  it("founder-curated selection replaces the automatic one and is recorded in the snapshot", async () => {
    const created = await createProject(ctx.founder, seasonal);
    await saveContextSelection(ctx.founder, created.id, [], []);
    await runConcepts(ctx.founder, { projectId: created.id, providerId: "MOCK", requestKey: key() });
    const { data: snaps } = await ctx.founder.from("CreativeContextSnapshot").select("*").eq("projectId", created.id);
    expect(snaps).toHaveLength(1);
    expect(snaps![0]!.referenceIds).toEqual([]);
  });
});

describe("concepts", () => {
  it("MOCK run saves three labelled concepts with the exact text and a usage record without cost", async () => {
    const p = await createProject(ctx.founder, seasonal);
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.concepts).toHaveLength(3);
    expect(ws.concepts.every((c) => c.source === "MOCK")).toBe(true);
    expect(new Set(ws.concepts.map((c) => c.title)).size).toBe(3);
    expect((ws.concepts[0]!.content as { exactTexts: string[] }).exactTexts).toEqual(["Lộc về nhà"]);
    expect(ws.usage[0]).toMatchObject({ provider: "MOCK", costStatus: "NONE", estimatedCostVnd: 0, status: "SUCCEEDED" });
    expect((await getProject(ctx.founder, p.id))!.status).toBe("CONCEPTS_READY");
  });

  it("the same request key cannot run twice", async () => {
    const p = await createProject(ctx.founder, seasonal);
    const k = key();
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: k });
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: k })).rejects.toThrow(/đã được gửi/);
    expect((await getWorkspace(ctx.founder, p.id)).concepts).toHaveLength(3);
  });

  it("select with reason, edit as a new concept (original preserved), reject the rest", async () => {
    const p = await createProject(ctx.founder, seasonal);
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
    const [a, b] = (await getWorkspace(ctx.founder, p.id)).concepts;
    const edited = await editConcept(ctx.founder, a!.id, { title: "Bản sửa của founder" });
    expect(edited).toMatchObject({ source: "FOUNDER_EDIT", parentConceptId: a!.id, title: "Bản sửa của founder" });
    const { data: original } = await ctx.founder.from("CreativeConcept").select("title").eq("id", a!.id).single();
    expect(original!.title).toBe(a!.title);
    const { error } = await ctx.founder.from("CreativeConcept").update({ title: "lén sửa" }).eq("id", a!.id);
    expect(error?.message).toMatch(/bất biến/);

    const proj = await selectConcept(ctx.founder, b!.id, "Màu sắc nổi bật nhất");
    expect(proj).toMatchObject({ selectedConceptId: b!.id, selectionReason: "Màu sắc nổi bật nhất", status: "CONCEPT_SELECTED" });
    // Remaining candidates: the two other AI concepts + the founder's edited copy.
    expect(await rejectAllConcepts(ctx.founder, p.id, "Chưa đủ khác biệt")).toBe(3);
    const concepts = (await getWorkspace(ctx.founder, p.id)).concepts;
    expect(concepts.filter((c) => c.status === "SELECTED").map((c) => c.id)).toEqual([b!.id]);
    expect(concepts.filter((c) => c.status === "REJECTED")).toHaveLength(3);
    expect(concepts.find((c) => c.status === "REJECTED")?.decisionNote).toBe("Chưa đủ khác biệt");
  });

  it("manual import: invalid JSON saves nothing; valid JSON is saved as MANUAL", async () => {
    const p = await createProject(ctx.founder, seasonal);
    await expect(importManualConcepts(ctx.founder, { projectId: p.id, json: '{"concepts": []}', requestKey: key() })).rejects.toThrow(/không đúng cấu trúc/);
    expect((await getWorkspace(ctx.founder, p.id)).concepts).toHaveLength(0);
    const full = (await getProject(ctx.founder, p.id))!;
    const { payload } = await buildContext(ctx.founder, full, { withImages: false });
    await importManualConcepts(ctx.founder, { projectId: p.id, json: "```json\n" + JSON.stringify(mockConcepts(payload)) + "\n```", requestKey: key() });
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.concepts.map((c) => c.source)).toEqual(["MANUAL", "MANUAL", "MANUAL"]);
  });
});

describe("Master Design Brief, combo planning and prompts", () => {
  it("combo 3: brief plans 3 independent artworks with the exact texts; edits create versions; prompts need approval", async () => {
    const p = await createProject(ctx.founder, combo);
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
    const concepts = (await getWorkspace(ctx.founder, p.id)).concepts;
    await expect(runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() }).catch((e) => { throw e; })).rejects.toThrow(/chọn một ý tưởng/);
    await selectConcept(ctx.founder, concepts[0]!.id, "Hợp mùa Tết");

    const v1 = await runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
    expect(v1).toMatchObject({ version: 1, status: "DRAFT", isCurrent: true, source: "MOCK" });
    let ws = await getWorkspace(ctx.founder, p.id);
    const v1Plans = ws.plans.filter((x) => x.briefId === v1.id);
    expect(v1Plans.map((x) => [x.designCode, x.exactText])).toEqual([
      [`${p.code}-A01`, "An khang thịnh vượng"],
      [`${p.code}-A02`, "Vạn sự như ý"],
      [`${p.code}-A03`, "Tấn tài tấn lộc"],
    ]);
    expect((v1.content as { collectionIdentity: unknown }).collectionIdentity).not.toBeNull();

    await expect(generatePrompts(ctx.founder, p.id)).rejects.toThrow(/duyệt brief/);

    const v2 = await saveBriefEdit(ctx.founder, { projectId: p.id, edit: { designStory: "Câu chuyện đã chỉnh", artworks: [{ position: 2, uniqueMessage: "Thông điệp riêng mới" }] }, changeNote: "Làm rõ câu chuyện" });
    expect(v2).toMatchObject({ version: 2, isCurrent: true, status: "DRAFT", source: "FOUNDER_EDIT" });
    ws = await getWorkspace(ctx.founder, p.id);
    const old = ws.briefs.find((x) => x.version === 1)!;
    expect(old.isCurrent).toBe(false);
    expect((old.content as { designStory: string }).designStory).not.toBe("Câu chuyện đã chỉnh");
    expect((ws.plans.find((x) => x.briefId === v2.id && x.position === 2)!.plan as { uniqueMessage: string }).uniqueMessage).toBe("Thông điệp riêng mới");
    const { error } = await ctx.founder.from("DesignBrief").update({ content: {} }).eq("id", old.id);
    expect(error?.message).toMatch(/bất biến/);

    await approveBrief(ctx.founder, v2.id);
    await expect(approveBrief(ctx.founder, old.id)).rejects.toThrow(/hiện tại/);
    expect(await generatePrompts(ctx.founder, p.id)).toBe(12);
    ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.prompts).toHaveLength(12);
    for (const plan of ws.plans.filter((x) => x.briefId === v2.id)) {
      const mine = ws.prompts.filter((x) => x.artworkPlanId === plan.id);
      expect(mine).toHaveLength(4);
      for (const pr of mine) expect(pr.prompt).toContain(`"${plan.exactText}"`);
    }
    expect((await getProject(ctx.founder, p.id))!.status).toBe("PROMPTS_READY");
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() })).rejects.toThrow(/Brief đã duyệt/);
  });
});

describe("budget control and provider errors (fake paid provider, no network)", () => {
  it("requires explicit confirmation of the estimated cost", async () => {
    await pricing();
    const p = await createProject(ctx.founder, seasonal);
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key() }, fakePaid("ok"))).rejects.toThrow(/xác nhận chi phí/);
    expect((await getWorkspace(ctx.founder, p.id)).usage).toHaveLength(0);
  });

  it("records estimated and actual cost for a successful paid run", async () => {
    await pricing();
    const p = await createProject(ctx.founder, seasonal);
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakePaid("ok"));
    const u = (await getWorkspace(ctx.founder, p.id)).usage[0]!;
    expect(u).toMatchObject({ provider: "OPENAI", status: "SUCCEEDED", inputTokens: 4000, outputTokens: 6000, actualCostVnd: 1400, costStatus: "ACTUAL" });
    expect(u.estimatedCostVnd).toBeGreaterThan(0);
  });

  it("blocks a paid request that would exceed the monthly budget (server-side) and saves nothing", async () => {
    await pricing();
    await updateSettings(ctx.founder, { monthlyAiBudgetVnd: 100, qualityTargetScore: 95, maxImageOperationsPerProject: 12 });
    const p = await createProject(ctx.founder, seasonal);
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakePaid("ok"))).rejects.toThrow(/Vượt ngân sách/);
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.concepts).toHaveLength(0);
    expect(ws.usage[0]).toMatchObject({ status: "BLOCKED", errorCode: "BUDGET_EXCEEDED" });
  });

  it("a provider timeout is an UNKNOWN billing outcome (kept PENDING for reconciliation) and is never replaced by mock output", async () => {
    await pricing();
    const p = await createProject(ctx.founder, seasonal);
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakePaid("timeout"))).rejects.toThrow(/không phản hồi trong thời gian/);
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.concepts).toHaveLength(0);
    expect(ws.usage[0]).toMatchObject({ status: "PENDING", errorCode: "UNKNOWN_OUTCOME" });
    expect(ws.runs[0]).toMatchObject({ status: "FAILED", kind: "CONCEPTS" });
  });

  it("invalid structured output is not saved (run FAILED, previous concepts preserved)", async () => {
    await pricing();
    const p = await createProject(ctx.founder, seasonal);
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakePaid("garbage"))).rejects.toThrow(/JSON hợp lệ/);
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.concepts).toHaveLength(3);
    expect(ws.runs[0]).toMatchObject({ status: "FAILED" });
  });

  it("a usage record cannot be edited after completion", async () => {
    const p = await createProject(ctx.founder, seasonal);
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
    const u = (await getWorkspace(ctx.founder, p.id)).usage[0]!;
    const { error } = await ctx.founder.from("AiUsageLog").update({ actualCostVnd: 0 }).eq("id", u.id);
    expect(error?.message).toMatch(/không được sửa/);
  });
});

describe("expert rule extraction", () => {
  it("creates PROPOSED rules only, capped for a single artwork; the founder approves explicitly", async () => {
    const { data: ev } = await ctx.founder.from("ExpertEvaluation").select("id").eq("code", "HM-EXP-0001").single();
    const proposals = await runRuleExtraction(ctx.founder, { evaluationIds: [ev!.id], providerId: "MOCK", requestKey: key() });
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ confidence: "MEDIUM", sourceEvaluationIds: [ev!.id] });
    expect(proposals[0]!.supportingComments[0]).toContain("màu sắc bắt mắt");
    const { data: rule } = await ctx.founder.from("ExpertRule").select("status, ruleCode, productLines:ProductLine(code)").eq("ruleCode", proposals[0]!.ruleCode).eq("isCurrent", true).single();
    expect(rule).toMatchObject({ status: "PROPOSED", productLines: [{ code: "SEASONAL" }] });
    const approved = await approveRule(ctx.founder, proposals[0]!.ruleCode);
    expect(approved.status).toBe("CONFIRMED");
    const { data: comment } = await ctx.founder.from("ExpertEvaluation").select("comment").eq("id", ev!.id).single();
    expect(comment!.comment).toMatch(/^màu sắc bắt mắt dễ tạo ấn tượng/);
  });
});

describe("RLS on Phase 02 data", () => {
  const TABLES = ["DesignProject", "CreativeConcept", "DesignBrief", "ArtworkPlan", "GenerationPrompt", "AiUsageLog", "CreativeContextSnapshot", "CreativeRun", "RuleProposal", "EvaluationRubric"] as const;

  it.each(TABLES)("non-members and signed-out visitors cannot read %s", async (t) => {
    const p = await createProject(ctx.founder, seasonal);
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key() });
    const outsider = await ctx.outsider.from(t).select("*").limit(5);
    expect(outsider.data ?? []).toHaveLength(0);
    const anon = await anonClient().from(t).select("*").limit(5);
    expect(anon.error !== null || (anon.data ?? []).length === 0).toBe(true);
  });

  it("non-members cannot create projects, reserve budget or edit product-line profiles", async () => {
    const { data: line } = await ctx.founder.from("ProductLine").select("id").eq("code", "KIDS").single();
    const a = await ctx.outsider.from("DesignProject").insert({ name: "x", productLineId: line!.id, theme: "x", productType: "SINGLE_MAT", artworkCount: 1, exactTexts: ["x"] });
    const b = await ctx.outsider.rpc("reserve_ai_usage", { p_provider: "MOCK", p_model: "", p_operation: "CONCEPTS", p_project_id: null as unknown as string, p_request_key: key(), p_estimated_cost_vnd: 0 });
    await ctx.outsider.from("ProductLine").update({ styleCharacteristics: "hack" }).eq("id", line!.id);
    const { data: after } = await ctx.founder.from("ProductLine").select("styleCharacteristics").eq("id", line!.id).single();
    expect(a.error).not.toBeNull();
    expect(b.error).not.toBeNull();
    expect(after!.styleCharacteristics).toBeNull();
  });
});
