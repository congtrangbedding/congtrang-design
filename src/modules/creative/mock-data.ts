/**
 * Deterministic MOCK outputs for development and automated tests. These are NOT AI results;
 * they are stored with provider/source = MOCK and labelled "Mock" in the UI.
 */
import type { EvaluationForRules } from "./ai-prompts";
import type { ContextPayload } from "./context";
import type { BriefOutput, ConceptAi, ConceptsOutput, RuleProposalsOutput } from "./schemas";

const ARCHETYPES = [
  {
    key: "truyen-thong",
    title: "Truyền thống may mắn",
    story: "Câu chuyện sum vầy, may mắn với biểu tượng quen thuộc của chủ đề, kể theo lối dân gian hiện đại.",
    subject: "Linh vật trung tâm cách điệu, nét vẽ tròn trịa, biểu cảm vui tươi",
    palette: [
      { hex: "#C8102E", name: "Đỏ son", role: "Màu chủ đạo, gây ấn tượng đầu tiên" },
      { hex: "#F2B705", name: "Vàng lộc", role: "Điểm nhấn may mắn" },
      { hex: "#FFF4E0", name: "Kem giấy dó", role: "Nền, khoảng thở" },
      { hex: "#2E7D32", name: "Xanh lá", role: "Tương phản phụ" },
    ],
    layout: "Linh vật lệch trái theo tỉ lệ vàng, chữ nghệ thuật cân phải, họa tiết mây viền mỏng",
    typography: "Chữ thư pháp hiện đại, nét dày mỏng rõ, dấu tiếng Việt to rõ",
  },
  {
    key: "toi-gian",
    title: "Tối giản sang trọng",
    story: "Tinh thần chủ đề được tiết chế thành vài hình khối lớn, phù hợp không gian sống hiện đại.",
    subject: "Một biểu tượng hình học lớn, mảng màu phẳng, nhiều khoảng trống",
    palette: [
      { hex: "#2F5D46", name: "Xanh rêu", role: "Màu chủ đạo trầm" },
      { hex: "#F4EFE6", name: "Kem", role: "Nền" },
      { hex: "#C9A66B", name: "Vàng đồng", role: "Điểm nhấn" },
      { hex: "#1C1C1A", name: "Đen than", role: "Chữ" },
    ],
    layout: "Biểu tượng chính giữa hơi lệch lên, chữ nhỏ thanh lịch phía dưới, viền an toàn rộng",
    typography: "Sans-serif hiện đại hỗ trợ đầy đủ dấu, khoảng cách chữ rộng",
  },
  {
    key: "vui-nhon",
    title: "Gia đình vui nhộn",
    story: "Khoảnh khắc gia đình và trẻ nhỏ tương tác với chủ đề, ấm áp và hài hước.",
    subject: "Nhóm nhân vật hoạt hình dễ thương đang cùng một hành động",
    palette: [
      { hex: "#F7A8B8", name: "Hồng phấn", role: "Cảm xúc ấm áp" },
      { hex: "#A8D8EA", name: "Xanh da trời", role: "Nền tươi" },
      { hex: "#FFE5A5", name: "Vàng kem", role: "Ánh sáng" },
      { hex: "#6B4E3D", name: "Nâu cacao", role: "Nét viền, chữ" },
    ],
    layout: "Nhân vật trải ngang theo đường chéo, chữ bo tròn phía trên như dải băng",
    typography: "Chữ bo tròn vui nhộn, nét dày, dễ đọc từ xa",
  },
] as const;

export function mockConcepts(ctx: ContextPayload): ConceptsOutput {
  const refIds = ctx.references.map((r) => r.id).slice(0, 3);
  const knowledge = [
    ...ctx.rules.slice(0, 2).map((r) => `${r.ruleCode}: ${r.statement}`),
    ...ctx.references.flatMap((r) => r.founderEvaluations.map((e) => e.comment).filter((c): c is string => Boolean(c))).slice(0, 1),
  ];
  const concepts: ConceptAi[] = ARCHETYPES.map((a, i) => ({
    title: `${a.title} — ${ctx.project.theme}`,
    designStory: a.story,
    targetCustomer: ctx.project.targetCustomer ?? ctx.productLine.targetCustomer ?? "Khách hàng mục tiêu chưa được xác định (giả định).",
    commercialRationale: `Giả thuyết: hướng ${a.title.toLowerCase()} tạo khác biệt cho dòng ${ctx.productLine.nameVi}. Chưa có dữ liệu bán hàng.`,
    visualDirection: `${a.title}: ${a.layout}.`,
    colorPalette: a.palette.map((c) => ({ ...c })),
    mainSubject: a.subject,
    supportingElements: ["Họa tiết phụ theo chủ đề", "Khoảng trống quanh chữ"],
    typographyDirection: a.typography,
    layoutDescription: a.layout,
    differentiationStrategy: `Khác biệt bằng ${i === 0 ? "biểu tượng văn hóa" : i === 1 ? "sự tiết chế" : "câu chuyện nhân vật"}.`,
    risks: [i === 0 ? "Dễ trùng với mẫu Tết phổ biến" : i === 1 ? "Có thể kém nổi bật trên sàn TMĐT" : "Nhiều chi tiết dễ rối"],
    relevantFounderKnowledge: knowledge,
    relevantReferenceIds: refIds,
    conceptEstimate: {
      commercialAppeal: i === 1 ? "MEDIUM" : "HIGH",
      firstImpression: i === 1 ? "MEDIUM" : "HIGH",
      rationale: "Ước tính ở mức ý tưởng (mock), chưa có ảnh.",
    },
  }));
  return {
    commercialAnalysis: {
      targetCustomerInsight: "Giả thuyết (mock): khách mua theo cảm xúc và dịp.",
      purchaseMotivation: "Giả thuyết (mock): quà tặng, trang trí theo mùa.",
      seasonalSuitability: ctx.productLine.code === "SEASONAL" ? "Phù hợp mùa vụ." : "Không phụ thuộc mùa vụ.",
      vietnamMarketRelevance: "Giả thuyết (mock): chữ tiếng Việt tạo gắn kết.",
      firstImpressionStrategy: "Màu chủ đạo mạnh + chữ lớn rõ.",
      hypotheses: ["Đây là dữ liệu mock, không phải phân tích thị trường."],
      evidenceFromFounderKnowledge: knowledge,
    },
    concepts,
    critique: concepts.map((c, i) => ({
      conceptIndex: i,
      weaknesses: c.risks,
      similarityToReferences: "Không đánh giá được (mock).",
      improvement: "Tăng độ độc đáo của chủ thể chính.",
    })),
    recommendation: { conceptIndex: 0, reason: "Mock: chọn ý tưởng có ấn tượng đầu tiên mạnh nhất." },
  };
}

export function mockBrief(ctx: ContextPayload, concept: ConceptAi): BriefOutput {
  const n = ctx.project.artworkCount;
  return {
    designStory: concept.designStory,
    targetCustomer: concept.targetCustomer,
    commercialObjective: ctx.project.commercialObjectives ?? "Mục tiêu thương mại chưa được nhập (mock).",
    colorPalette: concept.colorPalette,
    composition: {
      layout: concept.layoutDescription,
      focalPoint: concept.mainSubject,
      negativeSpace: "Giữ khoảng trống quanh chữ và quanh chữ HOMIES.",
      safeMarginCm: 2,
    },
    mainSubject: concept.mainSubject,
    supportingElements: concept.supportingElements,
    typography: { style: concept.typographyDirection, placement: "Theo bố cục ý tưởng", hierarchy: "Chữ chính lớn nhất, HOMIES nhỏ nhất" },
    brandSignature: { placement: "Góc dưới bên phải", sizeNote: "Chữ HOMIES nhỏ, khoảng 2–3% chiều rộng" },
    negativeRequirements: ["Không mockup", "Không watermark", "Không thêm logo hoặc slogan", "Không thêm chữ ngoài chữ yêu cầu và HOMIES"],
    founderRulesApplied: ctx.rules.slice(0, 3).map((r) => r.ruleCode),
    referenceIds: concept.relevantReferenceIds,
    qualityChecklist: ["Chữ đúng từng dấu", "HOMIES nhỏ ở góc dưới phải", `Tỉ lệ ${ctx.project.aspectRatio}`, "Artwork phẳng, không mockup"],
    collectionIdentity:
      n > 1
        ? {
            sharedVisualLanguage: concept.visualDirection,
            sharedPalette: concept.colorPalette.map((c) => c.hex).join(", "),
            characterConsistency: "Cùng một nhân vật/biểu tượng, đổi tư thế theo từng thảm.",
            typographyConsistency: concept.typographyDirection,
            decorativeConsistency: "Cùng bộ họa tiết phụ.",
          }
        : null,
    artworks: Array.from({ length: n }, (_, i) => ({
      position: i + 1,
      title: `Artwork ${i + 1}`,
      layout: concept.layoutDescription,
      uniqueMessage: `Thông điệp riêng cho “${ctx.project.exactTexts[i]}”`,
      individualVariation: n > 1 ? `Biến thể ${i + 1} của bộ sưu tập` : "Không áp dụng",
      keyElements: [concept.mainSubject],
    })),
  };
}

export function mockRuleProposals(evaluations: EvaluationForRules[]): RuleProposalsOutput {
  return {
    rules: evaluations
      .filter((e) => e.comment && e.positiveSignals.length > 0)
      .slice(0, 3)
      .map((e) => ({
        title: `Đề xuất từ ${e.code ?? e.referenceTitle}: ${e.positiveSignals[0]}`,
        description: `Ưu tiên “${e.positiveSignals[0]}” cho dòng ${e.productLineCode}.`,
        productLineCodes: [e.productLineCode as "SEASONAL"],
        sourceEvaluationIds: [e.id],
        supportingComments: [e.comment!],
        confidence: "HIGH" as const,
        uncertainty: "Mock: chỉ dựa trên một đánh giá.",
        reasoning: "Mock: tín hiệu tích cực được nhà sáng lập nêu rõ.",
      })),
  };
}
