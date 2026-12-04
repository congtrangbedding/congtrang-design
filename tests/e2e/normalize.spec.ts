import { expect, test } from "@playwright/test";
import sharp from "sharp";

/** Product photo: floor + banner + red round rug (no paid AI is used anywhere in this test). */
async function rugPhoto(seed: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#8C6E50"/>
    <rect width="1200" height="120" fill="#FF6A00"/><ellipse cx="600" cy="540" rx="400" ry="250" fill="#B3121B"/>
    <text x="40" y="80" font-size="48" fill="#fff">BANNER ${seed}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

async function createPhotoReference(page: import("@playwright/test").Page, title: string, seed: number) {
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: `rug-${seed}.jpg`, mimeType: "image/jpeg", buffer: await rugPhoto(seed) });
  await page.getByLabel("Tên tham chiếu").fill(title);
  await page.getByLabel("Dòng sản phẩm").selectOption("SEASONAL");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  await page.getByTestId("new-reference-card").click();
  await expect(page).toHaveURL(/\/bo-nho\/[a-z0-9-]+$/);
}

test("Phase 05.1: select a product region, preview in the browser, process, switch views, original preserved", async ({ page }) => {
  await createPhotoReference(page, "Thảm tròn chụp thực tế E2E", 501);
  await page.getByTestId("tab-chuan-hoa").click();
  const section = page.getByTestId("normalize-section");
  await expect(section).toBeVisible();
  // V2.0: the user confirms the product is ROUND (photographed at an angle) and chooses the affine approximation.
  await page.getByTestId("shape-ROUND").click();
  await page.getByTestId("round-mode-AFFINE").click();
  // Drag the axis handle a little (the region is the user's, AI is optional).
  const stage = (await page.getByTestId("region-stage").boundingBox())!;
  const ha = (await page.getByTestId("handle-e-a").boundingBox())!;
  await page.mouse.move(ha.x + ha.width / 2, ha.y + ha.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * (995 / 1200), stage.y + stage.height * (540 / 900), { steps: 5 });
  await page.mouse.up();

  // Live preview (real pixels, no button) and QC: an affine approximation without inner evidence needs acceptance.
  await expect(page.getByTestId("region-preview-image")).toBeVisible();
  await expect(page.getByTestId("qc-status")).toHaveAttribute("data-status", "INSUFFICIENT_EVIDENCE");
  await expect(page.getByTestId("region-process")).toBeDisabled();
  await page.getByTestId("region-confirm").check();
  await page.getByTestId("region-process").click();
  await expect(page.getByText("Đã lưu artwork chuẩn hóa xấp xỉ (bạn đã chấp nhận giới hạn). Ảnh gốc được giữ nguyên.")).toBeAttached();
  // Auto advance: a saved normalization moves to the DNA tab (nothing is run there).
  await expect(page.getByTestId("panel-dna")).toBeVisible();
  await expect(page).toHaveURL(/tab=dna/);

  await page.getByTestId("tab-tong-quan").click();
  await expect(page.getByTestId("image-views")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("normalized-image")).toBeVisible();
  await page.getByTestId("view-COMPARE").click();
  await expect(page.getByText("Ảnh gốc (giữ nguyên)")).toBeVisible();
  await page.getByTestId("tab-lich-su").click();
  await expect(page.getByTestId("normalization-history")).toContainText("Đang hiển thị");
  await expect(page.getByTestId("normalization-history")).toContainText("Tách thảm tròn / oval (ellipse xoay)");
  await expect(page.getByTestId("normalization-history")).toContainText("ROUND_AFFINE_APPROXIMATION");

  await page.goto("/bo-nho");
  await expect(page.getByTestId("card-normalized").first()).toBeVisible();
});

test("Phase 05.1: save a region only, then process it from the batch page", async ({ page }) => {
  await createPhotoReference(page, "Thảm xử lý hàng loạt E2E", 502);
  await page.getByTestId("tab-chuan-hoa").click();
  await page.getByTestId("shape-RECTANGLE").click();
  await page.getByTestId("advanced").locator("summary").click();
  await page.getByTestId("method-RECT_CROP").check();
  await page.getByTestId("region-confirm").check();
  await page.getByTestId("region-save-only").click();
  await expect(page.getByText("Đã lưu vùng chọn (chưa xử lý).")).toBeVisible();
  await page.goto("/bo-nho/phan-tich-dna");
  const batch = page.getByTestId("normalize-batch");
  await expect(batch).toContainText("Thảm xử lý hàng loạt E2E");
  await page.getByTestId("normalize-batch-run").click();
  await expect(batch).toContainText("Xong", { timeout: 30_000 });
});
