import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('Public Trainer Directory, Detail Profile, Reviews & Direct PT Booking', () => {
  async function loginAs(email: string) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'Gym@123456' });
    expect(res.status).toBe(200);
    return res.body.data.tokens.accessToken as string;
  }

  it('GET /api/home routes Banner 03 to /trainers and enriches liveData.trainers with tags, rating & latestReview', async () => {
    const res = await request(app).get('/api/home');
    expect(res.status).toBe(200);

    const trainerBanner = res.body.data.banners.find(
      (b: { dataSource: string }) => b.dataSource === 'TRAINERS'
    );
    expect(trainerBanner).toBeTruthy();
    expect(trainerBanner.ctaHref).toBe('/trainers');

    const trainers = res.body.data.liveData.trainers as Array<{
      id: string;
      tags: string[];
      rating: number | null;
      reviewCount: number;
      latestReview: { title: string; rating: number } | null;
    }>;
    expect(trainers.length).toBeGreaterThanOrEqual(1);
    const t1 = trainers.find((t) => t.id === 't1');
    expect(t1).toBeTruthy();
    expect(Array.isArray(t1!.tags)).toBe(true);
    expect(t1!.tags.length).toBeGreaterThanOrEqual(1);
    expect(t1!.latestReview).toBeTruthy();
    expect(t1!.latestReview!.rating).toBe(5);
  });

  it('GET /api/trainers exposes classesTaught, latestReview, workStartHour/EndHour and supports tag filter', async () => {
    const allRes = await request(app).get('/api/trainers');
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.length).toBeGreaterThanOrEqual(3);

    const t1 = allRes.body.data.find((t: { id: string }) => t.id === 't1');
    expect(t1).toBeTruthy();
    expect(Array.isArray(t1.classesTaught)).toBe(true);
    expect(t1.latestReview?.title).toContain('HLV chỉnh kỹ thuật');
    expect(typeof t1.workStartHour).toBe('number');
    expect(typeof t1.workEndHour).toBe('number');

    const boxingRes = await request(app).get('/api/trainers?tag=BOXING');
    expect(boxingRes.status).toBe(200);
    expect(boxingRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(
      boxingRes.body.data.every((t: { tags: string[] }) => t.tags.includes('BOXING'))
    ).toBe(true);
  });

  it('GET /api/trainers/:id returns full PT profile + published trainee reviews (200) and 404 for unknown ID', async () => {
    const okRes = await request(app).get('/api/trainers/t1');
    expect(okRes.status).toBe(200);
    const detail = okRes.body.data;
    expect(detail.id).toBe('t1');
    expect(detail.spec).toContain('Strength');
    expect(detail.bio.length).toBeGreaterThan(5);
    expect(Array.isArray(detail.classesTaught)).toBe(true);
    expect(Array.isArray(detail.reviews)).toBe(true);
    expect(detail.reviews.length).toBeGreaterThanOrEqual(1);
    expect(detail.reviews[0].rating).toBe(5);

    const missingRes = await request(app).get('/api/trainers/nonexistent_pt_999');
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.code).toBe('NOT_FOUND');
  });

  it('Member inspects /api/trainers/:id and books PT 1:1 directly after purchasing PT_PACK', async () => {
    const recToken = await loginAs('reception.q1@gym.vn');
    const memberToken = await loginAs('member@gym.vn');

    const detailRes = await request(app).get('/api/trainers/t2');
    expect(detailRes.status).toBe(200);
    const trainerId = detailRes.body.data.id as string;

    const ptPack = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        memberId: 'usr_mem_01',
        planId: 'plan_pt12',
        branchId: 'branch_q1',
        method: 'CASH',
        autoConfirmCash: true,
        idempotencyKey: `pt-dir-pack-${Date.now()}`,
      });
    expect(ptPack.status).toBe(201);

    const slot = new Date(Date.now() + 72 * 3_600_000);
    slot.setHours(15, 0, 0, 0);
    const bookRes = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        trainerId,
        scheduledAt: slot.toISOString(),
        durationMin: 60,
        note: 'Book trực tiếp từ trang chi tiết HLV',
      });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.data.trainerId).toBe(trainerId);
  });
});
