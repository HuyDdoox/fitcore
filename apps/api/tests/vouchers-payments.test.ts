import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { voucherStore, memberVoucherStore } from '../src/modules/vouchers/voucher.service.js';

async function loginAs(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Gym@123456',
  });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('Sprint 2A Strict QA: CORE-006, CORE-007, CORE-011 (8/8 Lock Scenarios)', () => {
  let memberToken = '';
  let saToken = '';
  let recToken = '';
  let accToken = '';
  let bmToken = '';

  beforeAll(async () => {
    memberToken = await loginAs('member@gym.vn');
    saToken = await loginAs('superadmin@gym.vn');
    recToken = await loginAs('reception.q1@gym.vn');
    accToken = await loginAs('accountant@gym.vn');
    bmToken = await loginAs('manager.q1@gym.vn');
  });

  it('1. Rejects EXPIRED voucher on preview (422 VOUCHER_INELIGIBLE)', async () => {
    const res = await request(app)
      .post('/api/vouchers/preview')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        memberVoucherId: 'mv_mem1_expired',
        planId: 'plan_premium',
        subtotalAmount: 999_000,
      });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('VOUCHER_INELIGIBLE');
  });

  it('2. Rejects voucher applied to INELIGIBLE plan (GYM20 on plan_basic -> 422)', async () => {
    const res = await request(app)
      .post('/api/vouchers/preview')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        memberVoucherId: 'mv_mem1_gym20',
        planId: 'plan_basic',
        subtotalAmount: 599_000,
      });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('VOUCHER_INELIGIBLE');
  });

  it('3. Rejects voucher STACKING (> 1 voucher per order -> 400)', async () => {
    const res = await request(app)
      .post('/api/vouchers/preview')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        memberVoucherId: 'mv_mem1_gym20',
        planId: 'plan_premium',
        subtotalAmount: 999_000,
        additionalVoucherIds: ['mv_mem1_renew100'],
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('4. Blocks cross-member IDOR (MEMBER applying another user voucher -> 403)', async () => {
    const res = await request(app)
      .post('/api/vouchers/preview')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        memberVoucherId: 'mv_mem2_flash1',
        planId: 'plan_premium',
        subtotalAmount: 999_000,
      });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('5. Failed payment does NOT mark voucher USED (stays AVAILABLE)', async () => {
    const checkoutRes = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_premium',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        memberVoucherId: 'mv_mem1_renew100',
        idempotencyKey: `idem-fail-${Date.now()}`,
      });

    expect(checkoutRes.status).toBe(201);
    const paymentId = checkoutRes.body.data.payment.id as string;
    expect(memberVoucherStore.get('mv_mem1_renew100')?.status).toBe('AVAILABLE');

    const failRes = await request(app)
      .post(`/api/payments/${paymentId}/fail`)
      .set('Authorization', `Bearer ${recToken}`);

    expect(failRes.status).toBe(200);
    expect(failRes.body.data.payment.status).toBe('FAILED');
    expect(failRes.body.data.membership.status).toBe('CANCELLED');
    expect(memberVoucherStore.get('mv_mem1_renew100')?.status).toBe('AVAILABLE');
  });

  it('6. Valid confirm activates membership, marks voucher USED, and 2nd confirm is IDEMPOTENT', async () => {
    const usedBefore = voucherStore.get('vch_gym20')!.usedCount;

    const checkoutRes = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_premium',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        memberVoucherId: 'mv_mem1_gym20',
        idempotencyKey: `idem-ok-${Date.now()}`,
      });

    expect(checkoutRes.status).toBe(201);
    expect(checkoutRes.body.data.payment.discountAmount).toBe(199_800);
    expect(checkoutRes.body.data.payment.finalAmount).toBe(799_200);
    // Still AVAILABLE before PAID!
    expect(memberVoucherStore.get('mv_mem1_gym20')?.status).toBe('AVAILABLE');

    const paymentId = checkoutRes.body.data.payment.id as string;

    // Confirm #1
    const confirm1 = await request(app)
      .post(`/api/payments/${paymentId}/confirm`)
      .set('Authorization', `Bearer ${recToken}`);
    expect(confirm1.status).toBe(200);
    expect(confirm1.body.data.payment.status).toBe('PAID');
    expect(confirm1.body.data.membership.status).toBe('ACTIVE');
    expect(memberVoucherStore.get('mv_mem1_gym20')?.status).toBe('USED');
    expect(voucherStore.get('vch_gym20')!.usedCount).toBe(usedBefore + 1);

    // Confirm #2 (Duplicate callback / webhook -> Idempotent, MUST NOT double-deduct!)
    const confirm2 = await request(app)
      .post(`/api/payments/${paymentId}/confirm`)
      .set('Authorization', `Bearer ${recToken}`);
    expect(confirm2.status).toBe(200);
    expect(confirm2.body.data.idempotent).toBe(true);
    expect(voucherStore.get('vch_gym20')!.usedCount).toBe(usedBefore + 1);

    // 7. RBAC: BM can freeze (200); RECEPTIONIST cannot refund (403); ACCOUNTANT can refund (200) & auto-revokes membership
    const subId = confirm1.body.data.membership.id as string;
    const freezeRes = await request(app)
      .patch(`/api/payments/subscriptions/${subId}/freeze`)
      .set('Authorization', `Bearer ${bmToken}`)
      .send({ reason: 'Hội viên đi công tác 14 ngày' });
    expect(freezeRes.status).toBe(200);
    expect(freezeRes.body.data.status).toBe('FROZEN');

    const recRefund = await request(app)
      .post(`/api/payments/${paymentId}/refund`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({ reason: 'Khách yêu cầu hoàn tiền thử' });
    expect(recRefund.status).toBe(403);

    const accRefund = await request(app)
      .post(`/api/payments/${paymentId}/refund`)
      .set('Authorization', `Bearer ${accToken}`)
      .send({ reason: 'Hoàn tiền theo phê duyệt kế toán' });
    expect(accRefund.status).toBe(200);
    expect(accRefund.body.data.status).toBe('REFUNDED');
    expect(accRefund.body.data.membershipRevoked).toBe(true);
  });

  it('8. Concurrency / Race Condition: 2 users racing for last 1-use voucher FLASH1 -> exactly 1 wins, 1 gets 409', async () => {
    const [co1, co2] = await Promise.all([
      request(app)
        .post('/api/payments/checkout')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          planId: 'plan_premium',
          branchId: 'branch_q1',
          method: 'BANK_TRANSFER',
          memberVoucherId: 'mv_mem1_flash1',
          idempotencyKey: `idem-race-1-${Date.now()}`,
        }),
      request(app)
        .post('/api/payments/checkout')
        .set('Authorization', `Bearer ${saToken}`)
        .send({
          planId: 'plan_premium',
          branchId: 'branch_q1',
          method: 'CASH',
          memberVoucherId: 'mv_mem2_flash1',
          idempotencyKey: `idem-race-2-${Date.now()}`,
        }),
    ]);

    expect(co1.status).toBe(201);
    expect(co2.status).toBe(201);

    const [cf1, cf2] = await Promise.all([
      request(app)
        .post(`/api/payments/${co1.body.data.payment.id}/confirm`)
        .set('Authorization', `Bearer ${saToken}`),
      request(app)
        .post(`/api/payments/${co2.body.data.payment.id}/confirm`)
        .set('Authorization', `Bearer ${saToken}`),
    ]);

    const statuses = [cf1.status, cf2.status].sort();
    expect(statuses).toEqual([200, 409]);
    expect(voucherStore.get('vch_last_one')!.usedCount).toBe(1);
  });

  it('9. Free Trial Pass (0 VND) auto-activates PAID + ACTIVE immediately and blocks 2nd claim with 409 TRIAL_ALREADY_CLAIMED', async () => {
    const regEmail = `trial.unit.${Date.now()}@gmail.com`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Khách Tập Thử Unit',
      email: regEmail,
      password: '12345678',
    });
    expect(reg.status).toBe(201);
    const freshToken = reg.body.data.tokens.accessToken as string;

    const firstClaim = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({
        planId: 'plan_trial',
        branchId: 'branch_q1',
        method: 'CASH',
        idempotencyKey: `trial-unit-1-${Date.now()}`,
      });
    expect(firstClaim.status).toBe(201);
    expect(firstClaim.body.data.payment.finalAmount).toBe(0);
    expect(firstClaim.body.data.payment.status).toBe('PAID');
    expect(firstClaim.body.data.membership.status).toBe('ACTIVE');
    expect(firstClaim.body.data.membership.sessionsLeft).toBe(1);

    const secondClaim = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({
        planId: 'plan_trial',
        branchId: 'branch_q1',
        method: 'CASH',
        idempotencyKey: `trial-unit-2-${Date.now()}`,
      });
    expect(secondClaim.status).toBe(409);
    expect(secondClaim.body.code).toBe('TRIAL_ALREADY_CLAIMED');
  });

  it('10. GET /api/vouchers/public hides automated AUDxxxx/E2Exxxx audit vouchers while keeping commercial promos visible', async () => {
    const nowMs = Date.now();
    voucherStore.set('vch_audit_tmp', {
      id: 'vch_audit_tmp',
      promotionId: 'promo_audit_tmp',
      campaignName: 'Chiến dịch Audit 9999',
      branchId: null,
      code: 'AUD9999',
      discountType: 'PERCENT' as never,
      discountValue: 15,
      maxDiscountAmount: null,
      minOrderAmount: 0,
      eligiblePlanIds: [],
      maxUses: 100,
      usedCount: 0,
      validFrom: new Date(nowMs - 86_400_000),
      validTo: new Date(nowMs + 86_400_000),
      isActive: true,
    });

    try {
      const res = await request(app).get('/api/vouchers/public');
      expect(res.status).toBe(200);
      const codes = (res.body.data as Array<{ code: string }>).map((v) => v.code);
      expect(codes).not.toContain('AUD9999');
      expect(codes).toContain('GYM20');
    } finally {
      voucherStore.delete('vch_audit_tmp');
    }
  });
});
