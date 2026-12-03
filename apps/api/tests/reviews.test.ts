import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('Verified Member Community Reviews API', () => {
  it('GET /api/reviews lists published reviews and filters by SERVICE / TRAINER', async () => {
    const all = await request(app).get('/api/reviews');
    expect(all.status).toBe(200);
    expect(all.body.success).toBe(true);
    expect(all.body.data.length).toBeGreaterThanOrEqual(2);

    const ptOnly = await request(app).get('/api/reviews?type=TRAINER');
    expect(ptOnly.status).toBe(200);
    expect(ptOnly.body.data.every((r: { type: string }) => r.type === 'TRAINER')).toBe(true);
  });

  it('POST /api/reviews allows verified member, blocks non-buyer (403), and validates PT trainerId', async () => {
    const loginTrainer = await request(app)
      .post('/api/auth/login')
      .send({ email: 'trainer.q1@gym.vn', password: 'Gym@123456' });
    const nonBuyerToken = loginTrainer.body.data.tokens.accessToken as string;

    const blocked = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${nonBuyerToken}`)
      .send({
        type: 'SERVICE',
        rating: 5,
        title: 'Thử spam đánh giá',
        content: 'Tài khoản chưa mua gói không được phép viết đánh giá.',
      });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('VERIFIED_BUYER_REQUIRED');

    const loginMember = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@gym.vn', password: 'Gym@123456' });
    const memberToken = loginMember.body.data.tokens.accessToken as string;

    const missingTrainer = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'TRAINER',
        rating: 5,
        title: 'Đánh giá PT thiếu ID',
        content: 'Nội dung đánh giá PT hợp lệ dài hơn 15 ký tự.',
      });
    expect(missingTrainer.status).toBe(400);

    const created = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        type: 'SERVICE',
        rating: 5,
        title: 'Dịch vụ tuyệt vời tại FitCore',
        content: 'Thiết bị mới tinh, phòng tập sạch sẽ và nhân viên hỗ trợ rất chu đáo.',
      });
    expect(created.status).toBe(201);
    expect(created.body.data.verifiedBuyer).toBe(true);
    expect(created.body.data.status).toBe('PENDING');
  });
});
