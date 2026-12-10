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

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ?? 'https://fitcore-api-oylw.onrender.com/api'
).replace(/\/+$/, '');

test.describe('2-Way MEMBER <-> TRAINER Live Sync (Parallel Chrome Contexts)', () => {
  test('Member books PT 1:1 -> Trainer confirms & completes -> Member gets notification -> Trainer logs InBody & Roster attendance', async ({
    browser,
    request,
  }) => {
    // 0. Ensure demo member@gmail.com has at least 1 active PT_PACK session remaining (self-healing across repeated E2E runs)
    const recLogin = await request.post(`${API_BASE}/auth/login`, {
      data: { email: 'reception@gmail.com', password: '12345678' },
    });
    expect(recLogin.status()).toBe(200);
    const recJson = (await recLogin.json()) as {
      data: { tokens: { accessToken: string }; user: { branchIds: string[] } };
    };
    const recToken = recJson.data.tokens.accessToken;
    const branchId = recJson.data.user.branchIds[0] ?? 'branch_q1';

    const memListRes = await request.get(`${API_BASE}/members?search=member@gmail.com`, {
      headers: { Authorization: `Bearer ${recToken}` },
    });
    type MemberRow = { id: string; email?: string; user?: { email?: string } };
    const memListJson = (await memListRes.json()) as {
      data: MemberRow[] | { members?: MemberRow[]; items?: MemberRow[] };
    };
    const memRows = Array.isArray(memListJson.data)
      ? memListJson.data
      : (memListJson.data?.members ?? memListJson.data?.items ?? []);
    const demoMember = memRows.find(
      (m) => (m.email ?? m.user?.email ?? '').toLowerCase() === 'member@gmail.com'
    );
    const plansRes = await request.get(`${API_BASE}/plans`);
    const plansJson = (await plansRes.json()) as {
      data: Array<{ id: string; type?: string; isActive?: boolean; totalSessions?: number | null }>;
    };
    const ptPlan = plansJson.data.find(
      (p) => p.type === 'PT_PACK' && p.isActive !== false && (p.totalSessions ?? 0) >= 1
    );
    expect(demoMember).toBeTruthy();
    expect(ptPlan).toBeTruthy();
    const topupRes = await request.post(`${API_BASE}/payments/checkout`, {
      headers: { Authorization: `Bearer ${recToken}` },
      data: {
        planId: ptPlan!.id,
        branchId,
        method: 'CASH',
        memberId: demoMember!.id,
        autoConfirmCash: true,
        idempotencyKey: `e2e-pt-topup-${Date.now()}`,
      },
    });
    expect(topupRes.status()).toBe(201);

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

      // Verify Member sees Trainer's InBody log at /member/progress after scrolling (real mouse wheel) to reveal Stage 2 -> Stage 3
      await memberPage.goto('/member/progress');
      await expect(memberPage.getByText('BIỂU ĐỒ CÂN NẶNG & TỶ LỆ MỠ')).toBeVisible();
      await memberPage.waitForTimeout(150);
      await memberPage.mouse.wheel(0, 450);
      await expect(memberPage.getByText(/GIÁO ÁN TẬP LUYỆN TỪ HUẤN LUYỆN VIÊN/)).toBeVisible();
      await memberPage.waitForTimeout(420);
      await memberPage.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await memberPage.mouse.wheel(0, 450);
      await expect(memberPage.getByText(inbodyNote)).toBeVisible();
    } finally {
      await memberCtx.close();
      await trainerCtx.close();
    }
  });
});
