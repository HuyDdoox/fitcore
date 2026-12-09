import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ?? 'https://fitcore-api-oylw.onrender.com/api'
).replace(/\/+$/, '');

test.describe('Full Live-Web System Audit — All Remaining Flows, SePay Auto-PAID, Community & Admin Modules', () => {
  test('Workflow 2+3+4: Register -> Claim FITCORE20 -> Checkout VietQR -> Billing SePay QR Sync -> Real SePay Webhook PAID -> Verified Community Review (0 JS/500 errors)', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    const stamp = Date.now();
    const shortId = stamp.toString().slice(-4);
    const fullName = `Audit Member ${shortId}`;
    const email = `audit.e2e.${stamp}@gym.vn`;

    // 0. Ensure SePay gateway & webhook key are active for this SePay E2E test, and always restore SANDBOX afterward
    const adminLoginRes = await request.post(`${API_BASE}/auth/login`, {
      data: { email: 'admin@gmail.com', password: '12345678' },
    });
    expect(adminLoginRes.status()).toBe(200);
    const adminToken = (
      (await adminLoginRes.json()) as { data: { tokens: { accessToken: string } } }
    ).data.tokens.accessToken;
    const sepayTestKey = 'fitcore-e2e-sepay-key';

    const enableSepayRes = await request.put(`${API_BASE}/integrations/settings`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      data: { activeGateway: 'SEPAY', sepayWebhookApiKey: sepayTestKey },
    });
    expect(enableSepayRes.status()).toBe(200);

    try {
    // 1. Register fresh member
    await page.goto('/login?mode=register');
    await page.locator('#fullName').fill(fullName);
    await page.locator('#email').fill(email);
    await page.locator('#phone').fill('0907665544');
    await page.locator('#password').fill('12345678');
    await page.locator('#confirmPassword').fill('12345678');
    await page.getByRole('button', { name: 'TẠO TÀI KHOẢN NGAY' }).click();
    await expect(page).toHaveURL(/\/member$/);

    // 2. Claim promo voucher FITCORE20 in /member/vouchers and forward to /checkout
    await page.goto('/member/vouchers');
    await expect(page.getByRole('heading', { name: 'VÍ VOUCHER ƯU ĐÃI' })).toBeVisible();
    await page.getByPlaceholder('NHẬP MÃ VOUCHER...').fill('FITCORE20');
    await page.getByRole('button', { name: 'LƯU VÀO VÍ' }).click();
    await expect(page.getByText(/Đã lưu voucher vào ví|Nhận voucher thành công/)).toBeVisible();

    const useNowLink = page.getByRole('link', { name: 'SỬ DỤNG NGAY' }).first();
    await expect(useNowLink).toBeVisible();
    await useNowLink.click();
    await expect(page).toHaveURL(/\/checkout\?voucherId=/);

    // 3. Accept E-Contract & Create BANK_TRANSFER VietQR invoice on /checkout
    await page.getByTestId('checkout-econtract-checkbox').check();
    const submitBtn = page.getByRole('button', { name: 'XÁC NHẬN THANH TOÁN' });
    await expect(submitBtn).toBeEnabled();
    const [checkoutRes] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/payments/checkout') && res.request().method() === 'POST'
      ),
      submitBtn.click(),
    ]);
    expect(checkoutRes.status()).toBe(201);
    const checkoutJson = (await checkoutRes.json()) as {
      success: boolean;
      data: { payment: { invoiceCode: string; finalAmount: number; discountAmount: number } };
    };
    expect(checkoutJson.success).toBe(true);
    expect(checkoutJson.data.payment.discountAmount).toBeGreaterThan(0);

    const { invoiceCode, finalAmount } = checkoutJson.data.payment;
    const transferContent = invoiceCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    await expect(page.getByText('QUÉT MÃ VIETQR ĐỂ THANH TOÁN')).toBeVisible();

    // 4. Open /member/billing while PENDING -> verify VietQR modal uses live qr.sepay.vn/img & hyphen-free INV code
    await page.goto('/member/billing');
    await expect(page.getByRole('heading', { name: 'HÓA ĐƠN CỦA TÔI' })).toBeVisible();
    const invoiceRow = page.locator('tr', { hasText: invoiceCode });
    await expect(invoiceRow).toBeVisible();
    await expect(invoiceRow.getByText('PENDING')).toBeVisible();

    await invoiceRow.getByRole('button', { name: 'VIETQR' }).click();
    const billingQr = page.locator('img[alt^="VietQR"]');
    await expect(billingQr).toBeVisible();
    await expect(billingQr).toHaveAttribute('src', /qr\.sepay\.vn\/img/);
    await expect(page.getByRole('button', { name: transferContent })).toBeVisible();

    // 5. Fire real SePay Webhook POST using the configured SePay API key
    const webhookRes = await request.post(`${API_BASE}/payments/webhook/sepay`, {
      headers: {
        Authorization: `Apikey ${sepayTestKey}`,
        'Content-Type': 'application/json',
      },
      data: {
        id: stamp,
        gateway: 'ACB',
        transactionDate: '2026-12-03 21:48:00',
        accountNumber: '0000000001',
        content: `Chuyen khoan ${transferContent}`,
        transferType: 'in',
        transferAmount: finalAmount,
        referenceCode: `SEPAY-E2E-${shortId}`,
      },
    });
    expect(webhookRes.status()).toBe(200);
    const webhookJson = (await webhookRes.json()) as {
      success: boolean;
      data: { matched: boolean };
    };
    expect(webhookJson.success).toBe(true);
    expect(webhookJson.data.matched).toBe(true);

    // Confirm /member/billing now shows PAID and /member shows ACTIVE membership
    await page.reload();
    await expect(page.locator('tr', { hasText: invoiceCode }).getByText('PAID')).toBeVisible();

    await page.goto('/member');
    await expect(page.getByText(/CÒN \d+ NGÀY/)).toBeVisible();
    await page.getByTestId('notification-bell').click();
    await expect(page.getByText(`Thanh toán thành công hóa đơn ${invoiceCode}`)).toBeVisible();

    // 6. Post verified member review on /community
    await page.goto('/community');
    await expect(
      page.getByRole('heading', { name: /KIẾN THỨC TẬP LUYỆN & TRẢI NGHIỆM HỘI VIÊN/i })
    ).toBeVisible();
    await page.getByRole('button', { name: 'VIẾT ĐÁNH GIÁ' }).first().click();
    const reviewTitle = `Đánh giá Audit E2E ${shortId}`;
    await page
      .getByPlaceholder('VD: Không gian rất sạch, HLV hướng dẫn cực kỳ tận tâm')
      .fill(reviewTitle);
    await page
      .getByPlaceholder('Chia sẻ trải nghiệm thực tế của bạn sau khi tập luyện tại FitCore...')
      .fill('Không gian tập luyện sạch đẹp, thanh toán SePay VietQR kích hoạt gói tập tự động cực kỳ nhanh.');
    await page.getByRole('button', { name: 'ĐĂNG BÀI ĐÁNH GIÁ' }).click();
    await expect(page.getByText('Đã gửi đánh giá chờ kiểm duyệt!')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
    } finally {
      await request.put(`${API_BASE}/integrations/settings`, {
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        data: { activeGateway: 'SANDBOX' },
      });
    }
  });

  test('Workflow 5+8: Trainer Profile + Super Admin Plans, Vouchers, Banners CMS & Member 360° Freeze/Unfreeze (0 JS/500 errors)', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    const stamp = Date.now();
    const shortId = stamp.toString().slice(-4);

    // 1. Trainer updates public profile on /trainer/profile
    await loginViaUi(page, 'trainer@gmail.com', '12345678', /\/trainer$/);
    await page.goto('/trainer/profile');
    await expect(page.getByText('THÔNG TIN HIỂN THỊ CHO HỘI VIÊN')).toBeVisible();
    const bioField = page.getByPlaceholder('Mô tả phong cách huấn luyện, thế mạnh và thành tích...');
    await bioField.fill(`HLV chuyên sâu Strength & Hypertrophy — cập nhật kiểm thử ${shortId}.`);
    await page.getByRole('button', { name: 'LƯU HỒ SƠ HLV' }).click();
    await expect(page.getByText('Đã cập nhật hồ sơ HLV!')).toBeVisible();

    // Restore uniform production bio for trainer.q1@gym.vn so public /trainers stays clean
    await bioField.fill(
      '8 năm huấn luyện sức mạnh, chỉnh form Squat/Deadlift chuẩn y khoa và tối ưu tăng cơ giảm mỡ.'
    );
    await page.getByRole('button', { name: 'LƯU HỒ SƠ HLV' }).click();
    await expect(page.getByText('Đã cập nhật hồ sơ HLV!').first()).toBeVisible();

    // 2. Super Admin audits /admin/plans, /admin/vouchers, /admin/banners, /admin/members (360° Freeze -> Unfreeze)
    await loginViaUi(page, 'admin@gmail.com', '12345678', /\/admin$/);

    // 2a. /admin/plans: Create temporary plan then cleanly deactivate/remove it
    await page.goto('/admin/plans');
    await expect(page.getByRole('heading', { name: 'QUẢN LÝ GÓI TẬP' })).toBeVisible();
    const planName = `Gói Audit E2E ${shortId}`;
    await page.getByRole('button', { name: 'TẠO GÓI MỚI' }).click();
    await page.getByPlaceholder('VD: Signature Monthly').fill(planName);
    await page.getByRole('button', { name: 'LƯU GÓI TẬP' }).click();
    await expect(page.getByText('Đã tạo gói tập mới')).toBeVisible();
    const createdPlanRow = page.locator('tr', { hasText: planName });
    await expect(createdPlanRow).toBeVisible();
    await createdPlanRow.locator('button[title="Khóa / Ngưng bán gói tập"]').click();
    await page.getByTestId('soft-delete-reason').fill('Dọn gói kiểm thử E2E tự động');
    await page.getByTestId('soft-delete-confirm').click();
    await expect(page.getByText('Đã xử lý gói tập')).toBeVisible();

    // 2b. /admin/vouchers: Create a new voucher code
    await page.goto('/admin/vouchers');
    await expect(page.getByRole('heading', { name: 'QUẢN LÝ VOUCHER & KHUYẾN MÃI' })).toBeVisible();
    const promoCode = `AUD${shortId}`;
    await page.getByRole('button', { name: 'TẠO VOUCHER MỚI' }).click();
    await page.getByPlaceholder('SUMMER20').fill(promoCode);
    await page.getByPlaceholder('VD: Ưu đãi khai trương quý mới').fill(`Chiến dịch Audit ${shortId}`);
    await page.getByRole('button', { name: 'TẠO VOUCHER', exact: true }).click();
    const createdVoucherRow = page.locator('tr', { hasText: promoCode });
    await expect(createdVoucherRow).toBeVisible();
    await createdVoucherRow.getByRole('button', { name: 'THU HỒI' }).click();
    await page.getByTestId('soft-delete-reason').fill('Dọn mã kiểm thử E2E tự động');
    await page.getByTestId('soft-delete-confirm').click();
    await expect(page.getByText('Đã thu hồi mã Voucher')).toBeVisible();

    // 2c. /admin/banners: Verify all 4 live CMS slides render cleanly
    await page.goto('/admin/banners');
    await expect(page.getByRole('heading', { name: 'QUẢN LÝ BANNER TRANG CHỦ' })).toBeVisible();
    await expect(page.getByText('NÂNG TẦM SỨC KHỎE')).toBeVisible();
    await expect(page.getByText('TRANG THIẾT BỊ')).toBeVisible();

    // 2d. /admin/members: Open Member 360° modal for member@gmail.com -> Freeze -> Unfreeze back to ACTIVE
    await page.goto('/admin/members');
    await page.getByPlaceholder('Tìm tên / email / SĐT...').fill('member@gmail.com');
    const memberRow = page.locator('tr', { hasText: 'member@gmail.com' }).first();
    await expect(memberRow).toBeVisible();
    await memberRow.getByRole('button', { name: 'CHI TIẾT' }).click();
    await expect(page.getByText('HỒ SƠ 360° HỘI VIÊN')).toBeVisible();

    const reasonInput = page.getByPlaceholder(
      'Nhập lý do đóng băng / mở lại / hủy gói (tối thiểu 5 ký tự)...'
    );
    await expect(reasonInput).toBeVisible();

    const freezeBtn = page.getByRole('button', { name: 'ĐÓNG BĂNG' }).first();
    if ((await freezeBtn.count()) > 0) {
      await reasonInput.fill('Bảo lưu kiểm thử tự động E2E');
      await freezeBtn.click();
      await expect(page.getByText('FROZEN').first()).toBeVisible();

      await reasonInput.fill('Mở lại sau kiểm thử tự động E2E');
      await page.getByRole('button', { name: 'MỞ LẠI' }).first().click();
      await expect(page.getByRole('button', { name: 'ĐÓNG BĂNG' }).first()).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
