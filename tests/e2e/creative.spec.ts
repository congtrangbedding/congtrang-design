import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const TEXTS = ["An khang thịnh vượng", "Vạn sự như ý", "Tấn tài tấn lộc"];

test("Creative Director: combo 3 project → context → mock concepts → brief → approval → prompts → export", async ({ page, request }) => {
  page.on("dialog", (d) => d.accept());

  // Step 1 — project
  await page.goto("/y-tuong");
  await page.getByRole("link", { name: "Dự án mới" }).click();
  await page.getByLabel("Tên dự án").fill("Combo Tết E2E");
  await page.getByLabel("Dòng sản phẩm").selectOption("SEASONAL");
  await page.getByLabel("Bộ sưu tập").fill("Tết Đinh Mùi 2027");
  await page.getByLabel("Chủ đề thiết kế").fill("Tết con dê mang lộc");
  await page.getByLabel("Loại sản phẩm").selectOption("COMBO_3");
  await page.getByLabel(/Chữ tiếng Việt chính xác/).fill(TEXTS.join("\n"));
  await expect(page.getByLabel("Rộng (cm)")).toHaveValue("60");
  await expect(page.getByLabel("Tỉ lệ")).toHaveValue("3:2");
  await page.getByRole("button", { name: "Tạo dự án" }).click();
  await expect(page).toHaveURL(/\/y-tuong\/[0-9a-f-]+\?buoc=2/);

  // Step 2 — knowledge preview: seasonal golden is suggested, missing image is flagged
  const ctx = page.getByTestId("context-form");
  await expect(ctx.getByText("Dê mang lộc về")).toBeVisible();
  await expect(ctx.getByText(/Ảnh gốc chưa có/)).toBeVisible();
  await expect(page.getByTestId("context-limitations")).toContainText("chưa được tải lên");
  await page.getByRole("button", { name: "Lưu ngữ cảnh đã chọn" }).click();
  await expect(page.getByText(/Đã lưu ngữ cảnh/)).toBeVisible();

  // Step 3 — mock concepts (clearly labelled)
  await page.getByRole("link", { name: /So sánh ý tưởng/ }).click();
  await page.getByRole("button", { name: "Tạo 3 ý tưởng" }).click();
  const cards = page.getByTestId("concept-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.first().getByText("Mock — không phải AI thật")).toBeVisible();
  for (const t of TEXTS) await expect(cards.first().getByText(t, { exact: true })).toBeVisible();
  await expect(cards.first()).toContainText("Ước tính ở mức ý tưởng");
  await cards.nth(1).getByLabel("Lý do chọn").fill("Tối giản, hợp không gian hiện đại");
  await cards.nth(1).getByRole("button", { name: "Chọn ý tưởng này" }).click();
  await expect(cards.nth(1).getByText("Đã chọn")).toBeVisible();

  // Step 4 — brief with 3 independent artwork plans, then approval
  await page.getByRole("link", { name: /Master Design Brief/ }).click();
  await page.getByRole("button", { name: "Tạo brief" }).click();
  await expect(page.getByTestId("brief-status")).toHaveText("Bản nháp — chờ duyệt");
  const plans = page.getByTestId("artwork-plans").locator("li");
  await expect(plans).toHaveCount(3);
  for (const [i, t] of TEXTS.entries()) await expect(plans.nth(i)).toContainText(`“${t}”`);
  await page.getByTestId("approve-brief").getByRole("button", { name: "Duyệt brief này" }).click();
  await expect(page.getByTestId("brief-status")).toHaveText("Đã duyệt");

  // Step 5 — prompts per artwork (4 targets each) + export
  await page.getByRole("link", { name: /Prompt tạo Artwork/ }).click();
  await page.getByRole("button", { name: "Tạo prompt cho từng artwork" }).click();
  const artworkCards = page.getByTestId("artwork-prompts");
  await expect(artworkCards).toHaveCount(3);
  await expect(artworkCards.first().getByRole("button", { name: "Sao chép" })).toHaveCount(4);
  await expect(artworkCards.first().locator("pre").first()).toContainText(`"${TEXTS[0]}"`);
  await expect(artworkCards.first().locator("pre").first()).toContainText('"HOMIES"');
  await expect(page.getByTestId("project-status")).toHaveText("Đã có prompt");

  const url = new URL(page.url());
  const exportRes = await request.get(`${url.pathname}/xuat?dinhdang=json`);
  expect(exportRes.status()).toBe(200);
  const json = await exportRes.json();
  expect(json.artworks).toHaveLength(3);
  expect(json.artworks.map((a: { exactText: string }) => a.exactText)).toEqual(TEXTS);
  expect(Object.keys(json.artworks[0].prompts).sort()).toEqual(["GEMINI_IMAGE", "MANUAL_CHATGPT", "MANUAL_GEMINI", "OPENAI_IMAGE"]);
});

test("settings show provider status without exposing keys; AI rule extraction creates PROPOSED rules", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await page.goto("/cai-dat");
  const status = page.getByTestId("provider-status");
  await expect(status).toContainText("Mock");
  await expect(status).toContainText(/OPENAI_API_KEY|Chưa nhập/);
  await expect(page.getByTestId("ai-usage")).toContainText("Thành công");

  await page.goto("/bo-nho/quy-tac/de-xuat");
  await page.getByRole("button", { name: "Đề xuất quy tắc" }).click();
  await expect(page.getByText(/trạng thái Đề xuất/)).toBeVisible();
  await page.goto("/bo-nho/quy-tac?trangthai=PROPOSED");
  await page.getByTestId("rule-list").locator("a").first().click();
  await expect(page.getByTestId("rule-proposal")).toContainText("Đề xuất bởi AI");
  await expect(page.getByTestId("rule-status")).toHaveText("Đề xuất");
  await page.getByRole("button", { name: "Phê duyệt quy tắc" }).click();
  await expect(page.getByTestId("rule-status")).toHaveText("Đã xác nhận");
});
