import { expect, test } from "@playwright/test";

/** Phase 05.2 refinement: contextual options, per-field AI control, language defaults, sticky action bar. No AI call. */
test("V1.2.1 theme switch updates options and default language; confirmed text is kept; characters can be off", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await page.goto("/y-tuong/moi");
  await page.getByTestId("line-SEASONAL").click();
  await page.getByTestId("theme-giang-sinh").click();
  for (const c of ["customers", "palette", "characters"]) await page.getByTestId(`cat-${c}`).locator("summary").click();
  await expect(page.getByTestId("customers")).toContainText("Người yêu thích Giáng sinh");
  await expect(page.getByTestId("customers")).not.toContainText("Khách trang trí Tết");
  await expect(page.getByTestId("customers")).toContainText("Nhóm gia đình");
  await expect(page.getByTestId("text-lang-0")).toHaveValue("EN");
  await expect(page.getByTestId("motifs")).toContainText("Quả châu");

  await page.getByTestId("theme-tet-viet-nam").click();
  await expect(page.getByTestId("customers")).toContainText("Khách trang trí Tết");
  await expect(page.getByTestId("text-lang-0")).toHaveValue("VI");
  await expect(page.getByTestId("characters")).toContainText("Linh vật thần tài");
  await expect(page.getByTestId("motifs")).toContainText("Bánh chưng");

  // A confirmed text is never overwritten by a later theme change.
  await page.getByTestId("text-0").fill("An khang thịnh vượng");
  await page.getByTestId("theme-giang-sinh").click();
  await expect(page.getByTestId("text-0")).toHaveValue("An khang thịnh vượng");
  await expect(page.getByTestId("text-lang-0")).toHaveValue("VI");

  // Characters: explicit "do not use".
  await page.getByTestId("characters-none").check();
  await expect(page.getByTestId("characters-mode")).toHaveText("Không sử dụng");
  await expect(page.getByTestId("brief-summary-list")).toContainText("Không sử dụng nhân vật");

  // Selecting a customer switches the field to USER_SELECTED; a custom value → CUSTOM.
  await page.getByTestId("customers-chip").filter({ hasText: "Gia đình trẻ" }).click();
  await expect(page.getByTestId("customers-mode")).toHaveText("Bạn chọn");
  await page.getByTestId("customers-custom").fill("Khách tặng quà Noel cho đồng nghiệp");
  await page.getByTestId("customers-custom").press("Enter");
  await expect(page.getByTestId("customers-mode")).toHaveText("Giá trị riêng");

  // Primary + secondary style (6 cards first; the rest under "Xem thêm").
  await expect(page.getByTestId("style-card")).toHaveCount(6);
  await page.getByTestId("styles-more").click();
  await page.getByTestId("style-primary-christmas-tartan").click();
  await page.getByTestId("style-secondary-winter-wonderland").click();
  await expect(page.getByTestId("brief-summary-list")).toContainText("Christmas Tartan, Winter Wonderland");
  await expect(page.getByTestId("palette-style-christmas-tartan")).toBeVisible();
});

test("V1.2.1 'Để AI đề xuất tất cả' + sticky action bar: suggested name, status, save → step 2 (no AI call while choosing)", async ({ page }) => {
  await page.goto("/y-tuong/moi");
  const bar = page.getByTestId("sticky-bar");
  await expect(bar).toBeVisible();
  await expect(page.getByTestId("bar-valid")).toContainText("Thiếu");
  await page.getByTestId("line-KIDS").click();
  await page.getByTestId("theme-khung-long-nho").click();
  await expect(page.getByTestId("project-name")).toHaveValue("Khủng long nhỏ — Trẻ em");
  await page.getByTestId("all-ai").click();
  for (const f of ["customers", "characters", "motifs", "objectives"]) await expect(page.getByTestId(`${f}-mode`)).toHaveText("AI đề xuất");
  await expect(page.getByTestId("style-mode")).toHaveText("AI đề xuất");
  await expect(page.getByTestId("text-ai-0")).toBeChecked();
  await expect(page.getByTestId("brief-summary-list")).toContainText("Để AI đề xuất");
  await expect(page.getByTestId("bar-count")).toHaveText("1 artwork");
  await expect(page.getByTestId("bar-valid")).toHaveText("Hợp lệ");
  // The bar never hides the last section.
  await page.getByTestId("brief-confirm").scrollIntoViewIfNeeded();
  const sec = (await page.getByTestId("brief-confirm").boundingBox())!;
  const barBox = (await bar.boundingBox())!;
  expect(sec.y + sec.height).toBeLessThanOrEqual(barBox.y + 1);
  await page.getByTestId("bar-reviewed").check();
  await page.getByTestId("brief-submit").click();
  await expect(page).toHaveURL(/\/y-tuong\/[0-9a-f-]+\?buoc=2/);
  await expect(page.getByTestId("project-title")).toHaveText("Khủng long nhỏ — Trẻ em");
});

test("V1.2.1 choosing a value on an AI-proposed field switches it back to the user's choice", async ({ page }) => {
  await page.goto("/y-tuong/moi");
  await page.getByTestId("line-SEASONAL").click();
  await page.getByTestId("theme-giang-sinh").click();
  await page.getByTestId("cat-characters").locator("summary").click();
  await page.getByTestId("motifs-ai").check();
  await expect(page.getByTestId("motifs-mode")).toHaveText("AI đề xuất");
  await page.getByTestId("motifs-chip").filter({ hasText: "Cây thông" }).click();
  await expect(page.getByTestId("motifs-mode")).toHaveText("Bạn chọn");
});
