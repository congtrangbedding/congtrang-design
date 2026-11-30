import { describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { DomainError } from "@/modules/knowledge/errors";
import { createFounderEvaluation } from "@/modules/knowledge/evaluations";
import { createReference } from "@/modules/knowledge/references";
import { getTestDatabaseUrl } from "../helpers/test-db";
import { setupIntegrationEnv } from "../helpers/setup-integration";

const ctx = setupIntegrationEnv();

async function newRef() {
  return createReference(ctx.db, ctx.storage, { title: "Thỏ ngọc", productLineCode: "KIDS", classification: "GENERAL_REFERENCE" });
}

const comment = "Màu sắc hài hòa, chữ “Chúc mừng năm mới” đúng dấu — khách hàng sẽ thích ngay.";

describe("founder evaluation persistence", () => {
  it("persists all separate fields and survives a new connection (restart)", async () => {
    const ref = await newRef();
    const created = await createFounderEvaluation(ctx.db, {
      referenceArtworkId: ref.id,
      aestheticScore: 87,
      commercialScore: 93,
      confidence: "HIGH",
      positiveSignals: ["Bố cục đẹp", "Màu bắt mắt"],
      negativeSignals: ["Chữ hơi nhỏ"],
      comment,
    });
    expect(created.code).toBe("HM-EXP-0002");

    const fresh = new PrismaClient({ adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }) });
    try {
      const reloaded = await fresh.expertEvaluation.findUniqueOrThrow({ where: { id: created.id } });
      expect(reloaded).toMatchObject({
        evaluatorType: "FOUNDER",
        aestheticScore: 87,
        commercialScore: 93,
        confidence: "HIGH",
        positiveSignals: ["Bố cục đẹp", "Màu bắt mắt"],
        negativeSignals: ["Chữ hơi nhỏ"],
        comment,
      });
    } finally {
      await fresh.$disconnect();
    }
  });

  it("re-evaluating preserves history: earlier evaluations are never modified", async () => {
    const ref = await newRef();
    const first = await createFounderEvaluation(ctx.db, { referenceArtworkId: ref.id, aestheticScore: 70, commercialScore: 65, confidence: "LOW" });
    const second = await createFounderEvaluation(ctx.db, { referenceArtworkId: ref.id, aestheticScore: 96, commercialScore: 98, confidence: "VERY_HIGH" });

    const all = await ctx.db.expertEvaluation.findMany({ where: { referenceArtworkId: ref.id }, orderBy: { createdAt: "asc" } });
    expect(all.map((e) => e.id)).toEqual([first.id, second.id]);
    expect(all[0]).toMatchObject({ aestheticScore: 70, commercialScore: 65, confidence: "LOW" });
    expect(second.code).not.toBe(first.code);
  });

  it("founder evaluation does not touch the historical AI evaluation", async () => {
    const ref = await ctx.db.referenceArtwork.findUniqueOrThrow({ where: { goldenCode: "HM-GOLDEN-SEASONAL-001" } });
    await createFounderEvaluation(ctx.db, { referenceArtworkId: ref.id, aestheticScore: 99, commercialScore: 98, confidence: "HIGH" });
    const ai = await ctx.db.expertEvaluation.findFirstOrThrow({ where: { referenceArtworkId: ref.id, evaluatorType: "AI_HISTORICAL" } });
    expect(ai).toMatchObject({ aestheticScore: 94, commercialScore: 90, overallScore: 92 });
    const original = await ctx.db.expertEvaluation.findUniqueOrThrow({ where: { code: "HM-EXP-0001" } });
    expect(original).toMatchObject({ aestheticScore: 100, commercialScore: 100 });
  });
});

describe("score validation at service and database level", () => {
  it.each([
    { aestheticScore: 101, commercialScore: 50 },
    { aestheticScore: -5, commercialScore: 50 },
    { aestheticScore: 50, commercialScore: 50.5 },
  ])("service rejects %o", async (scores) => {
    const ref = await newRef();
    await expect(createFounderEvaluation(ctx.db, { referenceArtworkId: ref.id, confidence: "MEDIUM", ...scores })).rejects.toBeInstanceOf(DomainError);
  });

  it("service requires explicit scores (no default)", async () => {
    const ref = await newRef();
    const err = await createFounderEvaluation(ctx.db, { referenceArtworkId: ref.id, confidence: "MEDIUM" } as never).catch((e) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).fieldErrors.aestheticScore).toBe("Bắt buộc nhập điểm.");
    expect(await ctx.db.expertEvaluation.count({ where: { referenceArtworkId: ref.id } })).toBe(0);
  });

  it("database CHECK constraint rejects out-of-range scores even if the service is bypassed", async () => {
    const ref = await newRef();
    await expect(
      ctx.db.expertEvaluation.create({ data: { referenceArtworkId: ref.id, evaluatorType: "AI_HISTORICAL", aestheticScore: 150 } }),
    ).rejects.toThrow();
  });

  it("database rejects a founder evaluation without scores", async () => {
    const ref = await newRef();
    await expect(
      ctx.db.expertEvaluation.create({ data: { referenceArtworkId: ref.id, evaluatorType: "FOUNDER", confidence: "HIGH" } }),
    ).rejects.toThrow();
  });

  it("allows nullable scores for unevaluated (non-founder) records", async () => {
    const ref = await newRef();
    const e = await ctx.db.expertEvaluation.create({ data: { referenceArtworkId: ref.id, evaluatorType: "AI_HISTORICAL" } });
    expect(e.aestheticScore).toBeNull();
    expect(e.commercialScore).toBeNull();
  });
});
