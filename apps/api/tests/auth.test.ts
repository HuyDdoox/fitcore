import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('CORE-001 Auth API Endpoints (6 Roles + HttpOnly Cookie)', () => {
  it('POST /api/auth/login - Succeeds for SUPER_ADMIN and sets HttpOnly refresh cookie', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'superadmin@gym.vn',
      password: 'Gym@123456',
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe('SUPER_ADMIN');
    expect(res.body.data.user.branchIds).toEqual(['branch_q1', 'branch_q7']);
    expect(res.body.data.tokens.accessToken).toBeDefined();

    const setCookie = res.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    const cookieStr = Array.isArray(setCookie) ? setCookie.join(';') : String(setCookie);
    expect(cookieStr).toContain('fitcore_refresh_token=');
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr).toContain('SameSite=Lax');
  });

  it('POST /api/auth/login - Rejects wrong password with 401', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'superadmin@gym.vn',
      password: 'WrongPassword123',
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('AUTH_FAILED');
  });

  it('POST /api/auth/login - Rejects invalid email format with 400', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'not-an-email',
      password: 'Gym@123456',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/auth/refresh-token - Rotates token via HttpOnly Cookie & rejects reused old token', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'manager.q1@gym.vn',
      password: 'Gym@123456',
    });

    const rawCookie = loginRes.headers['set-cookie'];
    const cookieHeader = Array.isArray(rawCookie) ? rawCookie[0].split(';')[0] : String(rawCookie).split(';')[0];

    const refreshRes = await request(app)
      .post('/api/auth/refresh-token')
      .set('Cookie', cookieHeader)
      .send({});

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(refreshRes.body.data.tokens.accessToken).toBeDefined();

    // Old rotated token must be rejected
    const replayRes = await request(app)
      .post('/api/auth/refresh-token')
      .set('Cookie', cookieHeader)
      .send({});
    expect(replayRes.status).toBe(401);
  });

  it('GET /api/auth/me - Returns authenticated user with branchIds and rejects unauthenticated', async () => {
    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'member@gym.vn',
      password: 'Gym@123456',
    });

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.data.tokens.accessToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.role).toBe('MEMBER');
    expect(meRes.body.data.branchIds).toEqual(['branch_q1']);
  });

  it('POST /api/auth/login - Accepts unified @gmail.com admin account with shared password 12345678', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'admin@gmail.com',
      password: '12345678',
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe('SUPER_ADMIN');
    expect(res.body.data.user.email).toBe('admin@gmail.com');
  });

  it('POST /api/auth/logout - Clears refresh cookie', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(200);
    const cookieStr = Array.isArray(res.headers['set-cookie'])
      ? res.headers['set-cookie'].join(';')
      : String(res.headers['set-cookie']);
    expect(cookieStr).toContain('Max-Age=0');
  });

  it('POST /api/auth/session - Returns 200 authenticated:false when anonymous and rotates when cookie is valid', async () => {
    const anon = await request(app).post('/api/auth/session').send({});
    expect(anon.status).toBe(200);
    expect(anon.body.success).toBe(true);
    expect(anon.body.data.authenticated).toBe(false);
    expect(anon.body.data.user).toBeNull();

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'member@gmail.com',
      password: '12345678',
    });
    const rawCookie = loginRes.headers['set-cookie'];
    const cookieHeader = Array.isArray(rawCookie)
      ? rawCookie[0].split(';')[0]
      : String(rawCookie).split(';')[0];

    const authed = await request(app)
      .post('/api/auth/session')
      .set('Cookie', cookieHeader)
      .send({});
    expect(authed.status).toBe(200);
    expect(authed.body.success).toBe(true);
    expect(authed.body.data.authenticated).toBe(true);
    expect(authed.body.data.user.email).toBe('member@gmail.com');
    expect(authed.body.data.tokens.accessToken).toBeDefined();
  });

  it('POST /api/auth/register - Blocks privilege escalation via legacy gymName payload with 403 FORBIDDEN_ROLE_ESCALATION', async () => {
    const email = `attacker.owner.${Date.now()}@gym.vn`;
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Attacker Owner',
      email,
      password: 'Password@123',
      gymName: 'Fake Admin Branch',
    });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN_ROLE_ESCALATION');

    const loginAttempt = await request(app).post('/api/auth/login').send({
      email,
      password: 'Password@123',
    });
    expect(loginAttempt.status).toBe(401);
  });

  it('POST /api/auth/register - Blocks injected non-MEMBER roles (SUPER_ADMIN / BRANCH_MANAGER) while allowing normal MEMBER signup', async () => {
    const superAdminAttempt = await request(app).post('/api/auth/register').send({
      fullName: 'Hacker SuperAdmin',
      email: `hacker.sa.${Date.now()}@gym.vn`,
      password: 'Password@123',
      role: 'SUPER_ADMIN',
    });
    expect(superAdminAttempt.status).toBe(403);
    expect(superAdminAttempt.body.success).toBe(false);
    expect(superAdminAttempt.body.code).toBe('FORBIDDEN_ROLE_ESCALATION');

    const managerAttempt = await request(app).post('/api/auth/register').send({
      fullName: 'Hacker Manager',
      email: `hacker.bm.${Date.now()}@gym.vn`,
      password: 'Password@123',
      role: 'BRANCH_MANAGER',
    });
    expect(managerAttempt.status).toBe(403);
    expect(managerAttempt.body.success).toBe(false);
    expect(managerAttempt.body.code).toBe('FORBIDDEN_ROLE_ESCALATION');

    const validMember = await request(app).post('/api/auth/register').send({
      fullName: 'Hội Viên Hợp Lệ',
      email: `valid.member.${Date.now()}@gym.vn`,
      password: 'Password@123',
    });
    expect(validMember.status).toBe(201);
    expect(validMember.body.success).toBe(true);
    expect(validMember.body.data.user.role).toBe('MEMBER');
  });
});
