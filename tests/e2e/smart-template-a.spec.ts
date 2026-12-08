import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { rawQuery } from "../helpers/supabase-test";

config({ path: ".env.supabase-local", override: true, quiet: true });

/** Phase 06 — Smart Template ST-A acceptance (LOCAL stack). No AI request anywhere in this file. */
const count = async (sql: string) => Number((await rawQuery<{ n: string }>(sql))[0]!.n);
const photo = async (seed: number) =>
  sharp({ create: { width: 900, height: 700, channels: 3, background: { r: (seed * 53) % 256, g: (seed * 97) % 256, b: (seed * 29 + 40) % 256 } } })
    .jpeg({ quality: 90 })
    .toBuffer();

test("Commercial Mode without any Master Artwork: 4 photos → 2 designs (not 4), saved, reloaded; materials independent; no AI, no fake artwork", async ({ page }) => {
  const before = {
    usage: await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`),
    masters: await count(`SELECT count(*)::text AS n FROM "MasterArtwork"`),
    refs: await count(`SELECT count(*)::text AS n FROM "ReferenceArtwork"`),
  };
  const seed = Date.now() % 1000;

  // One sidebar item; six internal tabs.
  await page.goto("/smart-template");
  await expect(page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link", { name: /Smart Template/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("smart-template-tabs").getByRole("link")).toHaveText(["Sản xuất bộ ảnh", "Bộ sưu tập", "Thư viện chất liệu", "Học phong cách", "Master Template", "Kho ảnh thương mại"]);

  // Create: Commercial Mode is the default.
  await expect(page.getByTestId("input-mode-COMMERCIAL")).toBeChecked();
  await page.getByLabel("Tên bộ sưu tập").fill(`Giáng Sinh E2E ${seed}`);
  await page.getByTestId("project-save").click();
  await expect(page).toHaveURL(/\/smart-template\/du-an\/[0-9a-f-]+$/);
  await expect(page.getByTestId("project-title")).toHaveText(`Giáng Sinh E2E ${seed}`);
  // ST-A.1: mode at the top; Commercial Mode = Master Artwork only as a collapsed option.
  await expect(page.getByTestId("mode-COMMERCIAL")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("master-block")).toHaveCount(0);
  await expect(page.getByTestId("master-optional")).not.toHaveAttribute("open", "");
  // ST-A.1: desktop two columns ≈ 65 / 35.
  const left = (await page.getByTestId("column-sources").boundingBox())!;
  const right = (await page.getByTestId("column-info").boundingBox())!;
  expect(right.x).toBeGreaterThan(left.x + left.width - 1);
  expect(left.width / (left.width + right.width)).toBeGreaterThan(0.6);
  expect(left.width / (left.width + right.width)).toBeLessThan(0.7);

  // Upload four commercial photographs at once (one request per file, real progress).
  await page.getByTestId("source-files").setInputFiles(
    await Promise.all([1, 2, 3, 4].map(async (i) => ({ name: `anh-${i}.jpg`, mimeType: "image/jpeg", buffer: await photo(seed + i) }))),
  );
  await expect(page.getByTestId("stat-images")).toHaveText("4", { timeout: 30_000 });
  await expect(page.getByTestId("stat-ungrouped")).toHaveText("4");
  await expect(page.getByTestId("stat-designs")).toHaveText("0");

  // Group: three photos = design A, one photo = design B.
  const pick = page.getByTestId("select-asset");
  for (const i of [0, 1, 2]) await pick.nth(i).check();
  await expect(page.getByTestId("selected-count")).toHaveText("3");
  await page.getByTestId("new-design-name").fill("Tuần lộc");
  await page.getByTestId("create-design").click(); // method B: several photos, one design
  await expect(page.getByTestId("stat-designs")).toHaveText("1");
  await expect(page.getByTestId("stat-ungrouped")).toHaveText("1");
  await page.getByTestId("select-asset").first().check();
  await page.getByTestId("new-design-code").fill("NOEL-B");
  await page.getByTestId("new-design-name").fill("Cây thông");
  await page.getByTestId("create-design").click();
  await expect(page.getByTestId("stat-designs")).toHaveText("2");
  await expect(page.getByTestId("stat-ungrouped")).toHaveText("0");
  await expect(page.getByTestId("design-card")).toHaveCount(2);
  await expect(page.getByTestId("design-image-count").first()).toContainText("3 ảnh");
  await expect(page.getByTestId("representative-mark")).toHaveCount(2); // one representative per design

  // Choose another representative and reorder designs.
  await page.getByTestId("design-card").first().getByTestId("set-representative").first().click();
  await expect(page.getByTestId("design-card").first().getByTestId("set-representative")).toHaveCount(2);
  await page.getByTestId("design-card").nth(1).getByTestId("design-up").click();
  await expect(page.getByTestId("design-card").first().getByTestId("design-name")).toHaveValue("Cây thông");

  // Product information (right column): theme, materials, several sizes (round = diameter).
  await page.getByLabel("Chủ đề", { exact: true }).selectOption("Giáng Sinh");
  await page.getByTestId("material-BALI").check();
  await page.getByTestId("material-SILICON").check();
  await page.getByLabel("Hình dạng sản phẩm").selectOption("ROUND");
  await expect(page.getByTestId("no-approved-sizes")).toBeVisible(); // no approved Material Library size → nothing invented
  await page.getByTestId("size-shape").selectOption("ROUND");
  await expect(page.getByTestId("size-b")).toHaveCount(0); // diameter only
  await page.getByLabel("Đường kính (cm)").fill("100");
  await page.getByTestId("size-add").click();
  await page.getByTestId("size-shape").selectOption("RECTANGLE");
  await page.getByLabel("Rộng (cm)").fill("60");
  await page.getByLabel("Dài (cm)").fill("90");
  await page.getByTestId("size-add").click();
  await page.getByTestId("size-shape").selectOption("SQUARE");
  await page.getByLabel("Cạnh (cm)").fill("80");
  await page.getByTestId("size-add").click();
  await expect(page.getByTestId("selected-size")).toHaveText([/Ø100 cm/, /60 × 90 cm/, /80 × 80 cm/]);
  await page.getByTestId("selected-size").nth(2).getByTestId("size-remove").click();
  await expect(page.getByTestId("selected-size")).toHaveCount(2);
  await page.getByRole("button", { name: "Lưu thông tin" }).click();
  await expect(page.getByText("Đã lưu thông tin sản phẩm.")).toBeVisible();

  // Reload: everything restored.
  await page.reload();
  await expect(page.getByTestId("stat-designs")).toHaveText("2");
  await expect(page.getByTestId("stat-images")).toHaveText("4");
  await expect(page.getByTestId("design-card").first().getByTestId("design-name")).toHaveValue("Cây thông");
  await expect(page.getByTestId("design-card").nth(1).getByTestId("design-code")).toHaveValue("M01");
  await expect(page.getByLabel("Chủ đề", { exact: true })).toHaveValue("Giáng Sinh");
  await expect(page.getByTestId("material-BALI")).toBeChecked();
  await expect(page.getByTestId("material-CUU")).not.toBeChecked();
  await expect(page.getByTestId("selected-size")).toHaveText([/Ø100 cm/, /60 × 90 cm/]);
  await page.goto("/smart-template");
  await expect(page.getByTestId("commercial-project-card").filter({ hasText: `Giáng Sinh E2E ${seed}` }).getByTestId("project-counts")).toContainText("2 mẫu sản phẩm · 4 ảnh");

  // Material library: three independent profiles, unknown data shown as missing, never invented.
  await page.getByTestId("smart-template-tabs").getByRole("link", { name: "Thư viện chất liệu" }).click();
  for (const c of ["BALI", "CUU", "SILICON"]) await expect(page.getByTestId(`material-card-${c}`)).toBeVisible();
  await page.getByTestId("material-card-CUU").click();
  await expect(page.getByTestId("material-missing-list")).toContainText("8/8 nhóm chưa có nội dung");
  await expect(page.getByTestId("section-grid").getByRole("listitem")).toHaveCount(8);
  await expect(page.getByTestId("material-tabs").getByRole("tab")).toHaveText(["Nội dung", "Ảnh thực tế", "Bộ ảnh thương mại", "Hồ sơ"]);
  await page.getByTestId("mtab-ho-so").click();
  await page.getByTestId("legacy-texts").locator("summary").click();
  await expect(page.getByLabel("Bề mặt", { exact: true })).toHaveValue("");
  await page.getByLabel("Bề mặt", { exact: true }).fill("Lông mềm (nội dung E2E)");
  await page.getByTestId("material-sizes").fill("60x90, Ø100");
  await page.getByTestId("material-save").click();
  await expect(page.getByText("Đã lưu hồ sơ chất liệu")).toBeVisible();
  await page.getByTestId("mtab-anh-thuc-te").click();
  await page.getByTestId("material-files").setInputFiles({ name: "be-mat.jpg", mimeType: "image/jpeg", buffer: await photo(seed + 50) });
  await expect(page.getByTestId("material-images-SURFACE").getByTestId("material-image")).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByTestId("material-image-status")).toHaveText("Chờ duyệt");
  await page.getByTestId("approve-image").click(); // founder
  await expect(page.getByTestId("material-image-status")).toHaveText("Đã duyệt");
  // Another material shows none of it (no fallback).
  await page.goto("/smart-template/chat-lieu/SILICON?tab=ho-so");
  await page.getByTestId("legacy-texts").locator("summary").click();
  await expect(page.getByLabel("Bề mặt", { exact: true })).toHaveValue("");
  await expect(page.getByTestId("material-image")).toHaveCount(0);

  // ST-A.1: a second project — pick images from the existing library (same files), method A (one design per image).
  await page.goto("/smart-template");
  await page.getByLabel("Tên bộ sưu tập").fill(`Kho dùng lại ${seed}`);
  await page.getByTestId("project-save").click();
  await expect(page).toHaveURL(/\/smart-template\/du-an\/[0-9a-f-]+$/);
  const objects = async () => count(`SELECT count(*)::text AS n FROM storage.objects WHERE bucket_id = 'homies-commercial'`);
  const objectsBefore = await objects();
  await page.getByTestId("library-open").click();
  await page.getByTestId("library-item").nth(0).check();
  await page.getByTestId("library-item").nth(1).check();
  await page.getByTestId("library-add").click();
  await expect(page.getByTestId("stat-images")).toHaveText("2");
  expect(await objects()).toBe(objectsBefore); // nothing uploaded or copied
  await page.getByTestId("select-all").click();
  await page.getByTestId("design-per-image").click(); // method A
  await expect(page.getByTestId("stat-designs")).toHaveText("2");
  await expect(page.getByTestId("stat-ungrouped")).toHaveText("0");
  // Unlink one image: the original stays (history), the first project is unchanged.
  page.once("dialog", (d) => void d.accept());
  await page.getByTestId("design-card").first().getByTestId("asset-menu").locator("summary").click();
  await page.getByTestId("design-card").first().getByTestId("unlink-asset").click();
  await expect(page.getByTestId("stat-images")).toHaveText("1");
  await expect(page.getByTestId("source-history")).toContainText("đã gỡ khỏi dự án");
  expect(await objects()).toBe(objectsBefore);
  // Artwork mode is a user choice at the top; the Master Artwork block then appears.
  await page.getByTestId("mode-ARTWORK").click();
  await expect(page.getByTestId("master-block")).toBeVisible();
  // Small screens: one column.
  await page.setViewportSize({ width: 800, height: 900 });
  const l2 = (await page.getByTestId("column-sources").boundingBox())!;
  const r2 = (await page.getByTestId("column-info").boundingBox())!;
  expect(r2.y).toBeGreaterThan(l2.y + l2.height - 1);
  await page.setViewportSize({ width: 1440, height: 900 });

  // ST-A.2: HOMIES MATERIAL LIBRARY V2.0 FINAL — invalid JSON refused; preview; founder records the file's content approval;
  // technical verification stays pending; re-import writes nothing.
  await page.goto("/smart-template/chat-lieu");
  await page.getByTestId("material-import").locator("summary").click();
  await page.getByTestId("import-json").fill("{ sai cú pháp");
  await page.getByTestId("import-check").click();
  await expect(page.getByTestId("import-errors")).toContainText("cú pháp");
  const v2 = readFileSync(path.resolve(import.meta.dirname, "../fixtures/material-library-v2.0-final.json"), "utf8");
  await page.getByTestId("import-json").fill(v2);
  await expect(page.getByTestId("import-mode-FILL_MISSING")).toBeChecked(); // default mode
  await page.getByTestId("import-approve").check();
  await page.getByTestId("import-check").click();
  await expect(page.getByTestId("import-summary")).toContainText("24 nhóm thay đổi");
  await expect(page.getByTestId("import-summary")).toContainText("24 ghi nhận duyệt câu chữ");
  await expect(page.getByTestId("import-summary")).toContainText("42 chưa có dữ liệu (giữ nguyên)");
  await expect(page.getByTestId("import-row-SILICON:F04")).toContainText("Mép thảm được hoàn thiện gọn gàng, không sử dụng viền vải may bo, tạo tổng thể tinh tế.");
  await page.getByTestId("import-apply").click();
  await expect(page.getByTestId("import-result")).toContainText("24 nhóm nội dung được cập nhật");
  await expect(page.getByTestId("material-card-CUU").getByTestId("material-counts")).toContainText("Câu chữ đã duyệt 8/8 · Thông số đã xác minh 0/8");
  // Re-import (the production situation of 2026-12-08): the success message stays, the preview explains why nothing
  // changes — every group is identical to the file and already approved — instead of an unexplained "24 không đổi".
  await page.getByTestId("import-check").click();
  await expect(page.getByTestId("import-nothing")).toBeVisible();
  await expect(page.getByTestId("import-result")).toContainText("24 nhóm nội dung được cập nhật");
  await expect(page.getByTestId("import-current")).toContainText("24/24 nhóm có nội dung · 24/24 đã duyệt câu chữ · 24/24 trùng khớp tệp");
  await expect(page.getByTestId("import-already-done")).toBeVisible();
  await expect(page.getByTestId("import-row-BALI:F01").getByTestId("import-action")).toHaveText("Đã trùng khớp · đã duyệt");
  await expect(page.getByTestId("import-row-BALI:F01").getByTestId("import-reason")).toContainText("đã được duyệt câu chữ (ghi nhận theo tệp “HOMIES MATERIAL LIBRARY 2.0 · duyệt 2026-12-04”");
  // Selection tools (UPDATE_SELECTED): all 24, none, per material, with the selected count.
  await page.getByTestId("import-mode-UPDATE_SELECTED").check();
  await expect(page.getByTestId("import-selected-count")).toHaveText("0");
  await page.getByTestId("import-select-all").click();
  await expect(page.getByTestId("import-selected-count")).toHaveText("24");
  await expect(page.getByTestId("import-summary")).toContainText("24 đã trùng khớp và đã duyệt");
  await page.getByTestId("import-select-none").click();
  await expect(page.getByTestId("import-selected-count")).toHaveText("0");
  await page.getByTestId("import-select-CUU").click();
  await expect(page.getByTestId("import-selected-count")).toHaveText("8");
  await expect(page.getByTestId("import-row-BALI:F02").getByTestId("import-reason")).toHaveText("Chưa được chọn để cập nhật.");

  await page.goto("/smart-template/chat-lieu/SILICON");
  const f04 = page.getByTestId("section-card-F04");
  await expect(f04.getByTestId("section-headline")).toHaveText("THIẾT KẾ MÉP THẢM");
  await expect(f04.getByTestId("section-emphasis")).toHaveText("MỎNG GỌN, LIỀN MẠCH");
  await expect(f04.getByTestId("status-content")).toHaveAttribute("data-value", "APPROVED");
  await expect(f04.getByTestId("status-technical")).toHaveAttribute("data-value", "PENDING");
  await expect(f04.getByTestId("status-image")).toHaveAttribute("data-value", "MISSING");
  await expect(f04.getByTestId("status-ready")).toHaveAttribute("data-value", "NOT_READY");
  await expect(f04.getByTestId("approval-source")).toContainText("HOMIES MATERIAL LIBRARY 2.0 · duyệt 2026-12-04");
  await expect(page.getByTestId("summary-content")).toHaveText("8/8");
  await expect(page.getByTestId("summary-ready")).toHaveText("0/8");
  await expect(page.getByTestId("spec-SPEC-thicknessMm").getByTestId("spec-unknown")).toBeVisible(); // null = unknown, never "0"
  // Image for a group: PENDING until approved; wording approval is not affected.
  await f04.getByTestId("section-image-file").setInputFiles({ name: "mep.jpg", mimeType: "image/jpeg", buffer: await photo(seed + 60) });
  await expect(f04.getByTestId("status-image")).toHaveAttribute("data-value", "PENDING", { timeout: 30_000 });
  await expect(f04.getByTestId("status-content")).toHaveAttribute("data-value", "APPROVED");
  // Technical verification is a separate founder step with a reason.
  await f04.getByTestId("section-verify-open").click();
  await f04.getByLabel("Căn cứ xác minh").fill("Kiểm tra mẫu thực tế: mép không có viền vải.");
  await f04.getByTestId("section-verified").click();
  await expect(f04.getByTestId("status-technical")).toHaveAttribute("data-value", "VERIFIED");
  await expect(f04.getByTestId("status-ready")).toHaveAttribute("data-value", "NOT_READY"); // image still pending
  // Editing approved wording returns the group to Nháp / Chờ xác minh.
  await f04.getByTestId("section-edit-open").click();
  await f04.getByLabel("Tiêu đề nhấn mạnh").fill("MỎNG GỌN");
  await f04.getByTestId("section-save").click();
  await expect(f04.getByTestId("status-content")).toHaveAttribute("data-value", "DRAFT");
  await expect(f04.getByTestId("status-technical")).toHaveAttribute("data-value", "PENDING");

  // Planned tabs say so honestly.
  await page.goto("/smart-template/bo-suu-tap");
  await expect(page.getByTestId("planned-step")).toContainText("Chưa triển khai");

  expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(before.usage);
  expect(await count(`SELECT count(*)::text AS n FROM "MasterArtwork"`)).toBe(before.masters);
  expect(await count(`SELECT count(*)::text AS n FROM "ReferenceArtwork"`)).toBe(before.refs);
});
