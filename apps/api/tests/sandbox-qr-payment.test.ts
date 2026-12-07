import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

async function loginAs(email: string, password = 'Gym@123456'): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('Mobile QR Virtual Banking Sandbox, Cash RBAC Lock & Transaction History', () => {
  let memberToken = '';
  let recToken = '';

  beforeAll(async () => {
    memberToken = await loginAs('member@gym.vn');
    recToken = await loginAs('reception.q1@gym.vn');
  });

  it('blocks MEMBER from paying CASH online (422 CASH_COUNTER_ONLY), while allowing Receptionist POS CASH', async () => {
    const memberCash = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'CASH',
        idempotencyKey: `mem-cash-block-${Date.now()}`,
      });

    expect(memberCash.status).toBe(422);
    expect(memberCash.body.code).toBe('CASH_COUNTER_ONLY');

    const posCash = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        memberId: 'usr_mem_01',
        method: 'CASH',
        autoConfirmCash: true,
        idempotencyKey: `pos-cash-ok-${Date.now()}`,
      });

    expect(posCash.status).toBe(201);
    expect(posCash.body.data.payment.status).toBe('PAID');
    expect(posCash.body.data.membership.status).toBe('ACTIVE');
  });

  it('returns HMAC-signed sandboxToken on QR checkout and rejects forged tokens (401)', async () => {
    const co = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_weekly',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `sbx-info-${Date.now()}`,
      });

    expect(co.status).toBe(201);
    const token = co.body.data.sandboxToken as string;
    expect(typeof token).toBe('string');
    expect(token).toContain('.');

    const sessionRes = await request(app).get(`/api/payments/sandbox/${token}`);
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.data.status).toBe('PENDING');
    expect(sessionRes.body.data.sender.virtualBalance).toBe(50_000_000);
    expect(sessionRes.body.data.finalAmount).toBe(490_000);

    const forgedRes = await request(app).get(`/api/payments/sandbox/${token.slice(0, -3)}XXX`);
    expect(forgedRes.status).toBe(401);
    expect(forgedRes.body.code).toBe('INVALID_SANDBOX_TOKEN');
  });

  it('CANCEL action in Virtual Bank marks payment FAILED and does NOT activate membership', async () => {
    const co = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_weekly',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `sbx-cancel-${Date.now()}`,
      });
    expect(co.status).toBe(201);
    const token = co.body.data.sandboxToken as string;
    const paymentId = co.body.data.payment.id as string;

    const cancelRes = await request(app)
      .post(`/api/payments/sandbox/${token}/authorize`)
      .send({ action: 'CANCEL' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('FAILED');
    expect(cancelRes.body.data.membershipStatus).toBe('CANCELLED');

    const statusRes = await request(app)
      .get(`/api/payments/${paymentId}/status`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe('FAILED');
  });

  it('APPROVE action in Virtual Bank auto-activates membership (PAID + ACTIVE) & records VTBANK providerRef in transaction history', async () => {
    const co = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `sbx-approve-${Date.now()}`,
      });
    expect(co.status).toBe(201);
    const token = co.body.data.sandboxToken as string;
    const paymentId = co.body.data.payment.id as string;
    const invoiceCode = co.body.data.payment.invoiceCode as string;

    const approveRes = await request(app)
      .post(`/api/payments/sandbox/${token}/authorize`)
      .send({ action: 'APPROVE' });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('PAID');
    expect(approveRes.body.data.membershipStatus).toBe('ACTIVE');
    expect(String(approveRes.body.data.providerRef)).toMatch(/^VTBANK-/);

    // Repeat approve is idempotent
    const secondApprove = await request(app)
      .post(`/api/payments/sandbox/${token}/authorize`)
      .send({ action: 'APPROVE' });
    expect(secondApprove.status).toBe(200);
    expect(secondApprove.body.data.idempotent).toBe(true);

    // Verify full transaction history recorded for member
    const listRes = await request(app)
      .get('/api/payments')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(listRes.status).toBe(200);
    const item = (listRes.body.data as Array<{ id: string; invoiceCode: string; status: string; providerRef?: string }>).find(
      (p) => p.id === paymentId
    );
    expect(item).toBeDefined();
    expect(item?.invoiceCode).toBe(invoiceCode);
    expect(item?.status).toBe('PAID');
    expect(String(item?.providerRef)).toMatch(/^VTBANK-/);
  });
});
