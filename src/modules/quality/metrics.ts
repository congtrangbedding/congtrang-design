import type { HomiesClient } from "@/lib/supabase/types";
import { assertOk } from "@/modules/knowledge/errors";
import { computeAlignment, resultOf } from "./analysis";
import type { QcItem } from "./technical-qc";
import { getQualitySettings } from "./settings";

/** AI ↔ founder alignment from saved rows only (raw AI scores are never modified). */
export async function loadAlignment(client: HomiesClient) {
  const [ai, founder, prefs, projects, settings] = await Promise.all([
    client.from("ArtworkAiEvaluation").select("*").eq("status", "COMPLETED"),
    client.from("FounderArtworkEvaluation").select("*"),
    client.from("ArtworkPairwisePreference").select("*"),
    client.from("DesignProject").select("id, productLine:ProductLine(code)"),
    getQualitySettings(client),
  ]);
  const productLineOfProject = Object.fromEntries(assertOk(projects).map((p) => [p.id, (p.productLine as unknown as { code: string } | null)?.code ?? "?"]));
  return computeAlignment({ aiEvaluations: assertOk(ai), founderEvaluations: assertOk(founder), preferences: assertOk(prefs), productLineOfProject, minSamples: settings.minAlignmentSamples });
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);

/** Dashboard quality metrics: actual counts with explicit denominators and sample sizes. */
export async function getQualityMetrics(client: HomiesClient) {
  const [versions, reports, founder, approvals, usage, ai, alignment] = await Promise.all([
    client.from("ArtworkVersion").select("id, versionNumber, candidateId"),
    client.from("ArtworkQcReport").select("versionId, status, checks, createdAt").order("createdAt", { ascending: false }),
    client.from("FounderArtworkEvaluation").select("versionId, aestheticScore, commercialScore, decision, createdAt").order("createdAt", { ascending: false }),
    client.from("ArtworkApproval").select("id, versionId, status, approvedAt"),
    client.from("AiUsageLog").select("operation, status, actualCostVnd, estimatedCostVnd, chargeAssumed").like("operation", "QUALITY_EVAL%"),
    client.from("ArtworkAiEvaluation").select("result, status").eq("status", "COMPLETED"),
    loadAlignment(client),
  ]);
  const vs = assertOk(versions);
  const latestReport = new Map<string, { status: string; checks: unknown }>();
  for (const r of assertOk(reports)) if (!latestReport.has(r.versionId)) latestReport.set(r.versionId, r);
  const latestFounder = new Map<string, { decision: string }>();
  const fe = assertOk(founder);
  for (const f of fe) if (!latestFounder.has(f.versionId)) latestFounder.set(f.versionId, f);
  const reviewed = new Set([...latestReport.keys(), ...latestFounder.keys()]);
  const active = assertOk(approvals).filter((a) => a.status === "ACTIVE");
  const firstPass = vs.filter((v) => v.versionNumber === 1 && latestReport.has(v.id));
  const refined = vs.filter((v) => v.versionNumber > 1 && latestReport.has(v.id));
  const fails = (list: typeof vs) => list.filter((v) => latestReport.get(v.id)!.status === "FAIL").length;
  const issueCount: Record<string, number> = {};
  for (const r of latestReport.values()) for (const i of (r.checks as QcItem[]) ?? []) if (i.status === "FAIL") issueCount[i.label] = (issueCount[i.label] ?? 0) + 1;
  for (const e of assertOk(ai)) for (const t of resultOf(e as never).technicalIssues ?? []) if (t.severity === "HIGH" || t.severity === "BLOCKING") issueCount[`AI: ${t.issue.slice(0, 60)}`] = (issueCount[`AI: ${t.issue.slice(0, 60)}`] ?? 0) + 1;
  const evalRows = assertOk(usage).filter((u) => u.status === "SUCCEEDED" || (u.status === "FAILED" && u.chargeAssumed));
  const evalCost = evalRows.reduce((s, u) => s + (u.actualCostVnd ?? u.estimatedCostVnd), 0);
  const knownDefectsInApproved = active.filter((a) => latestReport.get(a.versionId)?.status === "FAIL").length;
  return {
    reviewed: reviewed.size,
    approved: active.length,
    needsRefinement: [...latestFounder.values()].filter((f) => f.decision === "NEEDS_REFINEMENT").length,
    qcFailures: [...latestReport.values()].filter((r) => r.status === "FAIL").length,
    qcChecked: latestReport.size,
    founderAvgAesthetic: fe.length ? Math.round((fe.reduce((s, f) => s + f.aestheticScore, 0) / fe.length) * 10) / 10 : null,
    founderAvgCommercial: fe.length ? Math.round((fe.reduce((s, f) => s + f.commercialScore, 0) / fe.length) * 10) / 10 : null,
    founderEvaluations: fe.length,
    firstPass: { checked: firstPass.length, failed: fails(firstPass), rate: pct(fails(firstPass), firstPass.length) },
    afterRefinement: { checked: refined.length, failed: fails(refined), rate: pct(fails(refined), refined.length) },
    knownDefectsInApproved,
    paidEvaluations: evalRows.length,
    avgEvaluationCostVnd: evalRows.length ? Math.round(evalCost / evalRows.length) : null,
    commonIssues: Object.entries(issueCount).sort((a, b) => b[1] - a[1]).slice(0, 5),
    alignment,
  };
}
