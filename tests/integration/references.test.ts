import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { DomainError } from "@/modules/knowledge/errors";
import {
  createReference,
  imageUrlsFor,
  listReferences,
  originalDownloadUrl,
  updateReferenceMetadata,
  uploadOriginalImage,
} from "@/modules/knowledge/references";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { adminClient } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();

const base = { title: "Mèo con ngủ trưa", productLineCode: "KIDS", classification: "POSITIVE_REFERENCE" } as const;

async function download(bucket: string, key: string): Promise<Buffer> {
  const { data, error } = await adminClient().storage.from(bucket).download(key);
  if (error || !data) throw new Error(error?.message ?? "download failed");
  return Buffer.from(await data.arrayBuffer());
}

describe("reference upload to private Supabase Storage", () => {
  it("stores the original byte-for-byte plus compressed WebP previews", async () => {
    const data = await makeImage({ width: 2400, height: 1600, format: "png" });
    const ref = await createReference(ctx.founder, { ...base, tags: ["Mèo", "pastel"] }, { data, filename: "../../evil name.png" });

    expect(ref).toMatchObject({ imageStatus: "UPLOADED", width: 2400, height: 1600, mimeType: "image/png", fileSizeBytes: data.length });
    expect(ref.storageKey).toMatch(/^references\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    expect(ref.originalFilename).toBe("evil name.png");
    expect(ref.tags).toEqual(["mèo", "pastel"]);

    expect(Buffer.compare(await download("homies-references", ref.storageKey!), data)).toBe(0);

    const preview = await download("homies-previews", ref.previewKey!);
    const thumb = await download("homies-previews", ref.thumbKey!);
    expect((await sharp(preview).metadata()).format).toBe("webp");
    expect((await sharp(preview).metadata()).width).toBe(1600);
    expect((await sharp(thumb).metadata()).width).toBe(640);
    expect(ref.previewSizeBytes).toBe(preview.length + thumb.length);
  });

  it("issues signed URLs for previews and the original download", async () => {
    const ref = await createReference(ctx.founder, base, { data: await makeImage(), filename: "a.png" });
    const urls = await imageUrlsFor(ctx.founder, [ref], "thumb");
    expect(urls[ref.id]).toMatch(/\/storage\/v1\/object\/sign\/homies-previews\//);
    const res = await fetch(urls[ref.id]!);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    const dl = await originalDownloadUrl(ctx.founder, ref);
    expect(dl).toMatch(/homies-references/);
    expect((await fetch(dl!)).status).toBe(200);
  });

  it("allows AWAITING_UPLOAD then exactly one original upload", async () => {
    const ref = await createReference(ctx.founder, base);
    expect(ref.imageStatus).toBe("AWAITING_UPLOAD");
    const after = await uploadOriginalImage(ctx.founder, ref.id, { data: await makeImage(), filename: "a.png" });
    expect(after.imageStatus).toBe("UPLOADED");
    await expect(uploadOriginalImage(ctx.founder, ref.id, { data: await makeImage(), filename: "b.png" })).rejects.toThrow(/không thể thay thế/);
    const { data: unchanged } = await ctx.founder.from("ReferenceArtwork").select("sha256").eq("id", ref.id).single();
    expect(unchanged?.sha256).toBe(after.sha256);
  });

  it("lets the founder attach the real image to the seeded HM-GOLDEN-SEASONAL-001", async () => {
    const { data: seeded } = await ctx.founder.from("ReferenceArtwork").select("id").eq("goldenCode", "HM-GOLDEN-SEASONAL-001").single();
    const after = await uploadOriginalImage(ctx.founder, seeded!.id, { data: await makeImage({ format: "jpeg" }), filename: "de.jpg" });
    expect(after).toMatchObject({ imageStatus: "UPLOADED", mimeType: "image/jpeg", goldenCode: "HM-GOLDEN-SEASONAL-001" });
  });
});

describe("file validation on upload", () => {
  it("rejects invalid content and creates no record or stored file", async () => {
    await expect(createReference(ctx.founder, base, { data: Buffer.from("not an image"), filename: "fake.png" })).rejects.toBeInstanceOf(DomainError);
    const { count } = await ctx.founder.from("ReferenceArtwork").select("id", { count: "exact", head: true });
    expect(count).toBe(1);
    const { data: files } = await adminClient().storage.from("homies-references").list("references", { limit: 10 });
    expect(files ?? []).toHaveLength(0);
  });

  it("rejects a duplicate of an existing original", async () => {
    const data = await makeImage();
    await createReference(ctx.founder, base, { data, filename: "1.png" });
    await expect(createReference(ctx.founder, { ...base, title: "Khác" }, { data, filename: "2.png" })).rejects.toThrow(/đã có trong thư viện/);
  });

  it("rejects missing title / invalid product line with field errors", async () => {
    const err = await createReference(ctx.founder, { ...base, title: " ", productLineCode: "BOGUS" as "KIDS" }).catch((e) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect(Object.keys((err as DomainError).fieldErrors)).toEqual(expect.arrayContaining(["title", "productLineCode"]));
  });
});

describe("reference filtering and search", () => {
  it("filters by product line, classification, image status, and searches title/tags/collection", async () => {
    await createReference(ctx.founder, { ...base, tags: ["mèo"] });
    await createReference(ctx.founder, { title: "Gia đình sum vầy", productLineCode: "FAMILY", classification: "NEGATIVE_REFERENCE" });
    const titles = async (f: Parameters<typeof listReferences>[1]) => (await listReferences(ctx.founder, f)).map((r) => r.title);

    expect(await titles({ productLine: "KIDS" })).toEqual(["Mèo con ngủ trưa"]);
    expect(await titles({ productLine: "SEASONAL" })).toEqual(["Dê mang lộc về"]);
    expect(await titles({ classification: "NEGATIVE_REFERENCE" })).toEqual(["Gia đình sum vầy"]);
    expect(await titles({ q: "sum vầy" })).toHaveLength(1);
    expect(await titles({ q: "MÈO" })).toHaveLength(1);
    expect(await titles({ q: "Đinh Mùi" })).toEqual(["Dê mang lộc về"]);
    expect(await titles({ q: "a%' OR 1=1 --" })).toHaveLength(0);
    expect(await titles({ imageStatus: "AWAITING_UPLOAD" })).toHaveLength(3);
    expect(await titles({ productLine: "GIFT" })).toHaveLength(0);

    const seeded = (await listReferences(ctx.founder, { productLine: "SEASONAL" }))[0]!;
    expect(seeded.productLine.code).toBe("SEASONAL");
    expect(seeded.evaluationCount).toBe(2);
  });

  it("stores positive and negative references", async () => {
    const pos = await createReference(ctx.founder, base);
    const neg = await createReference(ctx.founder, { ...base, classification: "NEGATIVE_REFERENCE" });
    expect([pos.classification, neg.classification]).toEqual(["POSITIVE_REFERENCE", "NEGATIVE_REFERENCE"]);
  });
});

describe("Golden Reference classification", () => {
  it("assigns sequential HM-GOLDEN-<LINE>-NNN codes per product line", async () => {
    const a = await createReference(ctx.founder, { ...base, classification: "GOLDEN_REFERENCE" });
    const b = await createReference(ctx.founder, { ...base, classification: "GOLDEN_REFERENCE" });
    const c = await createReference(ctx.founder, { ...base, productLineCode: "SEASONAL", classification: "GOLDEN_REFERENCE" });
    expect([a.goldenCode, b.goldenCode, c.goldenCode]).toEqual(["HM-GOLDEN-KIDS-001", "HM-GOLDEN-KIDS-002", "HM-GOLDEN-SEASONAL-002"]);
  });

  it("can promote an existing reference to Golden, and keeps its code stable", async () => {
    const ref = await createReference(ctx.founder, base);
    const promoted = await updateReferenceMetadata(ctx.founder, ref.id, { ...base, classification: "GOLDEN_REFERENCE" });
    expect(promoted.goldenCode).toBe("HM-GOLDEN-KIDS-001");
    const demoted = await updateReferenceMetadata(ctx.founder, ref.id, { ...base, classification: "POSITIVE_REFERENCE" });
    expect(demoted).toMatchObject({ classification: "POSITIVE_REFERENCE", goldenCode: "HM-GOLDEN-KIDS-001" });
  });
});
