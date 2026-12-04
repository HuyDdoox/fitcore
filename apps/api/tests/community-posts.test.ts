import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

async function loginAs(email: string): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Gym@123456' });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('Official Gym Community Posts & Multi-Member Reviews API', () => {
  it('GET /api/posts lists published official gym articles and filters by category', async () => {
    const all = await request(app).get('/api/posts');
    expect(all.status).toBe(200);
    expect(all.body.success).toBe(true);
    expect(all.body.data.length).toBeGreaterThanOrEqual(4);

    const nutrition = await request(app).get('/api/posts?category=NUTRITION');
    expect(nutrition.status).toBe(200);
    expect(nutrition.body.data.length).toBeGreaterThanOrEqual(1);
    expect(
      (nutrition.body.data as Array<{ category: string }>).every((p) => p.category === 'NUTRITION')
    ).toBe(true);
  });

  it('POST /api/posts blocks MEMBER (403) and allows BRANCH_MANAGER to create, update, and soft-delete official gym articles', async () => {
    const memberToken = await loginAs('member@gym.vn');
    const managerToken = await loginAs('manager.q1@gym.vn');

    const blocked = await request(app)
      .post('/api/posts')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        title: 'Hội viên tự ý đăng bài quảng cáo',
        summary: 'Tài khoản hội viên không được quyền đăng bài chính thức của phòng gym.',
        content: 'Nội dung thử nghiệm phân quyền RBAC trên endpoint bài viết cộng đồng.',
        category: 'BEGINNER',
      });
    expect(blocked.status).toBe(403);

    const created = await request(app)
      .post('/api/posts')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        title: 'Hướng dẫn giãn cơ sau buổi chạy bộ 5km',
        summary: '5 động tác giãn cơ đùi trước, đùi sau và bắp chân trong 10 phút giúp giảm đau nhức.',
        content:
          'Sau khi kết thúc bài chạy, hãy dành 10 phút đi bộ chậm hạ nhịp tim rồi giữ mỗi tư thế giãn cơ 30 giây.',
        category: 'WORKOUT_GUIDE',
        authorName: 'HLV Võ Đức Anh',
        readTimeMin: 4,
      });
    expect(created.status).toBe(201);
    const postId = created.body.data.id as string;

    const updated = await request(app)
      .patch(`/api/posts/${postId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ isFeatured: true, isPublished: false });
    expect(updated.status).toBe(200);
    expect(updated.body.data.isFeatured).toBe(true);
    expect(updated.body.data.isPublished).toBe(false);

    const deleted = await request(app)
      .delete(`/api/posts/${postId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.deleted).toBe(true);
  });

  it('GET /api/reviews returns verified reviews from multiple distinct members', async () => {
    const res = await request(app).get('/api/reviews');
    expect(res.status).toBe(200);
    const names = new Set((res.body.data as Array<{ memberName: string }>).map((r) => r.memberName));
    expect(names.size).toBeGreaterThanOrEqual(3);
  });

  it('GET /api/posts & GET /api/reviews support lazy-loading limit/offset pagination with meta totals', async () => {
    const postsPage1 = await request(app).get('/api/posts?limit=2&offset=0');
    expect(postsPage1.status).toBe(200);
    expect(postsPage1.body.data).toHaveLength(2);
    expect(postsPage1.body.meta.total).toBeGreaterThanOrEqual(4);
    expect(postsPage1.body.meta.hasMore).toBe(true);
    expect(postsPage1.body.meta.nextOffset).toBe(2);

    const reviewsPage1 = await request(app).get('/api/reviews?limit=2&offset=0');
    expect(reviewsPage1.status).toBe(200);
    expect(reviewsPage1.body.data).toHaveLength(2);
    expect(reviewsPage1.body.meta.total).toBeGreaterThanOrEqual(4);
    expect(reviewsPage1.body.meta.hasMore).toBe(true);
    expect(reviewsPage1.body.meta.nextOffset).toBe(2);
    expect(reviewsPage1.body.meta.distinctMembersCount).toBeGreaterThanOrEqual(3);
    expect(reviewsPage1.body.meta.avgRating).toBeGreaterThanOrEqual(4);
  });
});
