import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('Homepage & Banners CMS API', () => {
  it('GET /api/home returns active slides + liveData payload without auth', async () => {
    const res = await request(app).get('/api/home');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.banners)).toBe(true);
    expect(res.body.data.banners.length).toBeGreaterThanOrEqual(4);
    expect(res.body.data.liveData).toHaveProperty('branches');
    expect(res.body.data.liveData).toHaveProperty('plans');
  });

  it('POST/PUT/DELETE /api/banners requires SUPER_ADMIN/BRANCH_MANAGER and works end-to-end', async () => {
    const unauth = await request(app).get('/api/banners');
    expect(unauth.status).toBe(401);

    const loginMember = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@gym.vn', password: 'Gym@123456' });
    const memberToken = loginMember.body.data.tokens.accessToken as string;

    const denied = await request(app)
      .post('/api/banners')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        tabLabel: 'TEST',
        headlineWhite: 'TEST',
        headlineOrange: 'TEST',
        description: 'Testing unauthorized access',
      });
    expect(denied.status).toBe(403);

    const loginAdmin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'superadmin@gym.vn', password: 'Gym@123456' });
    const adminToken = loginAdmin.body.data.tokens.accessToken as string;

    const created = await request(app)
      .post('/api/banners')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sortOrder: 5,
        tabLabel: 'ƯU ĐÃI MÙA HÈ',
        headlineWhite: 'BÙNG NỔ',
        headlineOrange: 'MÙA HÈ 2026',
        description: 'Giảm ngay 20% khi đăng ký gói quý trong tháng này.',
        dataSource: 'PLANS',
      });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;

    const updated = await request(app)
      .put(`/api/banners/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tabLabel: 'ƯU ĐÃI ĐÃ CẬP NHẬT', isActive: false });
    expect(updated.status).toBe(200);
    expect(updated.body.data.isActive).toBe(false);

    const removed = await request(app)
      .delete(`/api/banners/${id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.deleted).toBe(true);
  });
});
