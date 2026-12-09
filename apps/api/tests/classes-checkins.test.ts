import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { buildDailyScheduleBlueprint } from '../src/modules/classes/class.service.js';

async function loginAs(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Gym@123456',
  });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('Sprint 3A Strict QA: Classes, FIFO Waitlist, 4h Cancel, QR Check-in & Portal', () => {
  let memberToken = '';
  let saToken = '';
  let recToken = '';
  let trainerToken = '';

  beforeAll(async () => {
    memberToken = await loginAs('member@gym.vn');
    saToken = await loginAs('superadmin@gym.vn');
    recToken = await loginAs('reception.q1@gym.vn');
    trainerToken = await loginAs('trainer.q1@gym.vn');
  });

  it('1. Concurrency + FIFO Waitlist: 2 users book 1-seat class -> 1 BOOKED, 1 WAITLISTED; cancel >=4h promotes FIFO', async () => {
    const [b1, b2] = await Promise.all([
      request(app)
        .post('/api/classes/sessions/sess_yoga_race/book')
        .set('Authorization', `Bearer ${memberToken}`),
      request(app)
        .post('/api/classes/sessions/sess_yoga_race/book')
        .set('Authorization', `Bearer ${saToken}`),
    ]);

    expect(b1.status).toBe(201);
    expect(b2.status).toBe(201);
    const statuses = [b1.body.data.status, b2.body.data.status].sort();
    expect(statuses).toEqual(['BOOKED', 'WAITLISTED']);

    const bookedRes = b1.body.data.status === 'BOOKED' ? b1 : b2;
    const cancelActor = b1.body.data.status === 'BOOKED' ? memberToken : saToken;

    // Cancel >= 4h before start -> promotes waitlisted user to BOOKED
    const cancelRes = await request(app)
      .patch(`/api/classes/bookings/${bookedRes.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${cancelActor}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.booking.status).toBe('CANCELLED');
    expect(cancelRes.body.data.promotedBooking).not.toBeNull();
    expect(cancelRes.body.data.promotedBooking.status).toBe('BOOKED');
  });

  it('2. 4-hour Cancel Rule & Trainer Scope: cancel <4h rejected (422); TRAINER denied on unassigned class (403)', async () => {
    const bookRes = await request(app)
      .post('/api/classes/sessions/sess_hiit_late/book')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(bookRes.status).toBe(201);
    const bookingId = bookRes.body.data.id as string;

    // Starts in 1h (< 4h) -> Member free cancel rejected
    const cancelRes = await request(app)
      .patch(`/api/classes/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(cancelRes.status).toBe(422);
    expect(cancelRes.body.code).toBe('CANCEL_WINDOW_PASSED');

    // trainer.q1 is NOT assigned to sess_hiit_late (usr_trn_other) -> 403 FORBIDDEN
    const attRes = await request(app)
      .patch(`/api/classes/bookings/${bookingId}/attendance`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'ATTENDED' });
    expect(attRes.status).toBe(403);
    expect(attRes.body.code).toBe('FORBIDDEN');
  });

  it('3. QR Check-in: succeeds once, blocks duplicate within 30m (409), blocks expired (422), atomic session decrement', async () => {
    // Valid monthly check-in
    const ok1 = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ qrToken: 'QR-Q1-MEMBER-001', branchId: 'branch_q1' });
    expect(ok1.status).toBe(201);

    // Duplicate check-in within 30-min cooldown -> 409
    const dup = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ qrToken: 'QR-Q1-MEMBER-001', branchId: 'branch_q1' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('DUPLICATE_CHECKIN');

    // Expired membership -> 422
    const exp = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ qrToken: 'QR-Q1-EXPIRED', branchId: 'branch_q1' });
    expect(exp.status).toBe(422);
    expect(exp.body.code).toBe('MEMBERSHIP_INACTIVE');

    // Session pack (1 session left) -> decrements to 0
    const pack1 = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ qrToken: 'QR-Q1-PACK-1', branchId: 'branch_q1' });
    expect(pack1.status).toBe(201);
    expect(pack1.body.data.sessionsLeftAfter).toBe(0);
  });

  it('4. Member Portal API: GET /api/trainers & GET/POST /api/progress (InBody)', async () => {
    const trRes = await request(app).get('/api/trainers?tag=BOXING');
    expect(trRes.status).toBe(200);
    expect(trRes.body.data.length).toBe(1);

    const progRes = await request(app)
      .post('/api/progress')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ weightKg: 68.0, bodyFatPct: 15.9, muscleMassKg: 35.1, note: 'Đo tháng 12' });
    expect(progRes.status).toBe(201);
    expect(progRes.body.data.weightKg).toBe(68.0);
  });

  it('5. Auto-Rolling 7-Day Multi-Slot Blueprint covers all 6 disciplines with multiple time slots and zero room conflicts', () => {
    const allCategories = new Set<string>();
    let totalWeeklySlots = 0;

    for (let dow = 0; dow < 7; dow++) {
      const slots = buildDailyScheduleBlueprint(dow);
      expect(slots.length).toBeGreaterThanOrEqual(10);
      totalWeeklySlots += slots.length;

      // Verify same discipline (e.g. YOGA) has multiple distinct time slots in a single day
      const yogaTimes = slots.filter((s) => s.category === 'YOGA').map((s) => s.time);
      expect(new Set(yogaTimes).size).toBeGreaterThanOrEqual(2);

      // Verify Studio 01 stays reserved for manual/E2E scheduling and zero room overlap occurs
      const roomWindows = new Map<string, Array<{ start: number; end: number }>>();
      for (const slot of slots) {
        allCategories.add(slot.category);
        expect(slot.room.toLowerCase()).not.toBe('studio 01');
        const [hh, mm] = slot.time.split(':').map(Number);
        const startMin = hh * 60 + mm;
        const endMin = startMin + slot.durationMin;
        const key = slot.room.toLowerCase();
        const list = roomWindows.get(key) ?? [];
        for (const prev of list) {
          expect(startMin < prev.end && endMin > prev.start).toBe(false);
        }
        list.push({ start: startMin, end: endMin });
        roomWindows.set(key, list);
      }
    }

    expect(totalWeeklySlots).toBeGreaterThanOrEqual(70);
    expect(Array.from(allCategories).sort()).toEqual([
      'BOXING',
      'CYCLING',
      'HIIT',
      'PILATES',
      'STRENGTH',
      'YOGA',
    ]);
  });

  it('6. GET /api/classes/sessions includes Trainer profile details & 3-stage workout syllabus for every session', async () => {
    const res = await request(app).get('/api/classes/sessions');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const sessions = res.body.data as Array<{
      trainerName: string;
      trainerAvatar: string;
      trainerSpecialty: string;
      trainerBio: string;
      level: string;
      caloriesBurn: string;
      equipmentNote: string;
      focusSummary: string;
      durationMin: number;
      syllabus: Array<{ phase: string; durationMin: number; exercises: string[] }>;
    }>;
    expect(sessions.length).toBeGreaterThan(0);

    for (const s of sessions) {
      expect(typeof s.trainerName).toBe('string');
      expect(s.trainerName.length).toBeGreaterThan(0);
      expect(s.trainerAvatar).toMatch(/^\/images\/trainers\/|^https?:\/\//);
      expect(s.trainerSpecialty.length).toBeGreaterThan(5);
      expect(s.trainerBio.length).toBeGreaterThan(15);
      expect(s.level.length).toBeGreaterThan(3);
      expect(s.caloriesBurn).toMatch(/kcal/i);
      expect(s.equipmentNote.length).toBeGreaterThan(10);
      expect(s.focusSummary.length).toBeGreaterThan(10);
      expect(s.durationMin).toBeGreaterThanOrEqual(30);
      expect(Array.isArray(s.syllabus)).toBe(true);
      expect(s.syllabus.length).toBe(3);
      for (const stage of s.syllabus) {
        expect(stage.phase.length).toBeGreaterThan(3);
        expect(stage.durationMin).toBeGreaterThan(0);
        expect(stage.exercises.length).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
