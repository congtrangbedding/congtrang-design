import { describe, expect, it } from "vitest";
import { DomainError } from "@/modules/knowledge/errors";
import {
  createReference,
  listReferences,
  updateReferenceMetadata,
  uploadOriginalImage,
} from "@/modules/knowledge/references";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";

const ctx = setupIntegrationEnv();

const base = { title: "Mèo con ngủ trưa", productLineCode: "KIDS", classification: "POSITIVE_REFERENCE" } as const;

describe("reference upload", () => {
  it("stores the original privately and byte-for-byte, with real metadata", async () => {
    const data = await makeImage({ width: 1200, height: 800, format: "png" });
    const ref = await createReference(ctx.db, ctx.storage, { ...base, tags: ["Mèo", "pastel"] }, { data, filename: "../../evil name.png" });

    expect(ref.imageStatus).toBe("UPLOADED");
    expect(ref.width).toBe(1200);
    expect(ref.height).toBe(800);
    expect(ref.mimeType).toBe("image/png");
    expect(ref.fileSizeBytes).toBe(data.length);
    expect(ref.storageKey).toMatch(/^references\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    expect(ref.originalFilename).toBe("evil name.png");
    expect(ref.tags).toEqual(["mèo", "pastel"]);
    expect(Buffer.compare(await ctx.storage.get(ref.storageKey!), data)).toBe(0);
  });

  it("allows creating a reference without an image (AWAITING_UPLOAD), then uploading once", async () => {
    const ref = await createReference(ctx.db, ctx.storage, base);
    expect(ref.imageStatus).toBe("AWAITING_UPLOAD");

    await uploadOriginalImage(ctx.db, ctx.storage, ref.id, { data: await makeImage(), filename: "a.png" });
    const after = await ctx.db.referenceArtwork.findUniqueOrThrow({ where: { id: ref.id } });
    expect(after.imageStatus).toBe("UPLOADED");

    await expect(
      uploadOriginalImage(ctx.db, ctx.storage, ref.id, { data: await makeImage(), filename: "b.png" }),
    ).rejects.toThrow(/không thể thay thế/);
    const unchanged = await ctx.db.referenceArtwork.findUniqueOrThrow({ where: { id: ref.id } });
    expect(unchanged.sha256).toBe(after.sha256);
  });

  it("lets the founder attach the real image to the seeded HM-GOLDEN-SEASONAL-001", async () => {
    const seeded = await ctx.db.referenceArtwork.findUniqueOrThrow({ where: { goldenCode: "HM-GOLDEN-SEASONAL-001" } });
    await uploadOriginalImage(ctx.db, ctx.storage, seeded.id, { data: await makeImage({ format: "jpeg" }), filename: "de.jpg" });
    const after = await ctx.db.referenceArtwork.findUniqueOrThrow({ where: { id: seeded.id } });
    expect(after.imageStatus).toBe("UPLOADED");
    expect(after.mimeType).toBe("image/jpeg");
  });
});

describe("file validation on upload", () => {
  it("rejects invalid content and creates no record", async () => {
    const before = await ctx.db.referenceArtwork.count();
    await expect(
      createReference(ctx.db, ctx.storage, base, { data: Buffer.from("not an image"), filename: "fake.png" }),
    ).rejects.toBeInstanceOf(DomainError);
    expect(await ctx.db.referenceArtwork.count()).toBe(before);
  });

  it("rejects a duplicate of an existing original", async () => {
    const data = await makeImage();
    await createReference(ctx.db, ctx.storage, base, { data, filename: "1.png" });
    await expect(createReference(ctx.db, ctx.storage, { ...base, title: "Khác" }, { data, filename: "2.png" })).rejects.toThrow(/đã có trong thư viện/);
  });

  it("rejects missing title / invalid product line with field errors", async () => {
    const err = await createReference(ctx.db, ctx.storage, { ...base, title: " ", productLineCode: "BOGUS" as "KIDS" }).catch((e) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect(Object.keys((err as DomainError).fieldErrors)).toEqual(expect.arrayContaining(["title", "productLineCode"]));
  });
});

describe("reference filtering and search", () => {
  it("filters by product line, classification, image status, and searches title/tags", async () => {
    await createReference(ctx.db, ctx.storage, { ...base, tags: ["mèo"] });
    await createReference(ctx.db, ctx.storage, { title: "Gia đình sum vầy", productLineCode: "FAMILY", classification: "NEGATIVE_REFERENCE" });

    expect((await listReferences(ctx.db, { productLine: "KIDS" })).map((r) => r.title)).toEqual(["Mèo con ngủ trưa"]);
    expect((await listReferences(ctx.db, { productLine: "SEASONAL" })).map((r) => r.title)).toEqual(["Dê mang lộc về"]);
    expect((await listReferences(ctx.db, { classification: "NEGATIVE_REFERENCE" })).map((r) => r.title)).toEqual(["Gia đình sum vầy"]);
    expect((await listReferences(ctx.db, { q: "sum vầy" })).length).toBe(1);
    expect((await listReferences(ctx.db, { q: "MÈO" })).length).toBe(1);
    expect((await listReferences(ctx.db, { q: "Đinh Mùi" })).map((r) => r.title)).toEqual(["Dê mang lộc về"]);
    expect((await listReferences(ctx.db, { imageStatus: "AWAITING_UPLOAD" })).length).toBe(3);
    expect((await listReferences(ctx.db, { productLine: "GIFT" })).length).toBe(0);
  });

  it("stores positive and negative references", async () => {
    const pos = await createReference(ctx.db, ctx.storage, base);
    const neg = await createReference(ctx.db, ctx.storage, { ...base, classification: "NEGATIVE_REFERENCE" });
    expect(pos.classification).toBe("POSITIVE_REFERENCE");
    expect(neg.classification).toBe("NEGATIVE_REFERENCE");
  });
});

describe("Golden Reference classification", () => {
  it("assigns sequential HM-GOLDEN-<LINE>-NNN codes per product line", async () => {
    const a = await createReference(ctx.db, ctx.storage, { ...base, classification: "GOLDEN_REFERENCE" });
    const b = await createReference(ctx.db, ctx.storage, { ...base, classification: "GOLDEN_REFERENCE" });
    const c = await createReference(ctx.db, ctx.storage, { ...base, productLineCode: "SEASONAL", classification: "GOLDEN_REFERENCE" });
    expect(a.goldenCode).toBe("HM-GOLDEN-KIDS-001");
    expect(b.goldenCode).toBe("HM-GOLDEN-KIDS-002");
    expect(c.goldenCode).toBe("HM-GOLDEN-SEASONAL-002");
  });

  it("can promote an existing reference to Golden, and keeps its code stable", async () => {
    const ref = await createReference(ctx.db, ctx.storage, base);
    expect(ref.goldenCode).toBeNull();
    const promoted = await updateReferenceMetadata(ctx.db, ref.id, { ...base, classification: "GOLDEN_REFERENCE" });
    expect(promoted.goldenCode).toBe("HM-GOLDEN-KIDS-001");
    const demoted = await updateReferenceMetadata(ctx.db, ref.id, { ...base, classification: "POSITIVE_REFERENCE" });
    expect(demoted.classification).toBe("POSITIVE_REFERENCE");
    expect(demoted.goldenCode).toBe("HM-GOLDEN-KIDS-001");
    expect((await listReferences(ctx.db, { classification: "GOLDEN_REFERENCE" })).map((r) => r.title)).toEqual(["Dê mang lộc về"]);
  });
});
