import { expect, test } from "@playwright/test";
import { TEST_USERS } from "../helpers/supabase-test";

test.describe("signed-out and non-member access", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("every studio page redirects signed-out visitors to the login page", async ({ page }) => {
    for (const path of ["/", "/bo-nho", "/bo-nho/quy-tac", "/cai-dat"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/dang-nhap/);
    }
    await expect(page.getByText("Không có đăng ký công khai")).toBeVisible();
    await expect(page.getByRole("link", { name: /đăng ký/i })).toHaveCount(0);
  });

  test("wrong password shows a generic error", async ({ page }) => {
    await page.goto("/dang-nhap");
    await page.getByLabel("Email").fill(TEST_USERS.founder.email);
    await page.getByLabel("Mật khẩu").fill("wrong-password-123");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page.getByText("Email hoặc mật khẩu không đúng.")).toBeVisible();
  });

  test("an authenticated account that is not a HOMIES member is refused", async ({ page }) => {
    await page.goto("/dang-nhap");
    await page.getByLabel("Email").fill(TEST_USERS.outsider.email);
    await page.getByLabel("Mật khẩu").fill(TEST_USERS.outsider.password);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page).toHaveURL(/loi=khong-co-quyen/);
    await expect(page.getByText("chưa được cấp quyền")).toBeVisible();
  });
});

test("signed-in founder can sign out", async ({ browser }) => {
  // Own context so signing out does not invalidate the shared founder session.
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto("/dang-nhap");
  await page.getByLabel("Email").fill(TEST_USERS.founder.email);
  await page.getByLabel("Mật khẩu").fill(TEST_USERS.founder.password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("signed-in-email")).toHaveText(TEST_USERS.founder.email);
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/dang-nhap/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/dang-nhap/);
  await context.close();
});
