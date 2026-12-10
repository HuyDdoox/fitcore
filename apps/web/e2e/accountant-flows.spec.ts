import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ?? 'https://fitcore-api-oylw.onrender.com/api'
).replace(/\/+$/, '');

test.describe('Role ACCOUNTANT End-to-End Finance, Refund & AuditLog Flows', () => {
  test('Accountant logs into /admin/finance, exports CSV, sees read-only Vouchers, hides QR desk on /admin/payments, refunds PAID invoice & sees PAYMENT_REFUNDED in Audit Trail', async ({
    page,
    request,
  }) => {
    // 0. Seed a throwaway Cash POS PAID invoice via Receptionist API so real seeded members are untouched
    const stamp = Date.now();
    const recLogin = await request.post(`${API_BASE}/auth/login`, {
      data: { email: 'reception@gmail.com', password: '12345678' },
    });
    expect(recLogin.status()).toBe(200);
    const recJson = (await recLogin.json()) as {
      data: { tokens: { accessToken: string }; user: { branchIds: string[] } };
    };
    const recToken = recJson.data.tokens.accessToken;
    const branchId = recJson.data.user.branchIds[0] ?? 'branch_q1';

    const plansRes = await request.get(`${API_BASE}/plans`);
    expect(plansRes.status()).toBe(200);
    const plansJson = (await plansRes.json()) as {
      data: Array<{ id: string; price?: number; isActive?: boolean }>;
    };
    const planId =
      plansJson.data.find((p) => p.isActive !== false && (p.price ?? 0) > 0)?.id ??
      plansJson.data[0].id;

    const memberRes = await request.post(`${API_BASE}/members`, {
      headers: { Authorization: `Bearer ${recToken}` },
      data: {
        fullName: `Refund E2E ${stamp.toString().slice(-4)}`,
        email: `refund.e2e.${stamp}@gym.vn`,
        phone: '0908334455',
        gender: 'MALE',
        notes: 'Throwaway E2E refund target',
      },
    });
    expect(memberRes.status()).toBe(201);
    const memberJson = (await memberRes.json()) as { data: { id: string } };

    const checkoutRes = await request.post(`${API_BASE}/payments/checkout`, {
      headers: { Authorization: `Bearer ${recToken}` },
      data: {
        planId,
        branchId,
        method: 'CASH',
        memberId: memberJson.data.id,
        autoConfirmCash: true,
        idempotencyKey: `e2e-refund-${stamp}`,
      },
    });
    expect(checkoutRes.status()).toBe(201);
    const checkoutJson = (await checkoutRes.json()) as {
      data: { payment: { invoiceCode: string } };
    };
    const throwawayInvoiceCode = checkoutJson.data.payment.invoiceCode;

    // 1. Login as ACCOUNTANT -> lands directly on /admin/finance
    await loginViaUi(page, 'accountant@gmail.com', '12345678', /\/admin\/finance$/);
    await expect(
      page.getByRole('heading', { name: 'TRUNG TÂM TÀI CHÍNH & KIỂM TOÁN' })
    ).toBeVisible();
    await expect(page.getByText('DOANH THU RÒNG (NET)')).toBeVisible();

    // Verify sequential scroll-to-load: AuditLog is NOT dumped at scrollY=0, reveals on scroll
    await expect(page.getByText(/NHẬT KÝ KIỂM TOÁN TÀI CHÍNH/)).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.getByText(/BẢNG ĐỐI SOÁT HOA HỒNG/)).toBeVisible();
    await page.waitForTimeout(950);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.mouse.wheel(0, 360);
    await expect(page.getByText(/NHẬT KÝ KIỂM TOÁN TÀI CHÍNH/)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));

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
    const targetRow = page.locator('tr', { hasText: throwawayInvoiceCode }).first();
    await expect(targetRow).toBeVisible();
    const refundBtn = targetRow.getByRole('button', { name: 'HOÀN TIỀN' });
    await expect(refundBtn).toBeVisible();
    await refundBtn.click();

    const reasonText = `E2E Hoàn tiền đối soát ${Date.now()}`;
    await page
      .getByPlaceholder('VD: Khách chuyển công tác, đã đối chiếu chứng từ hoàn tiền...')
      .fill(reasonText);
    await page.getByRole('button', { name: 'XÁC NHẬN HOÀN TIỀN' }).click();
    await expect(page.getByText('Hoàn tiền thành công')).toBeVisible();

    // 5. Return to /admin/finance -> scroll to reveal Audit Trail -> filter PAYMENT_REFUNDED and confirm real DB entry
    await page.goto('/admin/finance');
    await expect(page.getByText('DOANH THU RÒNG (NET)')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.getByText(/BẢNG ĐỐI SOÁT HOA HỒNG/)).toBeVisible();
    await page.waitForTimeout(950);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.mouse.wheel(0, 360);
    await page.getByPlaceholder('Lọc hành động (VD: REFUNDED)...').fill('PAYMENT_REFUNDED');
    await expect(page.getByText('PAYMENT_REFUNDED').first()).toBeVisible();
  });
});
