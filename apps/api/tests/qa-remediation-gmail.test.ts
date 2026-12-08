import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import {
  setGoogleTokenVerifierForTest,
  setOfflineUserActive,
} from '../src/modules/auth/auth.service.js';
import {
  inMemoryDeliveries,
  integrationsService,
} from '../src/modules/integrations/integrations.service.js';
import { classSessionStore } from '../src/modules/classes/class.service.js';
import { microCache } from '../src/middlewares/performance.middleware.js';

function extractOtpFromDeliveries(email: string): string {
  const rec = inMemoryDeliveries.find(
    (d) =>
      d.channel === 'EMAIL' &&
      d.recipient.toLowerCase() === email.toLowerCase() &&
      /\b\d{6}\b/.test(d.payloadPreview)
  );
  if (!rec) throw new Error(`No OTP email delivery found for ${email}`);
  const m = rec.payloadPreview.match(/\b(\d{6})\b/);
  if (!m) throw new Error(`No 6-digit OTP in preview: ${rec.payloadPreview}`);
  return m[1];
}

function extractActivationTokenFromDeliveries(email: string): string {
  const rec = inMemoryDeliveries.find(
    (d) =>
      d.channel === 'EMAIL' &&
      d.recipient.toLowerCase() === email.toLowerCase() &&
      d.payloadPreview.includes('/verify-email?token=')
  );
  if (!rec) throw new Error(`No activation email delivery found for ${email}`);
  const m = rec.payloadPreview.match(/\/verify-email\?token=([^\s&]+)/);
  if (!m) throw new Error(`No activation token in preview: ${rec.payloadPreview}`);
  return decodeURIComponent(m[1]);
}

describe('QA/QC Remediation, Security Hardening, Google OAuth & Gmail OTP', () => {
  beforeEach(() => {
    microCache.clear();
  });

  afterEach(() => {
    setGoogleTokenVerifierForTest(null);
  });

  it('CRIT-01: forgot-password never exposes resetToken/otp, resets once via 6-digit OTP, and locks after 5 wrong attempts', async () => {
    const email = `otp.reset.${Date.now()}@gmail.com`;
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'OTP Test Member',
      email,
      password: 'OldPassword@123',
    });
    expect(reg.status).toBe(201);

    const forgot = await request(app).post('/api/auth/forgot-password').send({ email });
    expect(forgot.status).toBe(200);
    expect(forgot.body.data).not.toHaveProperty('resetToken');
    expect(forgot.body.data).not.toHaveProperty('otp');
    expect(JSON.stringify(forgot.body)).not.toMatch(/\beyJ[A-Za-z0-9_-]+\./);

    const otp = extractOtpFromDeliveries(email);
    expect(otp).toMatch(/^\d{6}$/);

    // 5 wrong attempts invalidate the OTP
    const wrongOtp = otp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) {
      const bad = await request(app).post('/api/auth/reset-password').send({
        email,
        otp: wrongOtp,
        newPassword: 'NewPassword@123',
      });
      expect(bad.status).toBe(422);
      expect(bad.body.code).toBe('INVALID_OTP');
    }
    const fifthBad = await request(app).post('/api/auth/reset-password').send({
      email,
      otp: wrongOtp,
      newPassword: 'NewPassword@123',
    });
    expect(fifthBad.status).toBe(422);
    expect(fifthBad.body.code).toBe('OTP_MAX_ATTEMPTS');

    // Original OTP is now burned; request a fresh OTP and succeed once
    await request(app).post('/api/auth/forgot-password').send({ email });
    const freshOtp = extractOtpFromDeliveries(email);

    const ok = await request(app).post('/api/auth/reset-password').send({
      email,
      otp: freshOtp,
      newPassword: 'NewPassword@123',
    });
    expect(ok.status).toBe(200);

    // Replay of same OTP fails
    const replay = await request(app).post('/api/auth/reset-password').send({
      email,
      otp: freshOtp,
      newPassword: 'AnotherPassword@123',
    });
    expect(replay.status).toBe(422);
    expect(replay.body.code).toBe('OTP_EXPIRED');

    // Login succeeds with new password
    const login = await request(app).post('/api/auth/login').send({
      email,
      password: 'NewPassword@123',
    });
    expect(login.status).toBe(200);
  });

  it('Phase 2: send-register-otp + register verifies Gmail OTP & Google OAuth creates/logs in/blocks locked users', async () => {
    const pubCfg = await request(app).get('/api/auth/public-config');
    expect(pubCfg.status).toBe(200);
    expect(pubCfg.body.data).toHaveProperty('googleClientId');
    expect(pubCfg.body.data).toHaveProperty('emailOtpLive');

    const gmail = `reg.otp.${Date.now()}@gmail.com`;
    const sendOtp = await request(app).post('/api/auth/send-register-otp').send({ email: gmail });
    expect(sendOtp.status).toBe(200);
    const otp = extractOtpFromDeliveries(gmail);

    const badReg = await request(app).post('/api/auth/register').send({
      fullName: 'Bad OTP User',
      email: gmail,
      password: 'Password@123',
      otpCode: otp === '123456' ? '654321' : '123456',
    });
    expect(badReg.status).toBe(422);

    const okReg = await request(app).post('/api/auth/register').send({
      fullName: 'Good OTP Gmail User',
      email: gmail,
      password: 'Password@123',
      otpCode: otp,
    });
    expect(okReg.status).toBe(201);
    expect(okReg.body.data.user.email).toBe(gmail);

    // Duplicate email rejected by send-register-otp
    const dupOtp = await request(app).post('/api/auth/send-register-otp').send({ email: gmail });
    expect(dupOtp.status).toBe(409);

    // Google OAuth 2.0 flow (mocked verifier in NODE_ENV=test)
    const googleEmail = `google.user.${Date.now()}@gmail.com`;
    setGoogleTokenVerifierForTest(async () => ({
      email: googleEmail,
      emailVerified: true,
      name: 'Nguyễn Google FitCore',
      picture: 'https://lh3.googleusercontent.com/a/fitcore-avatar',
    }));

    const g1 = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'mock.google.id.token.valid' });
    expect(g1.status).toBe(201);
    expect(g1.body.data.isNewUser).toBe(true);
    expect(g1.body.data.user.email).toBe(googleEmail);
    expect(g1.body.data.user.avatarUrl).toContain('googleusercontent.com');

    // Second login with same Gmail logs in existing user
    const g2 = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'mock.google.id.token.valid' });
    expect(g2.status).toBe(200);
    expect(g2.body.data.isNewUser).toBe(false);

    // Locked Gmail account is blocked with 403 ACCOUNT_LOCKED
    setOfflineUserActive(googleEmail, false);
    const gLocked = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'mock.google.id.token.valid' });
    expect(gLocked.status).toBe(403);
    expect(gLocked.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('HIGH-01 & HIGH-02: helmet headers present, rate limiter enforces 429, and authenticated GET bypasses stale public cache', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('SAMEORIGIN');

    // Public anonymous cache sets max-age=0, must-revalidate
    const pubPlans = await request(app).get('/api/plans').set('x-test-cache', '1');
    expect(pubPlans.status).toBe(200);
    expect(pubPlans.headers['cache-control']).toBe('public, max-age=0, must-revalidate');

    // Authenticated GET sets private, no-store and skips shared microCache
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@gmail.com', password: '12345678' });
    const adminToken = login.body.data.tokens.accessToken as string;

    const authClasses = await request(app)
      .get('/api/classes/sessions')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-test-cache', '1');
    expect(authClasses.status).toBe(200);
    expect(authClasses.headers['cache-control']).toContain('no-store');
    expect(authClasses.headers['x-fitcore-cache']).toBeUndefined();

    // Rate limiter triggers 429 after threshold when x-test-rate-limit=1
    const spamEmail = `ratelimit.${Date.now()}@gmail.com`;
    let got429 = false;
    for (let i = 0; i < 10; i++) {
      const r = await request(app)
        .post('/api/auth/forgot-password')
        .set('x-test-rate-limit', '1')
        .send({ email: spamEmail });
      if (r.status === 429) {
        got429 = true;
        expect(r.body.code).toBe('RATE_LIMITED');
        break;
      }
    }
    expect(got429).toBe(true);
  });

  it('Phase 3: member cancels own PENDING QR order (403 for others, 409 for PAID) & class booking blocks overlaps + >3 upcoming', async () => {
    const regA = await request(app).post('/api/auth/register').send({
      fullName: 'Cancel Member A',
      email: `cancel.a.${Date.now()}@gym.vn`,
      password: 'Password@123',
    });
    const tokenA = regA.body.data.tokens.accessToken as string;

    const regB = await request(app).post('/api/auth/register').send({
      fullName: 'Cancel Member B',
      email: `cancel.b.${Date.now()}@gym.vn`,
      password: 'Password@123',
    });
    const tokenB = regB.body.data.tokens.accessToken as string;

    const checkout = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `cancel-test-${Date.now()}`,
      });
    expect(checkout.status).toBe(201);
    const paymentId = checkout.body.data.payment.id as string;

    // Member B cannot cancel Member A's pending payment
    const forbidCancel = await request(app)
      .post(`/api/payments/${paymentId}/cancel`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({});
    expect(forbidCancel.status).toBe(403);

    // Member A cancels own PENDING payment cleanly
    const okCancel = await request(app)
      .post(`/api/payments/${paymentId}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(okCancel.status).toBe(200);
    expect(okCancel.body.data.status).toBe('CANCELLED');

    // Second cancel returns 409 CONFLICT
    const dupCancel = await request(app)
      .post(`/api/payments/${paymentId}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(dupCancel.status).toBe(409);

    // Class booking overlap & anti-hoarding cap (max 3 simultaneous upcoming sessions)
    const base = Date.now() + 24 * 3_600_000;
    const hr = 3_600_000;
    const ids = ['sess_cap_1', 'sess_cap_2', 'sess_cap_3', 'sess_cap_4', 'sess_cap_overlap'];
    classSessionStore.set('sess_cap_1', {
      id: 'sess_cap_1',
      branchId: 'branch_q1',
      category: 'YOGA',
      name: 'CAP 1',
      room: 'R1',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV',
      startsAt: new Date(base + 1 * hr),
      endsAt: new Date(base + 2 * hr),
      capacity: 10,
      bookedCount: 0,
    });
    classSessionStore.set('sess_cap_overlap', {
      id: 'sess_cap_overlap',
      branchId: 'branch_q1',
      category: 'HIIT',
      name: 'CAP OVERLAP',
      room: 'R2',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV',
      startsAt: new Date(base + 1.5 * hr),
      endsAt: new Date(base + 2.5 * hr),
      capacity: 10,
      bookedCount: 0,
    });
    classSessionStore.set('sess_cap_2', {
      id: 'sess_cap_2',
      branchId: 'branch_q1',
      category: 'YOGA',
      name: 'CAP 2',
      room: 'R1',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV',
      startsAt: new Date(base + 4 * hr),
      endsAt: new Date(base + 5 * hr),
      capacity: 10,
      bookedCount: 0,
    });
    classSessionStore.set('sess_cap_3', {
      id: 'sess_cap_3',
      branchId: 'branch_q1',
      category: 'YOGA',
      name: 'CAP 3',
      room: 'R1',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV',
      startsAt: new Date(base + 6 * hr),
      endsAt: new Date(base + 7 * hr),
      capacity: 10,
      bookedCount: 0,
    });
    classSessionStore.set('sess_cap_4', {
      id: 'sess_cap_4',
      branchId: 'branch_q1',
      category: 'YOGA',
      name: 'CAP 4',
      room: 'R1',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV',
      startsAt: new Date(base + 8 * hr),
      endsAt: new Date(base + 9 * hr),
      capacity: 10,
      bookedCount: 0,
    });

    try {
      const b1 = await request(app)
        .post('/api/classes/sessions/sess_cap_1/book')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(b1.status).toBe(201);

      const bOverlap = await request(app)
        .post('/api/classes/sessions/sess_cap_overlap/book')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(bOverlap.status).toBe(409);
      expect(bOverlap.body.code).toBe('TIME_CONFLICT');

      const b2 = await request(app)
        .post('/api/classes/sessions/sess_cap_2/book')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(b2.status).toBe(201);

      const b3 = await request(app)
        .post('/api/classes/sessions/sess_cap_3/book')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(b3.status).toBe(201);

      const b4 = await request(app)
        .post('/api/classes/sessions/sess_cap_4/book')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(b4.status).toBe(422);
      expect(b4.body.code).toBe('MAX_ACTIVE_BOOKINGS_REACHED');
    } finally {
      for (const id of ids) classSessionStore.delete(id);
    }
  });

  it('CRIT-02: trainer confirms and completes PT 1:1 booking without null-contact notification crash', async () => {
    const memberLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@gmail.com', password: '12345678' });
    const memberToken = memberLogin.body.data.tokens.accessToken as string;

    const recLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'reception@gmail.com', password: '12345678' });
    const recToken = recLogin.body.data.tokens.accessToken as string;

    // Top up 1 PT pack session for member in offline store
    await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        planId: 'plan_pt_10',
        branchId: 'branch_q1',
        memberId: 'usr_mem_01',
        method: 'CASH',
        autoConfirmCash: true,
        idempotencyKey: `crit02-pt-${Date.now()}`,
      });

    const futureIso = new Date(Date.now() + 120 * 3_600_000).toISOString();
    const bookRes = await request(app)
      .post('/api/portal/pt-bookings')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        trainerId: 't1',
        scheduledAt: futureIso,
        durationMin: 60,
        note: 'CRIT-02 regression PT test',
      });
    expect(bookRes.status).toBe(201);
    const ptId = bookRes.body.data.id as string;

    const trainerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'trainer@gmail.com', password: '12345678' });
    const trainerToken = trainerLogin.body.data.tokens.accessToken as string;

    const confirmRes = await request(app)
      .patch(`/api/trainer/pt-bookings/${ptId}/status`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'CONFIRMED' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('CONFIRMED');

    const completeRes = await request(app)
      .patch(`/api/trainer/pt-bookings/${ptId}/status`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ status: 'COMPLETED', note: 'Form chuẩn 10/10' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe('COMPLETED');
  });

  it('SMTP HTTPS Relay handshake verifies one-time HMAC token once and blocks replay/tamper', async () => {
    const hash = 'abc123payloadhash';
    const tamperToken = integrationsService.createSmtpRelayToken(hash);
    const tamper = await request(app)
      .post('/api/integrations/verify-smtp-relay')
      .send({ relayToken: tamperToken, payloadHash: 'wronghash' });
    expect(tamper.status).toBe(401);

    const token = integrationsService.createSmtpRelayToken(hash);
    const ok = await request(app)
      .post('/api/integrations/verify-smtp-relay')
      .send({ relayToken: token, payloadHash: hash });
    expect(ok.status).toBe(200);
    expect(ok.body.valid).toBe(true);

    const replay = await request(app)
      .post('/api/integrations/verify-smtp-relay')
      .send({ relayToken: token, payloadHash: hash });
    expect(replay.status).toBe(401);
  });

  it('Real email signup enforces VN phone + 6-digit OTP + 24h email activation link + change-password OTP', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@gmail.com', password: '12345678' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.tokens.accessToken as string;

    // Temporarily activate live SMTP config so emailOtpLive === true
    const enableRes = await request(app)
      .put('/api/integrations/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        emailProvider: 'SMTP',
        smtpHost: 'smtp.gmail.com',
        smtpPort: 587,
        smtpUser: 'fitcore.test.sender@gmail.com',
        smtpPass: 'test-smtp-pass-16ch',
      });
    expect(enableRes.status).toBe(200);

    try {
      const pubCfg = await request(app).get('/api/auth/public-config');
      expect(pubCfg.body.data.emailOtpLive).toBe(true);

      const realEmail = `real.member.${Date.now()}@outlook.com`;

      // 1. Missing phone rejected with 422 PHONE_REQUIRED
      const noPhone = await request(app).post('/api/auth/register').send({
        fullName: 'Real Outlook User',
        email: realEmail,
        password: 'Password@123',
      });
      expect(noPhone.status).toBe(422);
      expect(noPhone.body.code).toBe('PHONE_REQUIRED');

      // 2. Invalid VN phone rejected with 422 INVALID_PHONE
      const badPhone = await request(app).post('/api/auth/register').send({
        fullName: 'Real Outlook User',
        email: realEmail,
        phone: '0123456789',
        password: 'Password@123',
      });
      expect(badPhone.status).toBe(422);
      expect(badPhone.body.code).toBe('INVALID_PHONE');

      // 3. Valid VN phone without register OTP rejected with 422 OTP_REQUIRED
      const noOtp = await request(app).post('/api/auth/register').send({
        fullName: 'Real Outlook User',
        email: realEmail,
        phone: '0909123456',
        password: 'Password@123',
      });
      expect(noOtp.status).toBe(422);
      expect(noOtp.body.code).toBe('OTP_REQUIRED');

      // 4. Send 6-digit register OTP & complete signup -> pending activation (tokens === null)
      const sendRegOtp = await request(app)
        .post('/api/auth/send-register-otp')
        .send({ email: realEmail });
      expect(sendRegOtp.status).toBe(200);
      const regOtp = extractOtpFromDeliveries(realEmail);

      const created = await request(app).post('/api/auth/register').send({
        fullName: 'Real Outlook User',
        email: realEmail,
        phone: '0909 123 456',
        password: 'Password@123',
        otpCode: regOtp,
      });
      expect(created.status).toBe(201);
      expect(created.body.data.requiresEmailActivation).toBe(true);
      expect(created.body.data.tokens).toBeNull();
      expect(created.body.data.user.phone).toBe('0909123456');

      // 5. Password login blocked with 403 EMAIL_NOT_ACTIVATED before activation link clicked
      const blockedLogin = await request(app).post('/api/auth/login').send({
        email: realEmail,
        password: 'Password@123',
      });
      expect(blockedLogin.status).toBe(403);
      expect(blockedLogin.body.code).toBe('EMAIL_NOT_ACTIVATED');

      // 6. Resend activation email works cleanly
      const resendRes = await request(app)
        .post('/api/auth/resend-activation')
        .send({ email: realEmail });
      expect(resendRes.status).toBe(200);

      // 7. Invalid activation token rejected with 422
      const badVerify = await request(app)
        .post('/api/auth/verify-email')
        .send({ token: 'invalid.jwt.token.value' });
      expect(badVerify.status).toBe(422);
      expect(badVerify.body.code).toBe('INVALID_ACTIVATION_TOKEN');

      // 8. Valid activation link activates account and issues tokens
      const activationToken = extractActivationTokenFromDeliveries(realEmail);
      const verified = await request(app)
        .post('/api/auth/verify-email')
        .send({ token: activationToken });
      expect(verified.status).toBe(200);
      expect(verified.body.data.tokens.accessToken).toBeTruthy();
      expect(verified.body.data.user.email).toBe(realEmail);

      // 9. Resend activation after already activated returns 409 ALREADY_ACTIVATED
      const alreadyAct = await request(app)
        .post('/api/auth/resend-activation')
        .send({ email: realEmail });
      expect(alreadyAct.status).toBe(409);
      expect(alreadyAct.body.code).toBe('ALREADY_ACTIVATED');

      // 10. Normal login now succeeds
      const loginOk = await request(app).post('/api/auth/login').send({
        email: realEmail,
        password: 'Password@123',
      });
      expect(loginOk.status).toBe(200);
      const memberToken = loginOk.body.data.tokens.accessToken as string;

      // 11. Change password without OTP rejected with 422 OTP_REQUIRED
      const chgNoOtp = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ currentPassword: 'Password@123', newPassword: 'NewPassword@456' });
      expect(chgNoOtp.status).toBe(422);
      expect(chgNoOtp.body.code).toBe('OTP_REQUIRED');

      // 12. Send change-password OTP, reject wrong OTP, accept valid OTP
      const sendChgOtp = await request(app)
        .post('/api/auth/send-change-password-otp')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({});
      expect(sendChgOtp.status).toBe(200);
      const chgOtp = extractOtpFromDeliveries(realEmail);

      const chgWrongOtp = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          currentPassword: 'Password@123',
          newPassword: 'NewPassword@456',
          otp: chgOtp === '000000' ? '111111' : '000000',
        });
      expect(chgWrongOtp.status).toBe(422);
      expect(chgWrongOtp.body.code).toBe('INVALID_OTP');

      const chgOk = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          currentPassword: 'Password@123',
          newPassword: 'NewPassword@456',
          otp: chgOtp,
        });
      expect(chgOk.status).toBe(200);

      // 13. Login with new password succeeds, old password fails
      const oldLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: realEmail, password: 'Password@123' });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: realEmail, password: 'NewPassword@456' });
      expect(newLogin.status).toBe(200);

      // 14. Synthetic test domain (@gym.vn) remains immediate without email activation gate
      const synReg = await request(app).post('/api/auth/register').send({
        fullName: 'Synthetic QA Member',
        email: `qa.syn.${Date.now()}@gym.vn`,
        phone: '0908777666',
        password: 'Password@123',
      });
      expect(synReg.status).toBe(201);
      expect(synReg.body.data.requiresEmailActivation).toBe(false);
      expect(synReg.body.data.tokens.accessToken).toBeTruthy();
    } finally {
      await request(app)
        .put('/api/integrations/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          smtpUser: '',
          smtpPass: '',
          resendApiKey: '',
        });
    }
  });

  it('Google OAuth2 access_token verifier checks audience match and creates verified member', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@gmail.com', password: '12345678' });
    const adminToken = adminLogin.body.data.tokens.accessToken as string;
    const testClientId = 'test-oauth2-client.apps.googleusercontent.com';

    await request(app)
      .put('/api/integrations/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ googleClientId: testClientId });

    const oauthEmail = `oauth2.token.${Date.now()}@gmail.com`;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    try {
      // 1. Mismatched audience rejected with 401 INVALID_GOOGLE_AUDIENCE
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            aud: 'other-evil-client.apps.googleusercontent.com',
            email: oauthEmail,
            email_verified: 'true',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      const badAud = await request(app)
        .post('/api/auth/google')
        .send({ credential: 'ya29.a0MockAccessTokenWrongAudience12345' });
      expect(badAud.status).toBe(401);
      expect(badAud.body.code).toBe('INVALID_GOOGLE_AUDIENCE');

      // 2. Valid audience + verified profile creates new member & returns tokens
      fetchSpy
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              aud: testClientId,
              email: oauthEmail,
              email_verified: 'true',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              email: oauthEmail,
              email_verified: true,
              name: 'Trần Google OAuth2',
              picture: 'https://lh3.googleusercontent.com/a/oauth2-avatar',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );

      const ok = await request(app)
        .post('/api/auth/google')
        .send({ credential: 'ya29.a0MockAccessTokenValidFitCore12345' });
      expect(ok.status).toBe(201);
      expect(ok.body.data.isNewUser).toBe(true);
      expect(ok.body.data.user.email).toBe(oauthEmail);
      expect(ok.body.data.user.fullName).toBe('Trần Google OAuth2');
      expect(ok.body.data.tokens.accessToken).toBeTruthy();

      // 3. Google OAuth2 login clears pending email activation on an unactivated real email account
      await request(app)
        .put('/api/integrations/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          smtpUser: 'fitcore.test.sender@gmail.com',
          smtpPass: 'test-smtp-pass-16ch',
        });
      const pendingEmail = `pending.google.${Date.now()}@gmail.com`;
      await request(app).post('/api/auth/send-register-otp').send({ email: pendingEmail });
      const regOtp = extractOtpFromDeliveries(pendingEmail);
      const regPending = await request(app).post('/api/auth/register').send({
        fullName: 'Pending Then Google',
        email: pendingEmail,
        phone: '0909887766',
        password: 'Password@123',
        otpCode: regOtp,
      });
      expect(regPending.status).toBe(201);
      expect(regPending.body.data.requiresEmailActivation).toBe(true);

      const blockedBefore = await request(app)
        .post('/api/auth/login')
        .send({ email: pendingEmail, password: 'Password@123' });
      expect(blockedBefore.status).toBe(403);
      expect(blockedBefore.body.code).toBe('EMAIL_NOT_ACTIVATED');

      fetchSpy
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              aud: testClientId,
              email: pendingEmail,
              email_verified: 'true',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              email: pendingEmail,
              email_verified: true,
              name: 'Pending Then Google',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      const googleUnlock = await request(app)
        .post('/api/auth/google')
        .send({ credential: 'ya29.a0MockAccessTokenUnlockPending123' });
      expect(googleUnlock.status).toBe(200);
      expect(googleUnlock.body.data.isNewUser).toBe(false);

      const loginAfter = await request(app)
        .post('/api/auth/login')
        .send({ email: pendingEmail, password: 'Password@123' });
      expect(loginAfter.status).toBe(200);
    } finally {
      fetchSpy.mockRestore();
      await request(app)
        .put('/api/integrations/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ googleClientId: '', smtpUser: '', smtpPass: '', resendApiKey: '' });
    }
  });
});
