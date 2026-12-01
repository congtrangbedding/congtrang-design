import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DEFAULT_AI_SETTINGS, updateAiSettings } from "@/modules/creative/ai-settings";
import { runConcepts, type EngineDeps } from "@/modules/creative/engine";
import { buildContext } from "@/modules/creative/context";
import { mockConcepts } from "@/modules/creative/mock-data";
import { createProject, getProject, getWorkspace } from "@/modules/creative/projects";
import { OpenAICreativeProvider } from "@/modules/creative/providers/openai";
import type { ProjectInput } from "@/modules/creative/schemas";
import { listUnresolvedUsage, reconcileUsage } from "@/modules/creative/usage";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => randomUUID();

/** CB11-like project (Lộc Xuân Sum Vầy, combo 3). Exact Vietnamese text must be preserved. */
const cb11: ProjectInput = {
  name: "Lộc Xuân Sum Vầy",
  productLineCode: "SEASONAL",
  collectionName: "CB11 — Lộc Xuân Sum Vầy",
  theme: "Tết sum vầy, lộc xuân",
  productType: "COMBO_3",
  artworkCount: 3,
  exactTexts: ["Lộc Xuân Sum Vầy", "An Khang Thịnh Vượng", "Vạn Sự Như Ý"],
  shape: "RECTANGLE",
  widthCm: 60,
  heightCm: 40,
  aspectRatio: "3:2",
  qualityTarget: 95,
};

type Call = { body: Record<string, unknown>; opts: Record<string, unknown> };

/** Real OpenAICreativeProvider wired to a fake Responses API (no network): exercises the actual request shape. */
function fakeOpenAI(behaviour: (body: Record<string, unknown>) => unknown, calls: Call[] = []): EngineDeps {
  const create = async (body: Record<string, unknown>, opts: Record<string, unknown>) => {
    calls.push({ body, opts });
    const r = behaviour(body);
    if (r instanceof Error) throw r;
    return r;
  };
  const provider = new OpenAICreativeProvider("test-key", "gpt-6.2-sol", { create } as never, { reasoningEffort: "low" });
  return { providerFactory: () => provider };
}

async function priced(timeoutSeconds = 240) {
  await updateAiSettings(ctx.founder, { ...DEFAULT_AI_SETTINGS, maxOutputTokens: 8000, timeoutSeconds, openai: { model: "gpt-6.2-sol", inputVndPer1M: 52_000, outputVndPer1M: 260_000, reasoningEffort: "low" } });
}

/** A valid concepts JSON (same schema the provider must return), built from the real project context. */
async function validConcepts(projectId: string) {
  const project = (await getProject(ctx.founder, projectId))!;
  const { payload } = await buildContext(ctx.founder, project, { withImages: false });
  return JSON.stringify(mockConcepts(payload));
}

describe("OpenAI hotfix: request shape and valid structured response", () => {
  it("one request with reasoning low, max_output_tokens 8000, timeout ≤ 240 s, no retries; concepts saved with exact Vietnamese text", async () => {
    await priced(600);
    const p = await createProject(ctx.founder, cb11);
    const json = await validConcepts(p.id);
    const calls: Call[] = [];
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakeOpenAI(() => ({ status: "completed", output_text: json, model: "gpt-6.2-sol", usage: { input_tokens: 9000, output_tokens: 5000 }, _request_id: "req_ok" }), calls));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body).toMatchObject({ model: "gpt-6.2-sol", max_output_tokens: 8000, reasoning: { effort: "low" } });
    expect(calls[0]!.opts).toEqual({ timeout: 240_000, maxRetries: 0 });
    expect(JSON.stringify(calls[0]!.body.input)).toContain("Lộc Xuân Sum Vầy");
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.concepts).toHaveLength(3);
    expect(ws.usage[0]).toMatchObject({ status: "SUCCEEDED", costStatus: "ACTUAL", actualCostVnd: Math.ceil((9000 * 52_000 + 5000 * 260_000) / 1_000_000) });
  });
});

describe("OpenAI hotfix: failures", () => {
  it("unsupported parameter / invalid model: FAILED, not charged, actionable message with request id; nothing saved", async () => {
    await priced();
    const p = await createProject(ctx.founder, cb11);
    const unsupported = Object.assign(new Error("Unsupported value: 'reasoning.effort' does not support 'none' with this model."), { status: 400, code: "unsupported_value", param: "reasoning.effort", requestID: "req_bad" });
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakeOpenAI(() => unsupported))).rejects.toThrow(/không chấp nhận một tham số.*tham số reasoning\.effort.*request req_bad/s);
    const missing = Object.assign(new Error("The model `gpt-image-2.6-flare` does not exist or you do not have access to it."), { status: 404, code: "model_not_found", requestID: "req_404" });
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakeOpenAI(() => missing))).rejects.toThrow(/không phải model tạo ảnh/);
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.concepts).toHaveLength(0);
    expect(ws.usage.map((u) => [u.status, u.errorCode, u.chargeAssumed])).toEqual([
      ["FAILED", "MODEL_NOT_FOUND", false],
      ["FAILED", "UNSUPPORTED_PARAMETER", false],
    ]);
  });

  it("incomplete response: billed usage recorded (chargeAssumed + actual cost), invalid JSON never saved", async () => {
    await priced();
    const p = await createProject(ctx.founder, cb11);
    await expect(
      runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakeOpenAI(() => ({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output_text: '{"commercialAnalysis":', usage: { input_tokens: 9000, output_tokens: 8000 }, _request_id: "req_cut" }))),
    ).rejects.toThrow(/bị cắt giữa chừng/);
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.concepts).toHaveLength(0);
    expect(ws.runs[0]).toMatchObject({ status: "FAILED", kind: "CONCEPTS" });
    expect(ws.usage[0]).toMatchObject({ status: "FAILED", chargeAssumed: true, errorCode: "INCOMPLETE", costStatus: "ACTUAL", actualCostVnd: Math.ceil((9000 * 52_000 + 8000 * 260_000) / 1_000_000) });
  });

  it("timeout: one attempt only, outcome UNKNOWN (pending, counted in budget), duplicate run refused, founder reconciliation", async () => {
    await priced();
    const p = await createProject(ctx.founder, cb11);
    const calls: Call[] = [];
    const timeout = () => Object.assign(new Error("Request timed out."), { name: "APIConnectionTimeoutError" });
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakeOpenAI(timeout, calls))).rejects.toThrow(/có thể đã tính phí.*KHÔNG tự gửi lại/s);
    expect(calls).toHaveLength(1);
    const ws = await getWorkspace(ctx.founder, p.id);
    expect(ws.usage[0]).toMatchObject({ status: "PENDING", errorCode: "UNKNOWN_OUTCOME" });
    const [spent] = await rawQuery<{ v: string }>(`SELECT private.ai_spent_month()::text AS v`);
    expect(Number(spent!.v)).toBe(ws.usage[0]!.estimatedCostVnd);

    // No duplicate paid request while the outcome is unknown.
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakeOpenAI(timeout, calls))).rejects.toThrow(/đang được xử lý/);
    expect(calls).toHaveLength(1);

    const unresolved = await listUnresolvedUsage(ctx.founder);
    expect(unresolved.map((u) => u.id)).toEqual([ws.usage[0]!.id]);
    await expect(reconcileUsage(ctx.founder, { id: ws.usage[0]!.id, charged: true, actualCostVnd: 1200, note: "" })).rejects.toThrow(/nguồn đối soát/);
    await reconcileUsage(ctx.founder, { id: ws.usage[0]!.id, charged: true, actualCostVnd: 1200, note: "OpenAI Usage 01/12" });
    const [after] = await rawQuery<{ status: string; chargeAssumed: boolean; actualCostVnd: number; errorCode: string }>(`SELECT status, "chargeAssumed", "actualCostVnd", "errorCode" FROM "AiUsageLog" WHERE id = $1`, [ws.usage[0]!.id]);
    expect(after).toEqual({ status: "FAILED", chargeAssumed: true, actualCostVnd: 1200, errorCode: "RECONCILED_CHARGED" });
    const [spent2] = await rawQuery<{ v: string }>(`SELECT private.ai_spent_month()::text AS v`);
    expect(Number(spent2!.v)).toBe(1200);
    await expect(reconcileUsage(ctx.founder, { id: ws.usage[0]!.id, charged: false, actualCostVnd: null, note: "again" })).rejects.toThrow(/Không tìm thấy|đã được đối soát/);
    expect(await listUnresolvedUsage(ctx.founder)).toHaveLength(0);
  });

  it("budget reservation still blocks a request whose estimate exceeds the monthly budget (no call made)", async () => {
    await priced();
    await ctx.founder.from("ApplicationSetting").upsert({ key: "monthlyAiBudgetVnd", value: 100 as never }, { onConflict: "key" });
    const p = await createProject(ctx.founder, cb11);
    const calls: Call[] = [];
    await expect(runConcepts(ctx.founder, { projectId: p.id, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fakeOpenAI(() => new Error("never"), calls))).rejects.toThrow(/Vượt ngân sách/);
    expect(calls).toHaveLength(0);
  });
});
