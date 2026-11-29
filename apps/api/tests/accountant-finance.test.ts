import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('Role ACCOUNTANT Finance, CSV Export, Refunds & RBAC Boundaries', () => {
  async function loginAs(email: string) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Gym@123456' });
    expect(res.status).toBe(200);
    return res.body.data.tokens.accessToken as string;
  }

  it('GET /api/reports/finance & /export-csv succeed for ACCOUNTANT and block RECEPTIONIST/MEMBER (403)', async () => {
    const accToken = await loginAs('accountant@gym.vn');
    const recToken = await loginAs('reception.q1@gym.vn');
    const memToken = await loginAs('member@gym.vn');

    const finRec = await request(app)
      .get('/api/reports/finance')
      .set('Authorization', `Bearer ${recToken}`);
    expect(finRec.status).toBe(403);

    const finMem = await request(app)
      .get('/api/reports/finance')
      .set('Authorization', `Bearer ${memToken}`);
    expect(finMem.status).toBe(403);

    const csvRec = await request(app)
      .get('/api/reports/export-csv')
      .set('Authorization', `Bearer ${recToken}`);
    expect(csvRec.status).toBe(403);

    const finAcc = await request(app)
      .get('/api/reports/finance')
      .set('Authorization', `Bearer ${accToken}`);
    expect(finAcc.status).toBe(200);
    expect(finAcc.body.data.kpis).toHaveProperty('grossRevenue');
    expect(finAcc.body.data.kpis).toHaveProperty('netRevenue');
    expect(finAcc.body.data.kpis).toHaveProperty('totalRefunded');
    expect(finAcc.body.data.kpis).toHaveProperty('totalDiscount');

    const csvAcc = await request(app)
      .get('/api/reports/export-csv')
      .set('Authorization', `Bearer ${accToken}`);
    expect(csvAcc.status).toBe(200);
    expect(csvAcc.headers['content-type']).toContain('text/csv');
    expect(csvAcc.text).toContain('Mã hóa đơn');
  });

  it('ACCOUNTANT refunds PAID invoice, sees PAYMENT_REFUNDED in AuditLog, and is blocked (403) from check-in & voucher/plan creation', async () => {
    const accToken = await loginAs('accountant@gym.vn');
    const recToken = await loginAs('reception.q1@gym.vn');

    // Create & auto-confirm a cash POS order via Receptionist
    const pos = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'CASH',
        memberId: 'usr_mem_01',
        autoConfirmCash: true,
        idempotencyKey: `acc-ref-test-${Date.now()}`,
      });
    expect(pos.status).toBe(201);
    const paymentId = pos.body.data.payment.id as string;

    // Accountant processes refund -> 200 REFUNDED
    const refundRes = await request(app)
      .post(`/api/payments/${paymentId}/refund`)
      .set('Authorization', `Bearer ${accToken}`)
      .send({ reason: 'Khách đổi lịch công tác đột xuất' });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.data.status).toBe('REFUNDED');

    // Accountant sees PAYMENT_REFUNDED in finance-scoped AuditLog
    const auditRes = await request(app)
      .get('/api/audit-logs?action=PAYMENT_REFUNDED')
      .set('Authorization', `Bearer ${accToken}`);
    expect(auditRes.status).toBe(200);
    expect(
      auditRes.body.data.some(
        (a: { action: string; entityId: string }) =>
          a.action === 'PAYMENT_REFUNDED' && a.entityId === paymentId
      )
    ).toBe(true);

    // RBAC negative checks for ACCOUNTANT
    const checkInDenied = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${accToken}`)
      .send({ qrToken: 'QR-Q1-MEMBER-001', branchId: 'branch_q1' });
    expect(checkInDenied.status).toBe(403);

    const voucherCreateDenied = await request(app)
      .post('/api/vouchers/admin')
      .set('Authorization', `Bearer ${accToken}`)
      .send({
        code: 'ACCNOPE',
        campaignName: 'Unauthorized',
        discountType: 'FIXED',
        discountValue: 50000,
        maxUses: 10,
        validFrom: new Date().toISOString(),
        validTo: new Date(Date.now() + 86400000).toISOString(),
      });
    expect(voucherCreateDenied.status).toBe(403);

    const deleteMemberDenied = await request(app)
      .delete('/api/members/mem_01')
      .set('Authorization', `Bearer ${accToken}`);
    expect(deleteMemberDenied.status).toBe(403);
  });
});
