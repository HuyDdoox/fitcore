import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';

async function loginAs(email: string): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Gym@123456' });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('2-Tier Management RBAC (BRANCH_MANAGER vs SUPER_ADMIN)', () => {
  let managerToken = '';
  let superAdminToken = '';
  let receptionistToken = '';
  let memberToken = '';

  beforeAll(async () => {
    managerToken = await loginAs('manager.q1@gym.vn');
    superAdminToken = await loginAs('superadmin@gym.vn');
    receptionistToken = await loginAs('reception.q1@gym.vn');
    memberToken = await loginAs('member@gym.vn');
  });

  it('allows BRANCH_MANAGER to create Q1 TRAINER (201) and blocks role/branch escalation (403); allows SUPER_ADMIN to create ACCOUNTANT (201)', async () => {
    const stamp = Date.now();

    // 1. BRANCH_MANAGER creates TRAINER in assigned branch_q1 -> 201
    const okTrainer = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        fullName: `HLV Kiểm thử ${stamp}`,
        email: `trainer.test.${stamp}@gym.vn`,
        phone: '0909111222',
        role: 'TRAINER',
        branchIds: ['branch_q1'],
        specialty: 'Powerlifting',
      });
    expect(okTrainer.status).toBe(201);
    expect(okTrainer.body.success).toBe(true);
    expect(okTrainer.body.data.role).toBe('TRAINER');

    // 2. BRANCH_MANAGER attempts to create SUPER_ADMIN -> 403 FORBIDDEN_ROLE_ESCALATION
    const badRole = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        fullName: 'Hacker Admin',
        email: `bad.sa.${stamp}@gym.vn`,
        role: 'SUPER_ADMIN',
        branchIds: ['branch_q1'],
      });
    expect(badRole.status).toBe(403);
    expect(badRole.body.code).toBe('FORBIDDEN_ROLE_ESCALATION');

    // 3. BRANCH_MANAGER attempts to assign RECEPTIONIST to branch_q7 -> 403 FORBIDDEN_BRANCH_SCOPE
    const badBranch = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        fullName: 'Lễ tân sai chi nhánh',
        email: `bad.q7.${stamp}@gym.vn`,
        role: 'RECEPTIONIST',
        branchIds: ['branch_q7'],
      });
    expect(badBranch.status).toBe(403);
    expect(badBranch.body.code).toBe('FORBIDDEN_BRANCH_SCOPE');

    // 4. SUPER_ADMIN creates ACCOUNTANT across both branches -> 201
    const okAcc = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        fullName: `Kế toán Kiểm thử ${stamp}`,
        email: `acc.test.${stamp}@gym.vn`,
        role: 'ACCOUNTANT',
        branchIds: ['branch_q1', 'branch_q7'],
      });
    expect(okAcc.status).toBe(201);
    expect(okAcc.body.data.role).toBe('ACCOUNTANT');
  });

  it('prevents BRANCH_MANAGER from changing branch status (403) while allowing operational hour edits (200)', async () => {
    const deniedStatus = await request(app)
      .put('/api/branches/branch_q1')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'INACTIVE' });
    expect(deniedStatus.status).toBe(403);

    const okUpdate = await request(app)
      .put('/api/branches/branch_q1')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ openTime: '05:30', closeTime: '22:30' });
    expect(okUpdate.status).toBe(200);
    expect(okUpdate.body.data.openTime).toBe('05:30');
  });

  it('allows BRANCH_MANAGER to create class catalog, schedule session, and cancel session within Q1 (and blocks Q7 403)', async () => {
    const catRes = await request(app)
      .post('/api/classes/catalog')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        branchId: 'branch_q1',
        categoryName: 'PILATES',
        name: `PILATES CORE ${Date.now()}`,
        capacity: 12,
        durationMin: 55,
      });
    expect(catRes.status).toBe(201);
    const classId = catRes.body.data.id as string;

    const startsAt = new Date(Date.now() + 48 * 3_600_000).toISOString();
    const endsAt = new Date(Date.now() + 49 * 3_600_000).toISOString();

    const deniedQ7 = await request(app)
      .post('/api/classes/sessions')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        branchId: 'branch_q7',
        classId,
        room: 'Studio Q7',
        startsAt,
        endsAt,
        capacity: 10,
      });
    expect(deniedQ7.status).toBe(403);

    const sessRes = await request(app)
      .post('/api/classes/sessions')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        branchId: 'branch_q1',
        classId,
        room: 'Studio 01',
        startsAt,
        endsAt,
        capacity: 10,
      });
    expect(sessRes.status).toBe(201);
    const sessionId = sessRes.body.data.id as string;

    const cancelRes = await request(app)
      .patch(`/api/classes/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');
  });

  it('allows BRANCH_MANAGER to freeze -> unfreeze -> cancel subscription while blocking RECEPTIONIST (403)', async () => {
    const checkoutRes = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_premium',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `sub-life-${Date.now()}`,
      });
    expect([200, 201]).toContain(checkoutRes.status);
    const paymentId = checkoutRes.body.data.payment.id as string;
    const subId = checkoutRes.body.data.membership.id as string;

    const confirmRes = await request(app)
      .post(`/api/payments/${paymentId}/confirm`)
      .set('Authorization', `Bearer ${receptionistToken}`);
    expect(confirmRes.status).toBe(200);

    // Receptionist cannot freeze subscription
    const recFreeze = await request(app)
      .patch(`/api/payments/subscriptions/${subId}/freeze`)
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({ reason: 'Lễ tân thử đóng băng' });
    expect(recFreeze.status).toBe(403);

    // Branch Manager freeze -> unfreeze -> cancel
    const freezeRes = await request(app)
      .patch(`/api/payments/subscriptions/${subId}/freeze`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Hội viên đi công tác 2 tuần' });
    expect(freezeRes.status).toBe(200);
    expect(freezeRes.body.data.status).toBe('FROZEN');

    const unfreezeRes = await request(app)
      .patch(`/api/payments/subscriptions/${subId}/unfreeze`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Hội viên quay lại tập luyện' });
    expect(unfreezeRes.status).toBe(200);
    expect(unfreezeRes.body.data.status).toBe('ACTIVE');

    const cancelRes = await request(app)
      .patch(`/api/payments/subscriptions/${subId}/cancel`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Hoàn tất kiểm thử vòng đời gói tập' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');
  });

  it('allows BRANCH_MANAGER / SUPER_ADMIN to list admin reviews and moderate status cleanly', async () => {
    const listRes = await request(app)
      .get('/api/reviews/admin')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.data)).toBe(true);
    expect(listRes.body.data.length).toBeGreaterThan(0);

    const firstId = listRes.body.data[0].id as string;
    const origStatus = listRes.body.data[0].status as string;

    const hideRes = await request(app)
      .patch(`/api/reviews/${firstId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'HIDDEN' });
    expect(hideRes.status).toBe(200);
    expect(hideRes.body.data.status).toBe('HIDDEN');

    // Restore original status
    const restoreRes = await request(app)
      .patch(`/api/reviews/${firstId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: origStatus === 'HIDDEN' ? 'HIDDEN' : 'PUBLISHED' });
    expect(restoreRes.status).toBe(200);
  });
});
