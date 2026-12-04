import { expect, test, type Page } from "@playwright/test";
import { config } from "dotenv";
import sharp from "sharp";
import { rawQuery } from "../helpers/supabase-test";

config({ path: ".env.supabase-local", override: true, quiet: true });

/**
 * Phase 05.3 — Smart Artwork Extractor V2.0 UX acceptance (§25). Synthetic tilted round rug on a floor with a marketplace
 * banner; local processing only (no AI request is made anywhere in this file).
 */
const W = 1200;
const H = 1000;
async function tiltedRoundRug(seed: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#8C6E50"/>
    <rect width="${W}" height="110" fill="#FF6A00"/><text x="30" y="80" font-size="60" fill="#fff">SALE ${seed}</text>
    <g transform="translate(600 560) rotate(25) scale(1 0.72) rotate(-25)"><circle r="300" fill="#F4EFE6"/>
    <circle r="170" fill="none" stroke="#1F4E3D" stroke-width="14"/><rect x="60" y="-160" width="60" height="60" fill="#C8102E"/>
    <rect x="-120" y="80" width="240" height="34" fill="#203A8F"/></g></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}
async function createReference(page: Page, title: string, seed: number) {
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: `round-${seed}.jpg`, mimeType: "image/jpeg", buffer: await tiltedRoundRug(seed) });
  await page.getByLabel("Tên tham chiếu").fill(title);
  await page.getByLabel("Dòng sản phẩm").selectOption("SEASONAL");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  await page.getByTestId("new-reference-card").click();
  await expect(page).toHaveURL(/\/bo-nho\/[a-z0-9-]+$/);
  await page.getByTestId("tab-chuan-hoa").click();
}
const usage = async () => Number((await rawQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "AiUsageLog"`))[0]!.n);

test("V2.0 UX: fit to viewport, auto detection draft, live preview, overlay, collapsed advanced, sticky bar, one confirmation → DNA tab, thumbnail + product palette, no AI", async ({ page }) => {
  const before = await usage();
  await createReference(page, "Merry Christmas – Đàn hươu giữa vòng tuyết (E2E)", 531);

  // 1–3. Full source visible, no inner scrolling in fit mode, every handle inside the viewport box.
  await expect(page.getByTestId("region-image")).toHaveAttribute("data-state", "LOADED");
  const viewport = page.getByTestId("region-viewport");
  await expect(viewport).toHaveAttribute("data-fit", "true");
  const scroll = await viewport.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth }));
  expect(scroll.sh).toBeLessThanOrEqual(scroll.ch + 1);
  expect(scroll.sw).toBeLessThanOrEqual(scroll.cw + 1);
  const vb = (await viewport.boundingBox())!;
  expect(vb.height).toBeLessThan(900 * 0.75); // the whole photo fits the screen (1440 × 900)

  // 13. Smart detection after load: a rotated ellipse proposed as a draft (shape suggestion, not a confirmation).
  await expect(page.getByTestId("auto-detection")).toBeVisible();
  for (const k of ["e-c", "e-a", "e-b"]) {
    const hb = (await page.getByTestId(`handle-${k}`).boundingBox())!;
    expect(hb.x).toBeGreaterThanOrEqual(vb.x - 8);
    expect(hb.y).toBeGreaterThanOrEqual(vb.y - 8);
    expect(hb.x + hb.width).toBeLessThanOrEqual(vb.x + vb.width + 8);
    expect(hb.y + hb.height).toBeLessThanOrEqual(vb.y + vb.height + 8);
  }
  // 10. Advanced settings are collapsed (AI suggestion, save-only, flat upload inside).
  await expect(page.getByTestId("advanced")).not.toHaveAttribute("open", "");
  await expect(page.getByTestId("detect-run")).toBeHidden();
  await expect(page.getByTestId("manual-variant-upload")).toBeHidden();

  // 7. Shape-specific processing: the user confirms ROUND → square canvas, affine approximation (honestly labelled).
  await page.getByTestId("shape-ROUND").click();
  await page.getByTestId("round-mode-AFFINE").click();
  const img = page.getByTestId("region-preview-image");
  await expect(img).toBeVisible();
  await expect(page.getByTestId("qc-method")).toContainText("ROUND_AFFINE_APPROXIMATION");
  await expect(page.getByTestId("qc-ratio")).toContainText("1.00");
  await expect(page.getByTestId("qc-cost")).toContainText("0 đ");
  await expect(page.getByTestId("qc-status")).toHaveAttribute("data-status", "INSUFFICIENT_EVIDENCE");

  // 6. Live preview follows the selection (debounced; real processed pixels).
  const first = await img.getAttribute("src");
  // In fit mode the whole photo is ~62 % of the screen: centred, no handle sits under the sticky action bar.
  await page.getByTestId("region-stage").evaluate((el) => el.scrollIntoView({ block: "center" }));
  const stage = (await page.getByTestId("region-stage").boundingBox())!;
  const hb = (await page.getByTestId("handle-e-b").boundingBox())!;
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + hb.width / 2 - stage.width * 0.01, hb.y + hb.height / 2 - stage.height * 0.01, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => img.getAttribute("src")).not.toBe(first);
  await page.getByTestId("region-undo").click();

  // 9. Review overlay on / off (never part of the output).
  await expect(page.getByTestId("qc-overlay")).toBeVisible();
  await expect(page.getByTestId("circle-guide")).toBeAttached();
  await page.getByTestId("overlay-toggle").uncheck();
  await expect(page.getByTestId("qc-overlay")).toHaveCount(0);
  await page.getByTestId("overlay-toggle").check();

  // 4. Zoom / fit: zooming never moves the stored coordinates.
  const centre = async () => {
    const s = (await page.getByTestId("region-stage").boundingBox())!;
    const c = (await page.getByTestId("handle-e-c").boundingBox())!;
    return { x: (c.x + c.width / 2 - s.x) / s.width, y: (c.y + c.height / 2 - s.y) / s.height };
  };
  const c0 = await centre();
  await page.getByTestId("zoom-in").click();
  await page.getByTestId("zoom-in").click();
  await expect(viewport).toHaveAttribute("data-fit", "false");
  const c1 = await centre();
  expect(Math.abs(c1.x - c0.x)).toBeLessThan(0.005);
  expect(Math.abs(c1.y - c0.y)).toBeLessThan(0.005);
  await page.getByTestId("zoom-out").click();
  await page.getByTestId("zoom-out").click();
  await page.getByTestId("zoom-out").click(); // below the natural size is allowed
  await page.getByTestId("zoom-fit").click();

  // 12. Sticky action bar stays on screen.
  await page.getByTestId("section-shape").scrollIntoViewIfNeeded();
  const bar = (await page.getByTestId("normalize-action-bar").boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(900 + 1);

  // 11. One confirmation: acceptance of the limitation, then save → DNA tab (nothing analysed automatically).
  await expect(page.getByTestId("region-process")).toBeDisabled();
  await page.getByTestId("region-confirm").check();
  await page.getByTestId("region-process").click();
  await expect(page.getByTestId("panel-dna")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Chưa có phân tích nào cho ảnh này.")).toBeVisible();

  // 13–14, 17–18. Preferred image, product-only palette, original kept, versions kept.
  await page.getByTestId("tab-tong-quan").click();
  await expect(page.getByTestId("normalized-image")).toBeVisible();
  await expect(page.getByTestId("product-palette")).toHaveAttribute("data-origin", "PRODUCT_REGION");
  const hexes = await page.getByTestId("product-palette").locator("span[title]").evaluateAll((els) => els.map((e) => e.getAttribute("title")!.split(" ")[0]!.toUpperCase()));
  const near = (hex: string, t: [number, number, number]) => {
    const n = parseInt(hex.slice(1), 16);
    return Math.abs((n >> 16) - t[0]) + Math.abs(((n >> 8) & 255) - t[1]) + Math.abs((n & 255) - t[2]) < 60;
  };
  expect(hexes.some((h) => near(h, [0x8c, 0x6e, 0x50]))).toBe(false);
  expect(hexes.some((h) => near(h, [0xff, 0x6a, 0x00]))).toBe(false);
  await page.getByTestId("view-ORIGINAL").click();
  await page.getByTestId("tab-lich-su").click();
  await expect(page.getByTestId("normalization-history")).toContainText("ROUND_AFFINE_APPROXIMATION");
  await expect(page.getByTestId("history-qc-status")).toContainText("bạn đã chấp nhận giới hạn");
  await page.goto("/bo-nho");
  await expect(page.getByRole("listitem").filter({ hasText: "Đàn hươu giữa vòng tuyết (E2E)" }).getByTestId("card-labels")).toContainText("Đã chuẩn hóa");
  // 16. No AI request of any kind.
  expect(await usage()).toBe(before);
});

test("V2.0: an INVALID result (boundary pushed outside the photo) can never be saved; the selection is kept", async ({ page }) => {
  await createReference(page, "Biên ngoài ảnh (E2E)", 532);
  await page.getByTestId("shape-ROUND").click();
  await page.getByTestId("advanced").locator("summary").click();
  await page.getByTestId("ellipse-cx").fill("0.02");
  await expect(page.getByTestId("qc-status")).toHaveAttribute("data-status", "INVALID");
  await expect(page.getByTestId("region-confirm")).toBeDisabled();
  await expect(page.getByTestId("region-process")).toBeDisabled();
  await expect(page.getByTestId("ellipse-cx")).toHaveValue("0.020");
});

test("V2.0 rectangle: width × height updates the ratio automatically (60 × 40 = 1.50), square is 1:1 without asking", async ({ page }) => {
  await createReference(page, "Ratio tự động (E2E)", 533);
  await page.getByTestId("shape-RECTANGLE").click();
  await expect(page.getByTestId("aspect-needed")).toBeVisible();
  await page.getByTestId("aspect-custom-w").fill("60");
  await page.getByTestId("aspect-custom-h").fill("40");
  await expect(page.getByTestId("aspect-chosen")).toContainText("1.50");
  await page.getByTestId("shape-SQUARE").click();
  await expect(page.getByTestId("aspect-chosen")).toContainText("1.00");
  await page.getByTestId("shape-OVAL").click();
  await expect(page.getByTestId("qc-method")).toContainText("OVAL");
  await expect(page.getByTestId("qc-ratio")).not.toContainText("1.00 (");
});
