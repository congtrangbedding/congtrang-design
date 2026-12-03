import { expect, test, type Page } from "@playwright/test";
import { config } from "dotenv";
import sharp from "sharp";
import { rawQuery } from "../helpers/supabase-test";

config({ path: ".env.supabase-local", override: true, quiet: true });

/**
 * Phase 05.2 hotfix: reference image editor and detail UX. Real-size portrait product photo (1122 × 1402 px, ≈ 4:5)
 * containing a LANDSCAPE rug, on a brown floor with an orange banner. No paid AI anywhere (MOCK only, and only where a
 * test explicitly runs an analysis).
 */
const RUG = { x: 81, y: 501, w: 960, h: 520 }; // product inside the photo (≈ 1.85 : 1, landscape)
async function portraitPhoto(seed: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1122" height="1402"><rect width="1122" height="1402" fill="#8C6E50"/>
    <rect width="1122" height="160" fill="#FF6A00"/><text x="40" y="110" font-size="70" fill="#fff">SALE ${seed}</text>
    <rect x="${RUG.x}" y="${RUG.y}" width="${RUG.w}" height="${RUG.h}" fill="#2E5FA8"/>
    <rect x="${RUG.x + 380}" y="${RUG.y + 160}" width="200" height="200" fill="#F2C94C"/></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}

async function createReference(page: Page, title: string, seed: number) {
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: `portrait-${seed}.jpg`, mimeType: "image/jpeg", buffer: await portraitPhoto(seed) });
  await page.getByLabel("Tên tham chiếu").fill(title);
  await page.getByLabel("Dòng sản phẩm").selectOption("FAMILY");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  await page.getByTestId("new-reference-card").click();
  await expect(page).toHaveURL(/\/bo-nho\/[a-z0-9-]+$/);
  return page.url().split("/").pop()!;
}

/** Drags a handle so its centre lands on a photo pixel (normalized against the displayed stage). */
async function dragHandleTo(page: Page, key: string, px: { x: number; y: number }) {
  const handle = page.getByTestId(`handle-${key}`);
  await handle.scrollIntoViewIfNeeded();
  const stage = (await page.getByTestId("region-stage").boundingBox())!;
  const h = (await handle.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * (px.x / 1122), stage.y + stage.height * (px.y / 1402), { steps: 6 });
  await page.mouse.up();
}

async function handleNorm(page: Page, key: string) {
  const stage = (await page.getByTestId("region-stage").boundingBox())!;
  const h = (await page.getByTestId(`handle-${key}`).boundingBox())!;
  return { x: (h.x + h.width / 2 - stage.x) / stage.width, y: (h.y + h.height / 2 - stage.y) / stage.height };
}

/** Range inputs cannot be "filled": set the value like a user drag would (React listens to input events). */
async function setRange(page: Page, label: string, value: number) {
  await page.getByLabel(label).evaluate((el: HTMLInputElement, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, String(v));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
}

const usageCount = async () => Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "AiUsageLog"`))[0]!.n);

test("1–8, 12: the photo is visible in the editor, corners / zoom stay exact, the ratio is confirmed, the output and palette come from the product only", async ({ page }) => {
  const usageBefore = await usageCount();
  await createReference(page, "Thảm ngang trong ảnh dọc E2E", 521);
  await page.getByTestId("tab-chuan-hoa").click();

  // 1. The original photo is displayed (not covered by an opaque overlay) before anything can be edited.
  const img = page.getByTestId("region-image");
  await expect(img).toHaveAttribute("data-state", "LOADED");
  await page.getByTestId("method-PERSPECTIVE_QUAD").click();
  const shot = await page.getByTestId("region-stage").screenshot();
  const meta = await sharp(shot).metadata();
  const { data } = await sharp(shot)
    .extract({ left: Math.round(meta.width! * 0.3), top: Math.round(meta.height! * 0.02), width: 4, height: 4 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  // The orange banner of the photo shows through (an opaque green stage would be ≈ #2A5F46).
  expect(data[0]!).toBeGreaterThan(200);
  expect(data[1]!).toBeGreaterThan(70);
  expect(data[2]!).toBeLessThan(80);

  // 6. The photo ratio (1122 × 1402 ≈ 0.80) is NOT used: the product ratio must be confirmed first.
  await expect(page.getByTestId("aspect-needed")).toBeVisible();
  await expect(page.getByTestId("region-preview")).toBeDisabled();
  await expect(page.getByTestId("region-confirm")).toBeDisabled();
  await expect(page.getByTestId("geometry-problem")).toContainText("tỷ lệ ảnh chụp không phải tỷ lệ sản phẩm");

  // 2. Drag the four corners onto the rug corners (a few pixels inside the edge).
  const IN = 8;
  await dragHandleTo(page, "c0", { x: RUG.x + IN, y: RUG.y + IN });
  await dragHandleTo(page, "c1", { x: RUG.x + RUG.w - IN, y: RUG.y + IN });
  await dragHandleTo(page, "c2", { x: RUG.x + RUG.w - IN, y: RUG.y + RUG.h - IN });
  await dragHandleTo(page, "c3", { x: RUG.x + IN, y: RUG.y + RUG.h - IN });
  const c2 = await handleNorm(page, "c2");
  expect(Math.abs(c2.x - (RUG.x + RUG.w - IN) / 1122)).toBeLessThan(0.01);
  expect(Math.abs(c2.y - (RUG.y + RUG.h - IN) / 1402)).toBeLessThan(0.01);

  // 3. Zoom (and the pan mode) never shift the stored coordinates.
  await setRange(page, "Zoom", 2);
  await page.getByTestId("pan-toggle").check();
  const zoomed = await handleNorm(page, "c2");
  expect(Math.abs(zoomed.x - c2.x)).toBeLessThan(0.005);
  expect(Math.abs(zoomed.y - c2.y)).toBeLessThan(0.005);
  await page.getByTestId("pan-toggle").uncheck();
  await setRange(page, "Zoom", 1);

  // Custom ratio 160 × 86.67 cm ≈ 1.85 (the real rug), never the 0.80 of the photo.
  await page.getByTestId("aspect-custom-w").fill("960");
  await page.getByTestId("aspect-custom-h").fill("520");
  await page.getByTestId("aspect-custom-apply").click();
  await expect(page.getByTestId("aspect-chosen")).toContainText("1.85");

  // 4. The flattening preview reflects the actual processing (same geometry code): landscape output of the rug.
  await page.getByTestId("region-preview").click();
  const preview = page.getByTestId("region-preview-image");
  await expect(preview).toBeVisible();
  const ratio = await preview.evaluate((el: HTMLImageElement) => el.naturalWidth / el.naturalHeight);
  expect(Math.abs(ratio - 1.85)).toBeLessThan(0.03);

  await page.getByTestId("region-confirm").check();
  await page.getByTestId("region-process").click();
  // 8 (auto advance): saving moves to the DNA tab; nothing is analysed automatically.
  await expect(page.getByTestId("panel-dna")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Chưa có phân tích nào cho ảnh này.")).toBeVisible();

  // 7. The preferred image is the normalized one; the original stays available.
  await page.getByTestId("tab-tong-quan").click();
  await expect(page.getByTestId("normalized-image")).toBeVisible();
  await page.getByTestId("view-ORIGINAL").click();
  await expect(page.getByTestId("view-ORIGINAL")).toBeVisible();

  // 8. Product palette = product pixels only (rug blue + yellow motif); no floor brown, no banner orange.
  const product = page.getByTestId("product-palette");
  await expect(product).toHaveAttribute("data-origin", "PRODUCT_REGION");
  const hexes = await product.locator("span[title]").evaluateAll((els) => els.map((e) => e.getAttribute("title")!.split(" ")[0]!.toUpperCase()));
  const near = (hex: string, target: [number, number, number]) => {
    const n = parseInt(hex.slice(1), 16);
    return Math.abs((n >> 16) - target[0]) + Math.abs(((n >> 8) & 255) - target[1]) + Math.abs((n & 255) - target[2]) < 60;
  };
  expect(hexes.some((h) => near(h, [0x2e, 0x5f, 0xa8]))).toBe(true);
  expect(hexes.some((h) => near(h, [0x8c, 0x6e, 0x50]))).toBe(false);
  expect(hexes.some((h) => near(h, [0xff, 0x6a, 0x00]))).toBe(false);

  // 13. History keeps the version and the measured palette.
  await page.getByTestId("tab-lich-su").click();
  await expect(page.getByTestId("normalization-history")).toContainText("Đang hiển thị");
  await expect(page.getByTestId("palette-history")).toContainText("Màu vùng sản phẩm");

  // 12. No AI usage was recorded by loading, selecting, flattening, measuring colours or switching tabs.
  expect(await usageCount()).toBe(usageBefore);
});

test("1. an image that cannot be loaded shows an error with retry, never an empty stage that can be confirmed", async ({ page }) => {
  await createReference(page, "Ảnh lỗi tải E2E", 522);
  // Simulate an expired / refused signed URL for the editor image only.
  await page.route(/\/storage\/v1\/object\/sign\/homies-previews\/.*/, (route) => route.fulfill({ status: 400, body: "expired" }));
  await page.reload();
  await page.getByTestId("tab-chuan-hoa").click();
  await expect(page.getByTestId("region-image-error")).toBeVisible();
  await expect(page.getByTestId("region-image-retry")).toBeVisible();
  await expect(page.getByTestId("region-confirm")).toBeDisabled();
  await expect(page.getByTestId("region-preview")).toBeDisabled();
  await expect(page.getByTestId("handle-c0")).toHaveCount(0);
  // Retry fetches a fresh signed URL; once the storage answers again, the photo is shown and editable.
  await page.unroute(/\/storage\/v1\/object\/sign\/homies-previews\/.*/);
  await page.getByTestId("region-image-retry").click();
  await expect(page.getByTestId("region-image")).toHaveAttribute("data-state", "LOADED");
  await expect(page.getByTestId("region-image-error")).toHaveCount(0);
});

test("9–11: five tabs keep unsaved input, the overview has no stretched blank area, the DNA comparison shows changed fields only", async ({ page }) => {
  await createReference(page, "Tab và so sánh E2E", 523);

  // 10. Five tabs, one visible panel at a time, ?tab= kept in the URL, no navigation.
  const tabs = ["tong-quan", "chuan-hoa", "dna", "danh-gia", "lich-su"];
  await expect(page.getByTestId("reference-tabs").getByRole("tab")).toHaveCount(5);
  for (const t of tabs) {
    await page.getByTestId(`tab-${t}`).click();
    await expect(page.getByTestId(`panel-${t}`)).toBeVisible();
    for (const o of tabs.filter((x) => x !== t)) await expect(page.getByTestId(`panel-${o}`)).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`tab=${t}`));
  }
  // Unsaved input survives switching tabs (panels stay mounted).
  await page.getByTestId("tab-danh-gia").click();
  await page.getByLabel("Nhận xét chuyên gia").fill("Ghi chú chưa lưu");
  await page.getByTestId("tab-dna").click();
  await page.getByTestId("tab-danh-gia").click();
  await expect(page.getByLabel("Nhận xét chuyên gia")).toHaveValue("Ghi chú chưa lưu");
  // A reload reopens the same tab.
  await page.reload();
  await expect(page.getByTestId("panel-danh-gia")).toBeVisible();

  // 9. Overview: opening the edit form never stretches the image card (align start, no blank area).
  await page.getByTestId("tab-tong-quan").click();
  await page.getByText("Chỉnh sửa thông tin / phân loại").click();
  const card = (await page.getByTestId("overview-image").boundingBox())!;
  const content = (await page.getByTestId("overview-image").locator(":scope > div").boundingBox())!;
  expect(card.height - content.height).toBeLessThan(4);
  // 7 (scope): print checks are hidden; origin / rights and commercial verification remain.
  await expect(page.getByTestId("panel-tong-quan")).not.toContainText("Kiểm tra in ấn");
  await expect(page.getByTestId("panel-tong-quan")).toContainText("Nguồn gốc / quyền sử dụng");
  await expect(page.getByTestId("panel-tong-quan")).toContainText("Xác minh thương mại");
  // Whole-photo colours are never presented as product colours.
  await expect(page.getByTestId("product-palette")).toHaveCount(0);

  // 11. DNA comparison (MOCK analysis, labelled, free): only changed fields by default.
  await page.getByTestId("tab-dna").click();
  await page.getByTestId("dna-provider").selectOption("MOCK");
  await page.getByTestId("dna-run").click();
  const compare = page.getByTestId("dna-compare");
  await expect(compare).toBeVisible({ timeout: 20_000 });
  const changed = Number((await page.getByTestId("dna-changed-count").innerText()).split(" ")[0]);
  const rows = compare.locator('[data-testid^="dna-row-"]');
  await expect(rows).toHaveCount(changed);
  await expect(compare.locator('[data-changed="false"]')).toHaveCount(0);
  // The user's title is changed by the proposal but never pre-selected.
  await expect(page.getByLabel("Áp dụng trường title")).not.toBeChecked();
  await page.getByTestId("dna-select-changed").click();
  for (const box of await rows.locator('input[type="checkbox"]').all()) await expect(box).toBeChecked();
  await page.getByTestId("dna-select-none").click();
  await expect(page.getByTestId("dna-apply")).toBeDisabled();
  await page.getByTestId("dna-show-unchanged").check();
  expect(await rows.count()).toBeGreaterThanOrEqual(changed);
  // Long values get a full-width textarea, never a narrow column.
  const notes = page.getByTestId("dna-edit-notes");
  if (await notes.count()) expect((await notes.boundingBox())!.width).toBeGreaterThan(250);
  // The proposed palette is labelled as a whole-photo measurement (no normalization yet).
  await expect(page.getByTestId("dna-palette-origin")).toContainText("toàn ảnh nguồn");
});
