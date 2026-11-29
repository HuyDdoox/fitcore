import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('Payment Bank Webhook & Status Polling API', () => {
  it('rejects invalid webhook secret (401), blocks underpayment (422), and confirms PAID idempotently', async () => {
    const loginMember = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@gym.vn', password: 'Gym@123456' });
    const memberToken = loginMember.body.data.tokens.accessToken as string;

    const co = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `wh-test-${Date.now()}`,
      });
    expect(co.status).toBe(201);
    const paymentId = co.body.data.payment.id as string;
    const invoiceCode = co.body.data.payment.invoiceCode as string;
    const finalAmount = co.body.data.payment.finalAmount as number;

    // 1. Invalid secret -> 401
    const badSecret = await request(app)
      .post('/api/payments/webhook')
      .set('x-webhook-secret', 'wrong-secret')
      .send({ invoiceCode, amount: finalAmount, providerRef: 'FT-BAD-01' });
    expect(badSecret.status).toBe(401);

    // 2. Underpayment -> 422
    const underpay = await request(app)
      .post('/api/payments/webhook')
      .set('x-webhook-secret', process.env.PAYMENT_WEBHOOK_SECRET || 'fitcore-dev-webhook-secret')
      .send({ invoiceCode, amount: 1000, providerRef: 'FT-UNDER-01' });
    expect(underpay.status).toBe(422);

    // 3. Valid webhook -> 200 PAID
    const ok = await request(app)
      .post('/api/payments/webhook')
      .set('x-webhook-secret', process.env.PAYMENT_WEBHOOK_SECRET || 'fitcore-dev-webhook-secret')
      .send({ invoiceCode, amount: finalAmount, providerRef: `FT-OK-${Date.now()}` });
    expect(ok.status).toBe(200);
    expect(ok.body.data.payment.status).toBe('PAID');

    // 4. Duplicate webhook -> idempotent 200
    const dup = await request(app)
      .post('/api/payments/webhook')
      .set('x-webhook-secret', process.env.PAYMENT_WEBHOOK_SECRET || 'fitcore-dev-webhook-secret')
      .send({ invoiceCode, amount: finalAmount, providerRef: `FT-DUP-${Date.now()}` });
    expect(dup.status).toBe(200);
    expect(dup.body.data.idempotent).toBe(true);

    // 5. Status polling endpoint returns PAID
    const st = await request(app)
      .get(`/api/payments/${paymentId}/status`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(st.status).toBe(200);
    expect(st.body.data.status).toBe('PAID');
  });
});
