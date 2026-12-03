import { getMaxUploadBytes } from "@/lib/config";
import { generatePreviews, previewKeysFor } from "@/lib/image-previews";
import { ImageValidationError, validateImage, type ValidatedImage } from "@/lib/image-validation";
import { extForFormat, newImageKey } from "@/lib/storage/keys";
import { candidateStorage, previewStorage, referenceStorage } from "@/lib/storage/supabase";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import type { Classification, ProductLineCode } from "./constants";
import { DomainError, assertOk, toDomainError } from "./errors";
import { fieldErrors, referenceMetadataSchema, type ReferenceMetadataInput } from "./schemas";

export type ReferenceFilter = {
  q?: string;
  productLine?: ProductLineCode;
  classification?: Classification;
  imageStatus?: "AWAITING_UPLOAD" | "UPLOADED";
};

export type UploadedFile = { data: Buffer; filename: string };

export type ReferenceListItem = Tables<"ReferenceArtwork"> & {
  productLine: Tables<"ProductLine">;
  evaluationCount: number;
};

/** Signed URLs are short-lived; pages are rendered per request. */
const SIGNED_URL_TTL_SECONDS = 60 * 30;

export async function listReferences(client: HomiesClient, filter: ReferenceFilter = {}): Promise<ReferenceListItem[]> {
  const rows = assertOk(
    await client
      .rpc("search_references", {
        p_q: filter.q?.trim() || undefined,
        p_product_line: filter.productLine,
        p_classification: filter.classification,
        p_image_status: filter.imageStatus,
      })
      .select("*, productLine:ProductLine(*), evaluations:ExpertEvaluation(count)"),
  );
  return rows.map(({ evaluations, productLine, ...r }) => ({
    ...r,
    productLine: productLine as Tables<"ProductLine">,
    evaluationCount: (evaluations as { count: number }[] | null)?.[0]?.count ?? 0,
  }));
}

export async function getReference(client: HomiesClient, id: string) {
  const { data, error } = await client
    .from("ReferenceArtwork")
    .select(
      "*, productLine:ProductLine(*), evaluations:ExpertEvaluation(*, rules:ExpertRule(ruleCode, status, isCurrent))",
    )
    .eq("id", id)
    .order("createdAt", { referencedTable: "evaluations", ascending: false })
    .maybeSingle();
  if (error) throw toDomainError(error);
  if (!data) return null;
  return {
    ...data,
    evaluations: data.evaluations.map((e) => ({ ...e, rules: e.rules.filter((r) => r.isCurrent) })),
  };
}

/** Signed URLs for card thumbnails / detail previews, keyed by reference id. */
export async function imageUrlsFor(
  client: HomiesClient,
  refs: Pick<Tables<"ReferenceArtwork">, "id" | "thumbKey" | "previewKey">[],
  variant: "thumb" | "preview",
): Promise<Record<string, string>> {
  const keyed = refs
    .map((r) => ({ id: r.id, key: variant === "thumb" ? r.thumbKey : r.previewKey }))
    .filter((x): x is { id: string; key: string } => Boolean(x.key));
  const urls = await previewStorage(client).signedUrls(
    keyed.map((x) => x.key),
    SIGNED_URL_TTL_SECONDS,
  );
  return Object.fromEntries(keyed.filter((x) => urls[x.key]).map((x) => [x.id, urls[x.key]!]));
}

/**
 * Phase 05.1: card thumbnails prefer the confirmed (displayed) normalized artwork; references without one keep the
 * original's thumbnail. Keyed by reference id.
 */
export async function displayThumbUrls(
  client: HomiesClient,
  refs: (Pick<Tables<"ReferenceArtwork">, "id" | "thumbKey" | "previewKey"> & { normalizationId?: string | null })[],
  opts: { preferOriginal?: boolean } = {},
) {
  const base = await imageUrlsFor(client, refs, "thumb");
  const meta = new Map<string, { variant: string | null; reviewStatus: string; incomplete: boolean }>();
  const ids = refs.map((r) => r.normalizationId).filter((x): x is string => Boolean(x));
  if (!ids.length) return { urls: base, normalized: new Set<string>(), meta };
  const { data } = await client.from("ReferenceNormalization").select("id, referenceArtworkId, thumbKey, variant, reviewStatus, incomplete").in("id", ids).eq("status", "PROCESSED");
  for (const r of data ?? []) meta.set(r.referenceArtworkId, { variant: r.variant, reviewStatus: r.reviewStatus, incomplete: r.incomplete });
  // "Ảnh gốc" view: originals only (the normalized status is still reported for the labels).
  if (opts.preferOriginal) return { urls: base, normalized: new Set((data ?? []).map((r) => r.referenceArtworkId)), meta };
  const rows = (data ?? []).filter((r): r is typeof r & { thumbKey: string } => Boolean(r.thumbKey));
  const urls = await previewStorage(client).signedUrls(rows.map((r) => r.thumbKey), SIGNED_URL_TTL_SECONDS);
  const normalized = new Set<string>();
  for (const r of rows) {
    const u = urls[r.thumbKey];
    if (u) {
      base[r.referenceArtworkId] = u;
      normalized.add(r.referenceArtworkId);
    }
  }
  return { urls: base, normalized, meta };
}

/** Short-lived download link for the untouched original file. */
export async function originalDownloadUrl(
  client: HomiesClient,
  ref: Pick<Tables<"ReferenceArtwork">, "storageKey" | "originalFilename"> & { sourceArtworkVersionId?: string | null },
): Promise<string | null> {
  if (!ref.storageKey) return null;
  // A Golden Reference promoted from an approved artwork re-uses the original in the candidates bucket (no copy).
  const store = ref.sourceArtworkVersionId ? candidateStorage(client) : referenceStorage(client);
  const urls = await store.signedUrls([ref.storageKey], 60 * 5, {
    download: ref.originalFilename ?? "",
  });
  return urls[ref.storageKey] ?? null;
}

function parseMetadata(input: ReferenceMetadataInput) {
  const parsed = referenceMetadataSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Thông tin chưa hợp lệ.", fieldErrors(parsed.error));
  return parsed.data;
}

async function validateUpload(client: HomiesClient, file: UploadedFile): Promise<ValidatedImage> {
  let image: ValidatedImage;
  try {
    image = await validateImage(file.data, getMaxUploadBytes());
  } catch (e) {
    if (e instanceof ImageValidationError) throw new DomainError(e.message, { file: e.message });
    throw e;
  }
  const { data: duplicate } = await client
    .from("ReferenceArtwork")
    .select("id, title")
    .eq("sha256", image.sha256)
    .maybeSingle();
  if (duplicate) {
    throw new DomainError(`Ảnh này đã có trong thư viện: "${duplicate.title}".`, { file: "Ảnh trùng lặp." });
  }
  return image;
}

/** Keeps only a safe display name; never used as a storage path. */
function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "image";
  return base.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 200) || "image";
}

type StoredImage = {
  storageKey: string;
  previewKey: string;
  thumbKey: string;
  originalFilename: string;
  mimeType: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  sha256: string;
  previewSizeBytes: number;
};

/**
 * Uploads the original byte-for-byte plus two WebP previews. Write-once: keys are new UUIDs
 * and uploads refuse to overwrite. Returns a rollback for use if the database write fails.
 */
async function storeImage(client: HomiesClient, file: UploadedFile, image: ValidatedImage) {
  const storageKey = newImageKey("references", extForFormat(image.format));
  const { thumbKey, previewKey } = previewKeysFor(storageKey);
  const previews = await generatePreviews(file.data);
  const originals = referenceStorage(client);
  const derived = previewStorage(client);
  const written: { store: typeof originals; key: string }[] = [];
  const rollback = async () => {
    for (const w of written) await w.store.removeUncommitted(w.key).catch(() => undefined);
  };
  try {
    await originals.put(storageKey, file.data, image.mimeType);
    written.push({ store: originals, key: storageKey });
    await derived.put(thumbKey, previews.thumb, "image/webp");
    written.push({ store: derived, key: thumbKey });
    await derived.put(previewKey, previews.preview, "image/webp");
    written.push({ store: derived, key: previewKey });
  } catch (e) {
    await rollback();
    throw new DomainError(e instanceof Error ? e.message : "Không lưu được ảnh.");
  }
  const stored: StoredImage = {
    storageKey,
    previewKey,
    thumbKey,
    originalFilename: sanitizeFilename(file.filename),
    mimeType: image.mimeType,
    width: image.width,
    height: image.height,
    fileSizeBytes: image.sizeBytes,
    sha256: image.sha256,
    previewSizeBytes: previews.thumb.length + previews.preview.length,
  };
  return { stored, rollback };
}

/**
 * Creates a reference artwork. The original image is optional: without a file the
 * record is AWAITING_UPLOAD (no placeholder image is ever generated).
 */
export async function createReference(client: HomiesClient, input: ReferenceMetadataInput, file?: UploadedFile) {
  const meta = parseMetadata(input);
  const image = file ? await validateUpload(client, file) : undefined;
  const saved = file && image ? await storeImage(client, file, image) : undefined;

  const result = await client
    .rpc("create_reference", {
      p_title: meta.title,
      p_product_line_code: meta.productLineCode,
      p_classification: meta.classification,
      p_style: meta.style,
      p_tags: meta.tags,
      p_collection: meta.collection,
      p_notes: meta.notes,
      p_image: saved?.stored,
    })
    .single();
  if (result.error) {
    await saved?.rollback();
    throw toDomainError(result.error);
  }
  return result.data;
}

/** Attaches the original image to a reference that is AWAITING_UPLOAD. Originals are write-once. */
export async function uploadOriginalImage(client: HomiesClient, id: string, file: UploadedFile) {
  const { data: existing, error } = await client.from("ReferenceArtwork").select("imageStatus").eq("id", id).maybeSingle();
  if (error) throw toDomainError(error);
  if (!existing) throw new DomainError("Không tìm thấy tham chiếu.");
  if (existing.imageStatus !== "AWAITING_UPLOAD") {
    throw new DomainError("Tham chiếu đã có ảnh gốc. Ảnh gốc được bảo toàn và không thể thay thế.");
  }
  const image = await validateUpload(client, file);
  const saved = await storeImage(client, file, image);
  const result = await client.rpc("attach_original_image", { p_id: id, p_image: saved.stored }).single();
  if (result.error) {
    await saved.rollback();
    throw toDomainError(result.error);
  }
  return result.data;
}

/** Updates descriptive metadata only. Image fields and evaluations are never touched. */
export async function updateReferenceMetadata(client: HomiesClient, id: string, input: ReferenceMetadataInput) {
  const meta = parseMetadata(input);
  return assertOk(
    await client
      .rpc("update_reference_metadata", {
        p_id: id,
        p_title: meta.title,
        p_product_line_code: meta.productLineCode,
        p_classification: meta.classification,
        p_style: meta.style,
        p_tags: meta.tags,
        p_collection: meta.collection,
        p_notes: meta.notes,
      })
      .single(),
  );
}

export async function listProductLines(client: HomiesClient) {
  return assertOk(await client.from("ProductLine").select("*").order("sortOrder"));
}
