import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('Role Member Complete Flows (Password, My Bookings, Claim Voucher, Profile, PT Booking)', () => {
  it('POST /api/auth/change-password validates current password and updates hash', async () => {
    const email = `pw.test.${Date.now()}@gym.vn`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Hội Viên Đổi Mật Khẩu',
      email,
      phone: '0901234567',
      password: 'Password@123',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.data.tokens.accessToken as string;

    // Wrong current password -> 400
    const wrong = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'WrongPassword@1', newPassword: 'NewPassword@456' });
    expect(wrong.status).toBe(400);

    // Same password -> 400
    const same = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'Password@123', newPassword: 'Password@123' });
    expect(same.status).toBe(400);

    // Valid change -> 200
    const ok = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'Password@123', newPassword: 'NewPassword@456' });
    expect(ok.status).toBe(200);

    // Login with new password succeeds
    const relogin = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'NewPassword@456' });
    expect(relogin.status).toBe(200);
  }, 15_000);

  it('GET /api/classes/my-bookings persists booked sessions and clears after cancel', async () => {
    const email = `cls.test.${Date.now()}@gym.vn`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Hội Viên Đặt Lớp',
      email,
      password: 'Password@123',
    });
    const token = reg.body.data.tokens.accessToken as string;

    const book = await request(app)
      .post('/api/classes/sessions/sess_boxing_1/book')
      .set('Authorization', `Bearer ${token}`);
    expect(book.status).toBe(201);
    const bookingId = book.body.data.id as string;

    const mine = await request(app)
      .get('/api/classes/my-bookings')
      .set('Authorization', `Bearer ${token}`);
    expect(mine.status).toBe(200);
    expect(mine.body.data.some((b: { id: string }) => b.id === bookingId)).toBe(true);

    const cancel = await request(app)
      .patch(`/api/classes/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancel.status).toBe(200);

    const mineAfter = await request(app)
      .get('/api/classes/my-bookings')
      .set('Authorization', `Bearer ${token}`);
    expect(mineAfter.status).toBe(200);
    expect(mineAfter.body.data.some((b: { id: string }) => b.id === bookingId)).toBe(false);
  });

  it('POST /api/vouchers/claim validates not found (404), expired (422), valid (201) and duplicate (409)', async () => {
    const email = `vch.test.${Date.now()}@gym.vn`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Hội Viên Nhận Voucher',
      email,
      password: 'Password@123',
    });
    const token = reg.body.data.tokens.accessToken as string;

    const notFound = await request(app)
      .post('/api/vouchers/claim')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'KHONGTONTAI99' });
    expect(notFound.status).toBe(404);

    const expired = await request(app)
      .post('/api/vouchers/claim')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'EXPIRED50' });
    expect(expired.status).toBe(422);

    const claimed = await request(app)
      .post('/api/vouchers/claim')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'gym20' });
    expect(claimed.status).toBe(201);
    expect(claimed.body.data.voucher.code).toBe('GYM20');

    const dup = await request(app)
      .post('/api/vouchers/claim')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'GYM20' });
    expect(dup.status).toBe(409);
  });

  it('GET/PATCH /api/portal/profile updates and returns member details + QR token', async () => {
    const email = `prof.test.${Date.now()}@gym.vn`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Hội Viên Hồ Sơ',
      email,
      password: 'Password@123',
    });
    const token = reg.body.data.tokens.accessToken as string;

    const update = await request(app)
      .patch('/api/portal/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'Nguyễn Minh Quân Updated',
        phone: '0988777666',
        gender: 'MALE',
        dateOfBirth: '1997-08-15',
        notes: 'Mục tiêu tăng 3kg cơ trong 3 tháng',
      });
    expect(update.status).toBe(200);
    expect(update.body.data.user.fullName).toBe('Nguyễn Minh Quân Updated');

    const profile = await request(app)
      .get('/api/portal/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(profile.status).toBe(200);
    expect(profile.body.data.user.fullName).toBe('Nguyễn Minh Quân Updated');
    expect(profile.body.data.member.gender).toBe('MALE');
    expect(profile.body.data.member.qrToken).toBeTruthy();
  });

  it('POST/GET/PATCH /api/portal/pt-bookings enforces future time, slot conflict, and soft cancel', async () => {
    const email = `pt.test.${Date.now()}@gym.vn`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Hội Viên Đặt PT',
      email,
      password: 'Password@123',
    });
    const token = reg.body.data.tokens.accessToken as string;

    // Past time -> 422
    const past = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        trainerId: 't1',
        scheduledAt: new Date(Date.now() - 3_600_000).toISOString(),
        durationMin: 60,
      });
    expect(past.status).toBe(422);

    // Future slot -> 201
    const futureIso = new Date(Date.now() + 48 * 3_600_000).toISOString();
    const created = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        trainerId: 't1',
        scheduledAt: futureIso,
        durationMin: 60,
        note: 'Tập trung kỹ thuật Squat & Deadlift',
      });
    expect(created.status).toBe(201);
    const ptBookingId = created.body.data.id as string;

    // Conflict within 60 mins -> 409
    const conflict = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        trainerId: 't1',
        scheduledAt: futureIso,
        durationMin: 60,
      });
    expect(conflict.status).toBe(409);

    // List bookings includes it
    const list = await request(app)
      .get('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.data.some((b: { id: string }) => b.id === ptBookingId)).toBe(true);

    // Cancel succeeds -> CANCELLED
    const cancelled = await request(app)
      .patch(`/api/portal/pt-bookings/${ptBookingId}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');

    // Second cancel -> 409
    const cancelledAgain = await request(app)
      .patch(`/api/portal/pt-bookings/${ptBookingId}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelledAgain.status).toBe(409);
  });
});
