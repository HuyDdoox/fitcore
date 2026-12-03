import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('Role RECEPTIONIST Desk Flows (Manual Check-in, POS Sale, Book on Behalf, Member 360 Summary, RBAC)', () => {
  async function loginAs(email: string) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Gym@123456' });
    expect(res.status).toBe(200);
    return res.body.data.tokens.accessToken as string;
  }

  it('POST /api/checkins/manual checks in member, deducts session atomically, and enforces 30m cooldown (409)', async () => {
    const recToken = await loginAs('reception.q1@gym.vn');

    const first = await request(app)
      .post('/api/checkins/manual')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ memberId: 'usr_mem_manual', branchId: 'branch_q1', note: 'Khách quên điện thoại' });
    expect(first.status).toBe(201);
    expect(first.body.data.method).toBe('MANUAL');
    expect(first.body.data.memberName).toBe('Nguyễn Minh Tâm');
    expect(first.body.data.sessionsLeftAfter).toBe(4);

    // Second check-in within 30 mins -> 409 DUPLICATE_CHECKIN
    const dup = await request(app)
      .post('/api/checkins/manual')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ memberId: 'usr_mem_manual', branchId: 'branch_q1' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('DUPLICATE_CHECKIN');

    // Expired member blocked -> 422
    const exp = await request(app)
      .post('/api/checkins/manual')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ memberId: 'usr_mem_exp', branchId: 'branch_q1' });
    expect(exp.status).toBe(422);
  });

  it('Counter POS checkout with memberId + autoConfirmCash activates membership immediately & blocks MEMBER spoofing (403)', async () => {
    const recToken = await loginAs('reception.q1@gym.vn');
    const memToken = await loginAs('member@gym.vn');

    // MEMBER trying to spoof another memberId -> 403
    const spoof = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'CASH',
        memberId: 'usr_mem_manual',
        idempotencyKey: `spoof-${Date.now()}`,
      });
    expect(spoof.status).toBe(403);

    // RECEPTIONIST counter cash sale with autoConfirmCash -> PAID & ACTIVE in 1 call
    const pos = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'CASH',
        memberId: 'usr_mem_manual',
        autoConfirmCash: true,
        idempotencyKey: `pos-cash-${Date.now()}`,
      });
    expect(pos.status).toBe(201);
    expect(pos.body.data.payment.status).toBe('PAID');
    expect(pos.body.data.membership.status).toBe('ACTIVE');
    expect(pos.body.data.payment.memberId).toBe('usr_mem_manual');

    // RECEPTIONIST still blocked from refund (403) and deleting member (403)
    const refundDenied = await request(app)
      .post(`/api/payments/${pos.body.data.payment.id}/refund`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({ reason: 'Thử hoàn tiền không đúng quyền' });
    expect(refundDenied.status).toBe(403);

    const deleteDenied = await request(app)
      .delete('/api/members/mem_01')
      .set('Authorization', `Bearer ${recToken}`);
    expect(deleteDenied.status).toBe(403);
  });

  it('RECEPTIONIST books class on behalf of member and retrieves Member 360 summary', async () => {
    const recToken = await loginAs('reception.q1@gym.vn');

    const bookOnBehalf = await request(app)
      .post('/api/classes/sessions/sess_hiit_late/book')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ memberId: 'usr_mem_manual' });
    expect(bookOnBehalf.status).toBe(201);
    expect(bookOnBehalf.body.data.memberId).toBe('usr_mem_manual');

    const created = await request(app)
      .post('/api/members')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        fullName: 'Hội viên Kiểm thử 360',
        email: `summary.test.${Date.now()}@gym.vn`,
        planId: 'plan_basic',
      });
    expect(created.status).toBe(201);
    const createdMemberId = created.body.data.id as string;

    const summary = await request(app)
      .get(`/api/members/${createdMemberId}/summary`)
      .set('Authorization', `Bearer ${recToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.member.fullName).toBe('Hội viên Kiểm thử 360');
    expect(summary.body.data.memberships.length).toBeGreaterThanOrEqual(1);
  });
});
