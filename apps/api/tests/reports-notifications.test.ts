import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { runReminderJob } from '../src/jobs/reminder.job.js';

async function loginAs(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Gym@123456',
  });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('Sprint 4 Strict QA: CORE-010/COM-013 Reports & COM-010 Notifications/Cron', () => {
  let saToken = '';
  let bmToken = '';
  let accToken = '';
  let recToken = '';
  let memberToken = '';

  beforeAll(async () => {
    saToken = await loginAs('superadmin@gym.vn');
    bmToken = await loginAs('manager.q1@gym.vn');
    accToken = await loginAs('accountant@gym.vn');
    recToken = await loginAs('reception.q1@gym.vn');
    memberToken = await loginAs('member@gym.vn');
  });

  it('GET /api/reports/overview - Blocks RECEPTIONIST & MEMBER (403); allows SUPER_ADMIN & ACCOUNTANT', async () => {
    const recRes = await request(app)
      .get('/api/reports/overview')
      .set('Authorization', `Bearer ${recToken}`);
    expect(recRes.status).toBe(403);

    const memRes = await request(app)
      .get('/api/reports/overview')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memRes.status).toBe(403);

    const saRes = await request(app)
      .get('/api/reports/overview')
      .set('Authorization', `Bearer ${saToken}`);
    expect(saRes.status).toBe(200);
    expect(saRes.body.data.branchScope).toBe('ALL');

    const accRes = await request(app)
      .get('/api/reports/overview?branchId=branch_q1')
      .set('Authorization', `Bearer ${accToken}`);
    expect(accRes.status).toBe(200);
    expect(accRes.body.data.branchScope).toBe('branch_q1');
  });

  it('GET /api/reports/overview - BRANCH_MANAGER Q1 allowed on Q1, blocked (403) on Q7', async () => {
    const okRes = await request(app)
      .get('/api/reports/overview?branchId=branch_q1')
      .set('Authorization', `Bearer ${bmToken}`);
    expect(okRes.status).toBe(200);

    const deniedRes = await request(app)
      .get('/api/reports/overview?branchId=branch_q7')
      .set('Authorization', `Bearer ${bmToken}`);
    expect(deniedRes.status).toBe(403);
    expect(deniedRes.body.code).toBe('FORBIDDEN_BRANCH_SCOPE');
  });

  it('Daily reminder cron deduplicates by dedupeKey (running 2x on same day sends only once)', async () => {
    const fixedDate = new Date('2026-12-02T08:00:00Z');
    const run1 = await runReminderJob(['usr_mem_01'], fixedDate);
    expect(run1.sentCount).toBe(1);
    expect(run1.skippedDuplicates).toBe(0);

    const run2 = await runReminderJob(['usr_mem_01'], fixedDate);
    expect(run2.sentCount).toBe(0);
    expect(run2.skippedDuplicates).toBe(1);
  });

  it('GET /api/notifications & PATCH /:id/read - Enforces own-user ownership and returns unread metadata', async () => {
    const listRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(listRes.body.meta.total).toBeGreaterThanOrEqual(1);
    expect(listRes.body.meta.unreadCount).toBeGreaterThanOrEqual(1);

    const unreadOnlyRes = await request(app)
      .get('/api/notifications?unreadOnly=true&limit=10')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(unreadOnlyRes.status).toBe(200);
    expect(unreadOnlyRes.body.data.every((n: { isRead: boolean }) => !n.isRead)).toBe(true);

    const ntfId = listRes.body.data[0].id as string;

    // Another user cannot mark member's notification as read -> 403
    const crossRes = await request(app)
      .patch(`/api/notifications/${ntfId}/read`)
      .set('Authorization', `Bearer ${saToken}`);
    expect(crossRes.status).toBe(403);

    // Owner marks own notification read -> 200 & unreadCount drops
    const ownRes = await request(app)
      .patch(`/api/notifications/${ntfId}/read`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(ownRes.status).toBe(200);
    expect(ownRes.body.data.isRead).toBe(true);

    const afterReadRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(afterReadRes.body.meta.unreadCount).toBeLessThan(listRes.body.meta.unreadCount);
  });
});
