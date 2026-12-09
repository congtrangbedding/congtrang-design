import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import sharp from "sharp";
import { rawQuery } from "../helpers/supabase-test";

config({ path: ".env.supabase-local", override: true, quiet: true });

/**
 * Phase 06 — ST-A.3 Commercial Image Packs (LOCAL stack, test images only). Silicon · Neutral Living Premium:
 * bulk upload of 8 images with name detection, an unnamed file assigned manually, a wrong-prefix file confirmed,
 * replace one slot, preview, manual QC + approval, pack approval, new version, project resolver. No AI request.
 */
const count = async (sql: string, p: unknown[] = []) => Number((await rawQuery<{ n: string }>(sql, p))[0]!.n);
let n = 0;
const png = async (label: string) => {
  n++;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="rgb(${(n * 53) % 255},${(n * 97) % 255},${(n * 29 + 90) % 255})"/>
    <rect y="0" width="800" height="80" fill="#f4efe6"/><text x="40" y="440" font-size="72" fill="#fff">${label}</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
};

test("Silicon Neutral Living Premium: 8-image pack from upload to approval; resolver suggests it in a project", async ({ page }) => {
  test.setTimeout(180_000);
  const usage = await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`);
  await page.goto("/smart-template/chat-lieu/SILICON?tab=bo-anh");
  await expect(page.getByTestId("mtab-bo-anh")).toHaveAttribute("aria-selected", "true");

  // AC01: create the concept.
  await page.getByTestId("pack-create-theme").selectOption("NEUTRAL");
  await page.getByTestId("pack-create-name").fill("Silicon Neutral Living Premium");
  await page.getByTestId("pack-create-submit").click();
  await expect(page.getByTestId("pack-workspace")).toBeVisible();
  await expect(page.getByTestId("pack-name")).toHaveValue("Silicon Neutral Living Premium");
  await expect(page.getByTestId("pack-grid").getByRole("listitem")).toHaveCount(8);

  // AC02–AC05: 8 files at once; S01–S06 detected; B07 = wrong prefix (confirm); IMG = unnamed (choose F08).
  const names = ["S01-surface.png", "S02-absorption.png", "S03-backing_grip.png", "S04-edge.png", "S05-thickness.png", "S06-dimensions.png", "B07-features.png", "IMG_0008.png"];
  await page.getByTestId("pack-files").setInputFiles(await Promise.all(names.map(async (name, i) => ({ name, mimeType: "image/png", buffer: await png(`F0${i + 1}`) }))));
  const items = page.getByTestId("pack-staged-item");
  await expect(items).toHaveCount(8);
  await expect(page.getByTestId("pack-staged-slot").nth(0)).toHaveValue("F01");
  await expect(page.getByTestId("pack-staged-slot").nth(2)).toHaveValue("F03");
  await expect(items.nth(6)).toContainText("khác chất liệu");
  await expect(page.getByTestId("pack-staged-slot").nth(7)).toHaveValue(""); // never assigned by file order
  await expect(page.getByTestId("pack-upload-save")).toHaveText(/Lưu 6 ảnh/);
  await items.nth(6).getByTestId("pack-staged-confirm").check();
  await page.getByTestId("pack-staged-slot").nth(7).selectOption("F08");
  await expect(page.getByTestId("pack-upload-save")).toHaveText(/Lưu 8 ảnh/);
  await page.getByTestId("pack-upload-save").click();
  await expect(page.getByTestId("pack-summary-images")).toHaveText("8/8", { timeout: 60_000 });
  await expect(page.getByTestId("pack-staged-item")).toHaveCount(0);
  await expect(page.getByTestId("pack-slot-F01").getByTestId("slot-status-auto")).toHaveAttribute("data-value", "PASS");
  await expect(page.getByTestId("pack-slot-F08").getByTestId("pack-slot-autoqc")).toContainText("Tên file không có mã");

  // Autosave of the pack name.
  await page.getByTestId("pack-name").fill("Silicon Neutral Living Premium 2026");
  await expect(page.getByTestId("autosave-status").first()).toHaveText("Đã lưu", { timeout: 10_000 });

  // AC07: replacing F05 leaves the 7 other slots untouched.
  const packId = (await rawQuery<{ id: string }>(`SELECT id FROM "CommercialImagePack" WHERE name = 'Silicon Neutral Living Premium 2026'`))[0]!.id;
  const slotsBefore = await rawQuery<{ slotCode: string; imageId: string }>(
    `SELECT s."slotCode", s."imageId" FROM "CommercialImagePackSlot" s JOIN "CommercialImagePackVersion" v ON v.id = s."versionId" WHERE v."packId" = $1 ORDER BY 1`,
    [packId],
  );
  await page.getByTestId("pack-slot-F05").getByTestId("pack-slot-file").setInputFiles({ name: "S05-thickness-v2.png", mimeType: "image/png", buffer: await png("F05 v2") });
  await expect.poll(async () => (await rawQuery<{ imageId: string }>(`SELECT s."imageId" FROM "CommercialImagePackSlot" s JOIN "CommercialImagePackVersion" v ON v.id = s."versionId" WHERE v."packId" = $1 AND s."slotCode" = 'F05'`, [packId]))[0]!.imageId).not.toBe(slotsBefore[4]!.imageId);
  const slotsAfter = await rawQuery<{ slotCode: string; imageId: string }>(
    `SELECT s."slotCode", s."imageId" FROM "CommercialImagePackSlot" s JOIN "CommercialImagePackVersion" v ON v.id = s."versionId" WHERE v."packId" = $1 ORDER BY 1`,
    [packId],
  );
  expect(slotsAfter.filter((s, i) => s.imageId !== slotsBefore[i]!.imageId).map((s) => s.slotCode)).toEqual(["F05"]);

  // AC09: large preview.
  await page.getByTestId("pack-slot-F01").getByTestId("pack-slot-open").click();
  await expect(page.getByTestId("pack-lightbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pack-lightbox")).toHaveCount(0);

  // AC10: approval needs complete manual QC; the founder approves each image, then the pack.
  await expect(page.getByTestId("pack-approve-submit")).toBeDisabled();
  for (const code of ["F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08"]) {
    const slot = page.getByTestId(`pack-slot-${code}`);
    await expect(slot.getByTestId("pack-slot-approve")).toBeDisabled();
    await slot.getByTestId("pack-slot-qc").locator("summary").click();
    for (const key of ["materialAccurate", "artworkAccurate", "textAccurate", "cameraAngle", "thicknessAccurate", "logoSafeZone", "seamlessBackground", "claimsMatchVerified"]) {
      await slot.getByTestId(`qc-${key}`).check();
    }
    await slot.getByTestId("qc-save").click();
    await expect(page.getByTestId(`pack-slot-${code}`).getByTestId("pack-slot-approve")).toBeEnabled({ timeout: 15_000 });
    await page.getByTestId(`pack-slot-${code}`).getByTestId("pack-slot-approve").click();
    await expect(page.getByTestId(`pack-slot-${code}`).getByTestId("slot-status-image")).toHaveAttribute("data-value", "APPROVED", { timeout: 15_000 });
  }
  await expect(page.getByTestId("pack-summary-approved")).toHaveText("8/8");
  await page.getByTestId("pack-approve-submit").click();
  await expect(page.getByTestId("pack-summary-pack")).toHaveText("Đã duyệt", { timeout: 15_000 });
  // AC13: approved pack ≠ verified functions.
  await expect(page.getByTestId("pack-summary-technical")).toHaveText("0/8");
  await expect(page.getByTestId("pack-summary-publish")).toHaveText("Chưa");
  await expect(page.getByTestId("pack-publish-blockers")).toContainText("Công năng chưa xác minh");
  await expect(page.getByTestId("pack-locked")).toBeVisible();
  await expect(page.getByTestId("pack-bulk-upload")).toHaveCount(0);

  // AC11: a new draft version; v1 kept approved.
  await page.getByTestId("pack-new-version").click();
  await expect(page.getByTestId("pack-version")).toHaveText([/v1 · Đã duyệt/, /v2 · Bản nháp/]);
  await expect(page.getByTestId("pack-bulk-upload")).toBeVisible();

  // AC12: the real-photo tab is a separate layer (still empty).
  await page.getByTestId("mtab-anh-thuc-te").click();
  await expect(page.getByTestId("material-image")).toHaveCount(0);

  // AC16: a Christmas project on Silicon → the Neutral pack is suggested (priority 3); the user confirms.
  await page.goto("/smart-template");
  await page.getByLabel("Tên bộ sưu tập").fill("Noel Silicon (E2E)");
  await page.getByTestId("project-save").click();
  await expect(page).toHaveURL(/\/smart-template\/du-an\//);
  await page.getByLabel("Chủ đề", { exact: true }).selectOption("Giáng Sinh");
  await page.getByTestId("material-SILICON").check();
  await page.getByRole("button", { name: "Lưu thông tin" }).click();
  await expect(page.getByText("Đã lưu thông tin sản phẩm.")).toBeVisible();
  await page.reload();
  const row = page.getByTestId("project-pack-SILICON");
  await expect(row.getByTestId("project-pack-suggestion")).toContainText("Silicon Neutral Living Premium 2026 v1 (ưu tiên 3)");
  await row.getByTestId("project-pack-direct").click();
  await expect(row.getByTestId("project-pack-confirmed")).toContainText("Dùng trực tiếp", { timeout: 15_000 });

  expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(usage); // AC18
  expect(await count(`SELECT count(*)::text AS n FROM "MaterialImage" WHERE "materialCode" = 'SILICON'`)).toBe(0);
});

test("Manual QC saved at 7/8 survives a page reload (production check 2026-12-09)", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/smart-template/chat-lieu/BALI?tab=bo-anh");
  await page.getByTestId("pack-create-theme").selectOption("NEUTRAL");
  await page.getByTestId("pack-create-name").fill("Bali QC reload (E2E)");
  await page.getByTestId("pack-create-submit").click();
  await expect(page.getByTestId("pack-workspace")).toBeVisible();
  await page.getByTestId("pack-files").setInputFiles({ name: "B01-surface.png", mimeType: "image/png", buffer: await png("B01") });
  await page.getByTestId("pack-upload-save").click();
  await expect(page.getByTestId("pack-summary-images")).toHaveText("1/8", { timeout: 30_000 });
  const keys = ["materialAccurate", "artworkAccurate", "textAccurate", "cameraAngle", "thicknessAccurate", "logoSafeZone", "seamlessBackground"];
  const slot = page.getByTestId("pack-slot-F01");
  await slot.getByTestId("pack-slot-qc").locator("summary").click();
  for (const key of keys) await slot.getByTestId(`qc-${key}`).check();
  await slot.getByTestId("qc-save").click();
  await expect(page.getByTestId("pack-slot-F01").getByTestId("pack-slot-qc").locator("summary")).toContainText("(7/8)", { timeout: 15_000 });
  await page.reload();
  const after = page.getByTestId("pack-slot-F01");
  await expect(after.getByTestId("pack-slot-qc").locator("summary")).toContainText("(7/8)");
  await after.getByTestId("pack-slot-qc").locator("summary").click();
  for (const key of keys) await expect(after.getByTestId(`qc-${key}`)).toBeChecked();
  await expect(after.getByTestId("qc-claimsMatchVerified")).not.toBeChecked();
  await expect(after.getByTestId("pack-slot-approve")).toBeDisabled(); // 7/8 never approvable
});
