import { expect, type Page } from '@playwright/test';

export async function loginViaUi(
  page: Page,
  email: string,
  password: string,
  expectedPath: RegExp
): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'ĐĂNG NHẬP NGAY' }).click();
  await expect(page).toHaveURL(expectedPath);
}
