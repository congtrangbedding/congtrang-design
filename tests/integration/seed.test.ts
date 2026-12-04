import { describe, expect, it } from "vitest";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, rawQuery, runSeedSqlAgain } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();

const FOUNDER_COMMENT =
  "màu sắc bắt mắt dễ tạo ấn tượng cho khách hàng ngay cái nhìn đầu tiên, mẫu mã độc quyền không dễ bị sao chép, đúng xu hướng mùa vụ sắp tới.";

describe("database connectivity (local Supabase)", () => {
  it("health function reports database, six lines, RLS and private buckets", async () => {
    const { data, error } = await anonClient().rpc("app_health");
    expect(error).toBeNull();
    expect(data).toMatchObject({
      database: true,
      productLines: 6,
      rlsEnabled: true,
      phase02: true,
      phase03: true,
      phase04: true,
      buckets: [
        { id: "homies-candidates", public: false },
        { id: "homies-commercial", public: false },
        { id: "homies-previews", public: false },
        { id: "homies-references", public: false },
      ],
    });
  });
});

describe("six product lines", () => {
  it("seeds exactly the six HOMIES product lines in order", async () => {
    const { data } = await ctx.founder.from("ProductLine").select("code").order("sortOrder");
    expect(data?.map((l) => l.code)).toEqual([...PRODUCT_LINE_CODES]);
  });
});

describe("initial founder evaluation HM-EXP-0001", () => {
  it("is stored exactly as supplied", async () => {
    const { data: e } = await ctx.founder
      .from("ExpertEvaluation")
      .select("*, referenceArtwork:ReferenceArtwork(title, collection, productLine:ProductLine(code))")
      .eq("code", "HM-EXP-0001")
      .single();
    expect(e).toMatchObject({ evaluatorType: "FOUNDER", aestheticScore: 100, commercialScore: 100, confidence: "VERY_HIGH", comment: FOUNDER_COMMENT });
    expect(e?.positiveSignals).toHaveLength(10);
    expect(e?.positiveSignals).toContain("Strong first impression");
    expect(e?.referenceArtwork).toMatchObject({ title: "Dê mang lộc về", collection: "Tết Đinh Mùi 2027", productLine: { code: "SEASONAL" } });
  });

  it("keeps the historical AI evaluation as an independent row", async () => {
    const { data } = await ctx.founder.from("ExpertEvaluation").select("*").eq("evaluatorType", "AI_HISTORICAL");
    expect(data).toHaveLength(1);
    expect(data?.[0]).toMatchObject({ aestheticScore: 94, commercialScore: 90, overallScore: 92, confidence: null, code: null });
  });

  it("creates Golden Reference HM-GOLDEN-SEASONAL-001 as AWAITING_UPLOAD with no image", async () => {
    const { data: r } = await ctx.founder.from("ReferenceArtwork").select("*").eq("goldenCode", "HM-GOLDEN-SEASONAL-001").single();
    expect(r).toMatchObject({
      classification: "GOLDEN_REFERENCE",
      imageStatus: "AWAITING_UPLOAD",
      storageKey: null,
      previewKey: null,
      sha256: null,
      salesValidation: "PENDING",
      legalExclusivity: "PENDING",
      technicalPrintStatus: "PENDING",
    });
  });

  it("seed migration is idempotent", async () => {
    const count = async () =>
      (await rawQuery<{ n: string }>(
        'SELECT (SELECT COUNT(*) FROM "ProductLine") + (SELECT COUNT(*) FROM "ReferenceArtwork") * 100 + (SELECT COUNT(*) FROM "ExpertEvaluation") * 10000 AS n',
      ))[0]!.n;
    const before = await count();
    await runSeedSqlAgain();
    expect(await count()).toBe(before);
  });
});
