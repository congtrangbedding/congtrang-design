import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { fieldErrors } from "@/modules/knowledge/schemas";
import type { ProjectRow } from "./context";
import { projectInputSchema, type ProjectInput } from "./schemas";

const LOCKED = new Set(["BRIEF_APPROVED", "PROMPTS_READY"]);

function parseProject(input: ProjectInput) {
  const parsed = projectInputSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Thông tin dự án chưa hợp lệ.", fieldErrors(parsed.error));
  return parsed.data;
}

async function productLineId(client: HomiesClient, code: string): Promise<string> {
  const { data } = await client.from("ProductLine").select("id").eq("code", code).maybeSingle();
  if (!data) throw new DomainError("Dòng sản phẩm không tồn tại.", { productLineCode: "Dòng sản phẩm không tồn tại." });
  return data.id;
}

function toRow(d: ReturnType<typeof parseProject>, lineId: string) {
  return {
    name: d.name,
    productLineId: lineId,
    collectionName: d.collectionName ?? null,
    theme: d.theme,
    targetCustomer: d.targetCustomer ?? null,
    productType: d.productType,
    artworkCount: d.artworkCount,
    exactTexts: d.exactTexts,
    shape: d.shape,
    widthCm: d.widthCm,
    heightCm: d.heightCm,
    aspectRatio: d.aspectRatio,
    preferredStyle: d.preferredStyle ?? null,
    colorPreferences: d.colorPreferences ?? null,
    personalization: d.personalization ?? null,
    commercialObjectives: d.commercialObjectives ?? null,
    additionalRequirements: d.additionalRequirements ?? null,
    qualityTarget: d.qualityTarget,
  };
}

export async function createProject(
  client: HomiesClient,
  input: ProjectInput,
  extra: { briefMode?: "GUIDED" | "AI_AUTO" | "MANUAL"; briefSelections?: unknown; contextReferenceIds?: string[] | null } = {},
) {
  const d = parseProject(input);
  const row = toRow(d, await productLineId(client, d.productLineCode));
  return assertOk(
    await client
      .from("DesignProject")
      .insert({
        ...row,
        briefMode: extra.briefMode ?? "MANUAL",
        briefSelections: (extra.briefSelections ?? null) as never,
        ...(extra.contextReferenceIds?.length ? { contextReferenceIds: Array.from(new Set(extra.contextReferenceIds)).slice(0, 30) } : {}),
      })
      .select("*")
      .single(),
  );
}

export async function updateProject(client: HomiesClient, id: string, input: ProjectInput) {
  const current = await getProject(client, id);
  if (!current) throw new DomainError("Không tìm thấy dự án.");
  if (LOCKED.has(current.status)) throw new DomainError("Brief đã được duyệt: không sửa yêu cầu thiết kế nữa. Hãy tạo dự án mới.");
  const d = parseProject(input);
  const row = toRow(d, await productLineId(client, d.productLineCode));
  return assertOk(await client.from("DesignProject").update(row).eq("id", id).select("*").single());
}

export async function getProject(client: HomiesClient, id: string): Promise<ProjectRow | null> {
  const { data, error } = await client.from("DesignProject").select("*, productLine:ProductLine(*)").eq("id", id).maybeSingle();
  if (error) throw toDomainError(error);
  if (!data || !data.productLine) return null;
  return data as ProjectRow;
}

export async function listProjects(client: HomiesClient) {
  return assertOk(
    await client.from("DesignProject").select("id, code, name, status, productType, artworkCount, theme, createdAt, productLine:ProductLine(code, nameVi)").order("createdAt", { ascending: false }),
  );
}

/** Founder-curated context (null resets to automatic suggestion). */
export async function saveContextSelection(client: HomiesClient, id: string, referenceIds: string[] | null, ruleIds: string[] | null) {
  const project = await getProject(client, id);
  if (!project) throw new DomainError("Không tìm thấy dự án.");
  if (LOCKED.has(project.status)) throw new DomainError("Brief đã được duyệt: không đổi ngữ cảnh nữa.");
  const uniq = (a: string[] | null) => (a ? Array.from(new Set(a)).slice(0, 30) : null);
  const { error } = await client
    .from("DesignProject")
    .update({ contextReferenceIds: uniq(referenceIds), contextRuleIds: uniq(ruleIds) })
    .eq("id", id);
  if (error) throw toDomainError(error);
}

export async function getWorkspace(client: HomiesClient, projectId: string) {
  const [concepts, runs, briefs, plans, prompts, usage] = await Promise.all([
    client.from("CreativeConcept").select("*").eq("projectId", projectId).order("createdAt").order("position"),
    client.from("CreativeRun").select("id, kind, provider, model, status, errorMessage, createdAt, contextSnapshotId, usageLogId").eq("projectId", projectId).order("createdAt", { ascending: false }),
    client.from("DesignBrief").select("*").eq("projectId", projectId).order("version", { ascending: false }),
    client.from("ArtworkPlan").select("*").eq("projectId", projectId).order("position"),
    client.from("GenerationPrompt").select("*").eq("projectId", projectId),
    client.from("AiUsageLog").select("*").eq("projectId", projectId).order("createdAt", { ascending: false }),
  ]);
  return {
    concepts: assertOk(concepts),
    runs: assertOk(runs),
    briefs: assertOk(briefs),
    plans: assertOk(plans),
    prompts: assertOk(prompts),
    usage: assertOk(usage),
  };
}
