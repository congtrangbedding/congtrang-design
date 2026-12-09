import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import sharp from "sharp";
import { rawQuery } from "../helpers/supabase-test";

config({ path: ".env.supabase-local", override: true, quiet: true });

/**
 * V1.4 PT-01 — Template Editor MVP (LOCAL stack, synthetic images): pack image → Master Template → editor → drag a corner
 * → test artwork → preview (before / after) → save v1 → reload restores → stored test render → "Đạt" → overview says
 * "Sẵn sàng làm Template". The pack image file is unchanged; no AI request.
 */
const count = async (sql: string, p: unknown[] = []) => Number((await rawQuery<{ n: string }>(sql, p))[0]!.n);
const photo = () => {
  const s = 1254;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}"><rect width="${s}" height="${s}" fill="#ECE0CE"/>
    <rect x="300" y="160" width="650" height="80" fill="#461E14"/>
    <rect x="100" y="528" width="1020" height="545" rx="35" fill="#141414"/>
    <rect x="105" y="533" width="505" height="535" fill="#50505A"/><rect x="610" y="533" width="505" height="535" fill="#D7CDBE"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
};
const artwork = () =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1000"><rect width="1800" height="1000" fill="#B3121F"/><circle cx="900" cy="500" r="300" fill="#F2C14E"/></svg>`)).png().toBuffer();

test("Template Editor: corners → preview → save → reload restores → test render → ready as template", async ({ page }) => {
  test.setTimeout(180_000);
  const usage = await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`);
  const bytes = await photo();

  await page.goto("/smart-template/chat-lieu/SILICON?tab=bo-anh");
  await page.getByTestId("pack-create-theme").selectOption("NEUTRAL");
  await page.getByTestId("pack-create-name").fill("Silicon Template (E2E)");
  await page.getByTestId("pack-create-submit").click();
  await expect(page.getByTestId("pack-workspace")).toBeVisible();
  // After creation the page navigates to ?pack=… and re-renders: wait until it is settled, then stage the file.
  await page.waitForURL(/pack=/);
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await page.getByTestId("pack-files").setInputFiles({ name: "S06-dimensions.png", mimeType: "image/png", buffer: bytes });
    await expect(page.getByTestId("pack-upload-save")).toHaveText(/Lưu 1 ảnh/, { timeout: 2_000 });
    await page.getByTestId("pack-upload-save").click({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await expect(page.getByTestId("pack-summary-images")).toHaveText("1/8", { timeout: 30_000 });

  // Master Template tab lists the pack; F06 has no template yet.
  await page.goto("/smart-template/master-template");
  const pack = page.getByTestId("template-pack").filter({ hasText: "Silicon Template (E2E)" });
  const f06 = pack.getByTestId("template-slot-F06");
  await expect(f06.getByTestId("status-mapped")).toHaveText("Chưa thiết lập vùng");
  await f06.getByTestId("open-template-editor").click();
  await expect(page.getByTestId("template-editor")).toBeVisible();
  await expect(page.getByTestId("template-state")).toContainText("Chưa có Template");
  // PT-01.2: manual tools live in "Thiết lập nâng cao" (closed by default).
  await expect(page.getByTestId("tool-QUAD")).toHaveCount(0);
  await expect(page.getByTestId("quad-handle-TL")).toHaveCount(0);
  await page.getByTestId("advanced-toggle").click();
  await expect(page.getByTestId("tool-QUAD")).toBeVisible();

  // Drag the TL corner onto the product corner (100, 528) of 1254 px.
  const svg = page.getByTestId("template-svg");
  const box = (await svg.boundingBox())!;
  const pad = Math.round(1254 * 0.15);
  const toScreen = (x: number, y: number) => ({ x: box.x + ((x + pad) / (1254 + 2 * pad)) * box.width, y: box.y + ((y + pad) / (1254 + 2 * pad)) * box.height });
  const corners: [string, number, number][] = [
    ["TL", 100, 528],
    ["TR", 1120, 528],
    ["BR", 1120, 1073],
    ["BL", 100, 1073],
  ];
  for (const [c, x, y] of corners) {
    const h = (await page.getByTestId(`quad-handle-${c}`).boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    const to = toScreen(x, y);
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
  }
  await page.getByTestId("aspect-from-quad").click();
  await expect(page.getByTestId("product-aspect")).toHaveValue(/^1\.8/);

  // Test artwork + preview (before / after).
  // PT-01.1 STRICT: an exact-ratio artwork (1872 × 1000 ≈ 1.872) is compatible automatically.
  await page.getByTestId("artwork-file").setInputFiles({ name: "exact.png", mimeType: "image/png", buffer: await sharp({ create: { width: 1872, height: 1000, channels: 3, background: { r: 20, g: 90, b: 60 } } }).png().toBuffer() });
  await expect(page.getByTestId("artwork-compat")).toHaveText("Tương thích 1/1 Template");
  await expect(page.getByTestId("template-preview")).toBeEnabled();
  // A 1800 × 1000 artwork (1.8, 3.8 % off) is not compatible: warning, no automatic crop / padding, preview blocked.
  await page.getByTestId("artwork-replace").click();
  await page.getByTestId("artwork-file").setInputFiles({ name: "tet.png", mimeType: "image/png", buffer: await artwork() });
  await expect(page.getByTestId("artwork-name")).toHaveText("tet.png");
  await expect(page.getByTestId("artwork-size")).toHaveText("1800 × 1000 px");
  await expect(page.getByTestId("artwork-compat")).toContainText("Không tương thích");
  await expect(page.getByTestId("strict-warning")).toBeVisible();
  await expect(page.getByTestId("template-preview")).toBeDisabled();
  await page.getByTestId("fit-mode").selectOption("COVER"); // explicit choice by a person
  await page.getByTestId("template-preview").click();
  await expect(page.getByTestId("template-message")).toContainText("0 điểm ảnh ngoài vùng bị thay đổi", { timeout: 30_000 });
  await page.getByTestId("show-before").click();
  await expect(page.getByTestId("quad-outline")).toBeVisible();
  await page.getByTestId("show-after").click();

  // Save v1; reload restores the same corners.
  await page.getByTestId("template-save").click();
  await expect(page.getByTestId("template-message")).toContainText("phiên bản 1", { timeout: 15_000 });
  const saved = (await rawQuery<{ config: { quad: { x: number; y: number }[] } }>(`SELECT config FROM "CommercialPackTemplate" ORDER BY "createdAt" DESC LIMIT 1`))[0]!.config;
  expect(Math.abs(saved.quad[0]!.x - 100 / 1254)).toBeLessThan(0.006);
  expect(Math.abs(saved.quad[2]!.y - 1073 / 1254)).toBeLessThan(0.006);
  await page.reload();
  await expect(page.getByTestId("template-state")).toContainText("Đã lưu: v1");
  await page.getByTestId("advanced-toggle").click();
  await expect(page.getByTestId("quad-handle-TL")).toBeVisible();
  const box2 = (await page.getByTestId("template-svg").boundingBox())!;
  const tl = (await page.getByTestId("quad-handle-TL").boundingBox())!;
  const exp = { x: box2.x + ((100 + pad) / (1254 + 2 * pad)) * box2.width, y: box2.y + ((528 + pad) / (1254 + 2 * pad)) * box2.height };
  expect(Math.abs(tl.x + tl.width / 2 - exp.x)).toBeLessThan(6);
  expect(Math.abs(tl.y + tl.height / 2 - exp.y)).toBeLessThan(6);

  // Stored full-size test render, then "Đạt".
  await page.getByTestId("artwork-file").setInputFiles({ name: "tet.png", mimeType: "image/png", buffer: await artwork() });
  await page.getByTestId("fit-mode").selectOption("COVER");
  await page.getByTestId("store-test-render").click();
  await expect(page.getByTestId("test-render-link")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("render-pass").click();
  await expect(page.getByTestId("render-check").first()).toHaveText("Render Đạt", { timeout: 15_000 });

  // Restore an earlier configuration (edit → v2 → restore v1).
  await page.getByTestId("shading-mode").selectOption("NONE");
  await expect(page.getByTestId("template-state")).toContainText("Có thay đổi chưa lưu");
  await page.getByTestId("template-save").click();
  await expect(page.getByTestId("template-message")).toContainText("phiên bản 2", { timeout: 15_000 });
  await page.getByTestId("template-version").filter({ hasText: "v1" }).getByTestId("template-restore").click();
  await expect(page.getByTestId("template-message")).toContainText("Đã mở cấu hình v1");

  // Overview: v2 is the latest (not render-checked) → not ready; the source file never changed.
  await page.goto("/smart-template/master-template");
  const slot = page.getByTestId("template-pack").filter({ hasText: "Silicon Template (E2E)" }).getByTestId("template-slot-F06");
  await expect(slot.getByTestId("status-mapped")).toHaveText("Vùng Artwork v2");
  await expect(slot.getByTestId("status-render")).toHaveText("Chưa kiểm tra render");
  await expect(slot.getByTestId("status-ready")).toHaveText("Chưa sẵn sàng");
  // The file stored in this test's pack (another spec also uploads an "S06-dimensions.png") is byte-identical.
  const sha = (
    await rawQuery<{ sha256: string }>(
      `SELECT i.sha256 FROM "CommercialImagePackImage" i JOIN "CommercialImagePack" p ON p.id = i."packId" WHERE p.name = 'Silicon Template (E2E)' AND i."originalFilename" = 'S06-dimensions.png'`,
    )
  ).map((r) => r.sha256);
  expect(sha).toEqual([createHash("sha256").update(bytes).digest("hex")]);
  expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(usage);
});
