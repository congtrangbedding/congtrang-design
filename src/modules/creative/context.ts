import { previewStorage } from "@/lib/storage/supabase";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { assertOk } from "@/modules/knowledge/errors";
import { getRetrievalLimits } from "./ai-settings";
import type { ProviderImage } from "./providers/types";
import {
  retrieveKnowledge,
  scoreReference,
  scoreRule,
  type CandidateReference,
  type CandidateRule,
  type RetrievalResult,
} from "./retrieval";

export type ProjectRow = Tables<"DesignProject"> & { productLine: Tables<"ProductLine"> };

export type ContextReference = {
  id: string;
  role: "GOLDEN" | "POSITIVE" | "NEGATIVE" | "GENERAL";
  title: string;
  classification: string;
  goldenCode: string | null;
  productLineCode: string;
  collection: string | null;
  style: string | null;
  tags: string[];
  /** Founder-confirmed DNA (V1.0.1); absent when nothing was confirmed. Never unconfirmed AI suggestions. */
  confirmedDna?: { mainSubject: string | null; secondaryStyles: string[]; decorativeMotifs: string[] };
  imageAvailable: boolean;
  imageProvidedToModel: boolean;
  reasons: string[];
  founderEvaluations: {
    code: string | null;
    aestheticScore: number | null;
    commercialScore: number | null;
    confidence: string | null;
    comment: string | null;
    positiveSignals: string[];
    negativeSignals: string[];
  }[];
  historicalAiScores: { aestheticScore: number | null; commercialScore: number | null; overallScore: number | null }[];
};

export type ContextPayload = {
  project: {
    id: string;
    code: string;
    name: string;
    collectionName: string | null;
    theme: string;
    targetCustomer: string | null;
    productType: string;
    artworkCount: number;
    exactTexts: string[];
    shape: string;
    widthCm: number;
    heightCm: number;
    aspectRatio: string;
    preferredStyle: string | null;
    colorPreferences: string | null;
    personalization: string | null;
    commercialObjectives: string | null;
    additionalRequirements: string | null;
    qualityTarget: number;
    /** V1.2 structured brief (only present for guided / AI auto projects; older snapshots are unchanged). */
    briefSelections?: unknown;
  };
  productLine: {
    code: string;
    nameVi: string;
    description: string | null;
    styleCharacteristics: string | null;
    targetCustomer: string | null;
    commercialPositioning: string | null;
    designRestrictions: string | null;
  };
  rubric: { version: string; status: string; criteria: unknown; notes: string | null } | null;
  references: ContextReference[];
  rules: { id: string; ruleCode: string; statement: string; rationale: string | null }[];
  limitations: string[];
};

const ROLE: Record<string, ContextReference["role"]> = {
  GOLDEN_REFERENCE: "GOLDEN",
  POSITIVE_REFERENCE: "POSITIVE",
  NEGATIVE_REFERENCE: "NEGATIVE",
  GENERAL_REFERENCE: "GENERAL",
};
const MAX_IMAGES_TO_MODEL = 4;

export async function loadCandidates(client: HomiesClient): Promise<{ references: CandidateReference[]; rules: CandidateRule[] }> {
  const refs = assertOk(
    await client
      .from("ReferenceArtwork")
      .select(
        "id, title, classification, goldenCode, collection, style, tags, secondaryStyles, mainSubject, decorativeMotifs, imageStatus, previewKey, productLine:ProductLine(code), evaluations:ExpertEvaluation(id, code, evaluatorType, aestheticScore, commercialScore, overallScore, confidence, comment, positiveSignals, negativeSignals, createdAt)",
      )
      .limit(500),
  );
  const rules = assertOk(
    await client
      .from("ExpertRule")
      .select("id, ruleCode, statement, rationale, status, productLines:ProductLine(code)")
      .eq("isCurrent", true),
  );
  return {
    references: refs.map((r) => ({
      id: r.id,
      title: r.title,
      classification: r.classification,
      goldenCode: r.goldenCode,
      productLineCode: r.productLine?.code ?? "",
      collection: r.collection,
      style: r.style,
      tags: r.tags ?? [],
      secondaryStyles: r.secondaryStyles ?? [],
      mainSubject: r.mainSubject,
      decorativeMotifs: r.decorativeMotifs ?? [],
      imageStatus: r.imageStatus,
      previewKey: r.previewKey,
      evaluations: r.evaluations.map((e) => ({
        ...e,
        positiveSignals: e.positiveSignals ?? [],
        negativeSignals: e.negativeSignals ?? [],
      })),
    })),
    rules: rules.map((r) => ({
      id: r.id,
      ruleCode: r.ruleCode,
      statement: r.statement,
      rationale: r.rationale,
      status: r.status,
      productLineCodes: r.productLines.map((p) => p.code),
    })),
  };
}

function retrievalProject(project: ProjectRow) {
  return {
    productLineCode: project.productLine.code,
    collectionName: project.collectionName,
    theme: project.theme,
    name: project.name,
    preferredStyle: project.preferredStyle,
  };
}

/** Automatic suggestion (what the founder sees first in step 2). */
export async function suggestContext(client: HomiesClient, project: ProjectRow): Promise<RetrievalResult & { candidates: CandidateReference[]; allRules: CandidateRule[] }> {
  const [{ references, rules }, limits] = await Promise.all([loadCandidates(client), getRetrievalLimits(client)]);
  return { ...retrieveKnowledge(retrievalProject(project), references, rules, limits), candidates: references, allRules: rules };
}

/** The final selection: founder-curated ids when saved, otherwise the automatic suggestion. */
export async function resolveSelection(client: HomiesClient, project: ProjectRow) {
  const s = await suggestContext(client, project);
  const rp = retrievalProject(project);
  const refIds = project.contextReferenceIds ?? [...s.golden, ...s.positive, ...s.negative].map((r) => r.id);
  const ruleIds = project.contextRuleIds ?? s.rules.map((r) => r.id);
  const references = refIds
    .map((id) => s.candidates.find((c) => c.id === id))
    .filter((c): c is CandidateReference => Boolean(c))
    .map((c) => ({ ...c, ...scoreReference(c, rp) }));
  const rules = ruleIds
    .map((id) => s.allRules.find((r) => r.id === id))
    .filter((r): r is CandidateRule => Boolean(r) && r!.status === "CONFIRMED")
    .map((r) => ({ ...r, ...scoreRule(r, rp) }));
  return { references, rules, curated: project.contextReferenceIds !== null, suggestion: s };
}

async function loadImages(client: HomiesClient, refs: CandidateReference[]): Promise<ProviderImage[]> {
  const usable = refs
    .filter((r) => r.imageStatus === "UPLOADED" && r.previewKey && r.classification !== "NEGATIVE_REFERENCE")
    .sort((a, b) => Number(b.classification === "GOLDEN_REFERENCE") - Number(a.classification === "GOLDEN_REFERENCE"))
    .slice(0, MAX_IMAGES_TO_MODEL);
  const storage = previewStorage(client);
  const out: ProviderImage[] = [];
  for (const r of usable) {
    try {
      const data = await storage.get(r.previewKey!);
      out.push({ referenceId: r.id, label: `${r.title} (${r.classification})`, mimeType: "image/webp", base64: data.toString("base64") });
    } catch {
      // A missing file is reported as a limitation, never invented.
    }
  }
  return out;
}

/**
 * Builds the exact knowledge payload sent to the AI (and recorded in a snapshot).
 * Images are attached only if the provider supports them and the preview file actually exists.
 */
export async function buildContext(
  client: HomiesClient,
  project: ProjectRow,
  opts: { withImages: boolean; forPreview?: boolean },
): Promise<{ payload: ContextPayload; images: ProviderImage[] }> {
  const { references, rules } = await resolveSelection(client, project);
  const images = opts.withImages ? await loadImages(client, references) : [];
  const provided = new Set(images.map((i) => i.referenceId));

  const { data: rubricRows } = await client
    .from("EvaluationRubric")
    .select("version, status, criteria, notes, createdAt")
    .eq("productLineId", project.productLineId)
    .neq("status", "RETIRED")
    .order("createdAt", { ascending: false })
    .limit(1);
  const rubric = rubricRows?.[0] ?? null;

  const limitations: string[] = [];
  for (const r of references) {
    if (r.imageStatus !== "UPLOADED") {
      limitations.push(`Ảnh gốc của “${r.title}” chưa được tải lên: chỉ dùng đánh giá bằng chữ, không có quan sát hình ảnh.`);
    } else if (opts.withImages && !provided.has(r.id) && r.classification !== "NEGATIVE_REFERENCE") {
      limitations.push(`Ảnh của “${r.title}” không được gửi cho AI (giới hạn ${MAX_IMAGES_TO_MODEL} ảnh hoặc không đọc được tệp).`);
    }
  }
  if (!opts.withImages && !opts.forPreview) limitations.push("Nhà cung cấp này không nhận ảnh: AI không được mô tả chi tiết hình ảnh của tham chiếu.");
  if (!rubric) limitations.push(`Dòng ${project.productLine.code} chưa có rubric đánh giá riêng.`);

  const p = project;
  const payload: ContextPayload = {
    project: {
      id: p.id,
      code: p.code,
      name: p.name,
      collectionName: p.collectionName,
      theme: p.theme,
      targetCustomer: p.targetCustomer,
      productType: p.productType,
      artworkCount: p.artworkCount,
      exactTexts: p.exactTexts,
      shape: p.shape,
      widthCm: Number(p.widthCm),
      heightCm: Number(p.heightCm),
      aspectRatio: p.aspectRatio,
      preferredStyle: p.preferredStyle,
      colorPreferences: p.colorPreferences,
      personalization: p.personalization,
      commercialObjectives: p.commercialObjectives,
      additionalRequirements: p.additionalRequirements,
      qualityTarget: p.qualityTarget,
      ...(p.briefSelections ? { briefSelections: p.briefSelections } : {}),
    },
    productLine: {
      code: p.productLine.code,
      nameVi: p.productLine.nameVi,
      description: p.productLine.description,
      styleCharacteristics: p.productLine.styleCharacteristics,
      targetCustomer: p.productLine.targetCustomer,
      commercialPositioning: p.productLine.commercialPositioning,
      designRestrictions: p.productLine.designRestrictions,
    },
    rubric: rubric ? { version: rubric.version, status: rubric.status, criteria: rubric.criteria, notes: rubric.notes } : null,
    references: references.map((r) => ({
      id: r.id,
      role: ROLE[r.classification] ?? "GENERAL",
      title: r.title,
      classification: r.classification,
      goldenCode: r.goldenCode,
      productLineCode: r.productLineCode,
      collection: r.collection,
      style: r.style,
      tags: r.tags,
      ...(r.mainSubject || r.secondaryStyles?.length || r.decorativeMotifs?.length
        ? { confirmedDna: { mainSubject: r.mainSubject ?? null, secondaryStyles: r.secondaryStyles ?? [], decorativeMotifs: r.decorativeMotifs ?? [] } }
        : {}),
      imageAvailable: r.imageStatus === "UPLOADED",
      imageProvidedToModel: provided.has(r.id),
      reasons: r.reasons,
      founderEvaluations: r.evaluations
        .filter((e) => e.evaluatorType === "FOUNDER")
        .map((e) => ({
          code: e.code,
          aestheticScore: e.aestheticScore,
          commercialScore: e.commercialScore,
          confidence: e.confidence,
          comment: e.comment,
          positiveSignals: e.positiveSignals,
          negativeSignals: e.negativeSignals,
        })),
      historicalAiScores: r.evaluations
        .filter((e) => e.evaluatorType === "AI_HISTORICAL")
        .map((e) => ({ aestheticScore: e.aestheticScore, commercialScore: e.commercialScore, overallScore: e.overallScore })),
    })),
    rules: rules.map((r) => ({ id: r.id, ruleCode: r.ruleCode, statement: r.statement, rationale: r.rationale })),
    limitations,
  };
  return { payload, images };
}
