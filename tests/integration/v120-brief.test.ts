/** V1.2 Smart Creative Brief. Mock / fake providers only (never the network). */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { updateAiSettings } from "@/modules/creative/ai-settings";
import { conceptsPrompt } from "@/modules/creative/ai-prompts";
import { importAutoBrief, mockAutoBrief, runAutoBrief } from "@/modules/creative/auto-brief";
import { BRIEF_SELECTIONS_VERSION, briefSelectionsSchema, relatedOptions, selectionsToProjectFields, type BriefSelections } from "@/modules/creative/brief-options";
import { createOption, discoverOptions, listCatalog, memorySuggestions, setOptionStatus, updateOption } from "@/modules/creative/catalog";
import { buildContext } from "@/modules/creative/context";
import { runBrief, runConcepts, selectConcept } from "@/modules/creative/engine";
import { createProject, getProject, getWorkspace } from "@/modules/creative/projects";
import type { CreativeProvider } from "@/modules/creative/providers/types";
import { createProvider } from "@/modules/creative/providers/registry";
import { buildPrompts } from "@/modules/creative/prompt-factory";
import { createReference } from "@/modules/knowledge/references";
import { makeImage } from "../helpers/images";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => `t-${randomUUID()}`;

function christmas(over: Partial<BriefSelections> = {}): BriefSelections {
  return briefSelectionsSchema.parse({
    version: BRIEF_SELECTIONS_VERSION,
    mode: "GUIDED",
    productLine: "SEASONAL",
    projectName: "Giáng Sinh 2027",
    collection: { name: "Noel 2027", existing: false },
    theme: { key: "giang-sinh", name: "Giáng sinh", seasonalYear: 2027 },
    objective: "Phát triển thảm Giáng sinh 2027",
    customers: { names: [], ai: true },
    style: { primary: "", secondary: [], ai: true },
    palette: { name: "", hex: [], ai: true, fromReferenceId: null },
    characters: { names: [], ai: true },
    motifs: { names: [], ai: true },
    emotional: "",
    positioning: "",
    creativeDirection: "BALANCED",
    productType: "COMBO_2",
    artworks: [
      { textLanguage: "EN", text: "Merry Christmas", widthCm: 60, heightCm: 40, shape: "RECTANGLE", aspectRatio: "3:2" },
      { textLanguage: "NO_TEXT", text: "", widthCm: 80, heightCm: 80, shape: "ROUND", aspectRatio: "1:1" },
    ],
    personalization: { type: "Không cá nhân hóa", value: "" },
    memoryReferenceIds: [],
    restrictions: "",
    autoBriefId: null,
    ...over,
  });
}

describe("Smart Option Catalog (zero AI)", () => {
  it("1–2. all six product lines have themes; SEASONAL → Giáng sinh yields related customers, styles, characters, motifs, messages, palettes", async () => {
    const catalog = await listCatalog(ctx.founder);
    for (const line of ["FAMILY", "KIDS", "LIVING_SET", "SEASONAL", "GIFT", "SIGNATURE"]) expect(relatedOptions(catalog, "DESIGN_THEME", { productLine: line }).length).toBeGreaterThanOrEqual(5);
    const c = { productLine: "SEASONAL", themeKey: "giang-sinh" };
    const names = (cat: Parameters<typeof relatedOptions>[1]) => relatedOptions(catalog, cat, c).map((o) => o.nameVi);
    expect(names("TARGET_CUSTOMER")).toEqual(expect.arrayContaining(["Gia đình trẻ", "Người yêu thích trang trí nhà", "Phụ huynh có con nhỏ", "Khách trang trí nhà theo mùa vụ"]));
    expect(names("DESIGN_STYLE").slice(0, 6)).toEqual(expect.arrayContaining(["Christmas Classic", "Kawaii Christmas", "Scandinavian Christmas", "Festive Signature", "Vintage Christmas", "Modern Illustration"]));
    expect(names("CHARACTER")).toEqual(expect.arrayContaining(["Ông già Noel", "Tuần lộc", "Người tuyết", "Gấu Giáng sinh"]));
    expect(names("DECORATIVE_MOTIF")).toEqual(expect.arrayContaining(["Cây thông", "Bông tuyết", "Chuông vàng", "Kẹo gậy", "Hộp quà", "Họa tiết caro"]));
    expect(names("DECORATIVE_MOTIF")).not.toContain("Hoa mai");
    expect(names("ARTWORK_MESSAGE")).toEqual(expect.arrayContaining(["Merry Christmas", "Warm Wishes", "Let it Snow", "Christmas at Home", "Giáng sinh an lành"]));
    expect(names("COLOR_PALETTE")).toEqual(expect.arrayContaining(["Classic Christmas", "Luxury Red and Gold", "Winter Blue", "Pastel Christmas"]));
    // Seasonal year is separate from the reusable theme.
    expect(catalog.some((o) => /2027/.test(o.nameVi))).toBe(false);
    // Sizes are unverified candidates.
    expect(catalog.filter((o) => o.category === "PRODUCT_SIZE").every((o) => o.attributes.verified === false)).toBe(true);
    // 48.1 No AI request on catalog selection.
    expect(await rawQuery(`SELECT 1 FROM "AiUsageLog"`)).toHaveLength(0);
  });

  it("16. options: duplicates refused (key / alias), approval and archive, never deleted; viewer cannot write", async () => {
    await expect(createOption(ctx.founder, { category: "DESIGN_THEME", nameVi: "giáng  SINH", productLines: ["SEASONAL"] })).rejects.toThrow(/Đã có/);
    const o = await createOption(ctx.founder, { category: "DECORATIVE_MOTIF", nameVi: "Ngôi sao Bethlehem", aliases: ["sao giáng sinh"], relatedThemes: ["Giáng sinh"] });
    expect(o).toMatchObject({ status: "ACTIVE", source: "USER", relatedThemes: ["giang-sinh"] });
    await expect(createOption(ctx.founder, { category: "DECORATIVE_MOTIF", nameVi: "Sao Giáng Sinh" })).rejects.toThrow(/Đã có/);
    await setOptionStatus(ctx.founder, o.id, "ARCHIVED");
    expect((await listCatalog(ctx.founder)).some((x) => x.id === o.id)).toBe(false);
    const del = await ctx.founder.from("CreativeOption").delete().eq("id", o.id);
    expect((await ctx.founder.from("CreativeOption").select("id").eq("id", o.id)).data).toHaveLength(1);
    void del;
    expect((await ctx.viewer.from("CreativeOption").insert({ category: "CHARACTER", key: "x-viewer", nameVi: "X" })).error).not.toBeNull();
    expect((await ctx.outsider.from("CreativeOption").select("id")).data ?? []).toHaveLength(0);
  });

  it("31. discovery from CONFIRMED reference DNA → PENDING_REVIEW, approved by the user (no AI call)", async () => {
    const r = await createReference(ctx.founder, { title: "Thảm thổ cẩm", productLineCode: "SIGNATURE", classification: "GOLDEN_REFERENCE", style: "Thổ cẩm hiện đại" }, { data: await makeImage(), filename: "a.png" });
    const n = await discoverOptions(ctx.founder);
    expect(n).toBeGreaterThanOrEqual(1);
    const pending = (await listCatalog(ctx.founder, { includeInactive: true })).find((o) => o.nameVi === "Thổ cẩm hiện đại")!;
    expect(pending).toMatchObject({ status: "PENDING_REVIEW", source: "APPROVED_REFERENCE", productLines: ["SIGNATURE"] });
    expect(await discoverOptions(ctx.founder)).toBe(0); // idempotent, no duplicate growth
    await setOptionStatus(ctx.founder, pending.id, "ACTIVE");
    expect((await listCatalog(ctx.founder)).some((o) => o.id === pending.id)).toBe(true);
    void r;
    expect(await rawQuery(`SELECT 1 FROM "AiUsageLog"`)).toHaveLength(0);
  });
});

describe("Scenario D — new project “Giáng Sinh 2027” without a detailed idea (Quick Start)", () => {
  it("valid brief from selections; NO_TEXT and per-artwork sizes; delegated fields go to the EXISTING concept request; snapshot unaffected by catalog edits", async () => {
    const sel = christmas();
    const fields = selectionsToProjectFields(sel, 90);
    expect(fields).toMatchObject({ productLineCode: "SEASONAL", theme: "Giáng sinh 2027", artworkCount: 2, exactTexts: ["Merry Christmas", ""], targetCustomer: "Để AI đề xuất", widthCm: 60, heightCm: 40 });
    expect(fields.exactTexts).not.toContain("Không sử dụng chữ");
    const p = await createProject(ctx.founder, fields, { briefMode: "GUIDED", briefSelections: sel });
    expect(p).toMatchObject({ briefMode: "GUIDED", exactTexts: ["Merry Christmas", ""] });

    const project = (await getProject(ctx.founder, p.id))!;
    const { payload } = await buildContext(ctx.founder, project, { withImages: false });
    const prompt = conceptsPrompt(payload);
    expect(prompt.user).toContain("STRUCTURED BRIEF");
    expect(prompt.user).toContain("target customer, visual style, colour palette, characters / main subject, decorative motifs");
    expect(prompt.user).toContain('"Merry Christmas", NO_TEXT');
    expect(prompt.user).toContain("Concept 1 = A.");
    expect(prompt.user).toContain("#2 80×80 cm ROUND 1:1 NO_TEXT");

    // Existing workflow: concepts (mock) → selection → brief → plans with per-artwork size; prompts honour NO_TEXT.
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key(), confirmPaid: false });
    const ws = await getWorkspace(ctx.founder, p.id);
    await selectConcept(ctx.founder, ws.concepts[0]!.id, "Thử");
    await runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key(), confirmPaid: false });
    const plans = (await getWorkspace(ctx.founder, p.id)).plans;
    expect(plans.map((x) => [Number(x.widthCm), Number(x.heightCm), x.shape, x.exactText])).toEqual([
      [60, 40, "RECTANGLE", "Merry Christmas"],
      [80, 80, "ROUND", ""],
    ]);

    // 18. Catalog edits never change an existing project snapshot.
    const theme = (await listCatalog(ctx.founder)).find((o) => o.key === "giang-sinh")!;
    await updateOption(ctx.founder, theme.id, { category: "DESIGN_THEME", nameVi: "Giáng sinh an lành mùa đông", productLines: ["SEASONAL"] });
    const after = (await getProject(ctx.founder, p.id))!;
    expect((after.briefSelections as BriefSelections).theme.name).toBe("Giáng sinh");
    expect(after.theme).toBe("Giáng sinh 2027");
  });

  it("text validation: a missing exact text is refused unless NO_TEXT; Vietnamese is kept exactly (NFC)", () => {
    const r = briefSelectionsSchema.safeParse({ ...christmas(), artworks: [{ textLanguage: "VI", text: "", widthCm: 60, heightCm: 40, shape: "RECTANGLE", aspectRatio: "3:2", textMode: "USER_SELECTED" }], productType: "SINGLE_MAT" });
    expect(r.success).toBe(false);
    const vi = selectionsToProjectFields(christmas({ productType: "SINGLE_MAT", artworks: [{ textLanguage: "VI", text: "Giáng sinh an lành".normalize("NFD"), widthCm: 60, heightCm: 40, shape: "RECTANGLE", aspectRatio: "3:2", textMode: "USER_SELECTED" }] }), 90);
    expect(vi.exactTexts[0]).toBe("Giáng sinh an lành".normalize("NFC"));
  });

  it("prompt factory: NO_TEXT artworks get an explicit no-text instruction, never an empty quoted string", () => {
    const prompts = buildPrompts(
      { projectCode: "HM-T", collection: null, conceptTitle: "C", designStory: "S", mainSubject: "M", supportingElements: [], colorPalette: [], composition: { layout: "L", focalPoint: "F", negativeSpace: "N", safeMarginCm: 2 }, typography: { style: "T", placement: "P", hierarchy: "H" }, brandSignature: { sizeNote: "small" }, negativeRequirements: [], qualityChecklist: [], collectionIdentity: null, referenceIds: [], referenceLabels: {} } as never,
      [{ id: "p1", position: 1, designCode: "HM-T-A01", exactText: "", widthCm: 80, heightCm: 80, aspectRatio: "1:1", shape: "ROUND", plan: { title: "t", layout: "l", uniqueMessage: "u", keyElements: [], individualVariation: "v" } }] as never,
    );
    expect(prompts[0]!.prompt).toContain("NO TEXT");
    expect(prompts[0]!.prompt).not.toContain('EXACT TEXT (render exactly as written, keep every Vietnamese diacritic, no other words): ""');
  });
});

describe("17. Smart reference retrieval (theme first, then confirmed, then weighted rank)", () => {
  const mk = async (title: string, classification: "GOLDEN_REFERENCE" | "POSITIVE_REFERENCE" | "NEGATIVE_REFERENCE", style: string, tags: string[], withImage = true) =>
    createReference(ctx.founder, { title, productLineCode: "SEASONAL", classification, style, tags }, withImage ? { data: await makeImage(), filename: `${title}.png` } : undefined);

  it("a Tết reference is never suggested for a Christmas project unless cross-theme is on; max 5; diversity; negatives as warnings", async () => {
    await mk("Noel A", "POSITIVE_REFERENCE", "kawaii", ["giáng sinh", "cây thông"]);
    await mk("Noel B", "POSITIVE_REFERENCE", "kawaii", ["ông già noel"]);
    await mk("Noel C", "POSITIVE_REFERENCE", "kawaii", ["bông tuyết"]);
    await mk("Noel D", "GOLDEN_REFERENCE", "cổ điển", ["merry christmas"]);
    await mk("Noel không ảnh", "GOLDEN_REFERENCE", "cổ điển", ["giáng sinh"], false);
    await mk("Tết Dê vàng", "GOLDEN_REFERENCE", "kawaii", ["tết", "hoa mai", "lì xì"]);
    await mk("Noel xấu", "NEGATIVE_REFERENCE", "rối mắt", ["giáng sinh"]);
    const m = await memorySuggestions(ctx.founder, { productLine: "SEASONAL", theme: "Giáng sinh", themeKey: "giang-sinh", style: null });
    const titles = m.positives.map((x) => x.title);
    expect(titles).not.toContain("Tết Dê vàng");
    expect(titles).not.toContain("Noel không ảnh");
    expect(titles).not.toContain("Noel xấu");
    expect(titles.sort()).toEqual(["Noel A", "Noel B", "Noel C", "Noel D"]);
    expect(m.negatives.map((x) => x.title)).toEqual(["Noel xấu"]);
    // Diversity: the second pick has a different style from the first.
    expect(m.positives[0]!.style).not.toBe(m.positives[1]!.style);
    expect(m.positives.every((p) => p.breakdown.theme > 0 && p.breakdown.total <= 100)).toBe(true);
    expect(m.positives.every((p) => p.imageLabel === "Ảnh thương mại gốc")).toBe(true); // no normalized / flat profile yet
    const cross = await memorySuggestions(ctx.founder, { productLine: "SEASONAL", theme: "Giáng sinh", themeKey: "giang-sinh", style: "kawaii", crossTheme: true });
    expect(cross.positives.length).toBeLessThanOrEqual(5);
    expect(cross.positives.map((x) => x.title)).toContain("Tết Dê vàng");
    // Style relevance (20) ranks kawaii references first when kawaii is the primary style.
    expect(cross.positives[0]!.breakdown.style).toBe(20);
    expect(await rawQuery(`SELECT 1 FROM "AiUsageLog"`)).toHaveLength(0);
  });

  it("no suitable reference → empty list (not required)", async () => {
    await mk("Tết Mèo", "POSITIVE_REFERENCE", "kawaii", ["tết"]);
    const m = await memorySuggestions(ctx.founder, { productLine: "SEASONAL", theme: "Halloween", themeKey: "halloween" });
    expect(m.positives).toEqual([]);
  });
});

describe("AI Auto Brief (optional, ONE request)", () => {
  function fake(calls: unknown[]): { providerFactory: (id: "MOCK" | "OPENAI" | "GEMINI", s: Parameters<typeof createProvider>[1]) => CreativeProvider } {
    const p: CreativeProvider = {
      id: "OPENAI",
      model: "fake-text-1",
      isPaid: true,
      supportsImages: false,
      notConfiguredReason: null,
      async generate(req) {
        calls.push(req);
        return { text: JSON.stringify(mockAutoBrief({ objective: "x" })), model: "fake-text-1", inputTokens: 1000, outputTokens: 500 };
      },
    } as CreativeProvider;
    return { providerFactory: (id, s) => (id === "OPENAI" ? p : createProvider(id, s)) };
  }
  const input = { productLine: "SEASONAL" as const, objective: "Phát triển thảm Giáng sinh 2027" };

  it("14. fills editable fields; cost confirmation enforced; identical input reused (no second call); catalog change refreshes the cache", async () => {
    await updateAiSettings(ctx.founder, { openai: { model: "fake-text-1", inputVndPer1M: 50_000, outputVndPer1M: 200_000, reasoningEffort: "low" }, gemini: { model: "", inputVndPer1M: null, outputVndPer1M: null }, maxOutputTokens: 6000, timeoutSeconds: 60 });
    const calls: unknown[] = [];
    await expect(runAutoBrief(ctx.founder, { input, providerId: "OPENAI", requestKey: key(), confirmPaid: false }, fake(calls))).rejects.toThrow(/xác nhận chi phí/);
    expect(calls).toHaveLength(0);
    const a = await runAutoBrief(ctx.founder, { input, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fake(calls));
    expect(a.cached).toBe(false);
    expect(a.result.targetCustomers.length).toBeGreaterThan(0);
    const b = await runAutoBrief(ctx.founder, { input, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fake(calls));
    expect(b).toMatchObject({ cached: true, id: a.id });
    expect(calls).toHaveLength(1);
    await createOption(ctx.founder, { category: "CHARACTER", nameVi: "Cú tuyết", productLines: ["SEASONAL"] });
    const c = await runAutoBrief(ctx.founder, { input, providerId: "OPENAI", requestKey: key(), confirmPaid: true }, fake(calls));
    expect(c.cached).toBe(false);
    expect(calls).toHaveLength(2);
    const usage = await rawQuery<{ operation: string; status: string }>(`SELECT operation, status FROM "AiUsageLog" ORDER BY "createdAt"`);
    expect(usage.every((u) => u.operation.startsWith("AUTO_BRIEF:") && u.status === "SUCCEEDED")).toBe(true);
  });

  it("15. manual JSON import validates (exact path) and saves a MANUAL row; nothing is approved automatically", async () => {
    await expect(importAutoBrief(ctx.founder, { input, rawJson: '{"projectTitle": 5}', source: "ChatGPT" })).rejects.toThrow(/projectTitle/);
    const r = await importAutoBrief(ctx.founder, { input, rawJson: "```json\n" + JSON.stringify(mockAutoBrief({ objective: "x" })) + "\n```", source: "ChatGPT" });
    expect(r.result.palette.hex.length).toBeGreaterThanOrEqual(3);
    const row = (await ctx.founder.from("CreativeAutoBrief").select("provider, status").eq("id", r.id).single()).data!;
    expect(row).toEqual({ provider: "MANUAL", status: "COMPLETED" });
    expect(await rawQuery(`SELECT 1 FROM "DesignProject"`)).toHaveLength(0);
    expect((await ctx.founder.from("CreativeAutoBrief").update({ status: "INCOMPLETE" }).eq("id", r.id)).error).not.toBeNull();
  });
});
