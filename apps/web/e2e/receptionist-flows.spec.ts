import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('Role RECEPTIONIST End-to-End Front Desk Flows', () => {
  test('Receptionist logs into /admin/reception, creates walk-in member, sells cash POS plan, runs manual check-in + 30m cooldown, and sees RBAC-hidden buttons', async ({
    page,
  }) => {
    const stamp = Date.now();
    const walkInName = `Khách Quầy E2E ${stamp.toString().slice(-4)}`;
    const walkInEmail = `walkin.e2e.${stamp}@gym.vn`;

    // 1. Login as RECEPTIONIST -> lands straight on /admin/reception
    await loginViaUi(page, 'reception.q1@gym.vn', 'Gym@123456', /\/admin\/reception$/);
    await expect(
      page.getByRole('heading', { name: 'QUẦY LỄ TÂN — CHECK-IN & BÁN GÓI POS' })
    ).toBeVisible();

    // 2. Open /admin/members -> confirm Delete button is hidden for RECEPTIONIST -> create walk-in member
    await page.goto('/admin/members');
    await expect(page.getByRole('heading', { name: 'DANH SÁCH HỘI VIÊN' })).toBeVisible();
    await expect(page.locator('button[title="Ngưng hoạt động"]')).toHaveCount(0);

    await page.getByRole('button', { name: 'THÊM HỘI VIÊN' }).click();
    await page.getByPlaceholder('Nguyễn Minh Anh').fill(walkInName);
    await page.getByPlaceholder('minhanh@gym.vn').fill(walkInEmail);
    await page.getByPlaceholder('0909123456').fill('0908112233');
    await page.getByRole('button', { name: 'LƯU HỘI VIÊN' }).click();
    await expect(page.getByText('Đã thêm hội viên mới')).toBeVisible();

    // 3. Return to /admin/reception -> POS Counter Sale (Cash + autoConfirmCash -> PAID & ACTIVE)
    await page.goto('/admin/reception');
    await page.getByPlaceholder('Lọc nhanh hội viên mua gói...').fill(walkInEmail);
    const posMemberSelect = page.getByLabel('Chọn hội viên bán gói');
    await expect(posMemberSelect.locator('option', { hasText: walkInName })).toHaveCount(1);
    const walkInVal = await posMemberSelect
      .locator('option', { hasText: walkInName })
      .getAttribute('value');
    expect(walkInVal).toBeTruthy();
    await posMemberSelect.selectOption(walkInVal!);

    await page.getByRole('button', { name: 'TẠO ĐƠN & KÍCH HOẠT NGAY' }).click();
    await expect(page.getByText(/HÓA ĐƠN INV-.*— PAID/)).toBeVisible();

    // 4. Manual Check-in for the newly activated member -> Green Banner
    await page.getByRole('button', { name: 'THỦ CÔNG' }).click();
    await page.getByPlaceholder('Tìm nhanh hội viên theo tên, SĐT, email...').fill(walkInEmail);
    const manualSelect = page.getByLabel('Chọn hội viên check-in thủ công');
    await manualSelect.selectOption(walkInVal!);
    await page.getByRole('button', { name: 'XÁC NHẬN CHECK-IN THỦ CÔNG' }).click();
    await expect(page.getByText(`CHECK-IN THÀNH CÔNG — ${walkInName}`)).toBeVisible();

    // 5. Repeat Manual Check-in immediately -> Red Banner (30-min cooldown 409)
    await page.getByRole('button', { name: 'XÁC NHẬN CHECK-IN THỦ CÔNG' }).click();
    await expect(page.getByText('TỪ CHỐI CHECK-IN', { exact: true })).toBeVisible();
    await expect(page.getByText(/30 phút/).first()).toBeVisible();

    // 6. Open /admin/payments -> verify Refund button is hidden for RECEPTIONIST
    await page.goto('/admin/payments');
    await expect(page.getByRole('heading', { name: 'THANH TOÁN & CHECK-IN QR' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'HOÀN TIỀN' })).toHaveCount(0);
  });
});
