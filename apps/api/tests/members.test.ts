import { describe, it, expect, beforeAll } from 'vitest';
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

describe('CORE-004 Members API, Security Hardening & CSV Import', () => {
  let saToken = '';
  let recToken = '';
  let memberToken = '';
  let trainerToken = '';

  beforeAll(async () => {
    saToken = await loginAs('superadmin@gym.vn');
    recToken = await loginAs('reception.q1@gym.vn');
    memberToken = await loginAs('member@gym.vn');
    trainerToken = await loginAs('trainer.q1@gym.vn');
  });

  it('Security: Unauthenticated GET /api/members returns 401 (fixes legacy open hole)', async () => {
    const res = await request(app).get('/api/members');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('Security: MEMBER and TRAINER are denied (403) on GET /api/members', async () => {
    const memRes = await request(app)
      .get('/api/members')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memRes.status).toBe(403);

    const trnRes = await request(app)
      .get('/api/members')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(trnRes.status).toBe(403);
  });

  it('Security: RECEPTIONIST cannot DELETE member (403), only SUPER_ADMIN/BRANCH_MANAGER can', async () => {
    const res = await request(app)
      .delete('/api/members/mem_001')
      .set('Authorization', `Bearer ${recToken}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('GET /api/members - Returns paginated list for authenticated staff', async () => {
    const res = await request(app)
      .get('/api/members?page=1&limit=5')
      .set('Authorization', `Bearer ${recToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.members)).toBe(true);
    expect(res.body.data.pagination.page).toBe(1);
    expect(res.body.data.pagination.limit).toBe(5);
  });

  it('POST /api/members & GET /:id & PUT /:id & soft DELETE /:id', async () => {
    const uniqueEmail = `test.member.${Date.now()}@example.com`;
    const createRes = await request(app)
      .post('/api/members')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        fullName: 'Trần Văn Test',
        email: uniqueEmail,
        phone: '0909888777',
        gender: 'Nam',
      });

    expect(createRes.status).toBe(201);
    const createdId = createRes.body.data.id as string;

    const getRes = await request(app)
      .get(`/api/members/${createdId}`)
      .set('Authorization', `Bearer ${recToken}`);
    expect(getRes.status).toBe(200);

    const updateRes = await request(app)
      .put(`/api/members/${createdId}`)
      .set('Authorization', `Bearer ${recToken}`)
      .send({ fullName: 'Trần Văn Updated' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.fullName).toBe('Trần Văn Updated');

    const delRes = await request(app)
      .delete(`/api/members/${createdId}`)
      .set('Authorization', `Bearer ${saToken}`);
    expect(delRes.status).toBe(200);
  });

  it('POST /api/members/import-preview - Validates CSV rows with Vietnamese errors', async () => {
    const csv = 'fullName,email,phone\nNguyễn Hợp Lệ,hople@test.vn,0901112223\nLỗi Email,sai-email,0901112224';
    const res = await request(app)
      .post('/api/members/import-preview')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ csvContent: csv });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
