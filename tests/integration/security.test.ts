import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { confirmArtworkContext, createGenerationJob, loadApprovedContext, runGenerationStep } from "@/modules/artwork/engine";
import { candidateAction } from "@/modules/artwork/versions";
import { approveBrief, generatePrompts, runBrief, runConcepts, selectConcept } from "@/modules/creative/engine";
import { createProject, getWorkspace } from "@/modules/creative/projects";
import { createReference } from "@/modules/knowledge/references";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { anonClient, localEnv, rawQuery } from "../helpers/supabase-test";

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

// Phase 03 tables and the candidates bucket.
const PHASE03_TABLES = [
  "ArtworkContextConfirmation", "ArtworkGenerationJob", "ArtworkGenerationAttempt", "ArtworkCandidate",
  "ArtworkVersion", "ArtworkRefinementRequest", "ArtworkSelectionEvent", "ArtworkTechnicalCheck",
] as const;

describe("RLS: Phase 03 artwork tables", () => {
  it("anonymous and non-member users see none of the existing artwork rows and cannot insert", async () => {
    // Real data first: approved brief → confirmation → mock job → candidate/version/check → selection event.
    const p = await createProject(ctx.founder, {
      name: "RLS", productLineCode: "SEASONAL", theme: "x", productType: "SINGLE_MAT", artworkCount: 1, exactTexts: ["Lộc về"],
      shape: "RECTANGLE", widthCm: 60, heightCm: 40, aspectRatio: "3:2", qualityTarget: 95,
    });
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: randomUUID() });
    await selectConcept(ctx.founder, (await getWorkspace(ctx.founder, p.id)).concepts[0]!.id, "x");
    await runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: randomUUID() });
    await approveBrief(ctx.founder, (await getWorkspace(ctx.founder, p.id)).briefs[0]!.id);
    await generatePrompts(ctx.founder, p.id);
    const a = await loadApprovedContext(ctx.founder, p.id);
    const conf = await confirmArtworkContext(ctx.founder, {
      projectId: p.id, planId: a.plans[0]!.id, typographyMode: "AI_TEXT", referenceIds: [], referenceVersionIds: [], notes: null,
      confirmed: { exactText: true, format: true, brief: true, references: true },
    });
    const job = await createGenerationJob(ctx.founder, { confirmationId: conf.id, mode: "SINGLE", counts: { MOCK: 1 }, requestKey: randomUUID(), confirmPaid: false, acknowledgeRatio: false });
    await runGenerationStep(ctx.founder, job.id);
    const { data: cand } = await ctx.founder.from("ArtworkCandidate").select("id").single();
    await candidateAction(ctx.founder, { candidateId: cand!.id, action: "SHORTLIST", reason: "x" });
    for (const table of PHASE03_TABLES.filter((t) => t !== "ArtworkRefinementRequest")) {
      const { data } = await ctx.founder.from(table).select("id");
      expect((data ?? []).length, `${table} has founder-visible rows`).toBeGreaterThan(0);
    }
    for (const c of [anonClient(), ctx.outsider]) {
      for (const table of PHASE03_TABLES) {
        const { data } = await c.from(table).select("*").limit(5);
        expect(data ?? [], table).toHaveLength(0);
      }
      const { error } = await c.from("ArtworkSelectionEvent").insert({ candidateId: cand!.id, action: "REJECT", reason: "x" });
      expect(error).not.toBeNull();
      const { data: upd } = await c.from("ArtworkCandidate").update({ status: "REJECTED" }).eq("id", cand!.id).select("id");
      expect(upd ?? []).toHaveLength(0);
    }
    const { data: still } = await ctx.founder.from("ArtworkCandidate").select("status").eq("id", cand!.id).single();
    expect(still!.status).toBe("SHORTLISTED");
  });

  it("the candidates bucket is private and refuses non-members", async () => {
    const pub = await fetch(`${localEnv().url}/storage/v1/object/public/homies-candidates/x/y/z/original.png`);
    expect(pub.status).toBeGreaterThanOrEqual(400);
    const up = await ctx.outsider.storage.from("homies-candidates").upload("a/b/c/original.png", await makeImage(), { contentType: "image/png" });
    expect(up.error).not.toBeNull();
    const bad = await ctx.founder.storage.from("homies-candidates").upload("a/b/c/original.png", Buffer.from("<script>"), { contentType: "text/html" });
    expect(bad.error).not.toBeNull();
  });

  it("non-members cannot run the generation or budget functions", async () => {
    for (const [fn, args] of [
      ["start_artwork_attempt", { p_attempt_id: "x" }],
      ["mark_stale_artwork_attempts", {}],
      ["homies_storage_usage", {}],
    ] as const) {
      const { data, error } = await ctx.outsider.rpc(fn as never, args as never);
      const leaked = fn === "homies_storage_usage" && data && Object.keys((data as { buckets: object }).buckets).length > 0;
      expect(error !== null || !leaked).toBe(true);
    }
  });
});

// Phase 04: every quality table has RLS + policies (row-level behaviour with real data: tests/integration/quality.test.ts).
describe("RLS: Phase 04 quality tables", () => {
  it("RLS is enabled with member read policies; no DELETE grant for authenticated users", async () => {
    const tables = ["ArtworkQcReport", "ArtworkHumanCheck", "ArtworkAiEvaluation", "FounderArtworkEvaluation", "ArtworkPairwisePreference", "QualityLoopRun", "ArtworkApproval", "CollectionApproval", "GoldenPromotion"];
    const rows = await rawQuery<{ relname: string; rls: boolean; policies: string; del: boolean }>(
      `SELECT c.relname, c.relrowsecurity AS rls,
              (SELECT string_agg(policyname, ',') FROM pg_policies p WHERE p.tablename = c.relname) AS policies,
              has_table_privilege('authenticated', c.oid, 'DELETE') AS del
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = ANY($1)`,
      [tables],
    );
    expect(rows).toHaveLength(tables.length);
    for (const r of rows) {
      expect(r.rls, r.relname).toBe(true);
      expect(r.policies, r.relname).toContain("members read");
      expect(r.del, r.relname).toBe(false);
    }
    for (const t of tables) {
      const { data } = await anonClient().from(t as "ArtworkApproval").select("*").limit(1);
      expect(data ?? []).toHaveLength(0);
    }
  });
});

// Phase 05: library / export tables (row-level behaviour with real data: tests/integration/library.test.ts).
describe("RLS: Phase 05 library tables and roles", () => {
  it("RLS on, founder-only writes, no DELETE grant; VIEWER role is accepted and read-only", async () => {
    const tables = ["MasterCollection", "MasterArtwork", "MasterArtworkEvent", "ArtworkExportEvent"];
    const rows = await rawQuery<{ relname: string; rls: boolean; policies: string; del: boolean }>(
      `SELECT c.relname, c.relrowsecurity AS rls, (SELECT string_agg(policyname || ':' || cmd, ',') FROM pg_policies p WHERE p.tablename = c.relname) AS policies,
              has_table_privilege('authenticated', c.oid, 'DELETE') AS del
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = ANY($1)`,
      [tables],
    );
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      expect(r.rls, r.relname).toBe(true);
      expect(r.policies, r.relname).toContain("founders insert:INSERT");
      expect(r.del, r.relname).toBe(false);
    }
    const writes = await rawQuery<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM pg_policies WHERE schemaname IN ('public','storage') AND cmd IN ('INSERT','UPDATE','DELETE')
         AND (COALESCE(qual,'') LIKE '%is_app_member()%' OR COALESCE(with_check,'') LIKE '%is_app_member()%')`,
    );
    expect(writes[0]!.n).toBe("0");
  });
});

describe("RLS: V1.0.1 reference DNA analyses", () => {
  it("RLS on, member read / writer insert+update policies, no DELETE grant, anon sees nothing, functions not callable by anon", async () => {
    const rows = await rawQuery<{ rls: boolean; policies: string; del: boolean; anonSel: boolean }>(
      `SELECT c.relrowsecurity AS rls, (SELECT string_agg(policyname || ':' || cmd, ',' ORDER BY policyname) FROM pg_policies p WHERE p.tablename = c.relname) AS policies,
              has_table_privilege('authenticated', c.oid, 'DELETE') AS del, has_table_privilege('anon', c.oid, 'SELECT') AS "anonSel"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'ReferenceArtworkAnalysis'`,
    );
    expect(rows).toEqual([{ rls: true, policies: "members read:SELECT,writers insert:INSERT,writers update:UPDATE", del: false, anonSel: false }]);
    const { data } = await anonClient().from("ReferenceArtworkAnalysis").select("*").limit(1);
    expect(data ?? []).toHaveLength(0);
    const fn = await anonClient().rpc("apply_reference_dna", { p_id: "x", p_analysis_id: "y", p_fields: ["title"], p_values: {} });
    expect(fn.error).not.toBeNull();
  });
});

describe("RLS: Phase 05.1 reference normalization", () => {
  it("RLS on; member read, writer insert (+ guarded update for outputs); no DELETE; anon cannot call the write functions", async () => {
    const rows = await rawQuery<{ t: string; rls: boolean; policies: string; del: boolean; anonSel: boolean }>(
      `SELECT c.relname AS t, c.relrowsecurity AS rls, (SELECT string_agg(policyname || ':' || cmd, ',' ORDER BY policyname) FROM pg_policies p WHERE p.tablename = c.relname) AS policies,
              has_table_privilege('authenticated', c.oid, 'DELETE') AS del, has_table_privilege('anon', c.oid, 'SELECT') AS "anonSel"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname IN ('ReferenceNormalization', 'ReferenceRegionDetection') ORDER BY 1`,
    );
    expect(rows).toEqual([
      { t: "ReferenceNormalization", rls: true, policies: "members read:SELECT,writers insert:INSERT,writers update:UPDATE", del: false, anonSel: false },
      { t: "ReferenceRegionDetection", rls: true, policies: "members read:SELECT,writers insert:INSERT", del: false, anonSel: false },
    ]);
    const fn = await anonClient().rpc("complete_reference_normalization", { p_id: "x", p_output: {} });
    expect(fn.error).not.toBeNull();
    const del = await rawQuery<{ q: string }>(`SELECT qual AS q FROM pg_policies WHERE schemaname = 'storage' AND policyname = 'homies members remove unreferenced uploads'`);
    expect(del[0]!.q).toContain("ReferenceNormalization");
  });
});

describe("RLS: V1.1 Lean Smart Score columns (no new table)", () => {
  it("scores live on ReferenceArtworkAnalysis under the same RLS: viewer / outsider / anon cannot insert a score; analysis rows still cannot be deleted", async () => {
    const row = { sourceSha256: "c".repeat(64), mode: "AI_STANDARD" as const, provider: "MOCK" as const, promptVersion: "lean-1.0", configKey: "sec-v110", status: "COMPLETED" as const, analysisMode: "LEAN", rubricVersion: "smart-1.0", smartTotal: 99, smartAvailable: 99, smartCoverage: 1, smartRank: "S" };
    expect((await ctx.viewer.from("ReferenceArtworkAnalysis").insert(row)).error).not.toBeNull();
    expect((await ctx.outsider.from("ReferenceArtworkAnalysis").insert(row)).error).not.toBeNull();
    expect((await anonClient().from("ReferenceArtworkAnalysis").insert(row)).error).not.toBeNull();
    const h = await anonClient().rpc("app_health");
    expect((h.data as { v110?: boolean }).v110).toBe(true);
    const ok = await ctx.founder.from("ReferenceArtworkAnalysis").insert(row).select("id").single();
    expect(ok.error).toBeNull();
    await ctx.founder.from("ReferenceArtworkAnalysis").delete().eq("id", ok.data!.id);
    expect((await ctx.founder.from("ReferenceArtworkAnalysis").select("id").eq("id", ok.data!.id)).data).toHaveLength(1);
    // A later edit of the score is refused (immutable history).
    const upd = await ctx.founder.from("ReferenceArtworkAnalysis").update({ smartTotal: 100, smartAvailable: 100 }).eq("id", ok.data!.id);
    expect(upd.error).not.toBeNull();
  });
});

describe("RLS: V1.2 creative catalog and AI Auto Brief", () => {
  it("RLS on; members read; writers insert (+ update for options); no DELETE; anon nothing; auto briefs immutable", async () => {
    const rows = await rawQuery<{ t: string; rls: boolean; policies: string; del: boolean; anonSel: boolean }>(
      `SELECT c.relname AS t, c.relrowsecurity AS rls, (SELECT string_agg(policyname || ':' || cmd, ',' ORDER BY policyname) FROM pg_policies p WHERE p.tablename = c.relname) AS policies,
              has_table_privilege('authenticated', c.oid, 'DELETE') AS del, has_table_privilege('anon', c.oid, 'SELECT') AS "anonSel"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname IN ('CreativeAutoBrief', 'CreativeOption') ORDER BY 1`,
    );
    expect(rows).toEqual([
      { t: "CreativeAutoBrief", rls: true, policies: "members read:SELECT,writers insert:INSERT", del: false, anonSel: false },
      { t: "CreativeOption", rls: true, policies: "members read:SELECT,writers insert:INSERT,writers update:UPDATE", del: false, anonSel: false },
    ]);
    expect((await anonClient().from("CreativeOption").select("id").limit(1)).data ?? []).toHaveLength(0);
    expect((await ctx.outsider.from("CreativeOption").select("id").limit(1)).data ?? []).toHaveLength(0);
    expect((await ctx.viewer.from("CreativeAutoBrief").insert({ provider: "MANUAL", promptVersion: "x", configKey: "x", inputHash: "a".repeat(64), input: {}, status: "COMPLETED" })).error).not.toBeNull();
    const h = await anonClient().rpc("app_health");
    expect((h.data as { v120?: boolean }).v120).toBe(true);
    // Evidence sources cannot be stored without their evidence URL (no fictional trend / sales data).
    expect((await ctx.founder.from("CreativeOption").insert({ category: "DESIGN_THEME", key: "fake-trend", nameVi: "Xu hướng giả", source: "TREND_EVIDENCE" })).error).not.toBeNull();
  });
});

describe("RLS: Phase 06 Smart Template tables (ST-A … ST-B)", () => {
  it("every Smart Template table has RLS, member read, no DELETE grant, nothing for anon / non-members", async () => {
    const tables = [
      "CommercialProject", "ProductDesign", "SourceAsset", "MaterialProfile", "MaterialProfileEvent", "MaterialImage", "MaterialClaim",
      "MaterialContentSection", "MaterialSpecification", "MaterialContentEvent",
      "CommercialImagePack", "CommercialImagePackVersion", "CommercialImagePackImage", "CommercialImagePackSlot", "CommercialProjectImagePack",
      "ThemeDnaVersion", "CommercialPackTemplate",
    ];
    const rows = await rawQuery<{ t: string; rls: boolean; del: boolean; anonSel: boolean; read: boolean }>(
      `SELECT c.relname AS t, c.relrowsecurity AS rls, has_table_privilege('authenticated', c.oid, 'DELETE') AS del,
              has_table_privilege('anon', c.oid, 'SELECT') AS "anonSel",
              EXISTS (SELECT 1 FROM pg_policies p WHERE p.tablename = c.relname AND p.cmd = 'SELECT' AND p.qual LIKE '%is_app_member()%') AS read
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = ANY($1) ORDER BY 1`,
      [tables],
    );
    expect(rows).toHaveLength(tables.length);
    for (const r of rows) expect(r, r.t).toMatchObject({ rls: true, del: false, anonSel: false, read: true });
    for (const t of tables) {
      expect((await anonClient().from(t as "CommercialProject").select("*").limit(1)).data ?? [], t).toHaveLength(0);
      expect((await ctx.outsider.from(t as "CommercialProject").select("*").limit(1)).data ?? [], t).toHaveLength(0);
    }
    // ST-B: Theme DNA versions are immutable (insert only).
    const upd = await rawQuery<{ u: boolean }>(`SELECT has_table_privilege('authenticated', '"ThemeDnaVersion"', 'UPDATE') AS u`);
    expect(upd[0]!.u).toBe(false);
    const bucket = await rawQuery<{ public: boolean }>(`SELECT public FROM storage.buckets WHERE id = 'homies-commercial'`);
    expect(bucket[0]!.public).toBe(false);
  });
});
