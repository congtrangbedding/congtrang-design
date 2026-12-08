/**
 * Phase 06 — Smart Template ST-A: commercial projects, product designs and visual sources.
 * Every call uses the signed-in user's client (RLS + guard triggers enforce the same rules again).
 * No AI call anywhere in this module. Originals are stored byte-for-byte and never modified.
 */
import { getMaxUploadBytes } from "@/lib/config";
import { generatePreviews, previewKeysFor } from "@/lib/image-previews";
import { ImageValidationError, validateImage } from "@/lib/image-validation";
import { extForFormat, newImageKey } from "@/lib/storage/keys";
import { BUCKETS, SupabaseStorage, commercialStorage } from "@/lib/storage/supabase";
import type { Tables } from "@/lib/supabase/database.types";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { fieldErrors } from "@/modules/knowledge/schemas";
import { UPLOAD_SOURCE_TYPES, designInputSchema, projectInputSchema, sizesFromMaterial, type DesignInput, type MaterialCode, type ProjectInput, type SourceType } from "./constants";
import { groupByDesign, suggestSampleCode } from "./grouping";

export type CommercialProject = Tables<"CommercialProject">;
export type ProductDesign = Tables<"ProductDesign">;
export type SourceAsset = Tables<"SourceAsset">;
export type UploadedFile = { data: Buffer; filename: string };

const SIGNED_URL_SECONDS = 60 * 60;

function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "image";
  return base.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 200) || "image";
}

/** Validates the real image content and stores original + two WebP previews (write-once; rollback on failure). */
export async function storeCommercialImage(client: HomiesClient, kind: "commercial" | "materials" | "packs", file: UploadedFile) {
  let image;
  try {
    image = await validateImage(file.data, getMaxUploadBytes());
  } catch (e) {
    if (e instanceof ImageValidationError) throw new DomainError(`${sanitizeFilename(file.filename)}: ${e.message}`, { file: e.message });
    throw e;
  }
  const storageKey = newImageKey(kind, extForFormat(image.format));
  const { thumbKey, previewKey } = previewKeysFor(storageKey);
  const previews = await generatePreviews(file.data);
  const store = commercialStorage(client);
  const written: string[] = [];
  const rollback = async () => {
    for (const k of written) await store.removeUncommitted(k).catch(() => undefined);
  };
  try {
    await store.put(storageKey, file.data, image.mimeType);
    written.push(storageKey);
    await store.put(thumbKey, previews.thumb, "image/webp");
    written.push(thumbKey);
    await store.put(previewKey, previews.preview, "image/webp");
    written.push(previewKey);
  } catch (e) {
    await rollback();
    throw new DomainError(e instanceof Error ? e.message : "Không lưu được ảnh.");
  }
  return {
    stored: {
      storageKey,
      previewKey,
      thumbKey,
      originalFilename: sanitizeFilename(file.filename),
      mimeType: image.mimeType,
      width: image.width,
      height: image.height,
      fileSizeBytes: image.sizeBytes,
      sha256: image.sha256,
    },
    rollback,
  };
}

function parseProject(input: ProjectInput) {
  const parsed = projectInputSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Thông tin dự án chưa hợp lệ.", fieldErrors(parsed.error));
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
export type ProjectListItem = CommercialProject & { designCount: number; imageCount: number };

export async function listCommercialProjects(client: HomiesClient): Promise<ProjectListItem[]> {
  const [projects, designs, assets] = await Promise.all([
    client.from("CommercialProject").select("*").order("updatedAt", { ascending: false }).limit(500),
    client.from("ProductDesign").select("projectId").is("archivedAt", null),
    client.from("SourceAsset").select("projectId").is("archivedAt", null).is("supersededAt", null),
  ]);
  const rows = assertOk(projects);
  const count = (list: { projectId: string }[] | null, id: string) => (list ?? []).filter((r) => r.projectId === id).length;
  return rows.map((p) => ({ ...p, designCount: count(designs.data, p.id), imageCount: count(assets.data, p.id) }));
}

export async function createCommercialProject(client: HomiesClient, input: ProjectInput) {
  const v = parseProject(input);
  return assertOk(await client.from("CommercialProject").insert(v).select("*").single());
}

/**
 * Saves the project information. `expectedRevision` (optional) refuses to overwrite a newer save made elsewhere
 * (optimistic concurrency; full autosave conflict handling arrives in ST-D).
 */
export async function updateCommercialProject(client: HomiesClient, id: string, input: ProjectInput, expectedRevision?: number) {
  const v = parseProject(input);
  let q = client.from("CommercialProject").update(v).eq("id", id);
  if (expectedRevision !== undefined) q = q.eq("revision", expectedRevision);
  const { data, error } = await q.select("*");
  if (error) throw toDomainError(error);
  if (!data || data.length === 0) {
    throw new DomainError(
      expectedRevision !== undefined
        ? "Dự án vừa được lưu ở nơi khác (tab hoặc người dùng khác). Hãy tải lại trang để xem bản mới nhất trước khi lưu."
        : "Không tìm thấy dự án.",
    );
  }
  return data[0]!;
}

// ---------------------------------------------------------------------------
// Workspace (one project with designs, sources and short-lived signed preview URLs)
// ---------------------------------------------------------------------------
export type AssetView = SourceAsset & { thumbUrl: string | null; previewUrl: string | null };

async function signFor(client: HomiesClient, assets: SourceAsset[]) {
  const byBucket = new Map<string, string[]>();
  for (const a of assets) {
    const keys = [a.thumbKey, a.previewKey].filter((k): k is string => Boolean(k));
    byBucket.set(a.storageBucket, [...(byBucket.get(a.storageBucket) ?? []), ...keys]);
  }
  const urls: Record<string, string> = {};
  for (const [bucket, keys] of byBucket) {
    // A linked Master Artwork keeps its approved file and preview in the candidates bucket (re-used, never copied).
    if (bucket === BUCKETS.candidates) {
      Object.assign(urls, await new SupabaseStorage(client, BUCKETS.candidates).signedUrls(keys, SIGNED_URL_SECONDS));
    } else {
      Object.assign(urls, await commercialStorage(client).signedUrls(keys, SIGNED_URL_SECONDS));
    }
  }
  return urls;
}

export async function getCommercialWorkspace(client: HomiesClient, id: string) {
  const project = assertOk(await client.from("CommercialProject").select("*").eq("id", id).maybeSingle());
  const [designs, assets] = await Promise.all([
    client.from("ProductDesign").select("*").eq("projectId", id).order("displayOrder").order("createdAt"),
    client.from("SourceAsset").select("*").eq("projectId", id).order("displayOrder").order("createdAt"),
  ]);
  const designRows = assertOk(designs);
  const assetRows = assertOk(assets);
  const urls = await signFor(client, assetRows.filter((a) => !a.archivedAt && !a.supersededAt));
  const views: AssetView[] = assetRows.map((a) => ({
    ...a,
    thumbUrl: (a.thumbKey && urls[a.thumbKey]) || null,
    previewUrl: (a.previewKey && urls[a.previewKey]) || null,
  }));
  const grouping = groupByDesign(designRows, views);
  const history = views.filter((a) => a.supersededAt || a.archivedAt);
  return { project, designs: designRows, assets: views, grouping, history };
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------
async function nextAssetOrder(client: HomiesClient, projectId: string) {
  const { data } = await client.from("SourceAsset").select("displayOrder").eq("projectId", projectId).order("displayOrder", { ascending: false }).limit(1);
  return (data?.[0]?.displayOrder ?? 0) + 1;
}

/** Uploads one image as a visual source of the project (optionally straight into a design). */
export async function addSourceImage(
  client: HomiesClient,
  input: { projectId: string; sourceType: SourceType; designId?: string | null; materialCode?: string | null },
  file: UploadedFile,
) {
  if (!(UPLOAD_SOURCE_TYPES as readonly string[]).includes(input.sourceType)) throw new DomainError("Loại ảnh nguồn không hợp lệ cho tệp tải lên.");
  const saved = await storeCommercialImage(client, "commercial", file);
  const { data: existing } = await client.from("SourceAsset").select("id").eq("projectId", input.projectId).eq("sha256", saved.stored.sha256).maybeSingle();
  if (existing) {
    await saved.rollback();
    throw new DomainError(`${saved.stored.originalFilename}: ảnh này đã có trong dự án.`, { file: "Ảnh trùng lặp." });
  }
  const result = await client
    .from("SourceAsset")
    .insert({
      projectId: input.projectId,
      designId: input.designId || null,
      sourceType: input.sourceType,
      storageBucket: BUCKETS.commercial,
      ...saved.stored,
      materialCode: input.materialCode || null,
      displayOrder: await nextAssetOrder(client, input.projectId),
    })
    .select("*")
    .single();
  if (result.error) {
    await saved.rollback();
    throw toDomainError(result.error);
  }
  return result.data;
}

/** Approved Master Artworks that can be linked (optional source; nothing is copied or created). */
export async function listLinkableMasterArtworks(client: HomiesClient) {
  const rows = assertOk(
    await client.from("MasterArtwork").select("id, code, title, status, currentApprovalId").not("currentApprovalId", "is", null).order("createdAt", { ascending: false }).limit(500),
  );
  return rows.filter((r) => r.status !== "ARCHIVED");
}

/** Links an approved Master Artwork: re-uses its approved file (same bucket, key and checksum). */
export async function linkMasterArtwork(client: HomiesClient, input: { projectId: string; masterArtworkId: string; designId?: string | null }) {
  const master = assertOk(await client.from("MasterArtwork").select("id, currentApprovalId, title").eq("id", input.masterArtworkId).maybeSingle());
  if (!master.currentApprovalId) throw new DomainError("Master Artwork chưa được phê duyệt.");
  const approval = assertOk(await client.from("ArtworkApproval").select("versionId, storageKey, sha256, revokedAt").eq("id", master.currentApprovalId).maybeSingle());
  if (approval.revokedAt) throw new DomainError("Phê duyệt của Master Artwork này đã bị thu hồi.");
  const version = assertOk(
    await client.from("ArtworkVersion").select("previewKey, mimeType, width, height, fileSizeBytes").eq("id", approval.versionId).maybeSingle(),
  );
  return assertOk(
    await client
      .from("SourceAsset")
      .insert({
        projectId: input.projectId,
        designId: input.designId || null,
        sourceType: "ORIGINAL_ARTWORK",
        storageBucket: BUCKETS.candidates,
        storageKey: approval.storageKey,
        previewKey: version.previewKey,
        thumbKey: version.previewKey,
        originalFilename: master.title,
        mimeType: version.mimeType,
        width: version.width,
        height: version.height,
        fileSizeBytes: version.fileSizeBytes,
        sha256: approval.sha256,
        masterArtworkId: master.id,
        displayOrder: await nextAssetOrder(client, input.projectId),
      })
      .select("*")
      .single(),
  );
}

/** Classification / grouping of a source (file never changes). */
export async function updateSourceAsset(
  client: HomiesClient,
  id: string,
  patch: { designId?: string | null; sourceType?: SourceType; materialCode?: string | null },
) {
  if (patch.sourceType === "ORIGINAL_ARTWORK" || patch.sourceType === "APPROVED_MATERIAL_TRANSFER") {
    throw new DomainError("Loại ảnh này chỉ được tạo từ Master Artwork đã duyệt hoặc kết quả chuyển chất liệu đã duyệt.");
  }
  const update: Partial<SourceAsset> = {};
  if (patch.designId !== undefined) update.designId = patch.designId || null;
  if (patch.sourceType !== undefined) update.sourceType = patch.sourceType;
  if (patch.materialCode !== undefined) update.materialCode = patch.materialCode || null;
  return assertOk(await client.from("SourceAsset").update(update).eq("id", id).select("*").single());
}

/** Removes a source from the project view; the file and the row are kept (history). */
export async function archiveSourceAsset(client: HomiesClient, id: string) {
  return assertOk(await client.from("SourceAsset").update({ archivedAt: new Date().toISOString() }).eq("id", id).is("archivedAt", null).select("id").single());
}

/** Replaces the file of a source: a new row, the old one kept as superseded history. */
export async function replaceSourceImage(client: HomiesClient, id: string, file: UploadedFile) {
  const old = assertOk(await client.from("SourceAsset").select("projectId").eq("id", id).maybeSingle());
  const saved = await storeCommercialImage(client, "commercial", file);
  const { data: existing } = await client.from("SourceAsset").select("id").eq("projectId", old.projectId).eq("sha256", saved.stored.sha256).maybeSingle();
  if (existing) {
    await saved.rollback();
    throw new DomainError("Ảnh thay thế đã có trong dự án.", { file: "Ảnh trùng lặp." });
  }
  const result = await client.rpc("replace_source_asset", { p_old_id: id, p_image: saved.stored }).single();
  if (result.error) {
    await saved.rollback();
    throw toDomainError(result.error);
  }
  return result.data;
}

// ---------------------------------------------------------------------------
// Product designs
// ---------------------------------------------------------------------------
function parseDesign(input: DesignInput) {
  const parsed = designInputSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Thông tin mẫu chưa hợp lệ.", fieldErrors(parsed.error));
  return parsed.data;
}

export async function createProductDesign(client: HomiesClient, projectId: string, input: DesignInput, assetIds: string[] = []) {
  const v = parseDesign(input);
  const { data: last } = await client.from("ProductDesign").select("displayOrder").eq("projectId", projectId).is("archivedAt", null).order("displayOrder", { ascending: false }).limit(1);
  const design = assertOk(
    await client
      .from("ProductDesign")
      .insert({ projectId, ...v, displayOrder: (last?.[0]?.displayOrder ?? 0) + 1 })
      .select("*")
      .single(),
  );
  for (const assetId of assetIds) await updateSourceAsset(client, assetId, { designId: design.id });
  return design;
}

export async function updateProductDesign(client: HomiesClient, id: string, input: DesignInput) {
  const v = parseDesign(input);
  return assertOk(await client.from("ProductDesign").update(v).eq("id", id).select("*").single());
}

export async function setRepresentative(client: HomiesClient, designId: string, assetId: string) {
  return assertOk(await client.from("ProductDesign").update({ representativeAssetId: assetId }).eq("id", designId).select("*").single());
}

export async function archiveProductDesign(client: HomiesClient, id: string) {
  const { error } = await client.rpc("archive_product_design", { p_id: id });
  if (error) throw toDomainError(error);
}

export async function reorderProductDesigns(client: HomiesClient, projectId: string, ids: string[]) {
  const { error } = await client.rpc("reorder_product_designs", { p_project_id: projectId, p_ids: ids });
  if (error) throw toDomainError(error);
}

// ---------------------------------------------------------------------------
// ST-A.1: asset library, one design per image, input mode, approved sizes
// ---------------------------------------------------------------------------
export type LibraryAsset = { id: string; projectName: string; sourceType: string; originalFilename: string | null; width: number; height: number; sha256: string; thumbUrl: string | null };

/**
 * Existing uploaded images of other commercial projects that are not yet in this project (one entry per file).
 * Re-using one never copies the file: the new link points to the same private object.
 */
export async function listLibraryAssets(client: HomiesClient, projectId: string, limit = 120): Promise<LibraryAsset[]> {
  const [rows, own, projects] = await Promise.all([
    client.from("SourceAsset").select("*").eq("storageBucket", BUCKETS.commercial).neq("projectId", projectId).is("archivedAt", null).is("supersededAt", null).order("createdAt", { ascending: false }).limit(1000),
    client.from("SourceAsset").select("sha256").eq("projectId", projectId),
    client.from("CommercialProject").select("id, collectionName"),
  ]);
  const taken = new Set((own.data ?? []).map((r) => r.sha256));
  const seen = new Set<string>();
  const picked = assertOk(rows).filter((a) => !taken.has(a.sha256) && !seen.has(a.sha256) && seen.add(a.sha256)).slice(0, limit);
  const urls = await commercialStorage(client).signedUrls(picked.map((a) => a.thumbKey).filter((k): k is string => Boolean(k)), SIGNED_URL_SECONDS);
  const names = new Map((projects.data ?? []).map((p) => [p.id, p.collectionName]));
  return picked.map((a) => ({
    id: a.id,
    projectName: names.get(a.projectId) ?? "",
    sourceType: a.sourceType,
    originalFilename: a.originalFilename,
    width: a.width,
    height: a.height,
    sha256: a.sha256,
    thumbUrl: (a.thumbKey && urls[a.thumbKey]) || null,
  }));
}

/** Links existing library images to the project (same stored file; nothing uploaded, copied or deleted). */
export async function addFromLibrary(client: HomiesClient, projectId: string, assetIds: string[], designId?: string | null) {
  if (assetIds.length === 0) throw new DomainError("Chưa chọn ảnh nào trong kho.");
  const sources = assertOk(await client.from("SourceAsset").select("*").in("id", assetIds).eq("storageBucket", BUCKETS.commercial));
  if (sources.length !== new Set(assetIds).size) throw new DomainError("Một số ảnh không còn trong kho.");
  const { data: own } = await client.from("SourceAsset").select("sha256").eq("projectId", projectId);
  const taken = new Set((own ?? []).map((r) => r.sha256));
  let order = await nextAssetOrder(client, projectId);
  const added: SourceAsset[] = [];
  for (const s of sources) {
    if (taken.has(s.sha256)) continue;
    taken.add(s.sha256);
    added.push(
      assertOk(
        await client
          .from("SourceAsset")
          .insert({
            projectId,
            designId: designId || null,
            sourceType: s.sourceType === "ORIGINAL_ARTWORK" || s.sourceType === "APPROVED_MATERIAL_TRANSFER" ? "COMMERCIAL_IMAGE" : s.sourceType,
            storageBucket: BUCKETS.commercial,
            storageKey: s.storageKey,
            previewKey: s.previewKey,
            thumbKey: s.thumbKey,
            originalFilename: s.originalFilename,
            mimeType: s.mimeType,
            width: s.width,
            height: s.height,
            fileSizeBytes: s.fileSizeBytes,
            sha256: s.sha256,
            materialCode: s.materialCode,
            displayOrder: order++,
          })
          .select("*")
          .single(),
      ),
    );
  }
  return added;
}

const nameFromFile = (f: string | null, n: number) => {
  const base = (f ?? "").replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim();
  const name = base || `Mẫu ${n}`;
  return (name.charAt(0).toLocaleUpperCase("vi") + name.slice(1)).slice(0, 120);
};

/** Grouping method A: each selected image becomes its own design (explicit user choice; never inferred). */
export async function createDesignPerImage(client: HomiesClient, projectId: string, assetIds: string[]) {
  if (assetIds.length === 0) throw new DomainError("Chưa chọn ảnh nào.");
  const assets = assertOk(await client.from("SourceAsset").select("id, originalFilename, designId, projectId").in("id", assetIds));
  const { data: existing } = await client.from("ProductDesign").select("sampleCode").eq("projectId", projectId).is("archivedAt", null);
  const codes = (existing ?? []).map((d) => d.sampleCode);
  const created: ProductDesign[] = [];
  for (const id of assetIds) {
    const a = assets.find((x) => x.id === id);
    if (!a || a.projectId !== projectId) throw new DomainError("Ảnh không thuộc dự án này.");
    const code = suggestSampleCode(codes);
    codes.push(code);
    created.push(await createProductDesign(client, projectId, { sampleName: nameFromFile(a.originalFilename, codes.length), sampleCode: code }, [a.id]));
  }
  return created;
}

/** Switches the image source mode of a saved project (user action only; existing projects are never changed otherwise). */
export async function setInputMode(client: HomiesClient, id: string, inputMode: "COMMERCIAL" | "ARTWORK") {
  if (inputMode !== "COMMERCIAL" && inputMode !== "ARTWORK") throw new DomainError("Chế độ nguồn ảnh không hợp lệ.");
  return assertOk(await client.from("CommercialProject").update({ inputMode }).eq("id", id).select("id, inputMode, revision").single());
}

/** Sizes offered by the Material Library: only APPROVED profiles of the selected materials (nothing invented). */
export async function approvedMaterialSizes(client: HomiesClient, materialCodes: string[]) {
  const { data } = await client.from("MaterialProfile").select("code, displayName, approvalStatus, availableSizes").in("code", materialCodes.length ? materialCodes : ["BALI", "CUU", "SILICON"]);
  return (data ?? []).map((p) => ({
    code: p.code as MaterialCode,
    displayName: p.displayName,
    approved: p.approvalStatus === "APPROVED",
    sizes: p.approvalStatus === "APPROVED" && Array.isArray(p.availableSizes) ? sizesFromMaterial(p.code as MaterialCode, p.availableSizes as { widthCm: number | null; heightCm: number | null; shape: string | null }[]) : [],
  }));
}
