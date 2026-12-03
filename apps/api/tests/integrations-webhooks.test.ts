import crypto from 'crypto';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';

async function loginAs(email: string): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Gym@123456' });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

function signPayosData(dataObj: Record<string, unknown>, checksumKey: string): string {
  const sortedKeys = Object.keys(dataObj).sort();
  const canonical = sortedKeys
    .map((k) => `${k}=${dataObj[k] === null || dataObj[k] === undefined ? '' : String(dataObj[k])}`)
    .join('&');
  return crypto.createHmac('sha256', checksumKey).update(canonical).digest('hex');
}

describe('Real SePay / PayOS Webhooks & Automated Email / Zalo ZNS Engine', () => {
  let memberToken = '';
  let superAdminToken = '';
  const sepayKey = process.env.SEPAY_WEBHOOK_API_KEY || process.env.PAYMENT_WEBHOOK_SECRET || 'fitcore-dev-webhook-secret';
  const payosKey = process.env.PAYOS_CHECKSUM_KEY || 'fitcore-dev-payos-checksum';

  beforeAll(async () => {
    memberToken = await loginAs('member@gym.vn');
    superAdminToken = await loginAs('superadmin@gym.vn');
  });

  it('processes official SePay Webhook with bank-stripped transfer content, ignores outgoing transfers, rejects wrong Apikey (401), and logs Email/Zalo receipt', async () => {
    const co = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `sepay-wh-${Date.now()}`,
      });
    expect(co.status).toBe(201);
    const invoiceCode = co.body.data.payment.invoiceCode as string;
    const finalAmount = co.body.data.payment.finalAmount as number;
    const strippedCode = invoiceCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();

    // 1. Invalid SePay Apikey -> 401
    const badKey = await request(app)
      .post('/api/payments/webhook/sepay')
      .set('Authorization', 'Apikey wrong-key')
      .send({
        id: 10001,
        gateway: 'MBBank',
        transferType: 'in',
        transferAmount: finalAmount,
        content: `CHUYEN KHOAN ${strippedCode}`,
      });
    expect(badKey.status).toBe(401);

    // 2. Outgoing transfer -> 200 ignored
    const outRes = await request(app)
      .post('/api/payments/webhook/sepay')
      .set('Authorization', `Apikey ${sepayKey}`)
      .send({
        id: 10002,
        gateway: 'MBBank',
        transferType: 'out',
        transferAmount: finalAmount,
        content: `CHI TIEN ${strippedCode}`,
      });
    expect(outRes.status).toBe(200);
    expect(outRes.body.data.ignored).toBe(true);

    // 3. Underpayment -> 422
    const underRes = await request(app)
      .post('/api/payments/webhook/sepay')
      .set('Authorization', `Apikey ${sepayKey}`)
      .send({
        id: 10003,
        gateway: 'MBBank',
        transferType: 'in',
        transferAmount: 5000,
        content: `MBVCB.998123.${strippedCode} CT`,
      });
    expect(underRes.status).toBe(422);

    // 4. Valid incoming SePay transfer with hyphen-stripped bank string -> 200 PAID + Outbox Receipt
    const okRes = await request(app)
      .post('/api/payments/webhook/sepay')
      .set('Authorization', `Apikey ${sepayKey}`)
      .send({
        id: 10004,
        gateway: 'MBBank',
        transferType: 'in',
        transferAmount: finalAmount,
        referenceCode: `FTSEPAY${Date.now()}`,
        content: `MBVCB.998123.chuyen tien ${strippedCode} mua goi gym`,
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.matched).toBe(true);
    expect(okRes.body.data.payment.status).toBe('PAID');

    // Verify receipt deliveries recorded in outbox
    const logRes = await request(app)
      .get('/api/integrations/deliveries')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(logRes.status).toBe(200);
    const deliveries = logRes.body.data as Array<{ channel: string; payloadPreview: string }>;
    expect(deliveries.some((d) => d.channel === 'EMAIL' && d.payloadPreview.includes(invoiceCode))).toBe(true);
    expect(deliveries.some((d) => d.channel === 'ZALO_ZNS' && d.payloadPreview.includes(invoiceCode))).toBe(true);
  });

  it('verifies PayOS HMAC-SHA256 signature (rejects tampered 401, accepts valid 200 PAID)', async () => {
    const co = await request(app)
      .post('/api/payments/checkout')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        planId: 'plan_basic',
        branchId: 'branch_q1',
        method: 'BANK_TRANSFER',
        idempotencyKey: `payos-wh-${Date.now()}`,
      });
    expect(co.status).toBe(201);
    const invoiceCode = co.body.data.payment.invoiceCode as string;
    const finalAmount = co.body.data.payment.finalAmount as number;
    const strippedCode = invoiceCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();

    const dataObj = {
      orderCode: 91234567,
      amount: finalAmount,
      description: strippedCode,
      reference: `PAYOSREF${Date.now()}`,
    };

    // Tampered signature -> 401
    const badSig = await request(app)
      .post('/api/payments/webhook/payos')
      .send({
        code: '00',
        desc: 'success',
        data: dataObj,
        signature: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
      });
    expect(badSig.status).toBe(401);
    expect(badSig.body.code).toBe('INVALID_PAYOS_SIGNATURE');

    // Valid HMAC-SHA256 signature -> 200 PAID
    const validSig = signPayosData(dataObj, payosKey);
    const okRes = await request(app)
      .post('/api/payments/webhook/payos')
      .send({
        code: '00',
        desc: 'success',
        data: dataObj,
        signature: validSig,
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.payment.status).toBe('PAID');
  });

  it('normalizes VN phone to 84... on Zalo ZNS test, sends test email, and exposes zero secrets on public payment config', async () => {
    const pubCfg = await request(app).get('/api/integrations/public-payment-config');
    expect(pubCfg.status).toBe(200);
    expect(pubCfg.body.data.bankShortName).toBeTruthy();
    expect(pubCfg.body.data.sepayWebhookApiKey).toBeUndefined();
    expect(pubCfg.body.data.smtpPass).toBeUndefined();

    const zaloRes = await request(app)
      .post('/api/integrations/test-zalo')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ phone: '0909 123 456' });
    expect(zaloRes.status).toBe(200);
    expect(zaloRes.body.data.recipient).toBe('84909123456');

    const emailRes = await request(app)
      .post('/api/integrations/test-email')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ to: 'owner@gym.vn' });
    expect(emailRes.status).toBe(200);
    expect(emailRes.body.data.channel).toBe('EMAIL');
  });
});
