import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { getVietnamHourAndDay } from '../src/modules/member-portal/portal.routes.js';
import { offlineTrainerScheduleStore } from '../src/modules/trainer/trainer.store.js';

describe('Role Trainer Portal API (Overview, Assigned Roster, PT 1:1 Lifecycle, Clients InBody, Profile)', () => {
  async function loginAs(email: string) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Gym@123456' });
    expect(res.status).toBe(200);
    return res.body.data.tokens.accessToken as string;
  }

  it('Blocks MEMBER from accessing /api/trainer/* with 403 FORBIDDEN', async () => {
    const memberToken = await loginAs('member@gym.vn');
    const res = await request(app)
      .get('/api/trainer/overview')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(res.status).toBe(403);
  });

  it('GET /api/trainer/sessions returns only assigned sessions with member roster & supports attendance', async () => {
    const trainerToken = await loginAs('trainer.q1@gym.vn');
    const memberToken = await loginAs('member@gym.vn');

    // Member books sess_boxing_1 (assigned to usr_trn_q1)
    const booked = await request(app)
      .post('/api/classes/sessions/sess_boxing_1/book')
      .set('Authorization', `Bearer ${memberToken}`);
    expect([201, 409]).toContain(booked.status);

    const sessions = await request(app)
      .get('/api/trainer/sessions')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(sessions.status).toBe(200);
    expect(sessions.body.data.length).toBeGreaterThanOrEqual(1);
    const boxing = sessions.body.data.find((s: { id: string }) => s.id === 'sess_boxing_1');
    expect(boxing).toBeTruthy();
    expect(boxing.roster.length).toBeGreaterThanOrEqual(1);

    const bookingId = boxing.roster[0].bookingId as string;
    const attended = await request(app)
      .patch(`/api/classes/bookings/${bookingId}/attendance`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'ATTENDED' });
    expect(attended.status).toBe(200);
    expect(attended.body.data.status).toBe('ATTENDED');
  });

  it('Trainer manages PT 1:1 lifecycle (PENDING -> CONFIRMED -> COMPLETED), notifies member, and blocks invalid transitions', async () => {
    const trainerToken = await loginAs('trainer.q1@gym.vn');
    const memberToken = await loginAs('member@gym.vn');

    // Member books PT with t1 (usr_trn_q1)
    const futureIso = new Date(Date.now() + 96 * 3_600_000).toISOString();
    const created = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        trainerId: 't1',
        scheduledAt: futureIso,
        durationMin: 60,
        note: 'Tập lưng xô và core',
      });
    expect(created.status).toBe(201);
    const ptId = created.body.data.id as string;

    // Trainer sees it in /api/trainer/pt-bookings
    const list = await request(app)
      .get('/api/trainer/pt-bookings')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data.some((b: { id: string }) => b.id === ptId)).toBe(true);

    // Trainer confirms PT booking
    const confirmed = await request(app)
      .patch(`/api/trainer/pt-bookings/${ptId}/status`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'CONFIRMED' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe('CONFIRMED');

    // Member receives notification
    const notifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(notifs.status).toBe(200);
    expect(notifs.body.data.some((n: { dedupeKey: string }) => n.dedupeKey === `pt_${ptId}_CONFIRMED`)).toBe(true);

    // Trainer completes PT booking with completion note
    const completed = await request(app)
      .patch(`/api/trainer/pt-bookings/${ptId}/status`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'COMPLETED', note: 'Kỹ thuật tốt, tăng tạ +2.5kg buổi sau.' });
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe('COMPLETED');

    // Trying to cancel a COMPLETED booking -> 409
    const invalid = await request(app)
      .patch(`/api/trainer/pt-bookings/${ptId}/status`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'CANCELLED' });
    expect(invalid.status).toBe(409);

    // Trainer cannot manipulate another trainer's (t2) PT booking -> 403
    const otherFutureIso = new Date(Date.now() + 120 * 3_600_000).toISOString();
    const otherPt = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ trainerId: 't2', scheduledAt: otherFutureIso, durationMin: 60 });
    expect(otherPt.status).toBe(201);
    const crossDenied = await request(app)
      .patch(`/api/trainer/pt-bookings/${otherPt.body.data.id}/status`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'CONFIRMED' });
    expect(crossDenied.status).toBe(403);
  });

  it('Trainer lists own clients, logs InBody metric (synced with member), blocks non-client (403), and updates profile', async () => {
    const trainerToken = await loginAs('trainer.q1@gym.vn');

    // Clients list includes usr_mem_01 (from prior booking)
    const clients = await request(app)
      .get('/api/trainer/clients')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(clients.status).toBe(200);
    expect(clients.body.data.some((c: { userId: string }) => c.userId === 'usr_mem_01')).toBe(true);

    // Log InBody for own client -> 201
    const logged = await request(app)
      .post('/api/trainer/clients/usr_mem_01/progress')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ weightKg: 67.8, bodyFatPct: 15.5, muscleMassKg: 35.4, note: 'Giảm 0.7% mỡ' });
    expect(logged.status).toBe(201);
    expect(logged.body.data.weightKg).toBe(67.8);

    // Blocked for unrelated member -> 403
    const deniedClient = await request(app)
      .post('/api/trainer/clients/usr_unknown_999/progress')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ weightKg: 70, bodyFatPct: 18, muscleMassKg: 32 });
    expect(deniedClient.status).toBe(403);

    // Update trainer profile
    const updated = await request(app)
      .patch('/api/trainer/profile')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        fullName: 'Võ Đức Anh (Coach Pro)',
        phone: '0901000005',
        specialty: 'Strength & Hypertrophy • CSCS',
        bio: 'Hơn 8 năm huấn luyện vận động viên thể hình và phục hồi chức năng.',
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.trainer.specialty).toBe('Strength & Hypertrophy • CSCS');

    const prof = await request(app)
      .get('/api/trainer/profile')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(prof.status).toBe(200);
    expect(prof.body.data.trainer.specialty).toBe('Strength & Hypertrophy • CSCS');
  });

  it('Evaluates PT 1:1 working hours (06:00-21:00) and offDays in Vietnam UTC+7 even when server runs in UTC', async () => {
    const futureVnSlotIso = (targetVnDay: number, vnHour: number): string => {
      const vnOffsetMs = 7 * 60 * 60 * 1000;
      const baseVn = new Date(Date.now() + vnOffsetMs + 7 * 24 * 60 * 60 * 1000);
      baseVn.setUTCHours(vnHour, 0, 0, 0);
      const deltaDays = (targetVnDay - baseVn.getUTCDay() + 7) % 7;
      baseVn.setUTCDate(baseVn.getUTCDate() + deltaDays);
      return new Date(baseVn.getTime() - vnOffsetMs).toISOString();
    };

    const thursday9am = futureVnSlotIso(4, 9);
    const monday6am = futureVnSlotIso(1, 6);
    const thursday5am = futureVnSlotIso(4, 5);
    const sunday10am = futureVnSlotIso(0, 10);

    // 09:00 VN (+07:00) on future Thursday (day 4)
    expect(getVietnamHourAndDay(new Date(thursday9am))).toEqual({ hour: 9, day: 4 });
    // 06:00 VN (+07:00) on future Monday (day 1 VN, Sunday UTC)
    expect(getVietnamHourAndDay(new Date(monday6am))).toEqual({ hour: 6, day: 1 });
    // 05:00 VN (+07:00) on future Thursday (outside 06:00-21:00)
    expect(getVietnamHourAndDay(new Date(thursday5am))).toEqual({ hour: 5, day: 4 });

    const memberToken = await loginAs('member@gym.vn');
    offlineTrainerScheduleStore.set('usr_trn_q1', {
      workStartHour: 6,
      workEndHour: 21,
      offDays: [0],
    });

    try {
      // 09:00 Vietnam time on future Thursday -> MUST succeed (201) even under TZ=UTC
      const okRes = await request(app)
        .post('/api/portal/pt-bookings')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          trainerId: 't1',
          scheduledAt: thursday9am,
          durationMin: 60,
          note: 'Test 09:00 giờ VN trên server UTC',
        });
      expect(okRes.status).toBe(201);

      // 05:00 Vietnam time -> MUST be rejected (422 OUTSIDE_TRAINER_HOURS)
      const earlyRes = await request(app)
        .post('/api/portal/pt-bookings')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          trainerId: 't1',
          scheduledAt: thursday5am,
          durationMin: 60,
        });
      expect(earlyRes.status).toBe(422);
      expect(earlyRes.body.code).toBe('OUTSIDE_TRAINER_HOURS');

      // Sunday 10:00 Vietnam time -> MUST be rejected (422 offDay 0)
      const sundayRes = await request(app)
        .post('/api/portal/pt-bookings')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          trainerId: 't1',
          scheduledAt: sunday10am,
          durationMin: 60,
        });
      expect(sundayRes.status).toBe(422);
      expect(sundayRes.body.code).toBe('OUTSIDE_TRAINER_HOURS');
    } finally {
      offlineTrainerScheduleStore.delete('usr_trn_q1');
    }
  });
});
