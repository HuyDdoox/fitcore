import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('Auth & Role Route Guards (MEMBER vs TRAINER)', () => {
  test('MEMBER logs into /member and is blocked (403) on /trainer and /admin', async ({ page }) => {
    await loginViaUi(page, 'member@gym.vn', 'Gym@123456', /\/member$/);
    await expect(page.getByText('MEMBER PORTAL / TỔNG QUAN')).toBeVisible();

    // Attempting to enter Trainer Portal -> redirected to /403
    await page.goto('/trainer');
    await expect(page).toHaveURL(/\/403$/);

    // Attempting to enter Admin Dashboard -> redirected to /403
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/403$/);
  });

  test('TRAINER logs directly into /trainer and /admin redirects cleanly to /trainer', async ({
    page,
  }) => {
    await loginViaUi(page, 'trainer.q1@gym.vn', 'Gym@123456', /\/trainer$/);
    await expect(page.getByText('TRAINER PORTAL / TỔNG QUAN CA DẠY')).toBeVisible();

    // Opening /admin as Trainer redirects back to /trainer
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/trainer$/);
  });
});
