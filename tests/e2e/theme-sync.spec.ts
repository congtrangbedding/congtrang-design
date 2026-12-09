import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import sharp from "sharp";
import { dnaFromPreset } from "../../src/modules/commercial/theme-dna";
import { rawQuery } from "../helpers/supabase-test";

config({ path: ".env.supabase-local", override: true, quiet: true });

/**
 * Phase 06 — ST-B Smart Theme Sync (LOCAL stack, test images only): project → step 03 → preset suggested from the
 * project theme → local colour measurement → Manual AI JSON (invalid rejected, valid loaded and edited) → confirm →
 * persisted after reload → concept drives the pack resolver → a draft pack used for preview only. No AI request.
 */
const count = async (sql: string) => Number((await rawQuery<{ n: string }>(sql))[0]!.n);
const lifestyle = () =>
  sharp({ create: { width: 600, height: 600, channels: 3, background: { r: 237, g: 230, b: 219 } } })
    .composite([{ input: { create: { width: 600, height: 150, channels: 3, background: { r: 74, g: 74, b: 72 } } }, top: 450, left: 0 }])
    .png()
    .toBuffer();

test("Theme Sync: preset → measured palette → Manual AI JSON → confirm → resolver concept → draft pack preview only", async ({ page }) => {
  test.setTimeout(180_000);
  const usage = await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`);

  // A Silicon "Japandi" draft pack (preview only) prepared through the material page.
  await page.goto("/smart-template/chat-lieu/SILICON?tab=bo-anh");
  await page.getByTestId("pack-create-theme").selectOption("CUSTOM");
  await page.getByTestId("pack-create-custom").fill("Japandi Premium");
  await page.getByTestId("pack-create-name").fill("Silicon Japandi (E2E)");
  await page.getByTestId("pack-create-submit").click();
  await expect(page.getByTestId("pack-workspace")).toBeVisible();

  // Project with theme "Trẻ em", Silicon, round.
  await page.goto("/smart-template");
  await page.getByLabel("Tên bộ sưu tập").fill("Japandi Silicon (E2E)");
  await page.getByTestId("project-save").click();
  await expect(page).toHaveURL(/\/smart-template\/du-an\//);
  await page.getByLabel("Chủ đề", { exact: true }).selectOption("Trẻ em");
  await page.getByTestId("material-SILICON").check();
  await page.locator("#productShape").selectOption("ROUND");
  await page.getByRole("button", { name: "Lưu thông tin" }).click();
  await expect(page.getByText("Đã lưu thông tin sản phẩm.")).toBeVisible();
  await page.getByTestId("upload-source-type").selectOption("LIFESTYLE_IMAGE");
  await page.getByTestId("source-files").setInputFiles({ name: "phong-khach.png", mimeType: "image/png", buffer: await lifestyle() });
  await expect(page.getByTestId("stat-images")).toHaveText("1", { timeout: 30_000 });
  await page.reload();

  // Step 03: nothing confirmed yet; the Kids preset is suggested from the project theme; the source is selected.
  const sync = page.getByTestId("theme-sync");
  await expect(sync.getByTestId("theme-confirmed")).toContainText("Chưa xác nhận");
  await expect(sync.getByTestId("theme-name")).toHaveValue("Kids Premium");
  await expect(sync.getByTestId("theme-source")).toHaveCount(1);
  await expect(page.getByTestId("project-pack-concept")).toContainText("Kids Premium (gợi ý từ chủ đề dự án, chưa xác nhận Theme DNA)");

  // Local colour measurement (no AI).
  await sync.getByTestId("theme-measure").click();
  await expect(sync.getByTestId("theme-message")).toContainText("Đã đo màu trên 1 ảnh");
  await expect(sync.getByTestId("theme-dominant-item").first().getByLabel("Mã HEX 1")).toHaveValue(/^#E/);

  // Manual AI: the prompt lists the chosen image and the known project facts; invalid JSON is rejected.
  await sync.getByTestId("theme-manual-ai").locator("summary").click();
  await expect(sync.getByTestId("theme-prompt")).toHaveValue(/1\. phong-khach\.png \(Ảnh Lifestyle\)/);
  await expect(sync.getByTestId("theme-prompt")).toHaveValue(/Tròn \(đã xác nhận/);
  await sync.getByTestId("theme-json").fill(JSON.stringify({ ...dnaFromPreset("JAPANDI"), thicknessMm: 10 }));
  await sync.getByTestId("theme-json-check").click();
  await expect(sync.getByTestId("theme-message")).toContainText("không đúng cấu trúc");
  await expect(sync.getByTestId("theme-name")).toHaveValue("Kids Premium"); // nothing loaded
  const answer = { ...dnaFromPreset("JAPANDI"), productShape: "RECTANGLE", uncertainFields: ["motifGroups"], theme: { presetCode: "JAPANDI", name: "Japandi Premium", confidence: "MEDIUM" } };
  await sync.getByTestId("theme-json").fill("```json\n" + JSON.stringify(answer) + "\n```");
  await sync.getByTestId("theme-json-check").click();
  await expect(sync.getByTestId("theme-name")).toHaveValue("Japandi Premium");
  await expect(sync.getByTestId("theme-warnings")).toContainText("Nhóm họa tiết");
  await expect(sync.getByTestId("theme-warnings")).toContainText("dự án được giữ nguyên");
  await expect(sync.getByTestId("theme-readability")).toContainText("đạt");

  // Edit, then confirm; persisted after reload with the edit.
  await sync.getByTestId("theme-style").fill("Japandi, Tối giản, Gỗ tự nhiên");
  await sync.getByTestId("theme-style").blur();
  await expect(sync.getByTestId("theme-editor-state")).toContainText("Chỉnh sửa thủ công");
  await sync.getByTestId("theme-confirm").click();
  await expect(sync.getByTestId("theme-confirmed")).toContainText("Japandi Premium · v1", { timeout: 15_000 });
  await page.reload();
  await expect(page.getByTestId("theme-confirmed")).toContainText("Japandi Premium · v1");
  await expect(page.getByTestId("theme-style")).toHaveValue("Japandi, Tối giản, Gỗ tự nhiên");
  await expect(page.getByTestId("project-pack-concept")).toContainText("Japandi Premium (chủ đề đã xác nhận v1)");

  // Resolver: no approved Silicon Japandi pack → not suggested from a draft; the draft is offered for preview only.
  const row = page.getByTestId("project-pack-SILICON");
  await expect(row.getByTestId("project-pack-suggestion")).not.toContainText("Silicon Japandi");
  const draftOption = row.getByTestId("project-pack-select").locator("option", { hasText: "Silicon Japandi (E2E) · v1 nháp" });
  await row.getByTestId("project-pack-select").selectOption({ value: (await draftOption.getAttribute("value"))! });
  await expect(row.getByTestId("project-pack-compat")).toContainText("Đúng concept");
  await expect(row.getByTestId("project-pack-compat")).toContainText("chỉ xem trước");
  await expect(row.getByTestId("project-pack-direct")).toHaveCount(0);
  await row.getByTestId("project-pack-preview").click();
  await expect(row.getByTestId("project-pack-confirmed")).toContainText("Đang xem trước", { timeout: 15_000 });
  await expect(row.getByTestId("project-pack-confirmed")).toContainText("chưa đủ điều kiện xuất bản");

  // Immutable history: a second confirmation creates v2, v1 kept.
  await page.getByTestId("theme-preset-NEUTRAL_LIVING").click();
  await page.getByTestId("theme-confirm").click();
  await expect(page.getByTestId("theme-confirmed")).toContainText("Neutral Living Premium · v2", { timeout: 15_000 });
  await page.getByTestId("theme-history").locator("summary").click();
  await expect(page.getByTestId("theme-version")).toHaveCount(2);

  expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(usage);
});
