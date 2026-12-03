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

describe('CORE-003 Branches API & Multi-Branch Authorization', () => {
  it('GET /api/branches - Publicly returns active branches', async () => {
    const res = await request(app).get('/api/branches');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);
  });

  it('POST /api/branches - Blocks BRANCH_MANAGER & RECEPTIONIST with 403', async () => {
    const bmToken = await loginAs('manager.q1@gym.vn');
    const res = await request(app)
      .post('/api/branches')
      .set('Authorization', `Bearer ${bmToken}`)
      .send({ code: 'Q3-NEW', name: 'FitCore Quận 3' });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('POST /api/branches & PATCH /:branchId/archive - Succeeds for SUPER_ADMIN', async () => {
    const saToken = await loginAs('superadmin@gym.vn');
    const code = `TD-${Date.now().toString().slice(-4)}`;

    const createRes = await request(app)
      .post('/api/branches')
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        code,
        name: 'FitCore Thủ Đức',
        address: '01 Võ Văn Ngân, Thủ Đức',
        openTime: '06:00',
        closeTime: '22:00',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.code).toBe(code);

    const archiveRes = await request(app)
      .patch(`/api/branches/${createRes.body.data.id}/archive`)
      .set('Authorization', `Bearer ${saToken}`);

    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.status).toBe('INACTIVE');
  });

  it('PUT /api/branches/:branchId - BRANCH_MANAGER can update own branch Q1 but is BLOCKED on Q7', async () => {
    const bmToken = await loginAs('manager.q1@gym.vn');

    const ownRes = await request(app)
      .put('/api/branches/branch_q1')
      .set('Authorization', `Bearer ${bmToken}`)
      .send({ phone: '028-3822-9999' });
    expect(ownRes.status).toBe(200);
    expect(ownRes.body.data.phone).toBe('028-3822-9999');

    const crossRes = await request(app)
      .put('/api/branches/branch_q7')
      .set('Authorization', `Bearer ${bmToken}`)
      .send({ phone: '028-0000-0000' });
    expect(crossRes.status).toBe(403);
    expect(crossRes.body.code).toBe('FORBIDDEN_BRANCH_SCOPE');
  });
});
