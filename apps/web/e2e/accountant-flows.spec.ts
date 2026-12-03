import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('Role ACCOUNTANT End-to-End Finance, Refund & AuditLog Flows', () => {
  test('Accountant logs into /admin/finance, exports CSV, sees read-only Vouchers, hides QR desk on /admin/payments, refunds PAID invoice & sees PAYMENT_REFUNDED in Audit Trail', async ({
    page,
  }) => {
    // 1. Login as ACCOUNTANT -> lands directly on /admin/finance
    await loginViaUi(page, 'accountant@gym.vn', 'Gym@123456', /\/admin\/finance$/);
    await expect(
      page.getByRole('heading', { name: 'TRUNG TÂM TÀI CHÍNH & KIỂM TOÁN' })
    ).toBeVisible();
    await expect(page.getByText('DOANH THU RÒNG (NET)')).toBeVisible();
    await expect(page.getByText(/NHẬT KÝ KIỂM TOÁN TÀI CHÍNH/)).toBeVisible();

    // 2. Verify CSV export endpoint returns HTTP 200 text/csv when clicking button
    const [csvResponse] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/reports/export-csv')),
      page.getByRole('button', { name: 'XUẤT EXCEL (CSV)' }).click(),
    ]);
    expect(csvResponse.status()).toBe(200);
    expect(csvResponse.headers()['content-type']).toContain('text/csv');
    await expect(page.getByText('Đã xuất file CSV tài chính')).toBeVisible();

    // 3. Open /admin/vouchers -> verify Read-only RBAC (no create button, no hardcoded 1.480 fake KPI)
    await page.goto('/admin/vouchers');
    await expect(
      page.getByRole('heading', { name: 'ĐỐI SOÁT VOUCHER & HIỆU QUẢ ƯU ĐÃI' })
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'TẠO VOUCHER MỚI' })).toHaveCount(0);
    await expect(page.getByText('1.480')).toHaveCount(0);

    // 4. Open /admin/payments -> verify QR Check-in desk is hidden (no 403) and Refund modal works
    await page.goto('/admin/payments');
    await expect(
      page.getByRole('heading', { name: 'ĐỐI SOÁT HÓA ĐƠN & HOÀN TIỀN' })
    ).toBeVisible();
    await expect(page.getByText('QUẦY CHECK-IN QR NHANH')).toHaveCount(0);

    await page.getByLabel('Lọc trạng thái hóa đơn').selectOption('PAID');
    const refundBtn = page.getByRole('button', { name: 'HOÀN TIỀN' }).first();
    await expect(refundBtn).toBeVisible();
    await refundBtn.click();

    const reasonText = `E2E Hoàn tiền đối soát ${Date.now()}`;
    await page
      .getByPlaceholder('VD: Khách chuyển công tác, đã đối chiếu chứng từ hoàn tiền...')
      .fill(reasonText);
    await page.getByRole('button', { name: 'XÁC NHẬN HOÀN TIỀN' }).click();
    await expect(page.getByText('Hoàn tiền thành công')).toBeVisible();

    // 5. Return to /admin/finance -> filter Audit Trail by PAYMENT_REFUNDED and confirm real DB entry
    await page.goto('/admin/finance');
    await page.getByPlaceholder('Lọc hành động (VD: REFUNDED)...').fill('PAYMENT_REFUNDED');
    await expect(page.getByText('PAYMENT_REFUNDED').first()).toBeVisible();
  });
});
