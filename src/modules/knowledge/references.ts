import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getMaxUploadBytes } from "@/lib/config";
import { ImageValidationError, validateImage } from "@/lib/image-validation";
import { extForFormat, newImageKey } from "@/lib/storage/keys";
import type { StorageAdapter } from "@/lib/storage/types";
import { nextGoldenCode } from "./codes";
import type { Classification, ProductLineCode } from "./constants";
import { DomainError } from "./errors";
import { fieldErrors, referenceMetadataSchema, type ReferenceMetadataInput } from "./schemas";

export type ReferenceFilter = {
  q?: string;
  productLine?: ProductLineCode;
  classification?: Classification;
  imageStatus?: "AWAITING_UPLOAD" | "UPLOADED";
};

export type UploadedFile = { data: Buffer; filename: string };

export async function listReferences(db: PrismaClient, filter: ReferenceFilter = {}) {
  const q = filter.q?.trim();
  const where: Prisma.ReferenceArtworkWhereInput = {
    ...(filter.productLine ? { productLine: { code: filter.productLine } } : {}),
    ...(filter.classification ? { classification: filter.classification } : {}),
    ...(filter.imageStatus ? { imageStatus: filter.imageStatus } : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { style: { contains: q, mode: "insensitive" } },
            { collection: { contains: q, mode: "insensitive" } },
            { goldenCode: { contains: q, mode: "insensitive" } },
            { tags: { has: q.toLowerCase() } },
          ],
        }
      : {}),
  };
  return db.referenceArtwork.findMany({
    where,
    include: { productLine: true, _count: { select: { evaluations: true } } },
    orderBy: [{ classification: "asc" }, { createdAt: "desc" }],
  });
}

export async function getReference(db: PrismaClient, id: string) {
  return db.referenceArtwork.findUnique({
    where: { id },
    include: {
      productLine: true,
      evaluations: {
        orderBy: { createdAt: "desc" },
        include: { rules: { where: { isCurrent: true }, select: { ruleCode: true, status: true } } },
      },
    },
  });
}

function parseMetadata(input: ReferenceMetadataInput) {
  const parsed = referenceMetadataSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Thông tin chưa hợp lệ.", fieldErrors(parsed.error));
  return parsed.data;
}

async function validateUpload(db: PrismaClient, file: UploadedFile) {
  try {
    const image = await validateImage(file.data, getMaxUploadBytes());
    const duplicate = await db.referenceArtwork.findFirst({ where: { sha256: image.sha256 }, select: { id: true, title: true } });
    if (duplicate) {
      throw new DomainError(`Ảnh này đã có trong thư viện: "${duplicate.title}".`, { file: "Ảnh trùng lặp." });
    }
    return image;
  } catch (e) {
    if (e instanceof ImageValidationError) throw new DomainError(e.message, { file: e.message });
    throw e;
  }
}

/** Keeps only a safe display name; never used as a storage path. */
function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "image";
  return base.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 200) || "image";
}

/**
 * Creates a reference artwork. The original image is optional: without a file the
 * record is AWAITING_UPLOAD (no placeholder image is ever generated).
 */
export async function createReference(
  db: PrismaClient,
  storage: StorageAdapter,
  input: ReferenceMetadataInput,
  file?: UploadedFile,
) {
  const meta = parseMetadata(input);
  const image = file ? await validateUpload(db, file) : undefined;
  const storageKey = image ? newImageKey("references", extForFormat(image.format)) : undefined;

  if (image && storageKey && file) await storage.put(storageKey, file.data);

  try {
    return await db.$transaction(async (tx) => {
      const productLine = await tx.productLine.findUniqueOrThrow({ where: { code: meta.productLineCode } });
      const goldenCode =
        meta.classification === "GOLDEN_REFERENCE" ? await nextGoldenCode(tx, meta.productLineCode) : undefined;
      return tx.referenceArtwork.create({
        data: {
          title: meta.title,
          productLineId: productLine.id,
          classification: meta.classification,
          goldenCode,
          style: meta.style,
          tags: meta.tags,
          collection: meta.collection,
          notes: meta.notes,
          ...(image && storageKey && file
            ? {
                imageStatus: "UPLOADED" as const,
                storageKey,
                originalFilename: sanitizeFilename(file.filename),
                mimeType: image.mimeType,
                width: image.width,
                height: image.height,
                fileSizeBytes: image.sizeBytes,
                sha256: image.sha256,
                uploadedAt: new Date(),
              }
            : {}),
        },
      });
    });
  } catch (e) {
    if (storageKey) await storage.removeUncommitted(storageKey).catch(() => undefined);
    throw e;
  }
}

/** Attaches the original image to a reference that is AWAITING_UPLOAD. Originals are write-once. */
export async function uploadOriginalImage(db: PrismaClient, storage: StorageAdapter, id: string, file: UploadedFile) {
  const existing = await db.referenceArtwork.findUnique({ where: { id }, select: { imageStatus: true } });
  if (!existing) throw new DomainError("Không tìm thấy tham chiếu.");
  if (existing.imageStatus !== "AWAITING_UPLOAD") {
    throw new DomainError("Tham chiếu đã có ảnh gốc. Ảnh gốc được bảo toàn và không thể thay thế.");
  }

  const image = await validateUpload(db, file);
  const storageKey = newImageKey("references", extForFormat(image.format));
  await storage.put(storageKey, file.data);

  try {
    const result = await db.referenceArtwork.updateMany({
      where: { id, imageStatus: "AWAITING_UPLOAD" },
      data: {
        imageStatus: "UPLOADED",
        storageKey,
        originalFilename: sanitizeFilename(file.filename),
        mimeType: image.mimeType,
        width: image.width,
        height: image.height,
        fileSizeBytes: image.sizeBytes,
        sha256: image.sha256,
        uploadedAt: new Date(),
      },
    });
    if (result.count !== 1) throw new DomainError("Tham chiếu đã có ảnh gốc (vừa được tải lên).");
  } catch (e) {
    await storage.removeUncommitted(storageKey).catch(() => undefined);
    throw e;
  }
}

/** Updates descriptive metadata only. Image fields and evaluations are never touched. */
export async function updateReferenceMetadata(db: PrismaClient, id: string, input: ReferenceMetadataInput) {
  const meta = parseMetadata(input);
  return db.$transaction(async (tx) => {
    const current = await tx.referenceArtwork.findUnique({ where: { id }, select: { goldenCode: true } });
    if (!current) throw new DomainError("Không tìm thấy tham chiếu.");
    const productLine = await tx.productLine.findUniqueOrThrow({ where: { code: meta.productLineCode } });
    // A Golden Reference code is assigned once and then kept stable, even if reclassified.
    const goldenCode =
      meta.classification === "GOLDEN_REFERENCE" && !current.goldenCode
        ? await nextGoldenCode(tx, meta.productLineCode)
        : undefined;
    return tx.referenceArtwork.update({
      where: { id },
      data: {
        title: meta.title,
        productLineId: productLine.id,
        classification: meta.classification,
        style: meta.style ?? null,
        tags: meta.tags,
        collection: meta.collection ?? null,
        notes: meta.notes ?? null,
        ...(goldenCode ? { goldenCode } : {}),
      },
    });
  });
}
