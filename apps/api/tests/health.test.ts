import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('GET /api/health', () => {
  it('should return 200 and { success: true, data: { status: "ok" } }', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        status: 'ok',
      },
    });
  });

  it('should return 200 and API directory when visiting root /', async () => {
    const response = await request(app).get('/');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('name', 'GymPilot API Server');
    expect(response.body).toHaveProperty('endpoints');
  });

  it('should return 204 for Chrome DevTools discovery request', async () => {
    const response = await request(app).get('/.well-known/appspecific/com.chrome.devtools.json');
    expect(response.status).toBe(204);
  });
});
