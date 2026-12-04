import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { microCache } from '../src/middlewares/performance.middleware.js';
import { resolveScopesFromPath } from '../src/modules/realtime/realtime.hub.js';

describe('Realtime SSE Hub, Gzip Compression & Auto-Invalidating Micro-Cache', () => {
  beforeEach(() => {
    microCache.clear();
  });

  it('compresses JSON payloads >= 1KB with gzip when Accept-Encoding: gzip is sent', async () => {
    const res = await request(app)
      .get('/api/home')
      .set('Accept-Encoding', 'gzip');

    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers.vary).toContain('Accept-Encoding');
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.banners)).toBe(true);
  });

  it('serves MISS -> HIT -> 304 Not Modified on public GET and synchronously invalidates on mutation', async () => {
    const missRes = await request(app)
      .get('/api/plans')
      .set('x-test-cache', '1');

    expect(missRes.status).toBe(200);
    expect(missRes.headers['x-fitcore-cache']).toBe('MISS');
    expect(typeof missRes.headers.etag).toBe('string');

    const hitRes = await request(app)
      .get('/api/plans')
      .set('x-test-cache', '1');

    expect(hitRes.status).toBe(200);
    expect(hitRes.headers['x-fitcore-cache']).toBe('HIT');
    expect(hitRes.headers.etag).toBe(missRes.headers.etag);

    const notModifiedRes = await request(app)
      .get('/api/plans')
      .set('x-test-cache', '1')
      .set('If-None-Match', missRes.headers.etag);

    expect(notModifiedRes.status).toBe(304);

    // Trigger an authenticated mutation to verify synchronous cache invalidation
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@gmail.com', password: '12345678' });
    const adminToken = loginRes.body.data.tokens.accessToken as string;

    const mutRes = await request(app)
      .put('/api/banners/bnr_01')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });

    expect(mutRes.status).toBe(200);

    const afterMutRes = await request(app)
      .get('/api/plans')
      .set('x-test-cache', '1');

    expect(afterMutRes.status).toBe(200);
    expect(afterMutRes.headers['x-fitcore-cache']).toBe('MISS');
  });

  it('serves SSE connected event on /api/realtime/stream?once=1 for public and authenticated clients, and maps scopes', async () => {
    const publicSse = await request(app).get('/api/realtime/stream?once=1');
    expect(publicSse.status).toBe(200);
    expect(publicSse.headers['content-type']).toContain('text/event-stream');
    expect(publicSse.headers['cache-control']).toContain('no-transform');
    expect(publicSse.text).toContain('event: connected');
    expect(publicSse.text).toContain('"authenticated":false');

    const unauthRequired = await request(app).get('/api/realtime/stream?once=1&requireAuth=1');
    expect(unauthRequired.status).toBe(401);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@gmail.com', password: '12345678' });
    const memberToken = loginRes.body.data.tokens.accessToken as string;

    const authSse = await request(app).get(
      `/api/realtime/stream?once=1&token=${encodeURIComponent(memberToken)}`
    );
    expect(authSse.status).toBe(200);
    expect(authSse.text).toContain('"authenticated":true');
    expect(authSse.text).toContain('"role":"MEMBER"');

    const statsRes = await request(app).get('/api/realtime/stats');
    expect(statsRes.status).toBe(200);
    expect(typeof statsRes.body.data.activeConnections).toBe('number');

    expect(resolveScopesFromPath('/api/banners/bnr_01')).toEqual(['home', 'banners']);
    expect(resolveScopesFromPath('/api/classes/sessions/s1/book')).toContain('classes');
    expect(resolveScopesFromPath('/api/checkins/qr')).toContain('checkins');
    expect(resolveScopesFromPath('/api/reviews/r1')).toContain('reviews');
  });
});
