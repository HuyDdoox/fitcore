import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { getVietnamHourAndDay } from '../src/modules/member-portal/portal.routes.js';
import { offlineTrainerScheduleStore } from '../src/modules/trainer/trainer.store.js';

describe('Public Trainer Directory, Detail Profile, Reviews & Direct PT Booking', () => {
  async function loginAs(email: string) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Gym@123456' });
    expect(res.status).toBe(200);
    return res.body.data.tokens.accessToken as string;
  }

  it('GET /api/home routes Banner 03 to /trainers and enriches liveData.trainers with tags, rating & latestReview', async () => {
    const res = await request(app).get('/api/home');
    expect(res.status).toBe(200);

    const trainerBanner = res.body.data.banners.find(
      (b: { dataSource: string }) => b.dataSource === 'TRAINERS'
    );
    expect(trainerBanner).toBeTruthy();
    expect(trainerBanner.ctaHref).toBe('/trainers');

    const trainers = res.body.data.liveData.trainers as Array<{
      id: string;
      tags: string[];
      rating: number | null;
      reviewCount: number;
      latestReview: { title: string; rating: number } | null;
    }>;
    expect(trainers.length).toBeGreaterThanOrEqual(1);
    const t1 = trainers.find((t) => t.id === 't1');
    expect(t1).toBeTruthy();
    expect(Array.isArray(t1!.tags)).toBe(true);
    expect(t1!.tags.length).toBeGreaterThanOrEqual(1);
    expect(t1!.latestReview).toBeTruthy();
    expect(t1!.latestReview!.rating).toBe(5);
  });

  it('GET /api/trainers exposes classesTaught, latestReview, workStartHour/EndHour and supports tag filter', async () => {
    const allRes = await request(app).get('/api/trainers');
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.length).toBeGreaterThanOrEqual(3);

    const t1 = allRes.body.data.find((t: { id: string }) => t.id === 't1');
    expect(t1).toBeTruthy();
    expect(Array.isArray(t1.classesTaught)).toBe(true);
    expect(t1.latestReview?.title).toContain('HLV chỉnh kỹ thuật');
    expect(typeof t1.workStartHour).toBe('number');
    expect(typeof t1.workEndHour).toBe('number');

    const boxingRes = await request(app).get('/api/trainers?tag=BOXING');
    expect(boxingRes.status).toBe(200);
    expect(boxingRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(
      boxingRes.body.data.every((t: { tags: string[] }) => t.tags.includes('BOXING'))
    ).toBe(true);
  });

  it('GET /api/trainers/:id returns full PT profile + published trainee reviews (200) and 404 for unknown ID', async () => {
    const okRes = await request(app).get('/api/trainers/t1');
    expect(okRes.status).toBe(200);
    const detail = okRes.body.data;
    expect(detail.id).toBe('t1');
    expect(detail.spec).toContain('Strength');
    expect(detail.bio.length).toBeGreaterThan(5);
    expect(Array.isArray(detail.classesTaught)).toBe(true);
    expect(Array.isArray(detail.reviews)).toBe(true);
    expect(detail.reviews.length).toBeGreaterThanOrEqual(1);
    expect(detail.reviews[0].rating).toBe(5);

    const missingRes = await request(app).get('/api/trainers/nonexistent_pt_999');
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.code).toBe('NOT_FOUND');
  });

  it('Member inspects /api/trainers/:id and books PT 1:1 directly after purchasing PT_PACK', async () => {
    const recToken = await loginAs('reception.q1@gym.vn');
    const memberToken = await loginAs('member@gym.vn');

    const detailRes = await request(app).get('/api/trainers/t2');
    expect(detailRes.status).toBe(200);
    const trainerId = detailRes.body.data.id as string;

    const ptPack = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        memberId: 'usr_mem_01',
        planId: 'plan_pt12',
        branchId: 'branch_q1',
        method: 'CASH',
        autoConfirmCash: true,
        idempotencyKey: `pt-dir-pack-${Date.now()}`,
      });
    expect(ptPack.status).toBe(201);

    const vnDate = new Date(Date.now() + 72 * 3_600_000 + 7 * 3_600_000);
    if (vnDate.getUTCDay() === 0) vnDate.setUTCDate(vnDate.getUTCDate() + 1);
    const slot = new Date(`${vnDate.toISOString().slice(0, 10)}T15:00:00+07:00`);
    const bookRes = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        trainerId,
        scheduledAt: slot.toISOString(),
        durationMin: 60,
        note: 'Book trực tiếp từ trang chi tiết HLV',
      });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.data.trainerId).toBe(trainerId);
  });

  it('Evaluates PT 1:1 working hours (06:00-21:00) and off-days in Vietnam UTC+7 regardless of server TZ', async () => {
    const futureVnSlotIso = (targetVnDay: number, vnHour: number): string => {
      const vnOffsetMs = 7 * 60 * 60 * 1000;
      const baseVn = new Date(Date.now() + vnOffsetMs + 7 * 24 * 60 * 60 * 1000);
      baseVn.setUTCHours(vnHour, 0, 0, 0);
      const deltaDays = (targetVnDay - baseVn.getUTCDay() + 7) % 7;
      baseVn.setUTCDate(baseVn.getUTCDate() + deltaDays);
      return new Date(baseVn.getTime() - vnOffsetMs).toISOString();
    };

    const thursday9am = futureVnSlotIso(4, 9);
    const thursday5am = futureVnSlotIso(4, 5);
    const sunday10am = futureVnSlotIso(0, 10);

    // 09:00 Vietnam time on future Thursday (day 4)
    expect(getVietnamHourAndDay(new Date(thursday9am))).toEqual({ hour: 9, day: 4 });
    // 05:00 Vietnam time on future Thursday (outside 06:00-21:00)
    expect(getVietnamHourAndDay(new Date(thursday5am))).toEqual({ hour: 5, day: 4 });
    // 10:00 Vietnam time on future Sunday (day 0 off-day)
    expect(getVietnamHourAndDay(new Date(sunday10am))).toEqual({ hour: 10, day: 0 });

    const memberToken = await loginAs('member@gym.vn');
    offlineTrainerScheduleStore.set('t1', { workStartHour: 6, workEndHour: 21, offDays: [0] });

    try {
      const okMorning = await request(app)
        .post('/api/portal/pt-bookings')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          trainerId: 't1',
          scheduledAt: thursday9am,
          durationMin: 60,
          note: 'Đặt ca 09:00 giờ Việt Nam (02:00Z)',
        });
      expect(okMorning.status).toBe(201);

      const tooEarly = await request(app)
        .post('/api/portal/pt-bookings')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          trainerId: 't1',
          scheduledAt: thursday5am,
          durationMin: 60,
        });
      expect(tooEarly.status).toBe(422);
      expect(tooEarly.body.code).toBe('OUTSIDE_TRAINER_HOURS');

      const sundayOff = await request(app)
        .post('/api/portal/pt-bookings')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          trainerId: 't1',
          scheduledAt: sunday10am,
          durationMin: 60,
        });
      expect(sundayOff.status).toBe(422);
      expect(sundayOff.body.code).toBe('OUTSIDE_TRAINER_HOURS');
    } finally {
      offlineTrainerScheduleStore.delete('t1');
    }
  });

  it('Supports Weekly/Monthly batch PT 1:1 booking and enforces remaining bookable quota (PT_QUOTA_EXCEEDED)', async () => {
    const recToken = await loginAs('reception.q1@gym.vn');
    const uniqueEmail = `pt.weekly.${Date.now()}@gmail.com`;
    const regRes = await request(app).post('/api/auth/register').send({
      fullName: 'Học Viên PT Tuần',
      email: uniqueEmail,
      password: 'Password123!',
      phone: '0909888777',
    });
    expect(regRes.status).toBe(201);
    const newUserId = regRes.body.data.user.id as string;
    const newUserToken = regRes.body.data.tokens.accessToken as string;

    // Purchase Weekly PT 1:1 pack (3 sessions, 1,390,000 VND)
    const buyWeek = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        memberId: newUserId,
        planId: 'plan_pt_week',
        branchId: 'branch_q1',
        method: 'CASH',
        autoConfirmCash: true,
        idempotencyKey: `pt-week-pack-${Date.now()}`,
      });
    expect(buyWeek.status).toBe(201);

    // Overview reports 3 sessionsLeft & 3 bookableSessions
    const ovBefore = await request(app)
      .get('/api/portal/member-overview')
      .set('Authorization', `Bearer ${newUserToken}`);
    expect(ovBefore.status).toBe(200);
    expect(ovBefore.body.data.activePtMembership?.sessionsLeft).toBe(3);
    expect(ovBefore.body.data.activePtMembership?.bookableSessions).toBe(3);

    // Helper: pick next Monday + Wednesday + Friday + next Monday in Vietnam +07:00
    const baseVn = new Date(Date.now() + 14 * 86_400_000 + 7 * 3_600_000);
    while (baseVn.getUTCDay() !== 1) baseVn.setUTCDate(baseVn.getUTCDate() + 1);
    const makeSlot = (offsetDays: number, hour = '09:00') => {
      const d = new Date(baseVn.getTime() + offsetDays * 86_400_000);
      return new Date(`${d.toISOString().slice(0, 10)}T${hour}:00+07:00`).toISOString();
    };
    const fourSlots = [makeSlot(0), makeSlot(2), makeSlot(4), makeSlot(7)];
    const threeSlots = [makeSlot(0), makeSlot(2), makeSlot(4)];

    // Requesting 4 slots with 3-session pack -> 422 PT_QUOTA_EXCEEDED
    const tooMany = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${newUserToken}`)
      .send({
        trainerId: 't3',
        bookingMode: 'WEEKLY',
        scheduledSlots: fourSlots,
        durationMin: 60,
        note: 'Thử đặt vượt số buổi PT',
      });
    expect(tooMany.status).toBe(422);
    expect(tooMany.body.code).toBe('PT_QUOTA_EXCEEDED');

    // Requesting 3 weekly slots (Mon/Wed/Fri) -> 201 Created with createdCount = 3
    const weeklyOk = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${newUserToken}`)
      .send({
        trainerId: 't3',
        bookingMode: 'WEEKLY',
        scheduledSlots: threeSlots,
        durationMin: 60,
        note: 'Lịch PT cố định T2-T4-T6',
      });
    expect(weeklyOk.status).toBe(201);
    expect(weeklyOk.body.data.createdCount).toBe(3);
    expect(weeklyOk.body.data.bookings).toHaveLength(3);

    // Now bookableSessions is 0 -> booking 1 extra slot must be blocked with PT_QUOTA_EXCEEDED
    const ovAfter = await request(app)
      .get('/api/portal/member-overview')
      .set('Authorization', `Bearer ${newUserToken}`);
    expect(ovAfter.body.data.activePtMembership?.bookableSessions).toBe(0);

    const extraDenied = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${newUserToken}`)
      .send({
        trainerId: 't3',
        bookingMode: 'SINGLE',
        scheduledAt: makeSlot(7, '10:00'),
        durationMin: 60,
      });
    expect(extraDenied.status).toBe(422);
    expect(extraDenied.body.code).toBe('PT_QUOTA_EXCEEDED');
  });
});
