import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

test.describe.configure({ mode: "serial" });

const TEXTS = ["Phúc lộc đầy nhà", "Xuân về an khang"];

/** Phase 02 prerequisites through the UI (mock only): combo-2 project with an approved brief and prompts. */
async function approvedCombo(page: Page) {
  page.on("dialog", (d) => d.accept());
  await page.goto("/y-tuong/moi");
  await page.getByLabel("Tên dự án").fill("Studio E2E");
  await page.getByLabel("Dòng sản phẩm").selectOption("SEASONAL");
  await page.getByLabel("Chủ đề thiết kế").fill("Dê con chúc Tết");
  await page.getByLabel("Loại sản phẩm").selectOption("COMBO_2");
  await page.getByLabel(/Chữ tiếng Việt chính xác/).fill(TEXTS.join("\n"));
  await page.getByRole("button", { name: "Tạo dự án" }).click();
  await expect(page).toHaveURL(/\/y-tuong\/[0-9a-f-]+\?buoc=2/);
  await page.getByRole("link", { name: /So sánh ý tưởng/ }).click();
  await page.getByRole("button", { name: "Tạo 3 ý tưởng" }).click();
  const cards = page.getByTestId("concept-card");
  await expect(cards).toHaveCount(3);
  await cards.first().getByRole("button", { name: "Chọn ý tưởng này" }).click();
  await expect(cards.first().getByText("Đã chọn")).toBeVisible();
  await page.getByRole("link", { name: /Master Design Brief/ }).click();
  await page.getByRole("button", { name: "Tạo brief" }).click();
  await page.getByTestId("approve-brief").getByRole("button", { name: "Duyệt brief này" }).click();
  await expect(page.getByTestId("brief-status")).toHaveText("Đã duyệt");
  await page.getByRole("link", { name: /Prompt tạo Artwork/ }).click();
  await page.getByRole("button", { name: "Tạo prompt cho từng artwork" }).click();
  await expect(page.getByTestId("artwork-prompts")).toHaveCount(2);
}

test("Artwork Studio: confirm → mock candidates → manual import → blind compare → text layer → signature → review hand-off", async ({ page }) => {
  test.setTimeout(240_000);
  await approvedCombo(page);

  // Step 1 — approved brief list
  await page.goto("/studio");
  await page.getByTestId("studio-project").filter({ hasText: "Studio E2E" }).click();
  await expect(page.getByTestId("studio-title")).toHaveText("Studio E2E");
  await expect(page.getByTestId("plan-tabs").getByRole("link")).toHaveCount(2);
  await expect(page.getByTestId("missing-artworks")).toContainText("-A01");
  await expect(page.getByTestId("missing-artworks")).toContainText("-A02");

  // Step 2 — confirmation (all four checks required)
  await expect(page.getByTestId("exact-text")).toContainText(TEXTS[0]!);
  const form = page.getByTestId("confirm-form");
  await form.getByRole("button", { name: "Xác nhận và sang bước 3" }).click();
  await expect(form.getByText(/xác nhận đủ/)).toBeVisible();
  for (const l of ["Chữ tiếng Việt chính xác", "Tỉ lệ và kích thước", /Câu chuyện, phong cách/, "Ảnh tham chiếu đã chọn"]) await form.getByLabel(l).check();
  await form.getByRole("button", { name: "Xác nhận và sang bước 3" }).click();
  await expect(page).toHaveURL(/buoc=3/);

  // Step 3 — single provider (mock), estimate shown before execution
  const base = new URL(page.url());
  await page.goto(`${base.pathname}${base.search}&mode=SINGLE&provider=MOCK&count=2`);
  await expect(page.getByTestId("estimate-total")).toHaveText("0 VND");
  await page.getByTestId("create-job-form").getByRole("button", { name: "Tạo phương án" }).click();

  // Step 4 — the runner executes bounded steps automatically
  await expect(page).toHaveURL(/buoc=4/);
  await expect(page.getByTestId("attempts-table").getByText("Thành công")).toHaveCount(2, { timeout: 60_000 });

  // Manual import of an externally generated image (0 VND API cost)
  await page.goto(`${base.pathname}${base.search}&mode=MANUAL`);
  await expect(page.getByTestId("manual-prompt")).toContainText(TEXTS[0]!);
  const file = await sharp({ create: { width: 1536, height: 1024, channels: 3, background: "#B3121B" } }).png().toBuffer();
  const up = page.getByTestId("manual-upload-form");
  await up.locator('input[type="file"]').setInputFiles({ name: "chatgpt.png", mimeType: "image/png", buffer: file });
  await up.getByRole("button", { name: "Tải ảnh thủ công" }).click();
  await expect(up.getByText(/Đã lưu 1 phương án \(chi phí API 0 VND\)/)).toBeVisible();

  // Step 5 — gallery, blind comparison, side-by-side
  await page.getByRole("link", { name: /So sánh & chỉnh sửa/ }).click();
  const gallery = page.getByTestId("candidate-gallery");
  await expect(gallery.getByTestId("candidate-card")).toHaveCount(3);
  await page.getByTestId("blind-toggle").click();
  await expect(gallery.getByTestId("candidate-name").first()).toHaveText("Phương án #1");
  await expect(gallery).not.toContainText("Mock (thử nghiệm)");
  await gallery.getByTestId("compare-toggle").nth(0).click();
  await expect(gallery.getByTestId("compare-toggle").nth(0)).toHaveText("Bỏ so sánh");
  await gallery.getByTestId("compare-toggle").nth(2).click();
  await expect(gallery.getByTestId("compare-toggle").nth(2)).toHaveText("Bỏ so sánh");
  await expect(page.getByTestId("side-by-side").getByTestId("candidate-meta")).toHaveCount(2);
  await expect(page.getByTestId("side-by-side")).toContainText("Ẩn (so sánh ẩn danh)");

  // Detail: full-screen preview, technical check, text layer, signature
  await gallery.getByTestId("open-candidate").first().click();
  const detail = page.getByTestId("candidate-detail");
  await detail.getByTestId("main-preview").click();
  await expect(page.getByTestId("image-lightbox")).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
  await expect(detail.getByTestId("technical-check")).toContainText("Đạt kiểm tra cơ bản");

  const tl = detail.getByTestId("text-layer-form");
  await tl.getByLabel(/Nội dung chữ/).fill("Phúc lộc\nđầy nhà");
  await tl.getByRole("button", { name: "Xem trước" }).click();
  await expect(tl.getByTestId("derivative-preview")).toBeVisible();
  await tl.getByRole("button", { name: "Lưu lớp chữ" }).click();
  await expect(tl.getByText(/Đã lưu phiên bản mới v2/)).toBeVisible();
  await expect(detail.getByTestId("version-history").locator("li")).toHaveCount(2);

  const sig = detail.getByTestId("signature-form");
  await sig.getByRole("button", { name: "Xem trước" }).click();
  await expect(sig.getByTestId("derivative-preview")).toBeVisible();
  await sig.getByRole("button", { name: "Lưu chữ ký" }).click();
  await expect(sig.getByText(/chưa có chữ HOMIES/)).toBeVisible();
  await sig.getByLabel(/ảnh chưa có chữ HOMIES/).check();
  await sig.getByRole("button", { name: "Lưu chữ ký" }).click();
  await expect(sig.getByText(/Đã lưu phiên bản mới v3/)).toBeVisible();
  await expect(detail.getByTestId("version-history").locator("li")).toHaveCount(3);

  // Decisions: shortlist, then hand off to Phase 04 review with a reason
  const actions = detail.getByTestId("candidate-actions");
  await actions.getByTestId("action-SHORTLIST").getByRole("button").click();
  await expect(actions.getByText("Danh sách chọn", { exact: true })).toBeVisible();
  await actions.getByTestId("action-SELECT_FOR_REVIEW").getByLabel(/Lý do/).fill("Màu đẹp, chữ đúng");
  await actions.getByTestId("action-SELECT_FOR_REVIEW").getByRole("button").click();
  await expect(actions.getByText("Chờ kiểm duyệt (GĐ 04)", { exact: true })).toBeVisible();
  await expect(detail.getByTestId("selection-events")).toContainText("SELECT_FOR_REVIEW: Màu đẹp, chữ đúng");

  // The other artwork of the combo is still tracked as missing.
  await expect(page.getByTestId("missing-artworks")).toContainText("-A02");
  await expect(page.getByTestId("covered-count")).toHaveText("1/2");
});

test("settings show image providers and storage without exposing keys", async ({ page }) => {
  await page.goto("/cai-dat");
  const status = page.getByTestId("image-provider-status");
  await expect(status).toContainText("Thủ công (ChatGPT / Gemini)");
  await expect(status).toContainText("OpenAI Image");
  await expect(status).toContainText("Gemini Image");
  await expect(page.getByTestId("storage-status")).toContainText("homies-candidates: riêng tư");
  const html = await page.content();
  expect(html).not.toMatch(/sk-[A-Za-z0-9]{10,}/);
  expect(html).not.toContain("sb_secret_");
});
