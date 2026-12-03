import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

async function loginAs(email: string): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Gym@123456' });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('Grading Readiness A+ Package — Plans, Vouchers, Reviews Moderation, Strict Payment & 360° Invoice', () => {
  it('supports WEEKLY & YEARLY plans creation and public listing', async () => {
    const adminToken = await loginAs('superadmin@gym.vn');

    const weekly = await request(app)
      .post('/api/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Weekly 7D',
        type: 'WEEKLY',
        price: 490000,
        durationDays: 7,
        description: 'Gói tuần tập tự do không giới hạn QR',
      });
    expect(weekly.status).toBe(201);
    expect(weekly.body.data.type).toBe('WEEKLY');

    const yearly = await request(app)
      .post('/api/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Yearly 365D',
        type: 'YEARLY',
        price: 13900000,
        durationDays: 365,
        description: 'Gói năm toàn quyền',
      });
    expect(yearly.status).toBe(201);
    expect(yearly.body.data.type).toBe('YEARLY');
  });

  it('exposes PUBLIC & MEMBER_ONLY vouchers publicly and enforces 403 MEMBER_EXCLUSIVE_VOUCHER for non-members', async () => {
    const pub = await request(app).get('/api/vouchers/public');
    expect(pub.status).toBe(200);
    expect(pub.body.success).toBe(true);
    const list = pub.body.data as Array<{ code: string; audience: string }>;
    expect(list.some((v) => v.audience === 'PUBLIC')).toBe(true);
    expect(list.some((v) => v.code === 'VIPRENEW300K' && v.audience === 'MEMBER_ONLY')).toBe(true);

    // Non-member account (trainer has no active membership) must get 403 when claiming MEMBER_ONLY voucher
    const trainerToken = await loginAs('trainer.q1@gym.vn');
    const blocked = await request(app)
      .post('/api/vouchers/claim')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ code: 'VIPRENEW300K' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('MEMBER_EXCLUSIVE_VOUCHER');

    // Active member can claim MEMBER_ONLY voucher
    const memberToken = await loginAs('member@gym.vn');
    const claimed = await request(app)
      .post('/api/vouchers/claim')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ code: 'VIPRENEW300K' });
    expect(claimed.status).toBe(201);
    expect(claimed.body.data.voucher.code).toBe('VIPRENEW300K');
  });

  it('moderates new reviews: defaults to PENDING (hidden publicly) until Manager/Admin publishes it', async () => {
    const memberToken = await loginAs('member@gym.vn');
    const managerToken = await loginAs('manager.q1@gym.vn');

    const title = `Moderation Check ${Date.now()}`;
    const created = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'SERVICE',
        rating: 5,
        title,
        content: 'Bài kiểm thử quy trình duyệt đánh giá PENDING sang PUBLISHED.',
      });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('PENDING');
    const reviewId = created.body.data.id as string;

    // Must NOT appear in public feed before approval
    const beforeApprove = await request(app).get('/api/reviews');
    expect(beforeApprove.status).toBe(200);
    expect(
      (beforeApprove.body.data as Array<{ id: string }>).some((r) => r.id === reviewId)
    ).toBe(false);

    // Manager approves -> becomes PUBLISHED and visible publicly
    const approved = await request(app)
      .patch(`/api/reviews/${reviewId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'PUBLISHED' });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('PUBLISHED');

    const afterApprove = await request(app).get('/api/reviews');
    expect(
      (afterApprove.body.data as Array<{ id: string }>).some((r) => r.id === reviewId)
    ).toBe(true);
  });

  it('enforces strict payment control: fake QR scan stays PENDING, MEMBER blocked on simulate-webhook, Staff confirms PAID, and 360° Invoice Detail RBAC works', async () => {
    const memberToken = await loginAs('member@gym.vn');
    const receptionToken = await loginAs('reception.q1@gym.vn');
    const trainerToken = await loginAs('trainer.q1@gym.vn');

    // 1. Member creates BANK_TRANSFER checkout
    const co = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_weekly',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `grad-qr-${Date.now()}`,
      });
    expect(co.status).toBe(201);
    const paymentId = co.body.data.payment.id as string;
    expect(co.body.data.payment.status).toBe('PENDING');

    // 2. Customer clicks "Tôi đã quét mã QR" -> strictly stays PENDING (zero fake revenue)
    const qrReport = await request(app)
      .post(`/api/payments/${paymentId}/report-qr-scanned`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(qrReport.status).toBe(200);
    expect(qrReport.body.data.status).toBe('PENDING');
    expect(qrReport.body.data.qrReported).toBe(true);
    expect(String(qrReport.body.data.note)).toContain('[KHÁCH ĐÃ QUÉT QR]');

    // 3. Customer attempting simulate-webhook must be strictly blocked (403)
    const blockedSim = await request(app)
      .post(`/api/payments/${paymentId}/simulate-webhook`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(blockedSim.status).toBe(403);

    // 4. Unauthorized role (TRAINER) blocked from viewing 360° invoice detail (403)
    const trainerDetail = await request(app)
      .get(`/api/payments/${paymentId}`)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(trainerDetail.status).toBe(403);

    // 5. Staff (RECEPTIONIST) confirms real money -> PAID + activates membership
    const confirmed = await request(app)
      .post(`/api/payments/${paymentId}/confirm`)
      .set('Authorization', `Bearer ${receptionToken}`);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.payment.status).toBe('PAID');

    // 6. Owner MEMBER & Staff can both inspect 360° Invoice Detail
    const memberDetail = await request(app)
      .get(`/api/payments/${paymentId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memberDetail.status).toBe(200);
    expect(memberDetail.body.data.status).toBe('PAID');
    expect(memberDetail.body.data.membership.planName).toBeTruthy();

    const staffDetail = await request(app)
      .get(`/api/payments/${paymentId}`)
      .set('Authorization', `Bearer ${receptionToken}`);
    expect(staffDetail.status).toBe(200);
    expect(staffDetail.body.data.invoiceCode).toBe(co.body.data.payment.invoiceCode);
  });
});
