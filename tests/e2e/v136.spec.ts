import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import { rawQuery } from "../helpers/supabase-test";

config({ path: ".env.supabase-local", override: true, quiet: true });

/** Phase 05.3 Final Lean UX — Unified Creative Mode. No AI request anywhere in this file (verified on AiUsageLog). */
const usage = async () => Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "AiUsageLog"`))[0]!.n);

test("one interface: no mode buttons / quick start; creative elements default to AUTO, collapsed; style always visible with 4–6 cards", async ({ page }) => {
  await page.goto("/y-tuong/moi");
  for (const id of ["brief-mode-GUIDED", "brief-mode-AI_AUTO", "brief-mode-MANUAL", "quick-start"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByText("AI đề xuất toàn bộ yêu cầu")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chọn nhanh" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nhập thủ công" })).toHaveCount(0);

  const smart = page.getByTestId("smart-creative");
  await expect(smart).toContainText("Sáng tạo thông minh");
  await expect(smart).toContainText("Chỉ lựa chọn những yếu tố bạn muốn kiểm soát. AI sẽ đề xuất các yếu tố còn lại.");
  await expect(page.getByTestId("all-ai")).toHaveText(/AI đề xuất tất cả/);

  await page.getByTestId("line-SEASONAL").click();
  await page.getByTestId("theme-giang-sinh").click();
  for (const c of ["customers", "palette", "characters"]) {
    await expect(page.getByTestId(`cat-${c}`)).not.toHaveAttribute("open", "");
    await expect(page.getByTestId(`cat-${c}-status`)).toHaveText("AI đề xuất");
  }
  // Style: always visible (not collapsible), 4–6 cards, primary / secondary kept.
  await expect(page.getByTestId("brief-style")).toBeVisible();
  const cards = page.getByTestId("style-card");
  const n = await cards.count();
  expect(n).toBeGreaterThanOrEqual(4);
  expect(n).toBeLessThanOrEqual(6);
  await expect(page.getByTestId("style-mode")).toHaveText("AI đề xuất");
  // Every card shows a confirmed reference image, or says honestly that none exists yet (never an invented image).
  for (const card of await cards.all()) expect((await card.getByTestId("style-ref-image").count()) + (await card.getByTestId("style-no-image").count())).toBe(1);
  await expect(page.getByTestId("brief-summary-list")).toContainText("Để AI đề xuất");
});

test("'AI đề xuất tất cả': unlocked fields → AUTO and collapse; locked choice, confirmed text and specifications kept; no request", async ({ page }) => {
  const before = await usage();
  await page.goto("/y-tuong/moi");
  await page.getByTestId("line-SEASONAL").click();
  await page.getByTestId("theme-giang-sinh").click();

  // Customers: open, choose, lock.
  await page.getByTestId("cat-customers").locator("summary").click();
  await page.getByTestId("customers-chip").first().click();
  await expect(page.getByTestId("cat-customers-status")).toHaveText("Bạn chọn");
  await page.getByTestId("lock-customers").check();
  // Palette: open and choose (not locked).
  await page.getByTestId("cat-palette").locator("summary").click();
  await page.getByTestId("palette-cards").locator("button").first().click();
  await expect(page.getByTestId("cat-palette-status")).toHaveText("Bạn chọn");
  // Style chosen (primary) but not locked.
  await page.getByTestId("style-card").first().getByRole("button", { name: "Chọn làm chính" }).click();
  await expect(page.getByTestId("style-mode")).toHaveText("Bạn chọn");
  // Confirmed text + specifications.
  await page.getByTestId("text-0").fill("Merry Christmas");
  await page.getByTestId("product-type").selectOption("COMBO_2");
  const summaryBefore = await page.getByTestId("brief-summary-list").innerText();
  const spec = summaryBefore.split("Quy cách")[1];

  const posts: string[] = [];
  page.on("request", (r) => r.method() === "POST" && posts.push(r.url()));
  await page.getByTestId("all-ai").click();
  expect(posts).toEqual([]); // no API / server action when pressing the button

  await expect(page.getByTestId("cat-customers-status")).toHaveText("Bạn chọn"); // locked: kept
  await expect(page.getByTestId("cat-customers")).toHaveAttribute("open", "");
  await expect(page.getByTestId("cat-palette-status")).toHaveText("AI đề xuất"); // unlocked: AUTO + collapsed
  await expect(page.getByTestId("cat-palette")).not.toHaveAttribute("open", "");
  await expect(page.getByTestId("style-mode")).toHaveText("AI đề xuất");
  await expect(page.getByTestId("text-0")).toHaveValue("Merry Christmas");
  await expect(page.getByTestId("text-ai-0")).not.toBeChecked();
  expect((await page.getByTestId("brief-summary-list").innerText()).split("Quy cách")[1]).toBe(spec);

  // Save → step 2 (Auto Step); still no AI usage.
  await page.getByTestId("bar-reviewed").check();
  await page.getByTestId("brief-submit").click();
  await expect(page).toHaveURL(/\/y-tuong\/[0-9a-f-]+\?buoc=2/);
  expect(await usage()).toBe(before);
});

test("compatibility: the detailed manual form (business function) is still served at ?bieu-mau=thu-cong", async ({ page }) => {
  await page.goto("/y-tuong/moi?bieu-mau=thu-cong");
  await expect(page.getByLabel(/Nội dung chữ chính xác trên artwork/)).toBeVisible();
  await expect(page.getByTestId("smart-brief")).toHaveCount(0);
});
