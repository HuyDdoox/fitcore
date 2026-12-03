import fs from 'fs';
import path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { PaymentMethod, SubscriptionEventType } from '@gympilot/shared';
import { app } from '../src/app.js';
import { membershipStore } from '../src/modules/payments/payment.service.js';
import { generateDynamicQrToken, DYNAMIC_QR_SLOT_MS } from '../src/utils/qr-token.js';
import { UPLOADS_ROOT_DIR } from '../src/modules/uploads/upload.routes.js';
import { inMemoryMembersList } from '../src/modules/members/members.service.js';

// Valid 1x1 transparent PNG
const VALID_1X1_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const createdUploadFiles: string[] = [];

async function loginAs(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Gym@123456',
  });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

describe('Option 1 Enterprise Hardening Suite', () => {
  afterAll(() => {
    for (const rel of createdUploadFiles) {
      const target = path.join(UPLOADS_ROOT_DIR, rel.replace(/^\/uploads\//, ''));
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
  });

  it('1. Stacked Early Renewal extends endDate cumulatively & Unfreeze compensates frozen days', async () => {
    const adminToken = await loginAs('superadmin@gym.vn');
    const regEmail = `stack.renew.${Date.now()}@gym.vn`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Hội Viên Gia Hạn Sớm',
      email: regEmail,
      password: 'Password@123',
    });
    expect(reg.status).toBe(201);
    const memberToken = reg.body.data.tokens.accessToken as string;

    // Buy first 30-day plan and confirm
    const c1 = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: PaymentMethod.BANK_TRANSFER,
        idempotencyKey: `stack-1-${Date.now()}`,
      });
    expect(c1.status).toBe(201);
    const conf1 = await request(app)
      .post(`/api/payments/${c1.body.data.payment.id}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(conf1.status).toBe(200);
    const firstSubId = conf1.body.data.membership.id as string;
    const firstEndMs = new Date(conf1.body.data.membership.endDate as string).getTime();

    // Buy second 30-day plan immediately -> must stack on top of firstEndMs (+30 days -> ~60 days total)
    const c2 = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: PaymentMethod.BANK_TRANSFER,
        idempotencyKey: `stack-2-${Date.now()}`,
      });
    expect(c2.status).toBe(201);
    const conf2 = await request(app)
      .post(`/api/payments/${c2.body.data.payment.id}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(conf2.status).toBe(200);
    const secondStartMs = new Date(conf2.body.data.membership.startDate as string).getTime();
    const secondEndMs = new Date(conf2.body.data.membership.endDate as string).getTime();
    expect(Math.abs(secondStartMs - firstEndMs)).toBeLessThan(2000);
    expect(Math.round((secondEndMs - firstEndMs) / 86_400_000)).toBe(30);

    // Freeze first subscription, simulate 10 days frozen, then unfreeze -> endDate must extend by +10 days
    const freezeRes = await request(app)
      .patch(`/api/payments/subscriptions/${firstSubId}/freeze`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Bảo lưu đi công tác 10 ngày' });
    expect(freezeRes.status).toBe(200);

    const subMem = membershipStore.get(firstSubId);
    expect(subMem).toBeTruthy();
    const frozenEv = subMem!.events.find((e) => e.type === SubscriptionEventType.FROZEN);
    expect(frozenEv).toBeTruthy();
    const tenDaysMs = 10 * 86_400_000;
    frozenEv!.at = new Date(Date.now() - tenDaysMs);

    const unfreezeRes = await request(app)
      .patch(`/api/payments/subscriptions/${firstSubId}/unfreeze`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Hội viên quay lại tập luyện' });
    expect(unfreezeRes.status).toBe(200);
    const compensatedEndMs = new Date(unfreezeRes.body.data.endDate as string).getTime();
    expect(Math.round((compensatedEndMs - firstEndMs) / 86_400_000)).toBe(10);
  });

  it('2. Anti-Fraud Dynamic 60s QR rejects forged (401) & expired (422) and accepts live token', async () => {
    const recToken = await loginAs('reception.q1@gym.vn');
    const memberToken = await loginAs('member@gym.vn');

    // Member fetches dynamic QR token
    const qrRes = await request(app)
      .get('/api/portal/qr-token')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(qrRes.status).toBe(200);
    expect(String(qrRes.body.data.dynamicQrToken).startsWith('FCDYN.')).toBe(true);

    // Expired screenshot token (3 minutes old -> slot - 3) -> 422 EXPIRED_DYNAMIC_QR
    const expiredDyn = generateDynamicQrToken('QR-Q1-MEMBER-001', Date.now() - 3 * DYNAMIC_QR_SLOT_MS);
    const expRes = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ qrToken: expiredDyn.dynamicQrToken, branchId: 'branch_q1' });
    expect(expRes.status).toBe(422);
    expect(expRes.body.code).toBe('EXPIRED_DYNAMIC_QR');

    // Forged signature -> 401 INVALID_DYNAMIC_QR
    const forgedRes = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ qrToken: 'FCDYN.QR-Q1-MEMBER-001.99999999.deadbeefdeadbeef', branchId: 'branch_q1' });
    expect(forgedRes.status).toBe(401);
    expect(forgedRes.body.code).toBe('INVALID_DYNAMIC_QR');

    // Fresh dynamic QR for QR-Q1-MANUAL-TEST -> accepted (201 or 409 cooldown if already checked in)
    const liveDyn = generateDynamicQrToken('QR-Q1-MANUAL-TEST');
    const okRes = await request(app)
      .post('/api/checkins/qr')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ qrToken: liveDyn.dynamicQrToken, branchId: 'branch_q1' });
    expect([201, 409]).toContain(okRes.status);
  });

  it('3. Direct Image Upload validates PNG magic bytes, rejects spoofed text (400) & >2MB (413)', async () => {
    const memberToken = await loginAs('member@gym.vn');

    // Valid 1x1 PNG -> 201
    const ok = await request(app)
      .post('/api/uploads/image')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ dataUrl: VALID_1X1_PNG_DATA_URL, folder: 'avatars' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.relativePath).toMatch(/^\/uploads\/avatars\/.+\.png$/);
    createdUploadFiles.push(ok.body.data.relativePath as string);

    // Member cannot upload to banners -> 403
    const forbid = await request(app)
      .post('/api/uploads/image')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ dataUrl: VALID_1X1_PNG_DATA_URL, folder: 'banners' });
    expect(forbid.status).toBe(403);

    // Spoofed plain text disguised as PNG -> 400 INVALID_IMAGE_BINARY
    const spoofed = await request(app)
      .post('/api/uploads/image')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        dataUrl: `data:image/png;base64,${Buffer.from('not-a-real-png-binary-payload').toString('base64')}`,
        folder: 'avatars',
      });
    expect(spoofed.status).toBe(400);
    expect(spoofed.body.code).toBe('INVALID_IMAGE_BINARY');

    // >2MB payload -> 413 FILE_TOO_LARGE
    const oversizedBuf = Buffer.alloc(2 * 1024 * 1024 + 64, 0x00);
    oversizedBuf[0] = 0x89;
    oversizedBuf[1] = 0x50;
    oversizedBuf[2] = 0x4e;
    oversizedBuf[3] = 0x47;
    const big = await request(app)
      .post('/api/uploads/image')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        dataUrl: `data:image/png;base64,${oversizedBuf.toString('base64')}`,
        folder: 'avatars',
      });
    expect(big.status).toBe(413);
    expect(big.body.code).toBe('FILE_TOO_LARGE');
  });

  it('4. PT 1:1 Pack blocks gym-only member (422), deducts on COMPLETED, and computes 35% commission', async () => {
    const adminToken = await loginAs('superadmin@gym.vn');
    const trainerToken = await loginAs('trainer.q1@gym.vn');

    const regEmail = `ptpack.${Date.now()}@gym.vn`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Học Viên Gói PT 1:1',
      email: regEmail,
      password: 'Password@123',
    });
    expect(reg.status).toBe(201);
    const memberToken = reg.body.data.tokens.accessToken as string;

    // Activate gym-only MONTHLY plan first
    const gymOrder = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: PaymentMethod.BANK_TRANSFER,
        idempotencyKey: `pt-gym-${Date.now()}`,
      });
    expect(gymOrder.status).toBe(201);
    await request(app)
      .post(`/api/payments/${gymOrder.body.data.payment.id}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`);

    // Booking PT without PT_PACK -> 422 PT_PACK_REQUIRED
    const slotIso = new Date(Date.now() + 72 * 3_600_000).toISOString();
    const denied = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ trainerId: 't1', scheduledAt: slotIso, durationMin: 60 });
    expect(denied.status).toBe(422);
    expect(denied.body.code).toBe('PT_PACK_REQUIRED');

    // Buy and confirm PT_PACK (12 sessions, 5,400,000 VND -> 450,000/session)
    const ptOrder = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_pt12',
        branchId: 'branch_q1',
        method: PaymentMethod.BANK_TRANSFER,
        idempotencyKey: `pt-pack-${Date.now()}`,
      });
    expect(ptOrder.status).toBe(201);
    const ptConf = await request(app)
      .post(`/api/payments/${ptOrder.body.data.payment.id}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ptConf.status).toBe(200);
    const ptSubId = ptConf.body.data.membership.id as string;
    expect(membershipStore.get(ptSubId)?.sessionsLeft).toBe(12);

    // Book PT 1:1 -> 201
    const booked = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ trainerId: 't1', scheduledAt: slotIso, durationMin: 60, note: 'Test PT Pack' });
    expect(booked.status).toBe(201);
    const bookingId = booked.body.data.id as string;

    // Trainer marks COMPLETED -> PT_PACK decrements 12 -> 11
    const completed = await request(app)
      .patch(`/api/trainer/pt-bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'COMPLETED', note: 'Hoàn thành giáo án buổi 1' });
    expect(completed.status).toBe(200);
    expect(membershipStore.get(ptSubId)?.sessionsLeft).toBe(11);

    // Commission report reflects completed session and 35% commission (157,500 VND per session)
    const commRes = await request(app)
      .get('/api/reports/trainer-commissions')
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(commRes.status).toBe(200);
    expect(commRes.body.data.totals.totalCompletedSessions).toBeGreaterThanOrEqual(1);
    expect(commRes.body.data.totals.commissionRate).toBe(0.35);
    expect(commRes.body.data.totals.totalCommissionAmount).toBeGreaterThanOrEqual(157_500);
  });

  it('5. Member directory enforces Branch Scope isolation for Branch Managers', async () => {
    const adminToken = await loginAs('superadmin@gym.vn');
    const managerQ1Token = await loginAs('manager.q1@gym.vn');

    const q7Email = `q7.only.${Date.now()}@gym.vn`;
    const createdQ7 = await request(app)
      .post('/api/members')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Hội Viên Quận 7', email: q7Email, branchId: 'branch_q7' });
    expect(createdQ7.status).toBe(201);

    // Manager Q1 should NOT see branch_q7 member
    const listQ1 = await request(app)
      .get('/api/members?limit=100')
      .set('Authorization', `Bearer ${managerQ1Token}`);
    expect(listQ1.status).toBe(200);
    const emailsQ1 = (listQ1.body.data.members as Array<{ email: string }>).map((m) => m.email);
    expect(emailsQ1).not.toContain(q7Email);

    // Super Admin querying branch_q7 sees the member
    const listQ7 = await request(app)
      .get('/api/members?branchId=branch_q7&limit=100')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listQ7.status).toBe(200);
    const emailsQ7 = (listQ7.body.data.members as Array<{ email: string }>).map((m) => m.email);
    expect(emailsQ7).toContain(q7Email);

    // Clean up in-memory test member
    const idx = inMemoryMembersList.findIndex((m) => m.email === q7Email);
    if (idx >= 0) inMemoryMembersList.splice(idx, 1);
  });
});
