import { describe, expect, it } from "vitest";
import { approveRule, archiveRule, createRule, getRuleHistory, listCurrentRules, reviseRule } from "@/modules/knowledge/rules";
import { setupIntegrationEnv } from "../helpers/setup-integration";

const ctx = setupIntegrationEnv();

async function founderEvalId() {
  return (await ctx.founder.from("ExpertEvaluation").select("id").eq("code", "HM-EXP-0001").single()).data!.id;
}

describe("expert rules", () => {
  it("creates a rule as PROPOSED v1 with product lines and source evaluations", async () => {
    const rule = await createRule(ctx.founder, {
      statement: "Màu sắc phải đủ bắt mắt để gây ấn tượng ngay cái nhìn đầu tiên.",
      productLineCodes: ["SEASONAL"],
      sourceEvaluationIds: [await founderEvalId()],
    });
    expect(rule).toMatchObject({ ruleCode: "HM-RULE-0001", version: 1, status: "PROPOSED", isCurrent: true });
    expect(rule.productLines.map((p) => p.code)).toEqual(["SEASONAL"]);
    expect(rule.sourceEvaluations.map((e) => e.code)).toEqual(["HM-EXP-0001"]);
  });

  it("keeps full version history through edit → approve → edit → archive", async () => {
    const evalId = await founderEvalId();
    const v1 = await createRule(ctx.founder, { statement: "Bản gốc của quy tắc", productLineCodes: ["SEASONAL"], sourceEvaluationIds: [evalId] });
    const v2 = await reviseRule(ctx.founder, v1.ruleCode, {
      statement: "Bản sửa của quy tắc", productLineCodes: ["SEASONAL", "GIFT"], sourceEvaluationIds: [evalId], changeNote: "Mở rộng sang Quà tặng",
    });
    const v3 = await approveRule(ctx.founder, v1.ruleCode);
    const v4 = await reviseRule(ctx.founder, v1.ruleCode, { statement: "Bản sửa sau phê duyệt", productLineCodes: ["SEASONAL"], changeNote: "Thu hẹp phạm vi" });
    const v5 = await archiveRule(ctx.founder, v1.ruleCode);

    expect([v2.version, v3.version, v4.version, v5.version]).toEqual([2, 3, 4, 5]);
    expect(v3.status).toBe("CONFIRMED");
    expect(v3.productLines.map((p) => p.code)).toEqual(["SEASONAL", "GIFT"]);
    expect(v3.sourceEvaluations.map((e) => e.id)).toEqual([evalId]);
    expect(v4.status).toBe("PROPOSED");
    expect(v5.status).toBe("ARCHIVED");

    const history = await getRuleHistory(ctx.founder, v1.ruleCode);
    expect(history.map((h) => h.version)).toEqual([5, 4, 3, 2, 1]);
    expect(history.filter((h) => h.isCurrent).map((h) => h.version)).toEqual([5]);
    expect(history.find((h) => h.version === 1)?.statement).toBe("Bản gốc của quy tắc");
    expect(history.find((h) => h.version === 2)?.changeNote).toBe("Mở rộng sang Quà tặng");
  });

  it("rejects invalid transitions", async () => {
    const r = await createRule(ctx.founder, { statement: "Quy tắc thử nghiệm" });
    await approveRule(ctx.founder, r.ruleCode);
    await expect(approveRule(ctx.founder, r.ruleCode)).rejects.toThrow(/Không thể chuyển/);
    await archiveRule(ctx.founder, r.ruleCode);
    await expect(reviseRule(ctx.founder, r.ruleCode, { statement: "Sửa đổi", changeNote: "x" })).rejects.toThrow(/không thể chỉnh sửa/);
    await expect(archiveRule(ctx.founder, r.ruleCode)).rejects.toThrow();
  });

  it("requires a change note when editing", async () => {
    const r = await createRule(ctx.founder, { statement: "Quy tắc thử nghiệm" });
    await expect(reviseRule(ctx.founder, r.ruleCode, { statement: "Sửa đổi mới", changeNote: "" })).rejects.toThrow();
  });

  it("rule versions are immutable and only one version is current", async () => {
    const r = await createRule(ctx.founder, { statement: "Quy tắc thử nghiệm" });
    const { error: editErr } = await ctx.founder.from("ExpertRule").update({ statement: "sửa lén" }).eq("id", r.id);
    expect(editErr?.message).toMatch(/bất biến/);
    const { error: dupErr } = await ctx.founder.from("ExpertRule").insert({ ruleCode: r.ruleCode, version: 2, isCurrent: true, statement: "trùng" });
    expect(dupErr).not.toBeNull();
  });

  it("lists current rules filtered by status and product line", async () => {
    const a = await createRule(ctx.founder, { statement: "Quy tắc A dành cho trẻ em", productLineCodes: ["KIDS"] });
    await createRule(ctx.founder, { statement: "Quy tắc B dành cho quà tặng", productLineCodes: ["GIFT"] });
    await approveRule(ctx.founder, a.ruleCode);
    expect((await listCurrentRules(ctx.founder, { status: "CONFIRMED" })).map((r) => r.ruleCode)).toEqual([a.ruleCode]);
    expect(await listCurrentRules(ctx.founder, { productLine: "GIFT" })).toHaveLength(1);
    expect(await listCurrentRules(ctx.founder)).toHaveLength(2);
  });
});
