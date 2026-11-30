import { describe, expect, it } from "vitest";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";
import { HM_EXP_0001, seedDatabase } from "@/modules/seed/seed";
import { setupIntegrationEnv } from "../helpers/setup-integration";

const ctx = setupIntegrationEnv();

describe("database connectivity", () => {
  it("connects to PostgreSQL", async () => {
    const rows = await ctx.db.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
    expect(rows[0]?.ok).toBe(1);
  });

  it("uses the dedicated _test database", async () => {
    const rows = await ctx.db.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
    expect(rows[0]?.db.endsWith("_test")).toBe(true);
  });
});

describe("six product lines", () => {
  it("seeds exactly the six HOMIES product lines in order", async () => {
    const lines = await ctx.db.productLine.findMany({ orderBy: { sortOrder: "asc" } });
    expect(lines.map((l) => l.code)).toEqual([...PRODUCT_LINE_CODES]);
  });
});

describe("initial founder evaluation HM-EXP-0001", () => {
  it("stores the founder evaluation exactly as supplied", async () => {
    const e = await ctx.db.expertEvaluation.findUniqueOrThrow({
      where: { code: "HM-EXP-0001" },
      include: { referenceArtwork: { include: { productLine: true } } },
    });
    expect(e.evaluatorType).toBe("FOUNDER");
    expect(e.aestheticScore).toBe(100);
    expect(e.commercialScore).toBe(100);
    expect(e.confidence).toBe("VERY_HIGH");
    expect(e.comment).toBe(HM_EXP_0001.founder.comment);
    expect(e.positiveSignals).toHaveLength(10);
    expect(e.positiveSignals).toContain("Strong first impression");
    expect(e.referenceArtwork.title).toBe("Dê mang lộc về");
    expect(e.referenceArtwork.productLine.code).toBe("SEASONAL");
    expect(e.referenceArtwork.collection).toBe("Tết Đinh Mùi 2027");
  });

  it("stores the historical AI evaluation independently", async () => {
    const ref = await ctx.db.referenceArtwork.findUniqueOrThrow({ where: { goldenCode: "HM-GOLDEN-SEASONAL-001" } });
    const ai = await ctx.db.expertEvaluation.findMany({ where: { referenceArtworkId: ref.id, evaluatorType: "AI_HISTORICAL" } });
    expect(ai).toHaveLength(1);
    expect(ai[0]).toMatchObject({ aestheticScore: 94, commercialScore: 90, overallScore: 92, confidence: null, code: null });
  });

  it("creates Golden Reference metadata with AWAITING_UPLOAD and no fake image", async () => {
    const ref = await ctx.db.referenceArtwork.findUniqueOrThrow({ where: { goldenCode: "HM-GOLDEN-SEASONAL-001" } });
    expect(ref.classification).toBe("GOLDEN_REFERENCE");
    expect(ref.imageStatus).toBe("AWAITING_UPLOAD");
    expect(ref.storageKey).toBeNull();
    expect(ref.sha256).toBeNull();
    expect([ref.salesValidation, ref.legalExclusivity, ref.technicalPrintStatus]).toEqual(["PENDING", "PENDING", "PENDING"]);
  });

  it("seed is idempotent", async () => {
    const before = await Promise.all([ctx.db.productLine.count(), ctx.db.referenceArtwork.count(), ctx.db.expertEvaluation.count()]);
    const report = await seedDatabase(ctx.db);
    const after = await Promise.all([ctx.db.productLine.count(), ctx.db.referenceArtwork.count(), ctx.db.expertEvaluation.count()]);
    expect(after).toEqual(before);
    expect(report).toEqual({ productLines: 6, referenceCreated: false, founderEvaluationCreated: false, aiEvaluationCreated: false });
  });
});
