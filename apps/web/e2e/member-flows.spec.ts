import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('Role MEMBER End-to-End Flows', () => {
  test('Profile QR renders, health note persists across F5 reload', async ({ page }) => {
    await loginViaUi(page, 'member@gmail.com', '12345678', /\/member$/);
    await page.goto('/member/profile');

    await expect(page.getByRole('heading', { name: 'HỒ SƠ CÁ NHÂN & CHECK-IN' })).toBeVisible();

    // Real scannable QR image rendered
    const qrImg = page.locator('img[alt^="QR Check-in"]');
    await expect(qrImg).toBeVisible();
    await expect(qrImg).toHaveAttribute('src', /api\.qrserver\.com/);

    // Update health notes and verify persistence across F5
    const marker = `E2E mục tiêu tăng cơ ${Date.now()}`;
    const notesBox = page.locator('textarea');
    await notesBox.fill(marker);
    await page.getByRole('button', { name: 'LƯU THAY ĐỔI' }).click();
    await expect(page.getByText('Đã cập nhật hồ sơ')).toBeVisible();

    await page.reload();
    await expect(page.locator('textarea')).toHaveValue(marker);
  });

  test('Classes booking persists across F5 reload and cancels cleanly', async ({ page }) => {
    await loginViaUi(page, 'member@gmail.com', '12345678', /\/member$/);
    await page.goto('/member/classes');

    await expect(page.getByRole('heading', { name: 'LỊCH HỌC & ĐẶT LỚP' })).toBeVisible();

    // Wait for real Supabase class sessions to finish loading (auto-wait)
    const bookButtons = page.getByRole('button', { name: 'ĐẶT LỊCH', exact: true });
    await expect(bookButtons.first()).toBeVisible();

    await bookButtons.last().click();
    await expect(page.getByText(/Đặt lớp thành công|Đã vào danh sách chờ/)).toBeVisible();

    // Reload page (F5) and confirm booked state persisted from Supabase
    await page.reload();
    const cancelBtn = page.getByRole('button', { name: /ĐÃ ĐẶT \(HỦY\)|CHỜ #\d+ \(HỦY\)/ }).last();
    await expect(cancelBtn).toBeVisible();

    // Clean up by cancelling the booking
    await cancelBtn.click();
    await expect(page.getByText(/Đã hủy đặt lớp|Chỉ được hủy lớp miễn phí/)).toBeVisible();
  });

  test('Voucher wallet rejects invalid code with Toast and forwards valid voucher to /checkout', async ({
    page,
  }) => {
    await loginViaUi(page, 'member@gmail.com', '12345678', /\/member$/);
    await page.goto('/member/vouchers');

    await expect(page.getByRole('heading', { name: 'VÍ VOUCHER ƯU ĐÃI' })).toBeVisible();

    // Invalid promo code -> Toast error
    await page.getByPlaceholder('NHẬP MÃ VOUCHER...').fill('E2EINVALID999');
    await page.getByRole('button', { name: 'LƯU VÀO VÍ' }).click();
    await expect(page.getByText('Nhận voucher thất bại')).toBeVisible();

    // Wait for wallet query to finish rendering
    await expect(
      page.getByText(/ĐANG TẢI VÍ VOUCHER/)
    ).toBeHidden();

    // If an available voucher exists, clicking "SỬ DỤNG NGAY" passes ?voucherId= to /checkout
    const useNowLink = page.getByRole('link', { name: 'SỬ DỤNG NGAY' }).first();
    if ((await useNowLink.count()) > 0) {
      await useNowLink.click();
      await expect(page).toHaveURL(/\/checkout\?voucherId=/);
      await expect(page.getByText('TÓM TẮT ĐƠN HÀNG')).toBeVisible();
    }
  });
});
