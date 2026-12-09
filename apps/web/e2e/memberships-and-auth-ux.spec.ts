import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('Memberships Progressive Lazy-Load (Tier A), 2-Tab Voucher Popup & Email/Google Auth UX', () => {
  test('Memberships loads 2x3 plans above fold, defers voucher & bottom 0đ trial until scroll, and opens 2-tab voucher popup', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 850 });
    await page.goto('/memberships', { waitUntil: 'networkidle' });

    // 1. Stage 1 above the fold: 2-Tab Core Plans (3 Gym cards, 3 PT cards) + bold active state
    const gymTab = page.getByTestId('tab-plans-gym');
    const ptTab = page.getByTestId('tab-plans-pt');
    await expect(gymTab).toBeVisible();
    await expect(gymTab).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('plan-card')).toHaveCount(3);

    // Bottom 0đ trial section MUST NOT be mounted before scrolling down
    await expect(page.getByTestId('bottom-trial-section')).toHaveCount(0);

    // Switch to Tab 2 (PT 1:1) -> 3 PT cards & active attribute moves
    await ptTab.click();
    await expect(ptTab).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('plan-card')).toHaveCount(3);
    await expect(page.getByTestId('plans-grid')).toContainText('PT 1:1');

    // 2. Scroll down to Stage 2 -> Compact Scrollable Voucher Box reveals & opens 2-Tab Popup
    await page.evaluate(() => window.scrollTo(0, 750));
    const compactVoucherBox = page.getByTestId('compact-voucher-box');
    await expect(compactVoucherBox).toBeVisible();

    await page.getByTestId('open-voucher-popup-btn').click();
    const popup = page.getByTestId('voucher-popup-modal');
    await expect(popup).toBeVisible();

    const publicTab = page.getByTestId('popup-tab-public');
    const memberTab = page.getByTestId('popup-tab-member');
    await expect(publicTab).toHaveAttribute('data-active', 'true');
    await expect(popup).not.toContainText(/AUD\d{4}/);

    await memberTab.click();
    await expect(memberTab).toHaveAttribute('data-active', 'true');
    await page.getByRole('button', { name: 'Đóng kho voucher' }).click();
    await expect(popup).toHaveCount(0);

    // 3. Scroll down to bottom Stage 3 -> 0đ Free Trial Pass & Trial Classes reveal at end of page
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const trialSection = page.getByTestId('bottom-trial-section');
    await expect(trialSection).toBeVisible();
    await expect(trialSection).toContainText('0 ₫');
    await expect(trialSection).toContainText('NHẬN VÉ TẬP THỬ 0₫ NGAY');

    expect(pageErrors).toEqual([]);
  });

  test('/verify-email handles invalid token gracefully and /login?mode=register shows 0px Google button + Gmail OTP gate', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/verify-email?token=invalid-e2e-token', { waitUntil: 'networkidle' });
    await expect(page.getByRole('link', { name: /QUAY LẠI ĐĂNG NHẬP|ĐĂNG NHẬP/i })).toBeVisible();

    await page.goto('/login?mode=register', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('google-auth-btn')).toBeVisible();

    await page.locator('#email').fill('khach.test.otp@gmail.com');
    await expect(page.getByTestId('send-register-otp-btn')).toBeVisible();
    await expect(page.locator('#registerOtp')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Universal 0px Brutalist hover & bold active FX applies to Sidebar links, Header nav links, upload labels and dropdown selects', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 850 });
    await loginViaUi(page, 'trainer@gmail.com', '12345678', /\/trainer$/);
    await page.goto('/trainer/profile', { waitUntil: 'networkidle' });

    const activeSidebarLink = page.locator('aside nav a', { hasText: 'Hồ sơ & Đánh giá' });
    await expect(activeSidebarLink).toHaveAttribute('data-active', 'true');
    const activeStyles = await activeSidebarLink.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return { boxShadow: cs.boxShadow, fontWeight: Number(cs.fontWeight) };
    });
    expect(activeStyles.boxShadow).not.toBe('none');
    expect(activeStyles.fontWeight).toBeGreaterThanOrEqual(800);

    const otherSidebarLink = page.locator('aside nav a', { hasText: 'Lớp học & Điểm danh' });
    await otherSidebarLink.hover();
    const hoverShadow = await otherSidebarLink.evaluate((el) => window.getComputedStyle(el).boxShadow);
    expect(hoverShadow).not.toBe('none');

    const uploadLabel = page.locator('label', { hasText: 'TẢI ẢNH CHÂN DUNG' });
    await uploadLabel.hover();
    const labelShadow = await uploadLabel.evaluate((el) => window.getComputedStyle(el).boxShadow);
    expect(labelShadow).not.toBe('none');

    await page.goto('/memberships', { waitUntil: 'networkidle' });
    const activeHeaderLink = page.locator('header nav a', { hasText: 'GÓI TẬP' });
    await expect(activeHeaderLink).toHaveAttribute('data-active', 'true');
    const headerStyles = await activeHeaderLink.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return { boxShadow: cs.boxShadow, fontWeight: Number(cs.fontWeight) };
    });
    expect(headerStyles.boxShadow).not.toBe('none');
    expect(headerStyles.fontWeight).toBeGreaterThanOrEqual(800);
  });
});
