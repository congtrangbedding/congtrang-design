import { expect, test as setup } from "@playwright/test";
import { TEST_USERS } from "../helpers/supabase-test";
import { FOUNDER_STATE } from "../../playwright.config";

setup("founder signs in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dang-nhap/);
  await page.getByLabel("Email").fill(TEST_USERS.founder.email);
  await page.getByLabel("Mật khẩu").fill(TEST_USERS.founder.password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Tổng quan", level: 1 })).toBeVisible();
  await page.context().storageState({ path: FOUNDER_STATE });
});
