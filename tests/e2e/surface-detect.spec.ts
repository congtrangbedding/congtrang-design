import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import { rawQuery } from "../helpers/supabase-test";
import { cameraQuad, MAT_SIZE, syntheticMat } from "../helpers/synthetic-mat";

config({ path: ".env.supabase-local", override: true, quiet: true });

/**
 * V1.4 PT-01.2 — Smart Auto Surface Detection in the Template Editor (LOCAL stack, synthetic photo with a known
 * geometry; real-photo acceptance on Silicon F06 / F01 is the founder's). One click proposes the corners, mask, inset
 * and radius; nothing is saved until the person saves; manual tools stay in "Thiết lập nâng cao"; no AI request.
 */
const count = async (sql: string) => Number((await rawQuery<{ n: string }>(sql))[0]!.n);
const shot = async (page: import("@playwright/test").Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage: true });
};

test("Auto surface: detect → mask → save accepted config → reload → re-detect compares with v1 → undo / manual change", async ({ page }) => {
  test.setTimeout(180_000);
  const usage = await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`);
  const { png, template: gt } = await syntheticMat();

  await page.goto("/smart-template/chat-lieu/SILICON?tab=bo-anh");
  await page.getByTestId("pack-create-theme").selectOption("NEUTRAL");
  await page.getByTestId("pack-create-name").fill("Silicon Auto Surface (E2E)");
  await page.getByTestId("pack-create-submit").click();
  await expect(page.getByTestId("pack-workspace")).toBeVisible();
  await page.waitForURL(/pack=/);
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await page.getByTestId("pack-files").setInputFiles({ name: "S06-auto.png", mimeType: "image/png", buffer: png });
    await expect(page.getByTestId("pack-upload-save")).toHaveText(/Lưu 1 ảnh/, { timeout: 2_000 });
    await page.getByTestId("pack-upload-save").click({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await expect(page.getByTestId("pack-summary-images")).toHaveText("1/8", { timeout: 30_000 });

  await page.goto("/smart-template/master-template");
  await page.getByTestId("template-pack").filter({ hasText: "Silicon Auto Surface (E2E)" }).getByTestId("template-slot-F06").getByTestId("open-template-editor").click();
  await expect(page.getByTestId("template-editor")).toBeVisible();
  // Zero configuration: no manual tool on screen, one primary action.
  await expect(page.getByTestId("tool-QUAD")).toHaveCount(0);
  await expect(page.getByTestId("advanced")).not.toHaveAttribute("open", "");
  await page.getByTestId("product-aspect").fill("1.872");
  await page.getByTestId("auto-detect-run").click();
  await expect(page.getByTestId("detect-status")).toHaveText("Đã nhận diện toàn bộ bề mặt", { timeout: 30_000 });
  await expect(page.getByTestId("detect-confidence")).toContainText("Độ tin cậy");
  await expect(page.getByTestId("detect-sides")).toContainText("Cạnh trên: viền tối");
  await expect(page.getByTestId("mask-view")).toBeVisible();
  await expect(page.getByTestId("detected-outline")).toBeVisible();
  await expect(page.getByTestId("template-state")).toContainText("Có thay đổi chưa lưu");
  expect(await count(`SELECT count(*)::text AS n FROM "CommercialPackTemplate" c JOIN "CommercialImagePackImage" i ON i.id = c."imageId" WHERE i."originalFilename" = 'S06-auto.png'`)).toBe(0); // nothing saved yet
  await shot(page, "auto-detected");

  // Saving is the person's acceptance.
  await expect(page.getByTestId("template-save")).toHaveText("Lưu cấu hình đã nghiệm thu (phiên bản mới)");
  await page.getByTestId("template-save").click();
  await expect(page.getByTestId("template-message")).toContainText("phiên bản 1", { timeout: 15_000 });
  const saved = (
    await rawQuery<{ config: { quad: { x: number; y: number }[]; productAspect: number; detection: { status: string; reviewed: boolean } } }>(
      `SELECT c.config FROM "CommercialPackTemplate" c JOIN "CommercialImagePackImage" i ON i.id = c."imageId" WHERE i."originalFilename" = 'S06-auto.png'`,
    )
  )[0]!.config;
  expect(saved.detection).toMatchObject({ status: "DETECTED", reviewed: true });
  expect(saved.productAspect).toBe(1.872); // never measured from the photo
  for (const [i, p] of saved.quad.entries()) expect(Math.hypot((p.x - gt.quad[i]!.x) * MAT_SIZE, (p.y - gt.quad[i]!.y) * MAT_SIZE)).toBeLessThan(2.5);

  await page.reload();
  await expect(page.getByTestId("version-detected")).toContainText("Tự nhận diện");
  await expect(page.getByTestId("detect-status")).toContainText("Cấu hình tự nhận diện");
  await page.getByTestId("auto-detect-run").click();
  await expect(page.getByTestId("detect-compare")).toContainText("So với v1 đã lưu: trùng 100", { timeout: 30_000 });
  await page.getByTestId("auto-detect-undo").click();
  await expect(page.getByTestId("template-message")).toContainText("Đã hoàn tác");

  // Any manual geometry change removes the "auto detected" label.
  await page.getByTestId("auto-detect-run").click();
  await expect(page.getByTestId("detect-status")).toHaveText("Đã nhận diện toàn bộ bề mặt", { timeout: 30_000 });
  await page.getByTestId("product-aspect").fill("1.9");
  await expect(page.getByTestId("detect-status")).toHaveText("Đã chỉnh tay sau nhận diện");
  await expect(page.getByTestId("template-save")).toHaveText("Lưu Template (phiên bản mới)");
  await page.getByTestId("advanced-toggle").click();
  await expect(page.getByTestId("tool-QUAD")).toBeVisible();
  await expect(page.getByTestId("quad-handle-TL")).toBeVisible();

  const sha = (await rawQuery<{ sha256: string }>(`SELECT sha256 FROM "CommercialImagePackImage" WHERE "originalFilename" = 'S06-auto.png'`)).map((r) => r.sha256);
  expect(sha).toEqual([createHash("sha256").update(png).digest("hex")]);
  expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(usage);
});

test("Partial surface (F01 cut by the photo): reconstructed perspective, one-time admin choice when not unique, kept afterwards", async ({ page }) => {
  test.setTimeout(240_000);
  const usage = await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`);
  // F01: right side outside the photo. (a) real-camera geometry → unique; (b) hand-placed geometry → several perspectives.
  const unique = await syntheticMat({ quadPx: cameraQuad({ f: 1.6, tiltDeg: 45, yawDeg: 8, centre: [0.6, 0.3, 4] }) });
  const several = await syntheticMat({ shiftX: 300 });

  await page.goto("/smart-template/chat-lieu/SILICON?tab=bo-anh");
  await page.getByTestId("pack-create-theme").selectOption("NEUTRAL");
  await page.getByTestId("pack-create-name").fill("Silicon Partial Surface (E2E)");
  await page.getByTestId("pack-create-submit").click();
  await page.waitForURL(/pack=/);
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await page.getByTestId("pack-files").setInputFiles([
      { name: "S01-cut.png", mimeType: "image/png", buffer: several.png },
      { name: "S02-cut.png", mimeType: "image/png", buffer: unique.png },
    ]);
    await expect(page.getByTestId("pack-upload-save")).toHaveText(/Lưu 2 ảnh/, { timeout: 2_000 });
    await page.getByTestId("pack-upload-save").click({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await expect(page.getByTestId("pack-summary-images")).toHaveText("2/8", { timeout: 30_000 });
  const pack = page.getByTestId("template-pack").filter({ hasText: "Silicon Partial Surface (E2E)" });

  // (a) Unique reconstruction → "Đã nhận diện bề mặt bị cắt", saved with the normal save (no extra check).
  await page.goto("/smart-template/master-template");
  await pack.getByTestId("template-slot-F02").getByTestId("open-template-editor").click();
  await page.getByTestId("product-aspect").fill("1.872");
  await page.getByTestId("auto-detect-run").click();
  await expect(page.getByTestId("detect-status")).toHaveText("Đã nhận diện bề mặt bị cắt", { timeout: 30_000 });
  await expect(page.getByTestId("detect-sides")).toContainText("Cạnh phải: nằm ngoài khung ảnh — dựng theo phối cảnh");
  await expect(page.getByTestId("detect-perspective-mode")).toHaveText("xác định duy nhất");
  await expect(page.getByTestId("detect-review")).toHaveCount(0);
  await shot(page, "partial-unique");
  await page.getByTestId("template-save").click();
  await expect(page.getByTestId("template-message")).toContainText("phiên bản 1", { timeout: 15_000 });

  // (b) Several perspectives → "Cần xác nhận phối cảnh": the admin picks one option once, checks, saves.
  await page.goto("/smart-template/master-template");
  await pack.getByTestId("template-slot-F01").getByTestId("open-template-editor").click();
  await page.getByTestId("product-aspect").fill("1.872");
  await page.getByTestId("auto-detect-run").click();
  await expect(page.getByTestId("detect-status")).toHaveText("Cần xác nhận phối cảnh", { timeout: 30_000 });
  await expect(page.getByTestId("detect-perspective-mode")).toHaveText("nhiều nghiệm — cần xác nhận");
  await page.getByTestId("persp-option-1").click();
  await expect(page.getByTestId("template-save")).toBeDisabled(); // not saved before a person confirms
  await page.getByTestId("detect-reviewed").check();
  await shot(page, "partial-choose");
  await page.getByTestId("template-save").click();
  await expect(page.getByTestId("template-message")).toContainText("phiên bản 1", { timeout: 15_000 });
  // Next detection keeps the confirmed perspective: no new question.
  await page.getByTestId("auto-detect-run").click();
  await expect(page.getByTestId("detect-status")).toHaveText("Đã nhận diện bề mặt bị cắt", { timeout: 30_000 });
  await expect(page.getByTestId("detect-perspective-mode")).toHaveText("khớp cấu hình đã thiết lập");

  const shas = await rawQuery<{ sha256: string; originalFilename: string }>(`SELECT sha256, "originalFilename" FROM "CommercialImagePackImage" WHERE "originalFilename" IN ('S01-cut.png', 'S02-cut.png')`);
  expect(shas.find((x) => x.originalFilename === "S01-cut.png")!.sha256).toBe(createHash("sha256").update(several.png).digest("hex"));
  expect(shas.find((x) => x.originalFilename === "S02-cut.png")!.sha256).toBe(createHash("sha256").update(unique.png).digest("hex"));
  expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(usage);
});
