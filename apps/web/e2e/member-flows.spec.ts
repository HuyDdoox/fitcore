import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

test.describe('Role MEMBER End-to-End Flows', () => {
  test('Profile QR renders, health note persists across F5 reload', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 850 });
    await loginViaUi(page, 'member@gmail.com', '12345678', /\/member$/);

    // Verify /member does NOT auto-dump Row 2 & Row 3 at scrollY=0 (1-scroll-1-section anti-cascade)
    await expect(page.getByText(/CHUỖI ĐI TẬP TRONG TUẦN/)).toHaveCount(0);
    await expect(page.getByText(/ĐẶC QUYỀN HỘI VIÊN FITCORE/)).toHaveCount(0);

    // Verify Notification Bell renders unified Icon+Text single-cluster button
    await page.getByTestId('notification-bell').click();
    const cluster = page.getByTestId('notification-item-cluster').first();
    if ((await cluster.count()) > 0) {
      await expect(cluster).toBeVisible();
      const clusterTag = await cluster.evaluate((el) => ({
        tag: el.tagName,
        hasSvg: Boolean(el.querySelector('svg')),
        textLen: (el.textContent ?? '').trim().length,
      }));
      expect(clusterTag.tag).toBe('BUTTON');
      expect(clusterTag.hasSvg).toBe(true);
      expect(clusterTag.textLen).toBeGreaterThan(10);
    }
    await page.keyboard.press('Escape');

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

  test('Class session detail modal shows trainer & 3-stage syllabus and Calendar view loads daily agenda', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 850 });
    await loginViaUi(page, 'member@gmail.com', '12345678', /\/member$/);
    await page.goto('/member/classes');

    await expect(page.getByRole('heading', { name: 'LỊCH HỌC & ĐẶT LỚP' })).toBeVisible();

    // 0. Verify desktop <aside> is sticky 100vh AND class list batches 10 rows at a time (scroll-to-load)
    const detailBtns = page.getByTestId('btn-session-detail');
    await expect(detailBtns.first()).toBeVisible();
    const initialRowCount = await detailBtns.count();
    expect(initialRowCount).toBeLessThanOrEqual(10);

    const asideInitial = await page.locator('aside').first().evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return { position: cs.position, height: Math.round(el.getBoundingClientRect().height) };
    });
    expect(asideInitial.position).toBe('sticky');
    expect(asideInitial.height).toBeLessThanOrEqual(855);

    const scrollGate = page.getByTestId('member-classes-scroll-gate');
    if ((await scrollGate.count()) > 0) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect
        .poll(async () => await detailBtns.count(), { timeout: 6000 })
        .toBeGreaterThan(initialRowCount);

      // Confirm <aside> stayed pinned at top=0 and Logout button remained inside viewport after scrolling
      const stickyAfterScroll = await page.evaluate(() => {
        const aside = document.querySelector('aside');
        const logoutBtn = aside?.querySelector('button');
        return {
          scrollY: window.scrollY,
          asideTop: aside ? Math.round(aside.getBoundingClientRect().top) : -999,
          logoutBottom: logoutBtn ? Math.round(logoutBtn.getBoundingClientRect().bottom) : 9999,
        };
      });
      expect(stickyAfterScroll.scrollY).toBeGreaterThan(200);
      expect(Math.abs(stickyAfterScroll.asideTop)).toBeLessThanOrEqual(2);
      expect(stickyAfterScroll.logoutBottom).toBeLessThanOrEqual(855);
      await page.evaluate(() => window.scrollTo(0, 0));
    }

    // 1. Open Class Session Detail Modal from List view
    const detailBtn = detailBtns.first();
    await expect(detailBtn).toBeVisible();
    await detailBtn.click();

    const modal = page.getByTestId('class-session-detail-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('modal-trainer-card')).toContainText(/HLV /);
    await expect(modal.getByTestId('modal-syllabus-list')).toContainText('01 •');
    await expect(modal.getByTestId('modal-syllabus-list')).toContainText('02 •');
    await expect(modal.getByTestId('modal-syllabus-list')).toContainText('03 •');

    await page.getByRole('button', { name: 'Đóng chi tiết buổi học' }).click();
    await expect(modal).toHaveCount(0);

    // 2. Switch to Calendar View and click a day cell with scheduled sessions
    const calBtn = page.getByTestId('classes-view-calendar');
    await calBtn.click();
    await expect(calBtn).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('classes-calendar-view')).toBeVisible();

    const activeDayCell = page.locator('[data-testid="calendar-day-cell"][data-has-sessions="true"]').first();
    await expect(activeDayCell).toBeVisible();
    await activeDayCell.click();
    await expect(activeDayCell).toHaveAttribute('data-active', 'true');

    const agenda = page.getByTestId('calendar-day-agenda');
    await expect(agenda).toBeVisible();
    await expect(agenda).toContainText(/HLV /);
    await expect(agenda).toContainText(/Dạy gì:/);

    // 3. Open syllabus modal directly from Calendar agenda card
    await agenda.getByTestId('calendar-session-detail-btn').first().click();
    await expect(page.getByTestId('class-session-detail-modal')).toBeVisible();
    await page.getByRole('button', { name: 'Đóng chi tiết buổi học' }).click();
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
