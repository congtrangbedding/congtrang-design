import { expect, test } from "@playwright/test";
import sharp from "sharp";

/** Clearly identified synthetic fixtures (not production photographs). No paid AI anywhere. */
async function roundRugPhoto(seed: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#8C6E50"/>
    <rect width="1200" height="90" fill="#FF6A00"/><circle cx="600" cy="500" r="300" fill="#B3121B"/><circle cx="600" cy="500" r="150" fill="#0F5132"/>
    <text x="20" y="880" font-size="18" fill="#8D6F51">${seed}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

test("V1.2 Scenario D: “Giáng Sinh 2027” via Chọn nhanh + Bắt đầu nhanh, English text + no-text combo, per-artwork size → step 2 (no AI call)", async ({ page }) => {
  await page.goto("/y-tuong/moi");
  await expect(page.getByTestId("brief-mode-GUIDED")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("quick-start").locator("input").check();
  await page.getByTestId("line-SEASONAL").click();
  await page.getByTestId("theme-giang-sinh").click();
  await page.getByTestId("theme-year").fill("2027");
  // Related options load locally (customers, styles, palettes, characters, motifs, messages).
  await page.getByText("Tuỳ chỉnh phần AI sẽ đề xuất").click();
  await page.getByTestId("customers-more").click(); // 6–10 shown first, the rest under "Xem thêm"
  await expect(page.getByTestId("customers")).toContainText("Khách trang trí nhà theo mùa vụ");
  await expect(page.getByTestId("style-cards")).toContainText("Kawaii Christmas");
  await expect(page.getByTestId("palette-cards")).toContainText("Classic Christmas");
  await expect(page.getByTestId("characters")).toContainText("Ông già Noel");
  await expect(page.getByTestId("motifs")).toContainText("Kẹo gậy");
  await expect(page.getByTestId("customers-ai")).toBeChecked();
  // Optional choice: one style card + a custom motif.
  await page.getByTestId("style-primary-kawaii-christmas").click();
  await page.getByTestId("motifs-custom").fill("Ngôi sao vàng");
  await page.getByTestId("motifs-custom").press("Enter");
  await expect(page.getByTestId("motifs")).toContainText("Ngôi sao vàng");

  await page.getByTestId("product-type").selectOption("COMBO_2");
  await page.getByTestId("text-lang-0").selectOption("EN");
  await page.getByTestId("message-0").filter({ hasText: "Merry Christmas" }).click();
  await expect(page.getByTestId("text-0")).toHaveValue("Merry Christmas");
  await page.getByTestId("text-lang-1").selectOption("NO_TEXT");
  await page.getByTestId("size-1-tron-80-cm").click();

  // V1.2.1: the project name is suggested automatically (editable).
  await expect(page.getByTestId("project-name")).toHaveValue(/Giáng sinh 2027/);
  await page.getByTestId("project-name").fill("Giáng Sinh 2027");
  await expect(page.getByTestId("brief-summary-list")).toContainText("Không sử dụng chữ");
  await expect(page.getByTestId("brief-summary-list")).toContainText("#2 80×80 cm Tròn");
  await page.getByTestId("brief-reviewed").check();
  await page.getByTestId("brief-submit").click();
  await expect(page).toHaveURL(/\/y-tuong\/[0-9a-f-]+\?buoc=2/);
  await expect(page.getByTestId("project-title")).toHaveText("Giáng Sinh 2027");
});

test("V1.2 manual brief mode keeps the original form; catalog management lives in Bộ nhớ HOMIES (no new menu)", async ({ page }) => {
  await page.goto("/y-tuong/moi");
  await page.getByTestId("brief-mode-MANUAL").click();
  await expect(page.getByLabel(/Nội dung chữ chính xác trên artwork/)).toBeVisible();
  await page.goto("/bo-nho/danh-muc");
  await expect(page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link")).toHaveCount(6);
  await page.getByTestId("cat-CHARACTER").click();
  await page.getByLabel("Tên lựa chọn").fill("Cáo tuyết");
  await page.getByLabel("Dòng sản phẩm liên quan").fill("SEASONAL");
  await page.getByTestId("option-save").click();
  await expect(page.getByTestId("catalog-table")).toContainText("Cáo tuyết");
  await page.getByLabel("Tên lựa chọn").fill("cáo  TUYẾT");
  await page.getByTestId("option-save").click();
  await expect(page.getByText(/Đã có lựa chọn/)).toBeVisible();
});

test("V1.2 existing reference repair: free local detection → round product → ellipse, transparent, labels; original kept", async ({ page }) => {
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: "round-v12.jpg", mimeType: "image/jpeg", buffer: await roundRugPhoto(1201) });
  // Creation flow: local detection proposes a product photo with a round product; the user decides later.
  await expect(page.getByTestId("create-detection")).toContainText("Ảnh chụp thương mại");
  await expect(page.getByTestId("create-detection")).toContainText("Tròn");
  await page.getByTestId("norm-flat").click(); // keep the original for now (repair later)
  await page.getByLabel("Tên tham chiếu").fill("Merry Christmas — Caro đỏ (fixture)");
  await page.getByLabel("Dòng sản phẩm").selectOption("SEASONAL");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  await page.getByTestId("new-reference-card").click();

  await page.getByTestId("tab-chuan-hoa").click();
  // V2.0: local detection runs automatically after the image loads and is applied as a draft.
  await expect(page.getByTestId("auto-detection")).toContainText("Tròn");
  await expect(page.getByTestId("shape-ROUND")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("region-preview-image")).toBeVisible();
  await expect(page.getByTestId("qc-status")).toHaveAttribute("data-status", "PASS");
  await page.getByTestId("region-confirm").check();
  await page.getByTestId("region-process").click();
  await expect(page.getByTestId("panel-dna")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("tab-lich-su").click();
  await expect(page.getByTestId("normalization-history")).toContainText("Tách nền theo hình sản phẩm", { timeout: 15_000 });
  await expect(page.getByTestId("normalization-history")).toContainText("Hình dạng: Tròn");
  await page.getByTestId("tab-tong-quan").click();
  await page.getByTestId("view-ORIGINAL").click();

  await page.goto("/bo-nho");
  const card = page.getByRole("listitem").filter({ hasText: "Merry Christmas — Caro đỏ (fixture)" });
  await expect(card.getByTestId("card-labels")).toContainText("Đã chuẩn hóa");
  await page.getByTestId("toggle-original").click();
  await expect(page).toHaveURL(/xem=goc/);
});

test("V1.2 invalid geometry: a concave 4-corner selection cannot be confirmed", async ({ page }) => {
  await page.goto("/bo-nho");
  await page.getByText("Merry Christmas — Caro đỏ (fixture)").first().click();
  await page.getByTestId("tab-chuan-hoa").click();
  await page.getByTestId("shape-RECTANGLE").click();
  // The product ratio is never taken from the photo: it must be confirmed first.
  await expect(page.getByTestId("aspect-needed")).toBeVisible();
  await expect(page.getByTestId("region-confirm")).toBeDisabled();
  await page.getByTestId("aspect-3-2").click();
  await expect(page.getByTestId("aspect-chosen")).toContainText("1.50");
  await page.getByTestId("handle-c2").scrollIntoViewIfNeeded();
  const stage = (await page.getByTestId("region-stage").boundingBox())!;
  const h = (await page.getByTestId("handle-c2").boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.45, stage.y + stage.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("geometry-problem")).toBeVisible();
  await expect(page.getByTestId("region-confirm")).toBeDisabled();
  await page.getByTestId("region-undo").click();
  await expect(page.getByTestId("geometry-problem")).toHaveCount(0);
});
