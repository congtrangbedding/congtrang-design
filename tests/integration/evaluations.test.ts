import { describe, expect, it } from "vitest";
import { DomainError } from "@/modules/knowledge/errors";
import { createFounderEvaluation } from "@/modules/knowledge/evaluations";
import { createReference } from "@/modules/knowledge/references";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { TEST_USERS, signedInClient } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();

const newRef = () => createReference(ctx.founder, { title: "Thỏ ngọc", productLineCode: "KIDS", classification: "GENERAL_REFERENCE" });
const comment = "Màu sắc hài hòa, chữ “Chúc mừng năm mới” đúng dấu — khách hàng sẽ thích ngay.";

describe("founder evaluation persistence", () => {
  it("persists all separate fields and survives a new session (restart)", async () => {
    const ref = await newRef();
    const created = await createFounderEvaluation(ctx.founder, {
      referenceArtworkId: ref.id,
      aestheticScore: 87,
      commercialScore: 93,
      confidence: "HIGH",
      positiveSignals: ["Bố cục đẹp", "Màu bắt mắt"],
      negativeSignals: ["Chữ hơi nhỏ"],
      comment,
    });
    expect(created.code).toBe("HM-EXP-0002");

    const fresh = await signedInClient(TEST_USERS.founder);
    const { data } = await fresh.from("ExpertEvaluation").select("*").eq("id", created.id).single();
    expect(data).toMatchObject({
      evaluatorType: "FOUNDER",
      aestheticScore: 87,
      commercialScore: 93,
      confidence: "HIGH",
      positiveSignals: ["Bố cục đẹp", "Màu bắt mắt"],
      negativeSignals: ["Chữ hơi nhỏ"],
      comment,
    });
  });

  it("re-evaluating preserves history", async () => {
    const ref = await newRef();
    const first = await createFounderEvaluation(ctx.founder, { referenceArtworkId: ref.id, aestheticScore: 70, commercialScore: 65, confidence: "LOW" });
    const second = await createFounderEvaluation(ctx.founder, { referenceArtworkId: ref.id, aestheticScore: 96, commercialScore: 98, confidence: "VERY_HIGH" });
    const { data } = await ctx.founder.from("ExpertEvaluation").select("*").eq("referenceArtworkId", ref.id).order("createdAt");
    expect(data?.map((e) => e.id)).toEqual([first.id, second.id]);
    expect(data?.[0]).toMatchObject({ aestheticScore: 70, commercialScore: 65, confidence: "LOW" });
  });

  it("does not touch the original HM-EXP-0001 or the historical AI row", async () => {
    const { data: seeded } = await ctx.founder.from("ReferenceArtwork").select("id").eq("goldenCode", "HM-GOLDEN-SEASONAL-001").single();
    await createFounderEvaluation(ctx.founder, { referenceArtworkId: seeded!.id, aestheticScore: 99, commercialScore: 98, confidence: "HIGH" });
    const { data } = await ctx.founder.from("ExpertEvaluation").select("*").eq("referenceArtworkId", seeded!.id);
    expect(data?.find((e) => e.evaluatorType === "AI_HISTORICAL")).toMatchObject({ aestheticScore: 94, commercialScore: 90, overallScore: 92 });
    expect(data?.find((e) => e.code === "HM-EXP-0001")).toMatchObject({ aestheticScore: 100, commercialScore: 100 });
  });
});

describe("score validation at service and database level", () => {
  it.each([
    { aestheticScore: 101, commercialScore: 50 },
    { aestheticScore: -5, commercialScore: 50 },
    { aestheticScore: 50, commercialScore: 50.5 },
  ])("service rejects %o", async (scores) => {
    const ref = await newRef();
    await expect(createFounderEvaluation(ctx.founder, { referenceArtworkId: ref.id, confidence: "MEDIUM", ...scores })).rejects.toBeInstanceOf(DomainError);
  });

  it("service requires explicit scores (no default)", async () => {
    const ref = await newRef();
    const err = await createFounderEvaluation(ctx.founder, { referenceArtworkId: ref.id, confidence: "MEDIUM" } as never).catch((e) => e);
    expect((err as DomainError).fieldErrors.aestheticScore).toBe("Bắt buộc nhập điểm.");
  });

  it("database rejects out-of-range scores even when the service is bypassed", async () => {
    const ref = await newRef();
    const { error } = await ctx.founder.rpc("create_founder_evaluation", {
      p_reference_id: ref.id, p_aesthetic_score: 150, p_commercial_score: 50, p_confidence: "HIGH",
    });
    expect(error?.code).toBe("23514");
  });

  it("database rejects a founder evaluation without scores", async () => {
    const ref = await newRef();
    const { error } = await ctx.founder.from("ExpertEvaluation").insert({ referenceArtworkId: ref.id, evaluatorType: "FOUNDER", confidence: "HIGH" });
    expect(error).not.toBeNull();
  });

  it("evaluations cannot be edited or deleted (append-only)", async () => {
    const { data: before } = await ctx.founder.from("ExpertEvaluation").select("id").eq("code", "HM-EXP-0001").single();
    await ctx.founder.from("ExpertEvaluation").update({ aestheticScore: 1 }).eq("id", before!.id);
    await ctx.founder.from("ExpertEvaluation").delete().eq("id", before!.id);
    const { data: after } = await ctx.founder.from("ExpertEvaluation").select("aestheticScore").eq("id", before!.id).single();
    expect(after?.aestheticScore).toBe(100);
  });

  it("app users cannot fabricate AI evaluations", async () => {
    const ref = await newRef();
    const { error } = await ctx.founder.from("ExpertEvaluation").insert({ referenceArtworkId: ref.id, evaluatorType: "AI_HISTORICAL", aestheticScore: 99 });
    expect(error).not.toBeNull();
  });
});
