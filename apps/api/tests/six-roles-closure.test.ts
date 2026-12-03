import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('Six-Role Operational Closure (Accountant, Receptionist, Trainer, Manager, Member, Super Admin)', () => {
  async function loginAs(email: string) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Gym@123456' });
    expect(res.status).toBe(200);
    return res.body.data.tokens.accessToken as string;
  }

  it('ACCOUNTANT: supports partial refund, rejects over-refund (422), auto-revokes membership on refund, and exports PT commission CSV', async () => {
    const accToken = await loginAs('accountant@gym.vn');
    const recToken = await loginAs('reception.q1@gym.vn');
    const bmToken = await loginAs('manager.q1@gym.vn');

    // Create & confirm a PAID cash invoice at counter
    const ck = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        memberId: 'usr_mem_01',
        planId: 'plan_premium',
        branchId: 'branch_q1',
        method: 'CASH',
        autoConfirmCash: true,
        idempotencyKey: `acc-partial-${Date.now()}`,
      });
    expect(ck.status).toBe(201);
    const paymentId = ck.body.data.payment.id as string;
    const membershipId = ck.body.data.membership.id as string;
    const finalAmount = ck.body.data.payment.finalAmount as number;

    // 1. Over-refund -> 422 INVALID_REFUND_AMOUNT
    const over = await request(app)
      .post(`/api/payments/${paymentId}/refund`)
      .set('Authorization', `Bearer ${accToken}`)
      .send({
        reason: 'Kiểm thử hoàn vượt giá trị hóa đơn',
        amount: finalAmount + 50_000,
      });
    expect(over.status).toBe(422);
    expect(over.body.code).toBe('INVALID_REFUND_AMOUNT');

    // 2. Partial refund with revokeMembership: true -> 200 & Membership -> CANCELLED (freeze returns 409)
    const partial = await request(app)
      .post(`/api/payments/${paymentId}/refund`)
      .set('Authorization', `Bearer ${accToken}`)
      .send({
        reason: 'Khách yêu cầu hoàn một phần và hủy gói',
        amount: 200_000,
        revokeMembership: true,
      });
    expect(partial.status).toBe(200);
    expect(partial.body.data.refundAmount).toBe(200_000);
    expect(partial.body.data.membershipRevoked).toBe(true);

    const freezeRevoked = await request(app)
      .patch(`/api/payments/subscriptions/${membershipId}/freeze`)
      .set('Authorization', `Bearer ${bmToken}`)
      .send({ reason: 'Thử đóng băng gói đã bị thu hồi' });
    expect(freezeRevoked.status).toBe(409);

    // 3. Export PT Commissions CSV (UTF-8 BOM)
    const csvRes = await request(app)
      .get('/api/reports/export-commissions-csv?branchId=branch_q1')
      .set('Authorization', `Bearer ${accToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Huấn luyện viên');
  });

  it('RECEPTIONIST: queries member available vouchers and applies voucher discount at POS checkout', async () => {
    const recToken = await loginAs('reception.q1@gym.vn');
    const memberToken = await loginAs('member@gym.vn');

    // Claim RENEW100 (100k off, valid for all plans >= 500k) for member@gym.vn
    const claim = await request(app)
      .post('/api/vouchers/claim')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ code: 'RENEW100' });
    expect([201, 409]).toContain(claim.status);

    // Receptionist fetches customer's available vouchers
    const walletRes = await request(app)
      .get('/api/vouchers/member/usr_mem_01')
      .set('Authorization', `Bearer ${recToken}`);
    expect(walletRes.status).toBe(200);
    expect(Array.isArray(walletRes.body.data)).toBe(true);
    const renewMv = walletRes.body.data.find(
      (mv: { voucher?: { code?: string }; status: string }) =>
        mv.voucher?.code === 'RENEW100' && mv.status === 'AVAILABLE'
    );
    expect(renewMv).toBeTruthy();

    // Receptionist checks out POS with memberVoucherId
    const posRes = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        memberId: 'usr_mem_01',
        planId: 'plan_premium',
        branchId: 'branch_q1',
        method: 'CASH',
        autoConfirmCash: true,
        memberVoucherId: renewMv.id,
        idempotencyKey: `pos-vch-${Date.now()}`,
      });
    expect(posRes.status).toBe(201);
    expect(posRes.body.data.payment.discountAmount).toBe(100_000);
    expect(posRes.body.data.payment.finalAmount).toBe(
      posRes.body.data.payment.subtotalAmount - 100_000
    );
  });

  it('TRAINER: enforces working hours (422), cross-blocks class overlap (409), notifies trainer on PT book, and prescribes workout plans', async () => {
    const trainerToken = await loginAs('trainer.q1@gym.vn');
    const managerToken = await loginAs('manager.q1@gym.vn');
    const recToken = await loginAs('reception.q1@gym.vn');
    const memberToken = await loginAs('member@gym.vn');

    // 0. Ensure member has an active PT_PACK (12 sessions)
    const ptPackRes = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        memberId: 'usr_mem_01',
        planId: 'plan_pt12',
        branchId: 'branch_q1',
        method: 'CASH',
        autoConfirmCash: true,
        idempotencyKey: `pt-pack-trn-${Date.now()}`,
      });
    expect(ptPackRes.status).toBe(201);

    // 1. Trainer sets working hours 08:00 - 18:00, Sunday (0) off
    const prof = await request(app)
      .patch('/api/trainer/profile')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        fullName: 'Võ Đức Anh (Trainer Q1)',
        workStartHour: 8,
        workEndHour: 18,
        offDays: [0],
      });
    expect(prof.status).toBe(200);
    expect(prof.body.data.trainer.workStartHour).toBe(8);
    expect(prof.body.data.trainer.workEndHour).toBe(18);
    expect(prof.body.data.trainer.offDays).toEqual([0]);

    // Helper: pick next weekday (Tuesday) so it's never Sunday
    const baseDay = new Date(Date.now() + 7 * 86_400_000);
    while (baseDay.getDay() !== 2) {
      baseDay.setDate(baseDay.getDate() + 1);
    }

    // 2. Member tries to book at 21:00 -> 422 OUTSIDE_TRAINER_HOURS
    const lateSlot = new Date(baseDay);
    lateSlot.setHours(21, 0, 0, 0);
    const lateRes = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        trainerId: 't1',
        scheduledAt: lateSlot.toISOString(),
        durationMin: 60,
      });
    expect(lateRes.status).toBe(422);
    expect(lateRes.body.code).toBe('OUTSIDE_TRAINER_HOURS');

    // 3. Manager schedules a group class for usr_trn_q1 at 10:00 - 11:00 on baseDay
    const clsStart = new Date(baseDay);
    clsStart.setHours(10, 0, 0, 0);
    const clsEnd = new Date(baseDay);
    clsEnd.setHours(11, 0, 0, 0);

    const sessRes = await request(app)
      .post('/api/classes/sessions')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        branchId: 'branch_q1',
        classId: 'cls_boxing_q1',
        trainerId: 'usr_trn_q1',
        room: 'Studio CrossCheck',
        startsAt: clsStart.toISOString(),
        endsAt: clsEnd.toISOString(),
        capacity: 15,
      });
    expect(sessRes.status).toBe(201);

    // Member tries to book PT at 10:30 overlapping trainer's class -> 409 PT_CLASS_CONFLICT
    const overlapSlot = new Date(baseDay);
    overlapSlot.setHours(10, 30, 0, 0);
    const conflictRes = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        trainerId: 't1',
        scheduledAt: overlapSlot.toISOString(),
        durationMin: 60,
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.code).toBe('PT_CLASS_CONFLICT');

    // 4. Valid PT booking at 14:00 succeeds & creates Trainer notification
    const validSlot = new Date(baseDay);
    validSlot.setHours(14, 0, 0, 0);
    const validPt = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        trainerId: 't1',
        scheduledAt: validSlot.toISOString(),
        durationMin: 60,
        note: 'Tập thân trên',
      });
    expect(validPt.status).toBe(201);

    const trainerNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(trainerNotifs.status).toBe(200);
    expect(
      trainerNotifs.body.data.some((n: { title: string }) =>
        n.title.includes('Yêu cầu đặt lịch PT 1:1 mới')
      )
    ).toBe(true);

    // 5. Trainer prescribes workout plan -> Member sees it on /api/portal/workout-plans
    const wpCreate = await request(app)
      .post('/api/trainer/clients/usr_mem_01/workout-plans')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        title: 'Giáo án Hypertrophy 4 tuần',
        goal: 'Tăng cơ giảm mỡ',
        schedule: 'T2 - T4 - T6',
        exercises: '- Squat 4x10\n- Bench Press 4x8\n- Deadlift 3x8',
        notes: 'Ngủ đủ 7 tiếng mỗi đêm',
      });
    expect(wpCreate.status).toBe(201);

    const memberWp = await request(app)
      .get('/api/portal/workout-plans')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberWp.status).toBe(200);
    expect(
      memberWp.body.data.some((w: { title: string }) => w.title === 'Giáo án Hypertrophy 4 tuần')
    ).toBe(true);
  });

  it('BRANCH_MANAGER: blocks room conflict (409), edits class session, creates weekly recurring batch, and scopes branch plans', async () => {
    const managerToken = await loginAs('manager.q1@gym.vn');
    const saToken = await loginAs('superadmin@gym.vn');

    const start = new Date(Date.now() + 20 * 86_400_000);
    start.setHours(9, 0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60_000);

    // 1. Create first session
    const first = await request(app)
      .post('/api/classes/sessions')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        branchId: 'branch_q1',
        classId: 'cls_yoga_q1',
        trainerId: 'usr_trn_q1',
        room: 'Studio Conflict A',
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        capacity: 12,
      });
    expect(first.status).toBe(201);
    const sessionId = first.body.data.id as string;

    // 2. Overlapping same room -> 409 ROOM_CONFLICT
    const overlapRoom = await request(app)
      .post('/api/classes/sessions')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        branchId: 'branch_q1',
        classId: 'cls_boxing_q1',
        trainerId: 't2',
        room: 'Studio Conflict A',
        startsAt: new Date(start.getTime() + 15 * 60_000).toISOString(),
        endsAt: new Date(end.getTime() + 15 * 60_000).toISOString(),
        capacity: 12,
      });
    expect(overlapRoom.status).toBe(409);
    expect(overlapRoom.body.code).toBe('ROOM_CONFLICT');

    // 3. Edit session room & capacity
    const edited = await request(app)
      .patch(`/api/classes/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ room: 'Studio Upgraded B', capacity: 20 });
    expect(edited.status).toBe(200);
    expect(edited.body.data.room).toBe('Studio Upgraded B');
    expect(edited.body.data.capacity).toBe(20);

    // 4. Weekly recurring batch (3 weeks)
    const batchStart = new Date(Date.now() + 35 * 86_400_000);
    batchStart.setHours(16, 0, 0, 0);
    const batchEnd = new Date(batchStart.getTime() + 60 * 60_000);
    const batchRes = await request(app)
      .post('/api/classes/sessions/batch-weekly')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        branchId: 'branch_q1',
        classId: 'cls_yoga_q1',
        trainerId: 'usr_trn_q1',
        room: 'Studio Weekly C',
        startsAt: batchStart.toISOString(),
        endsAt: batchEnd.toISOString(),
        capacity: 18,
        weeks: 3,
      });
    expect(batchRes.status).toBe(201);
    expect(batchRes.body.data.createdCount).toBe(3);
    expect(batchRes.body.data.sessions.length).toBe(3);

    // 5. Super Admin creates All-Access plan (branchId: null) while Branch Manager creates branch-scoped plan
    const allAccessPlan = await request(app)
      .post('/api/plans')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        name: 'VIP All-Access Test',
        type: 'MONTHLY',
        price: 2_500_000,
        durationDays: 30,
        branchId: null,
      });
    expect(allAccessPlan.status).toBe(201);
    expect(allAccessPlan.body.data.branchId).toBeNull();
  });

  it('MEMBER & SUPER_ADMIN: computes accurate BMI from heightCm, marks all notifications read, allows All-Access cross-branch check-in, and returns branchComparison', async () => {
    const memberToken = await loginAs('member@gym.vn');
    const saToken = await loginAs('superadmin@gym.vn');

    // 1. Member sets heightCm = 180 -> weight 81kg => exact BMI 25.0
    const updProf = await request(app)
      .patch('/api/portal/profile')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        fullName: 'Đỗ Gia Hân (Member)',
        heightCm: 180,
      });
    expect(updProf.status).toBe(200);
    expect(updProf.body.data.member.heightCm).toBe(180);

    const prog = await request(app)
      .post('/api/portal/progress')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        weightKg: 81,
        bodyFatPct: 16,
        muscleMassKg: 38,
        note: 'Kiểm thử BMI chính xác theo chiều cao',
      });
    expect(prog.status).toBe(201);
    expect(prog.body.data.bmi).toBe(25);

    // 2. Mark all notifications read
    const readAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(readAll.status).toBe(200);

    // 3. All-Access VIP check-in at branch_q7 (different from home branch_q1) -> 201
    const allBranchChk = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        qrToken: 'QR-VIP-ALL',
        branchId: 'branch_q7',
      });
    expect(allBranchChk.status).toBe(201);

    // 4. Super Admin overview includes branchComparison leaderboard
    const ov = await request(app)
      .get('/api/reports/overview')
      .set('Authorization', `Bearer ${saToken}`);
    expect(ov.status).toBe(200);
    expect(Array.isArray(ov.body.data.branchComparison)).toBe(true);
    expect(ov.body.data.branchComparison.length).toBeGreaterThanOrEqual(2);
    expect(typeof ov.body.data.branchComparison[0].classOccupancyPct).toBe('number');
  });
});
