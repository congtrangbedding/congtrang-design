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
  await expect(actions.getByText("Chờ kiểm duyệt", { exact: true })).toBeVisible();
  await expect(detail.getByTestId("selection-events")).toContainText("SELECT_FOR_REVIEW: Màu đẹp, chữ đúng");

  // The other artwork of the combo is still tracked as missing.
  await expect(page.getByTestId("missing-artworks")).toContainText("-A02");
  await expect(page.getByTestId("covered-count")).toHaveText("1/2");
});

test("Quality control: technical QC → human checks → hidden AI (mock) → founder evaluation → approval → knowledge", async ({ page }) => {
  test.setTimeout(180_000);
  page.on("dialog", (d) => d.accept());
  await page.goto("/studio");
  await page.getByTestId("studio-project").filter({ hasText: "Studio E2E" }).click();
  await page.getByRole("link", { name: /Kiểm duyệt & phê duyệt/ }).click();
  await expect(page).toHaveURL(/buoc=6/);
  const ws = page.getByTestId("quality-workspace");
  await expect(ws.getByTestId("qc-title")).toContainText("v3");
  await expect(ws.getByTestId("gate-blockers")).toContainText("Chưa chạy kiểm tra kỹ thuật");
  await expect(ws.getByTestId("thumbnail-preview").locator("img")).toHaveCount(3);

  // Deterministic technical QC on the actual stored image.
  await ws.getByTestId("qc-run").getByRole("button", { name: "Kiểm tra kỹ thuật" }).click();
  await expect(ws.getByTestId("qc-aspect_ratio")).toContainText("Đạt");
  await expect(ws.getByTestId("qc-exact_text")).toContainText("Cần người kiểm tra");
  await expect(ws.getByTestId("qc-homies_signature")).toContainText("Đạt");
  await expect(ws.getByTestId("qc-print_physical")).toContainText("Chưa kiểm tra");

  // Independent mode: AI evaluation (MOCK) runs but its scores stay hidden.
  await page.getByTestId("independent-toggle").click();
  await expect(page).toHaveURL(/doclap=1/);
  await ws.getByTestId("ai-eval-form").getByRole("button", { name: "AI đánh giá" }).click();
  await expect(ws.getByTestId("ai-hidden")).toBeVisible();
  await expect(ws.getByTestId("ai-eval-card")).toHaveCount(0);

  // Human visual confirmations.
  for (const k of ["EXACT_TEXT", "VISUAL_DEFECTS"]) {
    await ws.getByTestId(`human-${k}`).getByRole("button", { name: "Ghi nhận" }).click();
    await expect(ws.getByTestId(`human-${k}`)).toContainText("Gần nhất: Đạt");
  }

  // Founder evaluation: explicit scores are required.
  const fe = ws.getByTestId("founder-eval-form");
  await fe.getByRole("button", { name: "Lưu đánh giá" }).click();
  await expect(fe.getByText("Đánh giá chưa hợp lệ.")).toBeVisible();
  await fe.getByLabel("Điểm thẩm mỹ").fill("99");
  await fe.getByLabel("Điểm thương mại").fill("98");
  await fe.getByLabel("Độ tự tin").selectOption("VERY_HIGH");
  await fe.getByLabel("Màu sắc bắt mắt").check();
  await fe.getByLabel("Nhận xét thêm").fill("màu sắc bắt mắt, chữ rõ");
  await fe.getByLabel("Quyết định").selectOption("APPROVE");
  await fe.getByRole("button", { name: "Lưu đánh giá" }).click();
  await expect(ws.getByTestId("founder-eval-row")).toContainText("99/98");
  await expect(ws.getByTestId("founder-eval-row")).toContainText("(độc lập)");

  // Final gate → explicit, version-specific approval.
  await expect(ws.getByTestId("gate-ok")).toBeVisible();
  const ap = ws.getByTestId("approve-form");
  await ap.getByRole("button", { name: "Duyệt Master Artwork" }).click();
  await expect(ap.getByText(/tích xác nhận/)).toBeVisible();
  await ap.getByLabel(/Tôi phê duyệt đúng phiên bản/).check();
  await ap.getByRole("button", { name: "Duyệt Master Artwork" }).click();
  await expect(ws.getByTestId("approved")).toContainText("In thực tế: PENDING");
  await expect(ws.getByTestId("review-state")).toHaveText("Đã phê duyệt");

  // Combo: the collection cannot be approved while A02 is missing.
  await expect(ws.getByTestId("collection-qc")).toContainText("chưa đầy đủ: 1/2");

  // Knowledge feedback: the evaluation is listed, alignment is honest about sample size.
  await page.goto("/bo-nho/danh-gia-artwork");
  await expect(page.getByTestId("alignment-insufficient")).toContainText("Chưa đủ dữ liệu đánh giá.");
  await expect(page.getByTestId("artwork-evaluations")).toContainText("99/98");
  const rf = page.getByTestId("artwork-rules-form");
  await rf.locator('input[name="evaluationIds"]').first().check();
  await rf.getByRole("button", { name: "AI đề xuất quy tắc" }).click();
  await expect(rf.getByText(/PROPOSED/)).toBeVisible();
  await expect(page.getByTestId("artwork-rule-proposals")).toContainText("màu sắc bắt mắt, chữ rõ");

  // Phase 05: the approved version is in the Master Artwork Library with a stable code.
  await page.goto("/kho");
  const card = page.getByTestId("library-card").first();
  await expect(card).toContainText("HM-SEASONAL-0001");
  await card.click();
  await expect(page.getByTestId("master-code")).toHaveText("HM-SEASONAL-0001");
  await expect(page.getByTestId("master-specs")).toContainText("Phúc lộc đầy nhà");
  await expect(page.getByTestId("print-status")).toHaveText("Đạt QC số (chưa kiểm tra in)");
  // Original export: founder-only, redirects to a short-lived signed URL; bytes match the approved checksum.
  const res = await page.request.get("/kho/HM-SEASONAL-0001/tai-xuong?loai=goc");
  expect(res.status()).toBe(200);
  const body = await res.body();
  const { createHash } = await import("node:crypto");
  await expect(page.getByTestId("master-specs")).toContainText(createHash("sha256").update(body).digest("hex"));
  await page.reload();
  await expect(page.getByTestId("handover-history")).toContainText("ORIGINAL");
  // Combo is incomplete (A02 missing): collection handover is blocked.
  await page.goto("/kho?xem=bo");
  await page.getByTestId("collection-list").getByText("HM-CB-0001").click();
  await expect(page.getByTestId("collection-completeness")).toHaveText("1/2 artwork đã phê duyệt");
  await expect(page.getByTestId("handover-blocked")).toBeVisible();
  const blocked = await page.request.get("/kho/goi?bo=HM-CB-0001&ho=EXTERNAL&dang=zip");
  expect(blocked.status()).toBe(422);

  // Dashboard shows recorded quality metrics only.
  await page.goto("/");
  await expect(page.getByTestId("stat-approved")).toContainText("1");
  await expect(page.getByTestId("release-metrics")).toContainText("Tỉ lệ phê duyệt");
  await expect(page.getByTestId("quality-metrics")).toContainText("Chưa đủ dữ liệu đánh giá.");
});

test("quality settings and rubric versions are editable without exposing keys", async ({ page }) => {
  await page.goto("/cai-dat");
  const qs = page.getByTestId("quality-settings");
  await expect(qs.getByTestId("rubric-row").filter({ hasText: "v0.1" })).toContainText("DRAFT");
  const rf = qs.getByTestId("rubric-form");
  await rf.getByLabel("Dòng sản phẩm").selectOption("FAMILY");
  await rf.getByLabel("Phiên bản").fill("v0.1");
  await rf.getByLabel("Tiêu chí").fill(["warmth | Ấm áp | 70", "practical | Thực dụng | 20"].join("\n"));
  await rf.getByRole("button", { name: "Tạo phiên bản DRAFT" }).click();
  await expect(rf.getByText(/bằng 100/)).toBeVisible();
  await rf.getByLabel("Tiêu chí").fill(["warmth | Ấm áp | 70", "practical | Thực dụng | 30"].join("\n"));
  await rf.getByRole("button", { name: "Tạo phiên bản DRAFT" }).click();
  await expect(qs.getByTestId("rubric-row")).toHaveCount(2);
  const form = qs.getByTestId("quality-settings-form");
  await form.getByRole("button", { name: "Lưu cấu hình kiểm duyệt" }).click();
  await expect(form.getByText("Đã lưu cấu hình kiểm duyệt.")).toBeVisible();
  expect(await page.content()).not.toContain("sb_secret_");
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
