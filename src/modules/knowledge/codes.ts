import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

function nextNumber(lastCode: string | null | undefined, prefix: string): number {
  if (!lastCode) return 1;
  const n = Number(lastCode.slice(prefix.length));
  return Number.isInteger(n) ? n + 1 : 1;
}

/** HM-EXP-0001, HM-EXP-0002, … (zero-padded so lexical order = numeric order). */
export async function nextEvaluationCode(tx: Tx): Promise<string> {
  const prefix = "HM-EXP-";
  const last = await tx.expertEvaluation.findFirst({
    where: { code: { startsWith: prefix } },
    orderBy: { code: "desc" },
    select: { code: true },
  });
  return `${prefix}${String(nextNumber(last?.code, prefix)).padStart(4, "0")}`;
}

/** HM-RULE-0001, … */
export async function nextRuleCode(tx: Tx): Promise<string> {
  const prefix = "HM-RULE-";
  const last = await tx.expertRule.findFirst({
    where: { ruleCode: { startsWith: prefix } },
    orderBy: { ruleCode: "desc" },
    select: { ruleCode: true },
  });
  return `${prefix}${String(nextNumber(last?.ruleCode, prefix)).padStart(4, "0")}`;
}

/** HM-GOLDEN-SEASONAL-001, … per product line. */
export async function nextGoldenCode(tx: Tx, productLineCode: string): Promise<string> {
  const prefix = `HM-GOLDEN-${productLineCode}-`;
  const last = await tx.referenceArtwork.findFirst({
    where: { goldenCode: { startsWith: prefix } },
    orderBy: { goldenCode: "desc" },
    select: { goldenCode: true },
  });
  return `${prefix}${String(nextNumber(last?.goldenCode, prefix)).padStart(3, "0")}`;
}
