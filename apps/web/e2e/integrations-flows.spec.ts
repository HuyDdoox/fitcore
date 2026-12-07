import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('SePay VietQR Config, Checkout Sync & Email/Zalo ZNS Console', () => {
  test('SUPER_ADMIN updates SePay VietQR config, tests Email & Zalo ZNS into Outbox Log, and sees live SePay QR on /checkout', async ({
    page,
  }) => {
    const markerName = 'FITCORE SEPAY STUDIO';

    // 1. Login as SUPER_ADMIN & open /admin/integrations
    await loginViaUi(page, 'admin@gmail.com', '12345678', /\/admin$/);
    await page.goto('/admin/integrations');
    await expect(
      page.getByRole('heading', { name: 'CẤU HÌNH SEPAY VIETQR, PAYOS, EMAIL & ZALO ZNS' })
    ).toBeVisible();
    await expect(page.getByText('/payments/webhook/sepay')).toBeVisible();

    // 2. Switch to SEPAY real VietQR mode, update Account Name & Save
    await page.getByTestId('gateway-mode-sepay').click();
    await page.getByLabel('Tên chủ tài khoản VietQR').fill(markerName);
    await page.getByRole('button', { name: 'LƯU TOÀN BỘ CẤU HÌNH' }).click();
    await expect(page.getByText('Đã lưu cấu hình tích hợp')).toBeVisible();

    // 3. Trigger Test Email & Test Zalo ZNS -> verify Outbox Delivery Log shows both
    const uniqueEmail = `sepay.test.${Date.now()}@gym.vn`;
    await page.getByLabel('Email nhận thử').fill(uniqueEmail);
    await page.getByRole('button', { name: 'GỬI EMAIL THỬ' }).click();
    await expect(page.getByText(/Đã gửi Email thử/)).toBeVisible();
    await expect(page.getByText(uniqueEmail).first()).toBeVisible();

    await page.getByLabel('SĐT nhận Zalo thử').fill('0908777666');
    await page.getByRole('button', { name: 'GỬI ZALO THỬ' }).click();
    await expect(page.getByText(/Đã gửi Zalo ZNS thử/)).toBeVisible();
    await expect(page.getByText('84908777666').first()).toBeVisible();

    // 4. Open /checkout -> create BANK_TRANSFER order -> confirm official qr.sepay.vn/img & updated accountName
    await page.goto('/checkout');
    await expect(page.getByRole('button', { name: 'XÁC NHẬN THANH TOÁN' })).toBeVisible();
    await page.getByRole('button', { name: 'XÁC NHẬN THANH TOÁN' }).click();
    await expect(page.getByText('QUÉT MÃ VIETQR ĐỂ THANH TOÁN')).toBeVisible();

    const qrImg = page.locator('img[alt^="VietQR"]');
    await expect(qrImg).toBeVisible();
    await expect(qrImg).toHaveAttribute('src', /qr\.sepay\.vn\/img/);
    await expect(page.getByText(new RegExp(markerName))).toBeVisible();
  });
});
