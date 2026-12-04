import { expect, test } from "@playwright/test";
import sharp from "sharp";

async function realPng(seed: number): Promise<Buffer> {
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: seed % 256, g: 120, b: 80 } } })
    .png()
    .toBuffer();
}

test.describe.configure({ mode: "serial" });

test("health check reports database, product lines and storage OK", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe("ok");
  expect(body.checks.productLines.detail).toBe("6/6");
  expect(body.checks.rls.ok).toBe(true);
  expect(body.checks.storage.ok).toBe(true);
  expect(body.environment).toBe("LOCAL");
});

test("environment badge shows LOCAL DEVELOPMENT (never credentials)", async ({ page }) => {
  await page.goto("/");
  const badge = page.getByTestId("environment-badge");
  await expect(badge).toHaveText("LOCAL DEVELOPMENT");
  await expect(badge).toHaveAttribute("data-target", "LOCAL");
  const html = await page.content();
  expect(html).not.toContain("sb_secret_");
});

test("dashboard renders six product lines and real counts", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Tổng quan", level: 1 })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("link");
  await expect(nav).toHaveText([/^Tổng quan$/, /^Bộ nhớ HOMIES$/, /^Phát triển ý tưởng/, /^Artwork Studio/, /^Kho Artwork/, /^Smart Template/, /^Cài đặt$/]);

  const lines = page.getByTestId("product-lines");
  for (const code of ["FAMILY", "KIDS", "LIVING_SET", "SEASONAL", "GIFT", "SIGNATURE"]) {
    await expect(lines.getByText(code, { exact: true })).toBeVisible();
  }
  await expect(page.getByTestId("stat-evaluations")).toContainText("1");
  await expect(page.getByTestId("stat-golden")).toContainText("1");
  await expect(page.getByTestId("stat-approved")).toContainText("Trong Kho Artwork");
  await expect(page.getByTestId("stat-budget")).toContainText("2.000.000");
});

test("Kho Artwork shows real records only (empty state before any approval)", async ({ page }) => {
  await page.goto("/kho");
  await expect(page.getByTestId("line-counts")).toContainText("SEASONAL");
  await expect(page.getByTestId("library-filters")).toBeVisible();
});

test("seeded HM-EXP-0001 is shown correctly with AI scores kept separate", async ({ page }) => {
  await page.goto("/bo-nho?loai=GOLDEN_REFERENCE");
  await page.getByRole("link", { name: /Dê mang lộc về/ }).click();
  await expect(page.getByTestId("golden-code")).toHaveText("HM-GOLDEN-SEASONAL-001");
  await expect(page.getByText("Chưa có ảnh gốc. Hãy tải lên file gốc thật")).toBeVisible();
  await page.getByTestId("tab-danh-gia").click();
  const founder = page.getByTestId("founder-evaluations");
  await expect(founder).toBeVisible();
  await expect(founder).toContainText("HM-EXP-0001");
  await expect(founder.getByTestId("expert-comment")).toContainText("màu sắc bắt mắt dễ tạo ấn tượng");
  const ai = page.getByTestId("ai-evaluations");
  await expect(ai).toContainText("94");
  await expect(ai).toContainText("90");
  await expect(ai).toContainText("92");
});

test("founder uploads a real reference, evaluates it, and data persists after reload", async ({ page, request }) => {
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: "meo-con.png", mimeType: "image/png", buffer: await realPng(7) });
  await page.getByLabel("Tên tham chiếu").fill("Mèo con E2E");
  await page.getByLabel("Dòng sản phẩm").selectOption("KIDS");
  await page.getByLabel("Phân loại").selectOption("POSITIVE_REFERENCE");
  await page.getByLabel("Thẻ").fill("mèo, pastel");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();

  // V1.1: after a successful save, back to the library with the new reference highlighted.
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  await expect(page.getByTestId("new-reference-card")).toContainText("Mèo con E2E");
  await expect(page.getByTestId("new-reference-card")).toContainText("Chưa chấm điểm");
  await page.getByTestId("new-reference-card").click();
  await expect(page).toHaveURL(/\/bo-nho\/[a-z0-9-]+$/);
  await expect(page.getByTestId("reference-title")).toHaveText("Mèo con E2E");
  const img = page.getByRole("img", { name: "Mèo con E2E" });
  await expect(img).toBeVisible();
  const src = await img.getAttribute("src");
  const imgRes = await request.get(src!);
  expect(imgRes.status()).toBe(200);
  expect(imgRes.headers()["content-type"]).toBe("image/webp");

  // Founder evaluation is optional and lives in its own tab.
  await page.getByTestId("tab-danh-gia").click();
  // Empty scores are rejected (no default).
  await page.getByRole("button", { name: "Lưu đánh giá mới" }).click();
  await expect(page.getByText("Bắt buộc nhập điểm.").first()).toBeVisible();

  await page.getByLabel("Điểm thẩm mỹ (0–100)").fill("88");
  await page.getByLabel("Điểm thương mại (0–100)").fill("91");
  await page.getByLabel("Mức độ tự tin").selectOption("HIGH");
  await page.getByLabel("Tín hiệu tích cực").fill("Màu pastel dịu\nNhân vật dễ thương");
  await page.getByLabel("Nhận xét chuyên gia").fill("Rất hợp phòng bé, khách nữ sẽ thích.");
  await page.getByRole("button", { name: "Lưu đánh giá mới" }).click();
  await expect(page.getByText(/Đã lưu đánh giá HM-EXP-0002/)).toBeVisible();

  await page.reload();
  const evals = page.getByTestId("founder-evaluations");
  await expect(evals).toContainText("HM-EXP-0002");
  await expect(evals).toContainText("88");
  await expect(evals).toContainText("Rất hợp phòng bé, khách nữ sẽ thích.");
  await expect(evals).toContainText("Nhân vật dễ thương");

  // Product line filter
  await page.goto("/bo-nho?dong=KIDS");
  await expect(page.getByTestId("result-count")).toHaveText("1 tham chiếu");
  await page.goto("/bo-nho?dong=FAMILY");
  await expect(page.getByTestId("result-count")).toHaveText("0 tham chiếu");
});

test("invalid file content is rejected", async ({ page }) => {
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really a png") });
  await page.getByLabel("Tên tham chiếu").fill("Tệp giả");
  await page.getByLabel("Dòng sản phẩm").selectOption("GIFT");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page.getByText(/Không đọc được nội dung ảnh/).first()).toBeVisible();
  await expect(page.getByLabel("Tên tham chiếu")).toHaveValue("Tệp giả");
});

test("previews are served from private storage via short-lived signed URLs", async ({ page }) => {
  await page.goto("/bo-nho?dong=KIDS");
  const img = page.getByRole("img", { name: "Mèo con E2E" });
  await expect(img).toBeVisible();
  const src = (await img.getAttribute("src")) ?? "";
  expect(src).toContain("/storage/v1/object/sign/homies-previews/");
  expect(src).toContain("token=");
  await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});

test("founder creates, edits and approves an expert rule with version history", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await page.goto("/bo-nho/quy-tac/moi");
  await page.getByLabel("Nội dung quy tắc").fill("Màu sắc phải gây ấn tượng ngay cái nhìn đầu tiên.");
  await page.getByLabel("Theo mùa").check();
  await page.getByLabel("Đánh giá nguồn").selectOption({ label: "HM-EXP-0001 · Dê mang lộc về" });
  await page.getByRole("button", { name: "Tạo quy tắc" }).click();

  await expect(page).toHaveURL(/\/bo-nho\/quy-tac\/HM-RULE-0001$/);
  await expect(page.getByTestId("rule-status")).toHaveText("Đề xuất");

  await page.getByLabel("Nội dung quy tắc").fill("Màu sắc phải bắt mắt và gây ấn tượng ngay cái nhìn đầu tiên.");
  await page.getByLabel("Ghi chú thay đổi").fill("Làm rõ câu chữ");
  await page.getByRole("button", { name: "Lưu phiên bản mới" }).click();
  await expect(page.getByTestId("rule-version")).toHaveText("phiên bản 2");

  await page.getByRole("button", { name: "Phê duyệt quy tắc" }).click();
  await expect(page.getByTestId("rule-status")).toHaveText("Đã xác nhận");
  await expect(page.getByTestId("rule-history").locator("li")).toHaveCount(3);
});

test("settings persist after reload", async ({ page }) => {
  await page.goto("/cai-dat");
  await expect(page.getByLabel("Ngân sách AI hằng tháng (VND)")).toHaveValue("2000000");
  await page.getByLabel("Ngân sách AI hằng tháng (VND)").fill("1.500.000");
  await page.getByLabel("Điểm chất lượng mục tiêu (0–100)").fill("97");
  await page.getByLabel("Số thao tác ảnh tối đa mỗi dự án").fill("10");
  await page.getByRole("button", { name: "Lưu cài đặt" }).click();
  await expect(page.getByText("Đã lưu cài đặt.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Ngân sách AI hằng tháng (VND)")).toHaveValue("1500000");
  await expect(page.getByLabel("Điểm chất lượng mục tiêu (0–100)")).toHaveValue("97");
  await expect(page.getByLabel("Số thao tác ảnh tối đa mỗi dự án")).toHaveValue("10");

  await page.goto("/");
  await expect(page.getByTestId("stat-budget")).toContainText("1.500.000");
});

test("DNA analyzer: labelled MOCK analysis fills empty fields, user edits, saves; detail shows history and field-by-field compare", async ({ page }) => {
  await page.goto("/bo-nho/moi");
  await page.getByLabel("Ảnh gốc").setInputFiles({ name: "de-dna.png", mimeType: "image/png", buffer: await realPng(42) });
  await expect(page.getByTestId("dna-controls")).toContainText("Thủ công: luôn dùng được");
  // Full DNA (DEEP) is an explicit choice; LEAN is the default.
  await page.getByTestId("analysis-mode-DEEP").click();
  await page.getByTestId("dna-provider").selectOption("MOCK");
  await page.getByTestId("dna-run").click();
  await expect(page.getByTestId("dna-result")).toBeVisible();
  await expect(page.getByText("MOCK: dữ liệu thử nghiệm, không phải phân tích AI thật").first()).toBeVisible();
  await expect(page.getByTestId("dna-technical")).toContainText("1200×800px");
  await expect(page.getByTestId("dna-palette")).toBeVisible();
  await expect(page.getByLabel("Tên tham chiếu")).toHaveValue("MOCK — tên gợi ý thử nghiệm");
  await expect(page.getByLabel("Dòng sản phẩm")).toHaveValue("SEASONAL");
  await expect(page.getByLabel("Phân loại")).toHaveValue("GENERAL_REFERENCE");
  await expect(page.getByTestId("tag-picker")).toContainText("linh vật dê");
  await expect(page.getByTestId("tag-picker")).not.toContainText("combo 2 thảm");

  await page.getByLabel("Tên tham chiếu").fill("Dê DNA E2E");
  await page.getByRole("button", { name: "Lưu tham chiếu" }).click();
  await expect(page).toHaveURL(/\/bo-nho\?moi=/);
  await page.getByTestId("new-reference-card").click();
  await expect(page).toHaveURL(/\/bo-nho\/[a-z0-9-]+$/);
  await expect(page.getByTestId("reference-title")).toHaveText("Dê DNA E2E");
  await expect(page.getByTestId("reference-palette")).toBeVisible();
  await page.getByTestId("tab-dna").click();
  await expect(page.getByTestId("dna-history")).toContainText("MOCK");
  await expect(page.getByTestId("dna-history")).toContainText("đã xác nhận 1 lần");
  // Existing values are preserved by default: the user's title is not pre-selected for replacement.
  await expect(page.getByLabel("Áp dụng trường title")).not.toBeChecked();
  await expect(page.getByTestId("dna-apply")).toBeDisabled();
});
