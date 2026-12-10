import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import sharp from "sharp";
import { rawQuery } from "../helpers/supabase-test";
import { syntheticMat } from "../helpers/synthetic-mat";

config({ path: ".env.supabase-local", override: true, quiet: true });

/**
 * V1.4 PT-01.2 — Smart Auto Fit (LOCAL stack, synthetic images, no AI). A 3:2 artwork on a 1.609 template: simple
 * background → automatic background extension (accepted before storing); border frame → no automatic option (STRICT);
 * production step 01 shows the decision per template with no ratio / crop / mask choice.
 */
const art = (body: string) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1000"><rect width="1500" height="1000" fill="#F6EBD9"/>${body}<text x="750" y="520" text-anchor="middle" font-family="Arial" font-weight="700" font-size="120" fill="#B3121F">LỘC ĐẾN NHÀ</text></svg>`)).png().toBuffer();

test("Smart Auto Fit: extension proposed + accepted, frame blocked, production view without choices", async ({ page }) => {
  test.setTimeout(180_000);
  const usage = Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "AiUsageLog"`))[0]!.n);
  const { png } = await syntheticMat();
  await page.goto("/smart-template/chat-lieu/SILICON?tab=bo-anh");
  await page.getByTestId("pack-create-theme").selectOption("NEUTRAL");
  await page.getByTestId("pack-create-name").fill("Silicon Auto Fit (E2E)");
  await page.getByTestId("pack-create-submit").click();
  await page.waitForURL(/pack=/);
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await page.getByTestId("pack-files").setInputFiles({ name: "S06-autofit.png", mimeType: "image/png", buffer: png });
    await expect(page.getByTestId("pack-upload-save")).toHaveText(/Lưu 1 ảnh/, { timeout: 2_000 });
    await page.getByTestId("pack-upload-save").click({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await expect(page.getByTestId("pack-summary-images")).toHaveText("1/8", { timeout: 30_000 });

  await page.goto("/smart-template/master-template");
  await page.getByTestId("template-pack").filter({ hasText: "Silicon Auto Fit (E2E)" }).getByTestId("template-slot-F06").getByTestId("open-template-editor").click();
  await page.getByTestId("product-aspect").fill("1.609");
  await expect(page.getByTestId("ratio-check")).toBeVisible();
  await page.getByTestId("auto-detect-run").click();
  await expect(page.getByTestId("detect-status")).toHaveText("Đã nhận diện toàn bộ bề mặt", { timeout: 30_000 });
  await page.getByTestId("template-save").click();
  await expect(page.getByTestId("template-message")).toContainText("phiên bản 1", { timeout: 15_000 });

  // Simple background → EXTEND proposed automatically; preview without any manual choice.
  await page.getByTestId("artwork-file").setInputFiles({ name: "loc-den-nha-3x2.png", mimeType: "image/png", buffer: await art("") });
  await expect(page.getByTestId("auto-fit-decision")).toHaveText("Mở rộng nền — cần nghiệm thu", { timeout: 30_000 });
  await expect(page.getByTestId("auto-fit-summary")).toContainText("3.6% mỗi bên");
  await expect(page.getByTestId("fit-mode")).toHaveCount(0);
  await page.getByTestId("template-preview").click();
  await expect(page.getByTestId("template-message")).toContainText("mở rộng nền mép hai bên", { timeout: 30_000 });
  await expect(page.getByTestId("template-message")).toContainText("0 điểm ảnh ngoài vùng bị thay đổi");
  await expect(page.getByTestId("store-test-render")).toBeDisabled();
  await page.getByTestId("extend-accepted").check();
  await page.getByTestId("store-test-render").click();
  await expect(page.getByTestId("test-render-link")).toBeVisible({ timeout: 30_000 });

  // Border frame near the edges → no automatic option, STRICT blocks the preview until an admin chooses.
  await page.getByTestId("artwork-replace").click();
  await page.getByTestId("artwork-file").setInputFiles({ name: "khung.png", mimeType: "image/png", buffer: await art(`<rect x="30" y="30" width="1440" height="940" fill="none" stroke="#B3121F" stroke-width="16"/>`) });
  await expect(page.getByTestId("auto-fit-decision")).toHaveText("Không có phương án tự động", { timeout: 30_000 });
  await expect(page.getByTestId("auto-fit-reasons")).toContainText("khung / đường viền");
  await expect(page.getByTestId("strict-warning")).toBeVisible();
  await expect(page.getByTestId("template-preview")).toBeDisabled();
  await expect(page.getByTestId("fit-mode")).toBeVisible();

  // Production step 01: decision per saved template, no ratio / crop / mask control.
  await page.goto("/smart-template");
  await page.waitForLoadState("networkidle");
  const simple = await art("");
  const step1 = page.getByTestId("production-step-1");
  await expect(async () => {
    await step1.getByTestId("artwork-file").setInputFiles({ name: "loc-den-nha-3x2.png", mimeType: "image/png", buffer: simple });
    await expect(step1.getByTestId("artwork-preview")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const item = page.getByTestId("production-autofit-item").filter({ hasText: "Silicon Auto Fit (E2E)" });
  await expect(item).toContainText("Mở rộng nền", { timeout: 30_000 });
  await expect(page.getByTestId("production-autofit").locator("select, input")).toHaveCount(0);
  expect(Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "AiUsageLog"`))[0]!.n)).toBe(usage);
});
