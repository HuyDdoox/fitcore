import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers';

function randomFutureDateIso(): { dateVal: string; timeVal: string } {
  // Pick a unique future date 10..60 days ahead in Vietnam UTC+7 (never Sunday off-day)
  const daysAhead = 10 + Math.floor(Math.random() * 50);
  const vnTarget = new Date(Date.now() + daysAhead * 86_400_000 + 7 * 3_600_000);
  if (vnTarget.getUTCDay() === 0) {
    vnTarget.setUTCDate(vnTarget.getUTCDate() + 1);
  }
  const dateVal = vnTarget.toISOString().slice(0, 10);
  const hour = 9 + Math.floor(Math.random() * 10);
  const timeVal = `${String(hour).padStart(2, '0')}:00`;
  return { dateVal, timeVal };
}

test.describe('2-Way MEMBER <-> TRAINER Live Sync (Parallel Chrome Contexts)', () => {
  test('Member books PT 1:1 -> Trainer confirms & completes -> Member gets notification -> Trainer logs InBody & Roster attendance', async ({
    browser,
  }) => {
    const memberCtx = await browser.newContext();
    const trainerCtx = await browser.newContext();
    const memberPage = await memberCtx.newPage();
    const trainerPage = await trainerCtx.newPage();

    try {
      const stamp = Date.now();
      const ptNote = `E2E PT Squat ${stamp}`;
      const completeNote = `E2E Form chuẩn ${stamp}`;
      const inbodyNote = `E2E InBody ${stamp}`;
      const { dateVal, timeVal } = randomFutureDateIso();

      // 1. Login both roles in parallel browser contexts
      await Promise.all([
        loginViaUi(memberPage, 'member@gmail.com', '12345678', /\/member$/),
        loginViaUi(trainerPage, 'trainer@gmail.com', '12345678', /\/trainer$/),
      ]);

      // 2. Member opens /member/trainers and books PT 1:1 with Q1 Trainer (Võ Đức Anh)
      await memberPage.goto('/member/trainers');
      await expect(memberPage.getByRole('heading', { name: 'HUẤN LUYỆN VIÊN CÁ NHÂN (1:1)' })).toBeVisible();

      const trainerCard = memberPage.locator('div.border', { hasText: 'VÕ ĐỨC ANH' }).first();
      await expect(trainerCard).toBeVisible();
      await trainerCard.getByRole('button', { name: 'ĐẶT LỊCH PT 1:1' }).click();

      // Fill PT modal form
      const modal = memberPage.locator('form', { hasText: 'Ngày tập' });
      await modal.locator('input[type="date"]').fill(dateVal);
      await modal.locator('input[type="time"]').fill(timeVal);
      await modal.locator('textarea').fill(ptNote);
      await modal.getByRole('button', { name: 'XÁC NHẬN ĐẶT LỊCH' }).click();

      await expect(memberPage.getByText('Đã gửi yêu cầu đặt lịch PT!')).toBeVisible();
      await expect(memberPage.getByText(ptNote)).toBeVisible();

      // 3. Trainer opens /trainer/pt-bookings, sees the new PT request, confirms -> completes with note
      await trainerPage.goto('/trainer/pt-bookings');
      await expect(trainerPage.getByRole('heading', { name: 'LỊCH HẸN HUẤN LUYỆN 1:1' })).toBeVisible();

      const ptRow = trainerPage.locator('div.p-5', { hasText: ptNote }).first();
      await expect(ptRow).toBeVisible();

      // Confirm PT
      await ptRow.getByRole('button', { name: 'XÁC NHẬN' }).click();
      await expect(trainerPage.getByText('Đã xác nhận lịch hẹn PT!')).toBeVisible();
      await expect(ptRow.getByText('ĐÃ XÁC NHẬN')).toBeVisible();

      // Complete PT with trainer note
      await ptRow.getByRole('button', { name: 'HOÀN THÀNH BUỔI' }).click();
      const completeModal = trainerPage.locator('form', { hasText: 'Ghi chú kết quả' });
      await completeModal.locator('textarea').fill(completeNote);
      await completeModal.getByRole('button', { name: 'XÁC NHẬN' }).click();

      await expect(trainerPage.getByText('Đã đánh dấu hoàn thành buổi tập!')).toBeVisible();
      await expect(ptRow.getByText('HOÀN THÀNH')).toBeVisible();

      // 4. Member returns to /member, opens Facebook-style Notification Bell, verifies notification arrived, marks as read
      await memberPage.goto('/member');
      await memberPage.getByTestId('notification-bell').click();
      await expect(memberPage.getByText(/đã xác nhận lịch PT 1:1|Hoàn thành buổi tập PT 1:1/).first()).toBeVisible();
      const markReadBtn = memberPage.getByRole('button', { name: 'Đã đọc' }).first();
      if ((await markReadBtn.count()) > 0) {
        await markReadBtn.click();
        await expect(memberPage.getByText('Đã đánh dấu đã đọc')).toBeVisible();
      }

      // 5. Trainer opens /trainer/classes and verifies assigned classes + Roster UI loads cleanly
      await trainerPage.goto('/trainer/classes');
      await expect(trainerPage.getByRole('heading', { name: 'LỊCH DẠY & ROSTER HỌC VIÊN' })).toBeVisible();
      await expect(trainerPage.getByText(/Sĩ số:/).first()).toBeVisible();

      // 6. Trainer opens /trainer/clients, logs InBody for Đỗ Gia Hân -> synced to /member/progress
      await trainerPage.goto('/trainer/clients');
      await expect(trainerPage.getByRole('heading', { name: 'DANH SÁCH HỌC VIÊN PHỤ TRÁCH' })).toBeVisible();

      const clientCard = trainerPage.locator('div.border.bg-white', { hasText: 'Đỗ Gia Hân' }).first();
      await expect(clientCard).toBeVisible();
      await clientCard.getByRole('button', { name: 'ĐO INBODY' }).click();

      const inbodyModal = trainerPage.locator('form', { hasText: 'Nhận xét tiến độ của HLV' });
      await inbodyModal.locator('input[type="number"]').nth(0).fill('68.4');
      await inbodyModal.locator('input[type="number"]').nth(1).fill('15.6');
      await inbodyModal.locator('input[type="number"]').nth(2).fill('35.3');
      await inbodyModal.locator('textarea').fill(inbodyNote);
      await inbodyModal.getByRole('button', { name: 'LƯU CHỈ SỐ' }).click();

      await expect(trainerPage.getByText('Đã lưu chỉ số InBody!')).toBeVisible();

      // Verify Member immediately sees Trainer's InBody log at /member/progress
      await memberPage.goto('/member/progress');
      await expect(memberPage.getByText(inbodyNote)).toBeVisible();
    } finally {
      await memberCtx.close();
      await trainerCtx.close();
    }
  });
});
