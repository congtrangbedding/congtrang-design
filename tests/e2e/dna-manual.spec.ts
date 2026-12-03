import { expect, test } from "@playwright/test";
import sharp from "sharp";

/** Commercial photograph-like reference (not flat artwork): red round rug on an interior background with a banner. */
async function christmasPhoto(): Promise<Buffer> {
  const bg = { r: 214, g: 205, b: 190 };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
    <rect width="1200" height="900" fill="rgb(${bg.r},${bg.g},${bg.b})"/>
    <rect y="0" width="1200" height="110" fill="#e8462c"/>
    <circle cx="600" cy="520" r="330" fill="#b3121b"/>
    <circle cx="600" cy="520" r="250" fill="#0f5132" opacity="0.35"/>
    <text x="600" y="540" font-size="64" text-anchor="middle" fill="#fff4d6">Merry Christmas</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}

/** JSON as ChatGPT returns it: wrapped in a Markdown fence, with a custom tag outside the vocabulary. */
function chatGptJson(): string {
  const dna = {
    suggestedTitle: "Thảm tròn Giáng Sinh kẻ tartan đỏ",
    detectedText: "Merry Christmas",
    primaryProductLine: "SEASONAL",
    alternativeProductLines: ["GIFT"],
    classificationReason: "Hoạ tiết và chữ Giáng Sinh, dùng theo mùa lễ cuối năm.",
    classificationUncertainty: "LOW",
    primaryStyle: "tartan cổ điển",
    secondaryStyles: ["ấm cúng"],
    suggestedCollection: null,
    mainSubject: "Thảm tròn màu đỏ hoạ tiết kẻ tartan",
    characterType: null,
    characterEmotion: null,
    supportingElements: ["Chữ Merry Christmas"],
    decorativeElements: ["kẻ tartan", "chữ nghệ thuật"],
    composition: { type: "Thảm tròn chính giữa", focalPoint: "Chữ Merry Christmas", visualHierarchy: "Thảm → chữ → nền nội thất", negativeSpace: "Nền nội thất quanh thảm" },
    color: { harmony: "Đỏ – xanh lá truyền thống", contrast: "Cao", dominantColorNames: ["đỏ", "xanh lá", "kem"] },
    artisticTechniques: ["ảnh chụp sản phẩm thật"],
    emotionalDirection: "Ấm cúng, lễ hội",
    culturalCharacteristics: ["Giáng Sinh phương Tây"],
    observations: [
      { observation: "Thảm tròn đỏ kẻ tartan đặt trên sàn", location: "giữa ảnh" },
      { observation: "Băng rôn Cong Trang Bedding x Shopee Mall", location: "mép trên" },
    ],
    typography: { language: "Tiếng Anh", vietnameseDiacritics: "ABSENT", arrangement: "Một dòng giữa thảm", style: "Chữ viết tay", readability: "HIGH", textColor: "kem", brandText: "", brandPlacement: "", unexpectedWatermarks: ["Cong Trang Bedding x Shopee Mall"], confidence: "HIGH" },
    suggestedTags: ["Giáng Sinh", "thảm tròn", "kẻ tartan", "màu sắc nổi bật"],
    visualStrengths: ["Màu đỏ nổi bật"],
    visualWeaknesses: ["Là ảnh chụp sản phẩm, không phải artwork phẳng"],
    commercial: { firstImpression: "Ấm áp", thumbnailAttractiveness: "Tốt", emotionalAppeal: "Lễ hội", colorAttractiveness: "Cao", vietnameseMarketRelevance: "Phù hợp mùa Noel", messageReadability: "Rõ", perceivedDifferentiation: "Trung bình", potentialCustomerFit: "Gia đình trẻ", seasonalRelevance: "Cao vào tháng 12" },
    commercialHypotheses: ["Có thể hấp dẫn khách mua quà cuối năm (giả thuyết)"],
    suggestedNotes: "Ảnh chụp sản phẩm thương mại; băng rôn sàn TMĐT là nền quảng cáo, không thuộc thiết kế thảm.",
    uncertainFields: [],
    limitations: ["Ảnh chụp thực tế, màu có thể lệch do ánh sáng"],
  };
  return "```json\n" + JSON.stringify(dna, null, 2) + "\n```";
}

test("DNA manual import keeps the form, fills empty fields, and the saved reference keeps the confirmed DNA", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: "noel-tartan.jpg", mimeType: "image/jpeg", buffer: await christmasPhoto() });
  await page.getByLabel("Phân loại").selectOption("POSITIVE_REFERENCE");
  await page.getByLabel("Ghi chú").fill("Ghi chú của tôi, không được ghi đè");
  await page.getByTestId("analysis-mode-DEEP").click();
  await page.getByTestId("dna-provider").selectOption("MANUAL");
  await page.getByTestId("dna-export-prompt").click();
  await expect(page.getByTestId("dna-prompt")).toContainText("JSON");

  // Invalid first: nothing is cleared, the exact field path is shown.
  await page.getByTestId("dna-import-json").fill('{"suggestedTitle": 5}');
  await page.getByPlaceholder("Nguồn (VD: ChatGPT)").fill("ChatGPT");
  await page.getByPlaceholder("Model (nếu biết)").fill("gpt-6.2-sol");
  await page.getByTestId("dna-attest").check();
  await page.getByTestId("dna-import").click();
  await expect(page.getByTestId("dna-controls")).toContainText("suggestedTitle");
  await expect(page.getByTestId("dna-import-json")).toHaveValue('{"suggestedTitle": 5}');
  await expect(page.getByPlaceholder("Nguồn (VD: ChatGPT)")).toHaveValue("ChatGPT");
  await expect(page.getByTestId("dna-attest")).toBeChecked();
  expect(await page.getByLabel("Ảnh gốc").evaluate((el: HTMLInputElement) => el.files?.[0]?.name)).toBe("noel-tartan.jpg");
  await expect(page).toHaveURL(/\/bo-nho\/moi$/);

  // Valid JSON wrapped in a Markdown fence.
  await page.getByTestId("dna-import-json").fill(chatGptJson());
  await page.getByTestId("dna-import").click();
  await expect(page.getByText("Đã nhập kết quả phân tích DNA thành công. Vui lòng kiểm tra thông tin trước khi lưu.")).toBeVisible();
  await expect(page).toHaveURL(/\/bo-nho\/moi$/);
  expect(await page.getByLabel("Ảnh gốc").evaluate((el: HTMLInputElement) => el.files?.[0]?.name)).toBe("noel-tartan.jpg");
  await expect(page.getByLabel("Tên tham chiếu")).toHaveValue("Thảm tròn Giáng Sinh kẻ tartan đỏ");
  await expect(page.getByLabel("Dòng sản phẩm")).toHaveValue("SEASONAL");
  await expect(page.getByLabel("Phong cách chính")).toHaveValue("tartan cổ điển");
  await expect(page.getByLabel("Phân loại")).toHaveValue("POSITIVE_REFERENCE");
  await expect(page.getByLabel("Ghi chú")).toHaveValue("Ghi chú của tôi, không được ghi đè");
  await expect(page.getByTestId("tag-picker")).toContainText("màu sắc nổi bật");
  await expect(page.getByTestId("tag-picker")).toContainText("giáng sinh");
  await expect(page.getByTestId("dna-details")).toContainText("Băng rôn Cong Trang Bedding x Shopee Mall");

  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  await page.getByTestId("new-reference-card").click();
  await expect(page).toHaveURL(/\/bo-nho\/[a-z0-9-]+$/);
  await expect(page.getByTestId("reference-title")).toHaveText("Thảm tròn Giáng Sinh kẻ tartan đỏ");
  await expect(page.getByText("Thảm tròn màu đỏ hoạ tiết kẻ tartan").first()).toBeVisible();
  await expect(page.getByTestId("reference-palette")).toBeVisible();
  await page.getByTestId("tab-dna").click();
  await expect(page.getByTestId("dna-history")).toContainText("MANUAL");
  await expect(page.getByTestId("dna-history")).toContainText("đã xác nhận 1 lần");
  expect(errors.filter((e) => /hydrat|nest|<form>/i.test(e))).toEqual([]);
});
