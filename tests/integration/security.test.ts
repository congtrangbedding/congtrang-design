import { describe, expect, it } from "vitest";
import { createReference } from "@/modules/knowledge/references";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, localEnv } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();

const TABLES = ["ProductLine", "ReferenceArtwork", "ExpertEvaluation", "ExpertRule", "ApplicationSetting", "AppMember"] as const;

describe("RLS: signed-out visitors", () => {
  it.each(TABLES)("cannot read %s", async (table) => {
    const { data, error } = await anonClient().from(table).select("*").limit(5);
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });

  it("cannot call write functions", async () => {
    const { error } = await anonClient().rpc("create_reference", {
      p_title: "x", p_product_line_code: "KIDS", p_classification: "GENERAL_REFERENCE",
    });
    expect(error).not.toBeNull();
  });

  it("cannot self-register (public sign-up disabled)", async () => {
    const { data, error } = await anonClient().auth.signUp({ email: `stranger-${Date.now()}@example.com`, password: "Stranger-Password-123" });
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });
});

describe("RLS: authenticated users who are not HOMIES members", () => {
  it.each(TABLES.filter((t) => t !== "AppMember"))("see no rows in %s", async (table) => {
    const { data } = await ctx.outsider.from(table).select("*").limit(5);
    expect(data ?? []).toHaveLength(0);
  });

  it("cannot create references, evaluations, rules or settings", async () => {
    const r1 = await ctx.outsider.rpc("create_reference", { p_title: "x", p_product_line_code: "KIDS", p_classification: "GENERAL_REFERENCE" });
    const r2 = await ctx.outsider.rpc("create_rule", { p_statement: "Quy tắc lạ" });
    const r3 = await ctx.outsider.from("ApplicationSetting").upsert({ key: "qualityTargetScore", value: 1 });
    expect([r1.error, r2.error, r3.error].every((e) => e !== null)).toBe(true);
  });

  it("cannot read or upload images", async () => {
    const ref = await createReference(ctx.founder, { title: "Bí mật", productLineCode: "GIFT", classification: "GOLDEN_REFERENCE" }, { data: await makeImage(), filename: "x.png" });
    const dl = await ctx.outsider.storage.from("homies-references").download(ref.storageKey!);
    expect(dl.error).not.toBeNull();
    const signed = await ctx.outsider.storage.from("homies-previews").createSignedUrl(ref.previewKey!, 60);
    expect(signed.error).not.toBeNull();
    const up = await ctx.outsider.storage.from("homies-references").upload("references/2026/11/00000000-0000-0000-0000-000000000000.png", await makeImage(), { contentType: "image/png" });
    expect(up.error).not.toBeNull();
  });
});

describe("Storage: private buckets and original preservation", () => {
  it("objects are not reachable through public URLs", async () => {
    const ref = await createReference(ctx.founder, { title: "Riêng tư", productLineCode: "KIDS", classification: "POSITIVE_REFERENCE" }, { data: await makeImage(), filename: "p.png" });
    const publicUrl = `${localEnv().url}/storage/v1/object/public/homies-references/${ref.storageKey}`;
    expect((await fetch(publicUrl)).status).toBeGreaterThanOrEqual(400);
  });

  it("members cannot overwrite or delete a referenced original", async () => {
    const original = await makeImage();
    const ref = await createReference(ctx.founder, { title: "Gốc", productLineCode: "KIDS", classification: "POSITIVE_REFERENCE" }, { data: original, filename: "g.png" });
    const overwrite = await ctx.founder.storage.from("homies-references").upload(ref.storageKey!, await makeImage(), { upsert: true, contentType: "image/png" });
    expect(overwrite.error).not.toBeNull();
    await ctx.founder.storage.from("homies-references").remove([ref.storageKey!]);
    const { data } = await ctx.founder.storage.from("homies-references").download(ref.storageKey!);
    expect(Buffer.compare(Buffer.from(await data!.arrayBuffer()), original)).toBe(0);
  });

  it("image metadata of an uploaded original cannot be changed", async () => {
    const ref = await createReference(ctx.founder, { title: "Gốc", productLineCode: "KIDS", classification: "POSITIVE_REFERENCE" }, { data: await makeImage(), filename: "g.png" });
    const { error } = await ctx.founder.from("ReferenceArtwork").update({ storageKey: "references/2026/11/other.png" }).eq("id", ref.id);
    expect(error?.message).toMatch(/không thể thay thế/);
  });

  it("buckets reject non-image uploads", async () => {
    const { error } = await ctx.founder.storage
      .from("homies-references")
      .upload("references/2026/11/11111111-1111-1111-1111-111111111111.png", Buffer.from("<script>"), { contentType: "text/html" });
    expect(error).not.toBeNull();
  });
});
