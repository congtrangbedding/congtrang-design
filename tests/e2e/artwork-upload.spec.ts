import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import sharp from "sharp";
import { rawQuery } from "../helpers/supabase-test";

config({ path: ".env.supabase-local", override: true, quiet: true });

/**
 * V1.4 PT-01.1 — Artwork Upload component on "Sản xuất bộ ảnh" (LOCAL stack): styled dropzone (no native file text),
 * drag & drop, file picker, real size / ratio, compatibility state, replace, remove, read error + retry, Kho Artwork
 * picker (search, empty state), reload. Nothing is uploaded or stored; no AI request.
 */
const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 179, g: 18, b: 31 } } }).png().toBuffer();
const count = async (sql: string) => Number((await rawQuery<{ n: string }>(sql))[0]!.n);

test("Artwork input: drag & drop, picker, ratio, compatibility, replace, remove, error + retry, Kho Artwork", async ({ page }) => {
  test.setTimeout(120_000);
  const before = { usage: await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`), objects: await count(`SELECT count(*)::text AS n FROM storage.objects`) };
  await page.goto("/smart-template");
  const box = page.getByTestId("production-step-1");
  await expect(box.getByTestId("artwork-dropzone")).toBeVisible();
  await expect(box.getByTestId("artwork-dropzone")).toContainText("Nạp Artwork");
  await expect(box.getByTestId("artwork-dropzone")).toContainText("Kéo thả ảnh hoặc chọn từ máy tính");
  await expect(box.getByTestId("artwork-dropzone")).toContainText("PNG / JPG / WebP");
  await expect(box.getByTestId("artwork-pick")).toHaveText(/Chọn Artwork/);
  await expect(box.getByTestId("artwork-library-open")).toHaveText(/Chọn từ Kho Artwork/);
  await expect(box.getByTestId("artwork-file")).not.toBeVisible(); // no native "Choose file / No file chosen"

  // Drag & drop a 1800 × 1200 artwork.
  const b64 = (await png(1800, 1200)).toString("base64");
  const dt = await page.evaluateHandle((data) => {
    const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const d = new DataTransfer();
    d.items.add(new File([bin], "xuan-phu-quy.png", { type: "image/png" }));
    return d;
  }, b64);
  await box.getByTestId("artwork-upload").dispatchEvent("drop", { dataTransfer: dt });
  await expect(box.getByTestId("artwork-preview")).toBeVisible();
  await expect(box.getByTestId("artwork-name")).toHaveText("xuan-phu-quy.png");
  await expect(box.getByTestId("artwork-source")).toContainText("Máy tính");
  await expect(box.getByTestId("artwork-size")).toHaveText("1800 × 1200 px");
  await expect(box.getByTestId("artwork-ratio")).toContainText("Ngang 3:2");
  await expect(box.getByTestId("artwork-status")).toHaveText("Đã sẵn sàng");
  await expect(box.getByTestId("artwork-compat")).toHaveText("Chưa có Template đã lưu để kiểm tra");
  const thumb = (await box.getByTestId("artwork-thumb").boundingBox())!;
  expect(thumb.width / thumb.height).toBeCloseTo(1.5, 1); // not stretched
  await expect(box.getByTestId("production-next")).toContainText("chưa triển khai");

  // Replace with the picker (square), then remove.
  await box.getByTestId("artwork-replace").click();
  await box.getByTestId("artwork-file").setInputFiles({ name: "vuong.png", mimeType: "image/png", buffer: await png(1000, 1000) });
  await expect(box.getByTestId("artwork-name")).toHaveText("vuong.png");
  await expect(box.getByTestId("artwork-ratio")).toContainText("Vuông 1:1");
  await box.getByTestId("artwork-remove").click();
  await expect(box.getByTestId("artwork-dropzone")).toBeVisible();

  // Unreadable file → clear error + retry.
  await box.getByTestId("artwork-file").setInputFiles({ name: "hong.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
  await expect(box.getByTestId("artwork-error")).toContainText("Không đọc được ảnh");
  await box.getByTestId("artwork-retry").click();
  await expect(box.getByTestId("artwork-error")).toBeVisible();
  await box.getByTestId("artwork-file").setInputFiles({ name: "ok.webp", mimeType: "image/webp", buffer: await sharp(await png(1600, 1200)).webp().toBuffer() });
  await expect(box.getByTestId("artwork-ratio")).toContainText("Ngang 4:3");
  await expect(box.getByTestId("artwork-error")).toHaveCount(0);

  // Kho Artwork picker: opens, searches, empty state on this test stack, closes with Escape.
  await box.getByTestId("artwork-remove").click();
  await box.getByTestId("artwork-library-open").click();
  await expect(page.getByTestId("artwork-library")).toBeVisible();
  await page.getByTestId("artwork-library-search").fill("xuân");
  await expect(page.getByTestId("artwork-library-empty")).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("artwork-library")).toHaveCount(0);

  // Reload: clean empty state, no error.
  await page.reload();
  await expect(page.getByTestId("production-step-1").getByTestId("artwork-dropzone")).toBeVisible();
  expect(await count(`SELECT count(*)::text AS n FROM "AiUsageLog"`)).toBe(before.usage);
  expect(await count(`SELECT count(*)::text AS n FROM storage.objects`)).toBe(before.objects); // nothing uploaded
});
