/** Phase 05.2 refinement (V1.2.1): contextual catalog, per-field AI control, language defaults, approval guard. */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { conceptsPrompt } from "@/modules/creative/ai-prompts";
import { BRIEF_SELECTIONS_VERSION, briefSelectionsSchema, defaultLanguageFor, modeOf, relatedOptions, selectionsToProjectFields, suggestProjectName, type BriefSelections } from "@/modules/creative/brief-options";
import { listCatalog } from "@/modules/creative/catalog";
import { buildContext } from "@/modules/creative/context";
import { approveBrief, runBrief, runConcepts, selectConcept } from "@/modules/creative/engine";
import { createProject, getProject, getWorkspace, updateProject } from "@/modules/creative/projects";
import { setupIntegrationEnv } from "../helpers/setup-integration";
import { rawQuery } from "../helpers/supabase-test";

const ctx = setupIntegrationEnv();
const key = () => `t-${randomUUID()}`;

function base(over: Record<string, unknown> = {}): BriefSelections {
  return briefSelectionsSchema.parse({
    version: BRIEF_SELECTIONS_VERSION,
    mode: "GUIDED",
    productLine: "SEASONAL",
    projectName: "Giáng sinh 2027 — Theo mùa",
    collection: null,
    theme: { key: "giang-sinh", name: "Giáng sinh", seasonalYear: 2027 },
    objective: "",
    objectives: { names: ["Khai thác xu hướng và mùa vụ"] },
    fieldModes: {},
    customers: { names: ["Gia đình trẻ"], ai: false },
    style: { primary: "Christmas Tartan", secondary: [], ai: false },
    palette: { name: "Classic Christmas", hex: ["#B3121B", "#1E5631", "#D4AF37"], ai: false, fromReferenceId: null },
    characters: { names: ["Ông già Noel"], ai: false },
    motifs: { names: ["Quả châu"], ai: false },
    emotional: "Ấm áp",
    positioning: "",
    creativeDirection: "AI",
    productType: "SINGLE_MAT",
    artworks: [{ textLanguage: "EN", text: "Merry Christmas", widthCm: 60, heightCm: 40, shape: "RECTANGLE", aspectRatio: "3:2", textMode: "USER_SELECTED" }],
    personalization: { type: "Không cá nhân hóa", value: "" },
    memoryReferenceIds: [],
    restrictions: "",
    autoBriefId: null,
    ...over,
  });
}

describe("Contextual catalog (zero AI)", () => {
  it("objectives, customer groups per theme, styles per theme / line, character and motif groups", async () => {
    const c = await listCatalog(ctx.founder);
    const names = (cat: Parameters<typeof relatedOptions>[1], productLine: string, themeKey: string | null) => relatedOptions(c, cat, { productLine, themeKey }).map((o) => o.nameVi);
    expect(relatedOptions(c, "DESIGN_OBJECTIVE", {}).slice(0, 9).map((o) => o.nameVi)).toEqual([
      "Phát triển mẫu chủ lực", "Khai thác xu hướng và mùa vụ", "Tăng sức hút ảnh đại diện TMĐT", "Tạo sự khác biệt với đối thủ", "Phát triển sản phẩm cao cấp",
      "Tăng giá trị đơn hàng bằng combo", "Mở rộng bộ sưu tập", "Phát triển sản phẩm cá nhân hóa", "Khám phá hướng thiết kế mới",
    ]);
    const xmasCustomers = names("TARGET_CUSTOMER", "SEASONAL", "giang-sinh");
    expect(xmasCustomers).toEqual(expect.arrayContaining(["Gia đình trẻ", "Gia đình có con nhỏ", "Người yêu thích trang trí nhà", "Người yêu thích Giáng sinh", "Khách trang trí nhà theo mùa vụ", "Người mua quà tặng", "Khách thích thiết kế dễ thương", "Khách yêu thích sản phẩm cao cấp"]));
    expect(xmasCustomers).not.toContain("Khách trang trí Tết");
    expect(names("TARGET_CUSTOMER", "SEASONAL", "tet-viet-nam")).toEqual(expect.arrayContaining(["Gia đình truyền thống", "Gia đình trẻ", "Người yêu văn hóa Việt Nam", "Khách trang trí Tết", "Người mua quà biếu", "Khách thích linh vật dễ thương", "Khách mua combo trang trí"]));
    expect(names("TARGET_CUSTOMER", "KIDS", null)).toEqual(expect.arrayContaining(["Phụ huynh có bé 0–3 tuổi", "Phụ huynh có bé 4–6 tuổi", "Phụ huynh có bé 7–10 tuổi", "Khách trang trí phòng bé", "Khách thích cá nhân hóa tên", "Người mua quà cho bé"]));
    expect(names("DESIGN_STYLE", "SEASONAL", "giang-sinh")).toEqual(expect.arrayContaining(["Christmas Classic", "Kawaii Christmas", "Scandinavian Christmas", "Festive Signature", "Vintage Christmas", "Christmas Tartan", "Winter Wonderland", "Modern Illustration", "Minimal Christmas", "Luxury Christmas"]));
    expect(names("DESIGN_STYLE", "SEASONAL", "tet-viet-nam")).toEqual(expect.arrayContaining(["Kawaii Việt hóa", "Festive Signature", "Modern Tết", "Minimal Luxury", "Traditional Illustration", "Contemporary Vietnamese Art"]));
    expect(names("DESIGN_STYLE", "KIDS", null)).toEqual(expect.arrayContaining(["Kawaii Kids", "Pastel Illustration", "Scandinavian Kids", "Storybook", "Adventure Kids", "Cute Animal Illustration"]));
    expect(names("DESIGN_STYLE", "GIFT", null)).toEqual(expect.arrayContaining(["Elegant Gift", "Romantic", "Minimal Luxury", "Handcrafted Illustration"]));
    expect(names("DESIGN_STYLE", "SEASONAL", "tet-viet-nam")).toEqual(expect.arrayContaining(["Oriental Art Deco", "Vietnamese Heritage"]));
    expect(names("DESIGN_STYLE", "FAMILY", null)).toEqual(expect.arrayContaining(["Japandi", "Scandinavian", "Modern Minimalism", "Cozy Home", "Modern Botanical", "Kawaii Family"]));
    expect(names("DESIGN_STYLE", "LIVING_SET", null)).toEqual(expect.arrayContaining(["Japandi Living", "Modern Botanical", "Scandinavian Home", "Contemporary Geometry", "Signature Kitchen"]));
    expect(names("DESIGN_STYLE", "SIGNATURE", null)).toEqual(expect.arrayContaining(["Oriental Art Deco", "Modern Luxury", "Vietnamese Heritage", "Premium Botanical", "Contemporary Art"]));
    expect(names("CHARACTER", "SEASONAL", "giang-sinh")).toEqual(expect.arrayContaining(["Ông già Noel", "Tuần lộc", "Người tuyết", "Gấu Giáng sinh", "Gấu Bắc Cực", "Chim cánh cụt", "Chú lùn", "Người bánh gừng"]));
    expect(names("CHARACTER", "SEASONAL", "tet-viet-nam")).toEqual(expect.arrayContaining(["Linh vật đúng năm", "Linh vật dễ thương", "Linh vật thần tài", "Gia đình linh vật", "Em bé đón Tết"]));
    expect(names("DECORATIVE_MOTIF", "SEASONAL", "giang-sinh")).toEqual(expect.arrayContaining(["Cây thông", "Bông tuyết", "Hộp quà", "Chuông vàng", "Kẹo gậy", "Vòng nguyệt quế", "Quả châu", "Caro Tartan", "Ngôi sao", "Cành thông"]));
    expect(names("DECORATIVE_MOTIF", "SEASONAL", "tet-viet-nam")).toEqual(expect.arrayContaining(["Hoa mai", "Hoa đào", "Bánh chưng", "Lì xì", "Đèn lồng", "Thỏi vàng", "Đồng tiền", "Cây quất", "Mây cách điệu", "Hoa văn Á Đông"]));
    // Groups exist on every customer / character / motif option (sub-headings, no long flat lists).
    expect(c.filter((o) => ["TARGET_CUSTOMER", "CHARACTER", "DECORATIVE_MOTIF"].includes(o.category)).every((o) => Boolean(o.attributes.group))).toBe(true);
    expect(await rawQuery(`SELECT 1 FROM "AiUsageLog"`)).toHaveLength(0);
  });

  it("language default by theme / line (a default, not a requirement) and project name suggestion (no AI)", async () => {
    const c = await listCatalog(ctx.founder);
    const t = (k: string) => c.find((o) => o.category === "DESIGN_THEME" && o.key === k);
    expect(defaultLanguageFor(t("giang-sinh"), "SEASONAL")).toBe("EN");
    expect(defaultLanguageFor(t("tet-viet-nam"), "SEASONAL")).toBe("VI");
    expect(defaultLanguageFor(t("nha-minh-binh-yen"), "FAMILY")).toBe("VI");
    expect(defaultLanguageFor(t("the-gioi-dong-vat"), "KIDS")).toBeNull();
    expect(suggestProjectName({ theme: { name: "Giáng sinh", seasonalYear: 2027 }, productLine: "SEASONAL", artworks: [1, 2] }, "Theo mùa")).toBe("Giáng sinh 2027 — Theo mùa — combo 2");
  });
});

describe("AI suggestion control per field", () => {
  it("AUTO never sends old values as requirements; NONE = explicitly not used; USER_SELECTED / CUSTOM kept", () => {
    const s = base({ fieldModes: { customers: "AUTO", style: "AUTO", palette: "AUTO", characters: "NONE", motifs: "CUSTOM", objective: "AUTO" } });
    expect(modeOf(s, "customers")).toBe("AUTO");
    const f = selectionsToProjectFields(s, 90);
    expect(f.targetCustomer).toBe("Để AI đề xuất");
    expect(f.preferredStyle).toBe("Để AI đề xuất");
    expect(f.colorPreferences).toBe("Để AI đề xuất");
    expect(f.commercialObjectives).toBe("Để AI đề xuất");
    expect(f.additionalRequirements).toContain("Không sử dụng nhân vật.");
    expect(f.additionalRequirements).not.toContain("Ông già Noel");
    expect(f.additionalRequirements).toContain("Họa tiết: Quả châu.");
    expect(JSON.stringify(f)).not.toContain("Christmas Tartan");
    expect(JSON.stringify(f)).not.toContain("Gia đình trẻ");
    // brief-1.0 snapshots: modes derived from the old ai flags.
    expect(modeOf({ fieldModes: {}, customers: { names: [], ai: true } } as never, "customers")).toBe("AUTO");
  });

  it("AUTO fields are proposed inside the EXISTING concept request; AUTO text needs confirmation before brief approval", async () => {
    const s = base({ fieldModes: { customers: "AUTO", characters: "NONE" }, artworks: [{ textLanguage: "EN", text: "", widthCm: 60, heightCm: 40, shape: "RECTANGLE", aspectRatio: "3:2", textMode: "AUTO" }] });
    const p = await createProject(ctx.founder, selectionsToProjectFields(s, 90), { briefMode: "GUIDED", briefSelections: s });
    const { payload } = await buildContext(ctx.founder, (await getProject(ctx.founder, p.id))!, { withImages: false });
    const prompt = conceptsPrompt(payload).user;
    expect(prompt).toContain("The user asked YOU to propose: target customer");
    expect(prompt).toContain("Do NOT use: characters / main subject");
    expect(prompt).toContain("Propose 2–3 short message options for artwork #1 (EN)");
    await runConcepts(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key(), confirmPaid: false });
    const ws = await getWorkspace(ctx.founder, p.id);
    await selectConcept(ctx.founder, ws.concepts[0]!.id, "Thử");
    await runBrief(ctx.founder, { projectId: p.id, providerId: "MOCK", requestKey: key(), confirmPaid: false });
    const brief = (await getWorkspace(ctx.founder, p.id)).briefs[0]!;
    await expect(approveBrief(ctx.founder, brief.id)).rejects.toThrow(/Chưa xác nhận nội dung chữ chính xác cho artwork 1/);
    expect(await rawQuery(`SELECT 1 FROM "AiUsageLog" WHERE "operation" LIKE 'AUTO_BRIEF%'`)).toHaveLength(0);
    // Old projects / manual edits: once the exact text is confirmed, approval works as before.
    void updateProject;
  });
});
