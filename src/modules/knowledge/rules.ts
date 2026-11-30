import type { PrismaClient, Prisma } from "@/generated/prisma/client";
import { nextRuleCode } from "./codes";
import type { RuleStatusCode } from "./constants";
import { DomainError } from "./errors";
import {
  fieldErrors,
  ruleContentSchema,
  ruleRevisionSchema,
  type RuleContentInput,
  type RuleRevisionInput,
} from "./schemas";

type Tx = Prisma.TransactionClient;

const ruleInclude = {
  productLines: { orderBy: { sortOrder: "asc" } },
  sourceEvaluations: { select: { id: true, code: true, referenceArtwork: { select: { id: true, title: true } } } },
} satisfies Prisma.ExpertRuleInclude;

async function resolveLinks(tx: Tx, productLineCodes: string[], sourceEvaluationIds: string[]) {
  const productLines = await tx.productLine.findMany({ where: { code: { in: productLineCodes } }, select: { id: true } });
  const evaluations = await tx.expertEvaluation.findMany({
    where: { id: { in: sourceEvaluationIds } },
    select: { id: true },
  });
  if (evaluations.length !== new Set(sourceEvaluationIds).size) {
    throw new DomainError("Một số đánh giá nguồn không tồn tại.", { sourceEvaluationIds: "Đánh giá nguồn không hợp lệ." });
  }
  return {
    productLines: { connect: productLines.map(({ id }) => ({ id })) },
    sourceEvaluations: { connect: evaluations.map(({ id }) => ({ id })) },
  };
}

/** Creates a founder-authored rule. New rules start as PROPOSED until explicitly approved. */
export async function createRule(db: PrismaClient, input: RuleContentInput) {
  const parsed = ruleContentSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Quy tắc chưa hợp lệ.", fieldErrors(parsed.error));
  const data = parsed.data;
  return db.$transaction(async (tx) => {
    const links = await resolveLinks(tx, data.productLineCodes, data.sourceEvaluationIds);
    return tx.expertRule.create({
      data: {
        ruleCode: await nextRuleCode(tx),
        version: 1,
        isCurrent: true,
        statement: data.statement,
        rationale: data.rationale,
        status: "PROPOSED",
        changeNote: "Tạo mới",
        ...links,
      },
      include: ruleInclude,
    });
  });
}

async function getCurrentForUpdate(tx: Tx, ruleCode: string) {
  const current = await tx.expertRule.findFirst({ where: { ruleCode, isCurrent: true }, include: ruleInclude });
  if (!current) throw new DomainError("Không tìm thấy quy tắc.");
  return current;
}

/** Supersedes the current version with a new immutable version row. */
async function appendVersion(
  tx: Tx,
  current: Awaited<ReturnType<typeof getCurrentForUpdate>>,
  next: { statement: string; rationale: string | null; status: RuleStatusCode; changeNote: string; productLineIds: string[]; sourceEvaluationIds: string[] },
) {
  await tx.expertRule.update({ where: { id: current.id }, data: { isCurrent: false } });
  return tx.expertRule.create({
    data: {
      ruleCode: current.ruleCode,
      version: current.version + 1,
      isCurrent: true,
      statement: next.statement,
      rationale: next.rationale,
      status: next.status,
      changeNote: next.changeNote,
      productLines: { connect: next.productLineIds.map((id) => ({ id })) },
      sourceEvaluations: { connect: next.sourceEvaluationIds.map((id) => ({ id })) },
    },
    include: ruleInclude,
  });
}

/**
 * Edits a rule by creating a new version. Editing changes business knowledge, so a
 * CONFIRMED rule returns to PROPOSED and needs re-approval. ARCHIVED rules cannot be edited.
 */
export async function reviseRule(db: PrismaClient, ruleCode: string, input: RuleRevisionInput) {
  const parsed = ruleRevisionSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Quy tắc chưa hợp lệ.", fieldErrors(parsed.error));
  const data = parsed.data;
  return db.$transaction(async (tx) => {
    const current = await getCurrentForUpdate(tx, ruleCode);
    if (current.status === "ARCHIVED") throw new DomainError("Quy tắc đã lưu trữ không thể chỉnh sửa.");
    const links = await resolveLinks(tx, data.productLineCodes, data.sourceEvaluationIds);
    return appendVersion(tx, current, {
      statement: data.statement,
      rationale: data.rationale ?? null,
      status: "PROPOSED",
      changeNote: data.changeNote,
      productLineIds: links.productLines.connect.map((x) => x.id),
      sourceEvaluationIds: links.sourceEvaluations.connect.map((x) => x.id),
    });
  });
}

async function changeStatus(db: PrismaClient, ruleCode: string, to: RuleStatusCode, allowedFrom: RuleStatusCode[], note: string) {
  return db.$transaction(async (tx) => {
    const current = await getCurrentForUpdate(tx, ruleCode);
    if (!allowedFrom.includes(current.status)) {
      throw new DomainError(`Không thể chuyển quy tắc từ trạng thái ${current.status} sang ${to}.`);
    }
    return appendVersion(tx, current, {
      statement: current.statement,
      rationale: current.rationale,
      status: to,
      changeNote: note,
      productLineIds: current.productLines.map((p) => p.id),
      sourceEvaluationIds: current.sourceEvaluations.map((e) => e.id),
    });
  });
}

/** Founder approval: PROPOSED → CONFIRMED. */
export function approveRule(db: PrismaClient, ruleCode: string) {
  return changeStatus(db, ruleCode, "CONFIRMED", ["PROPOSED"], "Nhà sáng lập phê duyệt");
}

export function archiveRule(db: PrismaClient, ruleCode: string) {
  return changeStatus(db, ruleCode, "ARCHIVED", ["PROPOSED", "CONFIRMED"], "Lưu trữ");
}

export async function listCurrentRules(db: PrismaClient, filter: { status?: RuleStatusCode; productLine?: string } = {}) {
  return db.expertRule.findMany({
    where: {
      isCurrent: true,
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.productLine ? { productLines: { some: { code: filter.productLine } } } : {}),
    },
    include: ruleInclude,
    orderBy: { ruleCode: "asc" },
  });
}

export async function getRuleHistory(db: PrismaClient, ruleCode: string) {
  return db.expertRule.findMany({ where: { ruleCode }, include: ruleInclude, orderBy: { version: "desc" } });
}
