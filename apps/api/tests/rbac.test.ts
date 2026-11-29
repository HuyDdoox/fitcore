import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

async function loginAs(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Gym@123456',
  });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('CORE-002 RBAC 6 Roles, Branch Scope & CORE-012 Audit Trail', () => {
  it('Unauthenticated request to /api/audit-logs returns 401', async () => {
    const res = await request(app).get('/api/audit-logs');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('MEMBER, RECEPTIONIST, and TRAINER are denied (403) on /api/audit-logs', async () => {
    for (const email of ['member@gym.vn', 'reception.q1@gym.vn', 'trainer.q1@gym.vn']) {
      const token = await loginAs(email);
      const res = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
  });

  it('BRANCH_MANAGER (Q1) can read own branch audit logs but is BLOCKED (403) on Q7 (Cross-Branch IDOR)', async () => {
    const bmToken = await loginAs('manager.q1@gym.vn');

    const ownRes = await request(app)
      .get('/api/audit-logs?branchId=branch_q1')
      .set('Authorization', `Bearer ${bmToken}`);
    expect(ownRes.status).toBe(200);
    expect(ownRes.body.success).toBe(true);

    const crossRes = await request(app)
      .get('/api/audit-logs?branchId=branch_q7')
      .set('Authorization', `Bearer ${bmToken}`);
    expect(crossRes.status).toBe(403);
    expect(crossRes.body.code).toBe('FORBIDDEN_BRANCH_SCOPE');
  });

  it('SUPER_ADMIN has global branch access and sees denied cross-branch AuditLog entry', async () => {
    const saToken = await loginAs('superadmin@gym.vn');

    const res = await request(app)
      .get('/api/audit-logs?action=BRANCH_SCOPE_DENIED')
      .set('Authorization', `Bearer ${saToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data[0].outcome).toBe('DENIED');
  });

  it('ACCOUNTANT can access /api/audit-logs (finance-scoped) and cannot mutate audit logs (append-only)', async () => {
    const accToken = await loginAs('accountant@gym.vn');

    const listRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${accToken}`);
    expect(listRes.status).toBe(200);

    const delRes = await request(app)
      .delete('/api/audit-logs/aud_123')
      .set('Authorization', `Bearer ${accToken}`);
    expect(delRes.status).toBe(404);
    expect(delRes.body.code).toBe('ROUTE_NOT_FOUND');
  });
});
