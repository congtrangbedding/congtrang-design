import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

/** Unique product photo (floor + banner + rug). MOCK provider only: no paid AI anywhere in these tests. */
async function photo(seed: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#8C6E50"/>
    <rect width="1200" height="120" fill="#FF6A00"/><rect x="200" y="250" width="800" height="560" fill="#1F5FA8"/>
    <text x="40" y="80" font-size="48" fill="#fff">LEAN ${seed}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

const status = (page: Page, step: string) => page.getByTestId(`stepper-${step}`);

test("V1.1 reference workflow: LEAN (MOCK) → Smart Score → auto advance with pauses → save → library highlight, score filters", async ({ page }) => {
  await page.goto("/bo-nho/moi");
  await expect(status(page, "image")).toHaveAttribute("data-status", "PENDING");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: "lean-1.jpg", mimeType: "image/jpeg", buffer: await photo(1101) });
  await expect(status(page, "image")).toHaveAttribute("data-status", "SUCCESS");

  // Step 2 pauses: the user decides whether a product region is needed.
  await expect(status(page, "normalize")).toHaveAttribute("aria-current", "step");
  await expect(status(page, "normalize")).toHaveAttribute("data-status", "NEEDS_CONFIRMATION");
  await page.getByTestId("norm-flat").click();
  await expect(status(page, "mode")).toHaveAttribute("aria-current", "step");

  // LEAN is the default; the estimate shows mode, provider, request count and remaining budget before execution.
  await expect(page.getByTestId("analysis-mode-LEAN")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("dna-provider").selectOption("MOCK");
  await expect(page.getByTestId("dna-estimate")).toContainText("Chế độ: LEAN");
  await expect(page.getByTestId("dna-estimate")).toContainText("Số yêu cầu AI: 1");
  await expect(page.getByTestId("budget-remaining")).toContainText("Ngân sách tháng còn lại");
  // Free MOCK: no cost confirmation needed → the stepper reaches step 5, which is NOT executed automatically.
  await expect(status(page, "analysis")).toHaveAttribute("aria-current", "step");
  await expect(page.getByTestId("smart-score")).toHaveCount(0);

  await page.getByTestId("dna-run").click();
  await expect(page.getByTestId("smart-total")).toHaveText("82/100");
  await expect(page.getByTestId("smart-rank")).toHaveText("Hạng B");
  await expect(page.getByTestId("smart-criteria").locator("li")).toHaveCount(4);
  await expect(page.getByTestId("commercial-status")).toContainText("chưa xác minh");
  await expect(page.getByTestId("processing-status")).toContainText("Tính Smart Score");
  await expect(page.getByTestId("processing-status").locator('[data-state="DONE"]')).toHaveCount(7);
  // Validated → step 6, which waits for the user's review and save.
  await expect(status(page, "save")).toHaveAttribute("aria-current", "step");
  await expect(status(page, "save")).toHaveAttribute("data-status", "NEEDS_CONFIRMATION");
  await expect(page.getByLabel("Tên tham chiếu")).toHaveValue("MOCK — tên gợi ý thử nghiệm");

  // Going back keeps the result and does not re-run anything.
  await status(page, "image").click();
  await expect(status(page, "image")).toHaveAttribute("aria-current", "step");
  await expect(page.getByTestId("smart-total")).toHaveText("82/100");
  // Changing the configuration marks the result stale (kept, refresh needs a new confirmation).
  await page.getByTestId("analysis-mode-DEEP").click();
  await expect(page.getByTestId("analysis-stale")).toBeVisible();
  await expect(status(page, "analysis")).toHaveAttribute("data-status", "STALE");
  await page.getByTestId("analysis-mode-LEAN").click();
  await expect(page.getByTestId("analysis-stale")).toHaveCount(0);

  await page.getByLabel("Tên tham chiếu").fill("Thảm LEAN E2E");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  await expect(page.getByTestId("saved-notice")).toBeVisible();
  const card = page.getByTestId("new-reference-card");
  await expect(card).toContainText("Thảm LEAN E2E");
  await expect(card).toContainText("82/100");
  await expect(card).toContainText("Hạng B");
  await expect(card).toContainText("Thương mại: chưa xác minh");

  await page.goto("/bo-nho?diem=b");
  await expect(page.getByTestId("reference-grid")).toContainText("Thảm LEAN E2E");
  await page.goto("/bo-nho?diem=s");
  await expect(page.getByText("Thảm LEAN E2E")).toHaveCount(0);
  await page.goto("/bo-nho?diem=chua");
  await expect(page.getByText("Thảm LEAN E2E")).toHaveCount(0);
  await page.goto("/bo-nho?sap=diem");
  await expect(page.getByTestId("card-score").first()).toContainText("/100");

  // The saved reference keeps the LEAN analysis in its immutable history; nothing was re-run.
  await page.getByText("Thảm LEAN E2E").first().click();
  await page.getByTestId("tab-dna").click();
  await expect(page.getByTestId("dna-history").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("dna-history")).toContainText("82/100 · hạng B");
});

test("V1.1 product region during creation: LEAN analyses the confirmed region, saving creates the normalized reference", async ({ page }) => {
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: "lean-2.jpg", mimeType: "image/jpeg", buffer: await photo(1102) });
  await page.getByTestId("norm-region").click();
  await page.getByTestId("shape-RECTANGLE").click();
  await page.getByTestId("advanced").locator("summary").click();
  await page.getByTestId("method-RECT_CROP").check();
  await page.getByTestId("region-confirm").check();
  await page.getByTestId("region-use-local").click();
  await expect(status(page, "normalize")).toHaveAttribute("data-status", "SUCCESS");
  await page.getByTestId("dna-provider").selectOption("MOCK");
  await page.getByTestId("dna-run").click();
  await expect(page.getByTestId("lean-details")).toContainText("vùng sản phẩm đã xác nhận");
  await page.getByLabel("Tên tham chiếu").fill("Thảm vùng sản phẩm E2E");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  const card = page.getByTestId("new-reference-card");
  await expect(card.getByTestId("card-normalized")).toBeVisible();
  await card.click();
  await expect(page.getByTestId("image-views")).toBeVisible();
  await page.getByTestId("tab-lich-su").click();
  await expect(page.getByTestId("normalization-history")).toContainText("Đang hiển thị");
});

test("V1.1 auto advance OFF: steps do not move by themselves; save opens the detail page", async ({ page }) => {
  await page.goto("/bo-nho/moi");
  await page.getByTestId("auto-advance-toggle").uncheck();
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: "lean-3.jpg", mimeType: "image/jpeg", buffer: await photo(1103) });
  await expect(status(page, "image")).toHaveAttribute("data-status", "SUCCESS");
  await expect(status(page, "image")).toHaveAttribute("aria-current", "step");
  await page.getByLabel("Tên tham chiếu").fill("Không tự chuyển E2E");
  await page.getByLabel("Dòng sản phẩm").selectOption("GIFT");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\/[a-z0-9-]+$/);
  await expect(page.getByTestId("reference-title")).toHaveText("Không tự chuyển E2E");
  // Restore the default for the following tests (browser-local preference).
  await page.evaluate(() => window.localStorage.removeItem("homies.autoAdvance"));
});

test("V1.1 batch LEAN analysis: progress reflects actual item counts; nothing saved automatically", async ({ page }) => {
  await page.goto("/bo-nho/phan-tich-dna");
  const batch = page.getByTestId("dna-batch");
  await batch.getByLabel("Chọn Thảm LEAN E2E").check();
  await batch.getByLabel("Chọn Không tự chuyển E2E").check();
  await expect(page.getByTestId("batch-mode")).toHaveValue("LEAN");
  await batch.getByRole("button", { name: "Ước tính tổng chi phí" }).click();
  await expect(page.getByTestId("dna-batch-estimate")).toContainText("MOCK");
  await page.getByTestId("dna-batch-run").click();
  await expect(page.getByTestId("batch-remaining")).toHaveText("Còn lại: 0", { timeout: 30_000 });
  await expect(page.getByTestId("batch-completed")).toHaveText("Hoàn tất: 2");
  await expect(page.getByTestId("batch-failed")).toHaveText("Lỗi: 0");
  await expect(batch).toContainText("dùng lại kết quả cũ"); // Thảm LEAN E2E was already analysed with the same configuration
  await expect(batch).toContainText("82/100 · B");
});

test("V1.1 loading: route progress never stays (navigation, filters, back / forward); image error fallback; reduced motion", async ({ page }) => {
  await page.goto("/bo-nho");
  await page.getByRole("link", { name: "Kho Artwork" }).click();
  await expect(page).toHaveURL(/\/kho/);
  await expect(page.getByTestId("route-progress")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/bo-nho$/);
  await expect(page.getByTestId("route-progress")).toHaveCount(0, { timeout: 10_000 });
  await page.goForward();
  await expect(page).toHaveURL(/\/kho/);
  await expect(page.getByTestId("route-progress")).toHaveCount(0, { timeout: 10_000 });

  await page.goto("/bo-nho");
  await page.getByLabel("Smart Score").selectOption("chua");
  await page.getByRole("button", { name: "Lọc" }).click();
  await expect(page).toHaveURL(/diem=chua/);
  await expect(page.getByTestId("result-count")).toBeVisible();
  await expect(page.getByTestId("route-progress")).toHaveCount(0, { timeout: 10_000 });

  // A failing private image shows an explicit fallback, not a broken image.
  await page.route("**/storage/v1/object/sign/homies-previews/**", (r) => r.abort());
  await page.goto("/bo-nho");
  await expect(page.getByTestId("image-fallback").first()).toBeVisible();
  await page.unroute("**/storage/v1/object/sign/homies-previews/**");

  const animation = () =>
    page.evaluate(() => {
      const d = document.createElement("div");
      d.className = "homies-progress-bar";
      document.body.append(d);
      const v = getComputedStyle(d).animationName;
      d.remove();
      return v;
    });
  expect(await animation()).toBe("homies-progress");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await animation()).toBe("none");
});

test("V1.1 settings: LEAN default, cross-check off, workflow preferences inside Cài đặt (no new menu)", async ({ page }) => {
  await page.goto("/cai-dat");
  await expect(page.getByTestId("setting-analysis-mode")).toHaveValue("LEAN");
  await expect(page.getByTestId("dna-settings")).toContainText("Kiểm tra chéo: TẮT mặc định");
  await expect(page.getByTestId("workflow-settings-form")).toContainText("luôn bật");
  await expect(page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link")).toHaveCount(7); // Phase 06: "Smart Template" approved as the 7th item
});
