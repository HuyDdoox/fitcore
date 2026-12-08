import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { Prisma } from '@prisma/client';
import { AuditOutcome } from '@gympilot/shared';
import { env } from '../../config/env.js';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { UpdateIntegrationSettingsInput } from './integrations.schema.js';

export interface IntegrationSettings {
  activeGateway: 'SANDBOX' | 'SEPAY' | 'PAYOS';
  gatewayVersion?: number;
  bankCode: string;
  bankShortName: string;
  accountNo: string;
  accountName: string;
  orderPrefix: string;
  sepayWebhookApiKey: string;
  payosEnabled: boolean;
  payosClientId: string;
  payosApiKey: string;
  payosChecksumKey: string;
  emailProvider: 'SMTP' | 'RESEND';
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  emailFrom: string;
  resendApiKey: string;
  zaloEnabled: boolean;
  zaloAccessToken: string;
  zaloTemplateReceipt: string;
  zaloTemplateSchedule: string;
  zaloTemplateReminder: string;
  googleClientId: string;
}

export interface MaskedIntegrationSettings extends IntegrationSettings {
  hasSepayKey: boolean;
  hasPayosKeys: boolean;
  hasSmtpCredentials: boolean;
  hasResendKey: boolean;
  hasZaloToken: boolean;
}

export interface PublicPaymentConfig {
  activeGateway: 'SANDBOX' | 'SEPAY' | 'PAYOS';
  bankCode: string;
  bankShortName: string;
  accountNo: string;
  accountName: string;
  orderPrefix: string;
  payosEnabled: boolean;
}

export interface MessageDeliveryRecord {
  id: string;
  channel: 'EMAIL' | 'ZALO_ZNS';
  provider: string;
  recipient: string;
  subjectOrTemplate: string;
  payloadPreview: string;
  status: 'SENT' | 'SANDBOX' | 'FAILED';
  eventKey: string | null;
  errorMessage: string | null;
  createdAt: Date;
}

const SETTINGS_KEY = 'INTEGRATIONS_CONFIG';
export const DEFAULT_PUBLIC_GOOGLE_CLIENT_ID =
  '319773349028-aqrpvu945fsfujmbcddctfl2b7rhkio2.apps.googleusercontent.com';

function buildDefaultSettings(): IntegrationSettings {
  const defaultGw =
    process.env.DEFAULT_PAYMENT_GATEWAY === 'SEPAY'
      ? 'SEPAY'
      : process.env.DEFAULT_PAYMENT_GATEWAY === 'PAYOS'
        ? 'PAYOS'
        : 'SANDBOX';
  return {
    activeGateway: defaultGw,
    gatewayVersion: 2,
    bankCode: process.env.VIETQR_BANK_CODE || 'MB',
    bankShortName: process.env.VIETQR_BANK_SHORT_NAME || 'MBBank',
    accountNo: process.env.VIETQR_ACCOUNT_NO || '0901000001',
    accountName: process.env.VIETQR_ACCOUNT_NAME || 'FITCORE STUDIO',
    orderPrefix: 'INV',
    sepayWebhookApiKey:
      process.env.SEPAY_WEBHOOK_API_KEY ||
      process.env.PAYMENT_WEBHOOK_SECRET ||
      'fitcore-dev-webhook-secret',
    payosEnabled: Boolean(process.env.PAYOS_CLIENT_ID && process.env.PAYOS_API_KEY),
    payosClientId: process.env.PAYOS_CLIENT_ID || '',
    payosApiKey: process.env.PAYOS_API_KEY || '',
    payosChecksumKey: process.env.PAYOS_CHECKSUM_KEY || '',
    emailProvider: process.env.EMAIL_PROVIDER === 'RESEND' ? 'RESEND' : 'SMTP',
    smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587,
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    emailFrom: process.env.SMTP_FROM || 'FitCore Studio <no-reply@fitcore.vn>',
    resendApiKey: process.env.RESEND_API_KEY || '',
    zaloEnabled: Boolean(process.env.ZALO_OA_ACCESS_TOKEN),
    zaloAccessToken: process.env.ZALO_OA_ACCESS_TOKEN || '',
    zaloTemplateReceipt: process.env.ZALO_TEMPLATE_RECEIPT || '',
    zaloTemplateSchedule: process.env.ZALO_TEMPLATE_SCHEDULE || '',
    zaloTemplateReminder: process.env.ZALO_TEMPLATE_REMINDER || '',
    googleClientId:
      process.env.GOOGLE_CLIENT_ID ||
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
      (process.env.NODE_ENV === 'test' ? '' : DEFAULT_PUBLIC_GOOGLE_CLIENT_ID),
  };
}

let inMemorySettings: IntegrationSettings = buildDefaultSettings();
export const inMemoryDeliveries: MessageDeliveryRecord[] = [];
const pendingSmtpRelayNonces = new Map<string, { payloadHash: string; exp: number }>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function isSyntheticTestEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return (
    lower.endsWith('@gym.vn') ||
    lower.endsWith('@fitcore.local') ||
    lower.endsWith('@example.com')
  );
}

export function resolvePublicWebBaseUrl(): string {
  const explicit = (process.env.PUBLIC_WEB_URL || '').trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  const candidates = env.CLIENT_URL.split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (process.env.NODE_ENV !== 'production') {
    const local = candidates.find(
      (u) => u.startsWith('http://localhost') || u.startsWith('http://127.0.0.1')
    );
    if (local) return local;
  }
  const activeProd = candidates.find(
    (u) => u.startsWith('https://') && u !== 'https://fitcore.vercel.app'
  );
  return activeProd || 'https://fitcore-huydo2.vercel.app';
}

function resolveVercelRelayBaseUrl(): string {
  const explicit = (process.env.SMTP_RELAY_URL || '').trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  const candidates = env.CLIENT_URL.split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const activeProd = candidates.find(
    (u) => u.startsWith('https://') && u !== 'https://fitcore.vercel.app'
  );
  return activeProd || 'https://fitcore-huydo2.vercel.app';
}

function maskSecret(val: string): string {
  if (!val) return '';
  if (val.length <= 4) return '••••';
  return `••••••••${val.slice(-4)}`;
}

function isMaskedPlaceholder(val: string | undefined): boolean {
  return Boolean(val && val.startsWith('••••'));
}

export function normalizeVnPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length < 9 || digits.length > 15) return null;
  if (digits.startsWith('84')) return digits;
  if (digits.startsWith('0')) return `84${digits.slice(1)}`;
  return `84${digits}`;
}

export function buildFitCoreEmailHtml(
  title: string,
  lines: string[],
  ctaLabel?: string,
  ctaUrl?: string
): string {
  const paragraphs = lines
    .map((l) => `<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#27272A;">${l}</p>`)
    .join('');
  const ctaBlock =
    ctaLabel && ctaUrl
      ? `<div style="margin-top:24px;"><a href="${ctaUrl}" style="display:inline-block;background:#FF5500;color:#FFFFFF;font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;text-decoration:none;padding:12px 24px;">${ctaLabel}</a></div>`
      : '';

  return `
    <div style="background:#F5F5F7;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
      <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #0A0A0A;">
        <div style="background:#0A0A0A;padding:20px 24px;border-bottom:3px solid #FF5500;">
          <span style="color:#FFFFFF;font-size:18px;font-weight:900;letter-spacing:0.12em;">FITCORE STUDIO</span>
        </div>
        <div style="padding:28px 24px;">
          <h1 style="margin:0 0 16px 0;font-size:18px;font-weight:900;text-transform:uppercase;color:#0A0A0A;">${title}</h1>
          ${paragraphs}
          ${ctaBlock}
        </div>
        <div style="background:#F5F5F7;padding:14px 24px;border-top:1px solid #E4E4E7;font-size:11px;color:#71717A;">
          © 2026 FitCore Studio Vietnam • Thông báo tự động từ hệ thống quản trị phòng tập.
        </div>
      </div>
    </div>
  `.trim();
}

export class IntegrationsService {
  async getRawSettings(): Promise<IntegrationSettings> {
    if (process.env.NODE_ENV !== 'test' && (await isDatabaseReachable())) {
      const row = await prisma.systemSetting.findUnique({ where: { key: SETTINGS_KEY } });
      if (row && row.valueJson && typeof row.valueJson === 'object') {
        const stored = row.valueJson as Partial<IntegrationSettings>;
        const merged: IntegrationSettings = { ...buildDefaultSettings(), ...stored };
        if (
          stored.gatewayVersion !== 2 &&
          !stored.payosEnabled &&
          (!stored.sepayWebhookApiKey || stored.sepayWebhookApiKey === 'fitcore-dev-webhook-secret')
        ) {
          merged.activeGateway = 'SANDBOX';
        }
        inMemorySettings = merged;
        return merged;
      }
    }
    return inMemorySettings;
  }

  async getPublicPaymentConfig(): Promise<PublicPaymentConfig> {
    const s = await this.getRawSettings();
    return {
      activeGateway: s.activeGateway,
      bankCode: s.bankCode,
      bankShortName: s.bankShortName,
      accountNo: s.accountNo,
      accountName: s.accountName,
      orderPrefix: s.orderPrefix,
      payosEnabled: s.payosEnabled,
    };
  }

  async getPublicAuthConfig(): Promise<{ googleClientId: string; emailOtpLive: boolean }> {
    const s = await this.getRawSettings();
    const emailOtpLive = Boolean(
      (s.emailProvider === 'SMTP' && s.smtpUser && s.smtpPass) ||
        (s.emailProvider === 'RESEND' && s.resendApiKey)
    );
    const resolvedGoogleClientId =
      (s.googleClientId || '').trim() ||
      (process.env.NODE_ENV === 'test' ? '' : DEFAULT_PUBLIC_GOOGLE_CLIENT_ID);
    return {
      googleClientId: resolvedGoogleClientId,
      emailOtpLive,
    };
  }

  async getMaskedSettings(): Promise<MaskedIntegrationSettings> {
    const s = await this.getRawSettings();
    return {
      ...s,
      sepayWebhookApiKey: maskSecret(s.sepayWebhookApiKey),
      payosApiKey: maskSecret(s.payosApiKey),
      payosChecksumKey: maskSecret(s.payosChecksumKey),
      smtpPass: maskSecret(s.smtpPass),
      resendApiKey: maskSecret(s.resendApiKey),
      zaloAccessToken: maskSecret(s.zaloAccessToken),
      hasSepayKey: Boolean(s.sepayWebhookApiKey),
      hasPayosKeys: Boolean(s.payosClientId && s.payosApiKey && s.payosChecksumKey),
      hasSmtpCredentials: Boolean(s.smtpHost && s.smtpUser && s.smtpPass),
      hasResendKey: Boolean(s.resendApiKey),
      hasZaloToken: Boolean(s.zaloAccessToken),
    };
  }

  async updateSettings(
    input: UpdateIntegrationSettingsInput,
    actor: AuthenticatedUser
  ): Promise<MaskedIntegrationSettings> {
    const current = await this.getRawSettings();
    const keepOrSet = (incoming: string | undefined, prev: string): string => {
      if (incoming === undefined || isMaskedPlaceholder(incoming)) return prev;
      return incoming;
    };

    const next: IntegrationSettings = {
      activeGateway: input.activeGateway ?? current.activeGateway,
      gatewayVersion: 2,
      bankCode: input.bankCode ? input.bankCode.toUpperCase() : current.bankCode,
      bankShortName: input.bankShortName ?? current.bankShortName,
      accountNo: input.accountNo ?? current.accountNo,
      accountName: input.accountName ? input.accountName.toUpperCase() : current.accountName,
      orderPrefix: input.orderPrefix ? input.orderPrefix.toUpperCase() : current.orderPrefix,
      sepayWebhookApiKey: keepOrSet(input.sepayWebhookApiKey, current.sepayWebhookApiKey),
      payosEnabled: input.payosEnabled ?? current.payosEnabled,
      payosClientId: input.payosClientId ?? current.payosClientId,
      payosApiKey: keepOrSet(input.payosApiKey, current.payosApiKey),
      payosChecksumKey: keepOrSet(input.payosChecksumKey, current.payosChecksumKey),
      emailProvider: input.emailProvider ?? current.emailProvider,
      smtpHost: input.smtpHost ?? current.smtpHost,
      smtpPort: input.smtpPort ?? current.smtpPort,
      smtpUser: input.smtpUser ?? current.smtpUser,
      smtpPass: keepOrSet(input.smtpPass, current.smtpPass),
      emailFrom: input.emailFrom ?? current.emailFrom,
      resendApiKey: keepOrSet(input.resendApiKey, current.resendApiKey),
      zaloEnabled: input.zaloEnabled ?? current.zaloEnabled,
      zaloAccessToken: keepOrSet(input.zaloAccessToken, current.zaloAccessToken),
      zaloTemplateReceipt: input.zaloTemplateReceipt ?? current.zaloTemplateReceipt,
      zaloTemplateSchedule: input.zaloTemplateSchedule ?? current.zaloTemplateSchedule,
      zaloTemplateReminder: input.zaloTemplateReminder ?? current.zaloTemplateReminder,
      googleClientId:
        input.googleClientId !== undefined ? input.googleClientId.trim() : current.googleClientId,
    };

    inMemorySettings = next;

    if (process.env.NODE_ENV !== 'test' && (await isDatabaseReachable())) {
      await prisma.systemSetting.upsert({
        where: { key: SETTINGS_KEY },
        create: {
          key: SETTINGS_KEY,
          valueJson: next as unknown as Prisma.InputJsonValue,
          updatedById: actor.id,
        },
        update: {
          valueJson: next as unknown as Prisma.InputJsonValue,
          updatedById: actor.id,
        },
      });
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'INTEGRATION_SETTINGS_UPDATED',
      entityType: 'SYSTEM_SETTING',
      entityId: SETTINGS_KEY,
      outcome: AuditOutcome.SUCCESS,
      afterJson: {
        activeGateway: next.activeGateway,
        bankShortName: next.bankShortName,
        accountNo: next.accountNo,
        accountName: next.accountName,
        emailProvider: next.emailProvider,
        zaloEnabled: next.zaloEnabled,
        payosEnabled: next.payosEnabled,
      },
    });

    return this.getMaskedSettings();
  }

  private async recordDelivery(rec: Omit<MessageDeliveryRecord, 'id' | 'createdAt'>): Promise<MessageDeliveryRecord> {
    const entry: MessageDeliveryRecord = {
      ...rec,
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date(),
    };
    inMemoryDeliveries.unshift(entry);
    if (inMemoryDeliveries.length > 200) inMemoryDeliveries.pop();

    if (process.env.NODE_ENV !== 'test' && (await isDatabaseReachable())) {
      try {
        const saved = await prisma.messageDelivery.create({
          data: {
            channel: rec.channel,
            provider: rec.provider,
            recipient: rec.recipient,
            subjectOrTemplate: rec.subjectOrTemplate,
            payloadPreview: rec.payloadPreview.slice(0, 600),
            status: rec.status,
            eventKey: rec.eventKey,
            errorMessage: rec.errorMessage,
          },
        });
        return {
          id: saved.id,
          channel: saved.channel as 'EMAIL' | 'ZALO_ZNS',
          provider: saved.provider,
          recipient: saved.recipient,
          subjectOrTemplate: saved.subjectOrTemplate,
          payloadPreview: saved.payloadPreview,
          status: saved.status as 'SENT' | 'SANDBOX' | 'FAILED',
          eventKey: saved.eventKey,
          errorMessage: saved.errorMessage,
          createdAt: saved.createdAt,
        };
      } catch {
        return entry;
      }
    }

    return entry;
  }

  createSmtpRelayToken(payloadHash: string): string {
    const now = Date.now();
    for (const [k, v] of pendingSmtpRelayNonces.entries()) {
      if (v.exp < now) pendingSmtpRelayNonces.delete(k);
    }
    const nonce = crypto.randomBytes(16).toString('hex');
    const exp = now + 30_000;
    pendingSmtpRelayNonces.set(nonce, { payloadHash, exp });
    const sig = crypto
      .createHmac('sha256', env.JWT_SECRET)
      .update(`${nonce}:${exp}:${payloadHash}`)
      .digest('hex');
    return `${nonce}.${exp}.${sig}`;
  }

  verifyAndConsumeSmtpRelayToken(token: string, payloadHash: string): boolean {
    if (!token || !payloadHash) return false;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [nonce, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!nonce || !Number.isFinite(exp) || Date.now() > exp) {
      if (nonce) pendingSmtpRelayNonces.delete(nonce);
      return false;
    }
    const stored = pendingSmtpRelayNonces.get(nonce);
    if (!stored || stored.exp < Date.now() || stored.payloadHash !== payloadHash) {
      pendingSmtpRelayNonces.delete(nonce);
      return false;
    }
    const expectedSig = crypto
      .createHmac('sha256', env.JWT_SECRET)
      .update(`${nonce}:${exp}:${payloadHash}`)
      .digest('hex');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return false;
    }
    pendingSmtpRelayNonces.delete(nonce);
    return true;
  }

  async sendEmail(input: {
    to: string;
    subject: string;
    html: string;
    textPreview: string;
    eventKey?: string;
  }): Promise<MessageDeliveryRecord> {
    const s = await this.getRawSettings();

    if (process.env.NODE_ENV === 'test' || isSyntheticTestEmail(input.to)) {
      return this.recordDelivery({
        channel: 'EMAIL',
        provider: `${s.emailProvider}_SANDBOX`,
        recipient: input.to,
        subjectOrTemplate: input.subject,
        payloadPreview: input.textPreview,
        status: 'SANDBOX',
        eventKey: input.eventKey ?? null,
        errorMessage: null,
      });
    }

    if (s.emailProvider === 'RESEND' && s.resendApiKey) {
      try {
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${s.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: s.emailFrom,
            to: [input.to],
            subject: input.subject,
            html: input.html,
          }),
        });
        if (!resp.ok) {
          const errText = await resp.text();
          return this.recordDelivery({
            channel: 'EMAIL',
            provider: 'RESEND',
            recipient: input.to,
            subjectOrTemplate: input.subject,
            payloadPreview: input.textPreview,
            status: 'FAILED',
            eventKey: input.eventKey ?? null,
            errorMessage: `Resend HTTP ${resp.status}: ${errText.slice(0, 200)}`,
          });
        }
        return this.recordDelivery({
          channel: 'EMAIL',
          provider: 'RESEND',
          recipient: input.to,
          subjectOrTemplate: input.subject,
          payloadPreview: input.textPreview,
          status: 'SENT',
          eventKey: input.eventKey ?? null,
          errorMessage: null,
        });
      } catch (err) {
        return this.recordDelivery({
          channel: 'EMAIL',
          provider: 'RESEND',
          recipient: input.to,
          subjectOrTemplate: input.subject,
          payloadPreview: input.textPreview,
          status: 'FAILED',
          eventKey: input.eventKey ?? null,
          errorMessage: err instanceof Error ? err.message : 'Resend network error',
        });
      }
    }

    if (s.emailProvider === 'SMTP' && s.smtpHost && s.smtpUser && s.smtpPass) {
      const cleanPass = s.smtpPass.replace(/\s+/g, '');
      try {
        const transporter = nodemailer.createTransport({
          host: s.smtpHost,
          port: s.smtpPort,
          secure: s.smtpPort === 465,
          auth: { user: s.smtpUser, pass: cleanPass },
          connectionTimeout: 4500,
          greetingTimeout: 4500,
          socketTimeout: 8000,
        });
        await transporter.sendMail({
          from: s.emailFrom,
          to: input.to,
          subject: input.subject,
          html: input.html,
        });
        return this.recordDelivery({
          channel: 'EMAIL',
          provider: 'SMTP',
          recipient: input.to,
          subjectOrTemplate: input.subject,
          payloadPreview: input.textPreview,
          status: 'SENT',
          eventKey: input.eventKey ?? null,
          errorMessage: null,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'SMTP error';
        const isPortBlocked =
          /ETIMEDOUT|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ESOCKET|timeout|Greeting never received/i.test(
            errMsg
          );
        if (isPortBlocked) {
          try {
            const payloadHash = sha256Hex(`${s.smtpUser}:${input.to}:${input.subject}`);
            const relayToken = this.createSmtpRelayToken(payloadHash);
            const relayUrl = `${resolveVercelRelayBaseUrl()}/api/smtp-relay`;
            const relayResp = await fetch(relayUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                relayToken,
                smtpHost: s.smtpHost,
                smtpPort: s.smtpPort,
                smtpUser: s.smtpUser,
                smtpPass: cleanPass,
                from: s.emailFrom,
                to: input.to,
                subject: input.subject,
                html: input.html,
              }),
              signal: AbortSignal.timeout(14000),
            });
            const relayJson = (await relayResp.json().catch(() => ({}))) as {
              success?: boolean;
              message?: string;
            };
            if (relayResp.ok && relayJson.success) {
              return this.recordDelivery({
                channel: 'EMAIL',
                provider: 'SMTP_HTTPS_RELAY',
                recipient: input.to,
                subjectOrTemplate: input.subject,
                payloadPreview: input.textPreview,
                status: 'SENT',
                eventKey: input.eventKey ?? null,
                errorMessage: null,
              });
            }
            return this.recordDelivery({
              channel: 'EMAIL',
              provider: 'SMTP_HTTPS_RELAY',
              recipient: input.to,
              subjectOrTemplate: input.subject,
              payloadPreview: input.textPreview,
              status: 'FAILED',
              eventKey: input.eventKey ?? null,
              errorMessage: relayJson.message || `Relay HTTP ${relayResp.status}`,
            });
          } catch (relayErr) {
            return this.recordDelivery({
              channel: 'EMAIL',
              provider: 'SMTP_HTTPS_RELAY',
              recipient: input.to,
              subjectOrTemplate: input.subject,
              payloadPreview: input.textPreview,
              status: 'FAILED',
              eventKey: input.eventKey ?? null,
              errorMessage:
                relayErr instanceof Error ? relayErr.message : `SMTP relay failed (${errMsg})`,
            });
          }
        }
        return this.recordDelivery({
          channel: 'EMAIL',
          provider: 'SMTP',
          recipient: input.to,
          subjectOrTemplate: input.subject,
          payloadPreview: input.textPreview,
          status: 'FAILED',
          eventKey: input.eventKey ?? null,
          errorMessage: errMsg,
        });
      }
    }

    return this.recordDelivery({
      channel: 'EMAIL',
      provider: `${s.emailProvider}_SANDBOX`,
      recipient: input.to,
      subjectOrTemplate: input.subject,
      payloadPreview: input.textPreview,
      status: 'SANDBOX',
      eventKey: input.eventKey ?? null,
      errorMessage: null,
    });
  }

  async sendZaloZns(input: {
    phone: string | null | undefined;
    templateId?: string;
    templateData: Record<string, string | number>;
    textPreview: string;
    eventKey?: string;
  }): Promise<MessageDeliveryRecord | null> {
    const normalizedPhone = normalizeVnPhone(input.phone);
    if (!normalizedPhone) return null;

    const s = await this.getRawSettings();
    const resolvedTemplate = input.templateId || 'FITCORE_ZNS_DEFAULT';

    if (process.env.NODE_ENV === 'test' || !s.zaloEnabled || !s.zaloAccessToken || !input.templateId) {
      return this.recordDelivery({
        channel: 'ZALO_ZNS',
        provider: 'ZALO_ZNS_SANDBOX',
        recipient: normalizedPhone,
        subjectOrTemplate: resolvedTemplate,
        payloadPreview: input.textPreview,
        status: 'SANDBOX',
        eventKey: input.eventKey ?? null,
        errorMessage: null,
      });
    }

    try {
      const resp = await fetch('https://business.openapi.zalo.me/message/template', {
        method: 'POST',
        headers: {
          access_token: s.zaloAccessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          phone: normalizedPhone,
          template_id: input.templateId,
          template_data: input.templateData,
          tracking_id: input.eventKey ?? `fc_${Date.now()}`,
        }),
      });
      const body = (await resp.json().catch(() => ({}))) as { error?: number; message?: string };
      if (!resp.ok || (body.error !== undefined && body.error !== 0)) {
        return this.recordDelivery({
          channel: 'ZALO_ZNS',
          provider: 'ZALO_ZNS',
          recipient: normalizedPhone,
          subjectOrTemplate: resolvedTemplate,
          payloadPreview: input.textPreview,
          status: 'FAILED',
          eventKey: input.eventKey ?? null,
          errorMessage: body.message || `Zalo HTTP ${resp.status}`,
        });
      }

      return this.recordDelivery({
        channel: 'ZALO_ZNS',
        provider: 'ZALO_ZNS',
        recipient: normalizedPhone,
        subjectOrTemplate: resolvedTemplate,
        payloadPreview: input.textPreview,
        status: 'SENT',
        eventKey: input.eventKey ?? null,
        errorMessage: null,
      });
    } catch (err) {
      return this.recordDelivery({
        channel: 'ZALO_ZNS',
        provider: 'ZALO_ZNS',
        recipient: normalizedPhone,
        subjectOrTemplate: resolvedTemplate,
        payloadPreview: input.textPreview,
        status: 'FAILED',
        eventKey: input.eventKey ?? null,
        errorMessage: err instanceof Error ? err.message : 'Zalo ZNS network error',
      });
    }
  }

  async listDeliveries(limit = 50): Promise<MessageDeliveryRecord[]> {
    if (process.env.NODE_ENV !== 'test' && (await isDatabaseReachable())) {
      const rows = await prisma.messageDelivery.findMany({
        orderBy: { createdAt: 'desc' },
        take: Math.min(Math.max(limit, 1), 100),
      });
      return rows.map((r) => ({
        id: r.id,
        channel: r.channel as 'EMAIL' | 'ZALO_ZNS',
        provider: r.provider,
        recipient: r.recipient,
        subjectOrTemplate: r.subjectOrTemplate,
        payloadPreview: r.payloadPreview,
        status: r.status as 'SENT' | 'SANDBOX' | 'FAILED',
        eventKey: r.eventKey,
        errorMessage: r.errorMessage,
        createdAt: r.createdAt,
      }));
    }
    return inMemoryDeliveries.slice(0, limit);
  }

  async notifyPaymentReceipt(params: {
    email?: string | null;
    phone?: string | null;
    fullName: string;
    invoiceCode: string;
    planName: string;
    finalAmount: number;
    endDate: Date | null;
  }): Promise<void> {
    const s = await this.getRawSettings();
    const formattedAmount = `${params.finalAmount.toLocaleString('vi-VN')}₫`;
    const expiryLabel = params.endDate
      ? params.endDate.toLocaleDateString('vi-VN')
      : 'Theo số buổi gói';

    const tasks: Array<Promise<unknown>> = [];
    if (params.email) {
      tasks.push(
        this.sendEmail({
          to: params.email,
          subject: `[FitCore] Biên lai thanh toán ${params.invoiceCode} — Kích hoạt ${params.planName}`,
          html: buildFitCoreEmailHtml(
            'THANH TOÁN THÀNH CÔNG & KÍCH HOẠT GÓI TẬP',
            [
              `Xin chào <strong>${params.fullName}</strong>,`,
              `Hóa đơn <strong>${params.invoiceCode}</strong> đã được xác nhận thanh toán thành công.`,
              `• Gói tập: <strong>${params.planName}</strong><br/>• Số tiền: <strong>${formattedAmount}</strong><br/>• Hiệu lực đến: <strong>${expiryLabel}</strong>`,
              'Thẻ Check-in QR của bạn đã sẵn sàng sử dụng tại cổng tập FitCore.',
            ],
            'MỞ THẺ QR CHECK-IN',
            `${resolvePublicWebBaseUrl()}/member/profile`
          ),
          textPreview: `Biên lai ${params.invoiceCode}: ${params.planName} (${formattedAmount}) — Hạn: ${expiryLabel}`,
          eventKey: `receipt-email-${params.invoiceCode}`,
        })
      );
    }

    if (params.phone) {
      tasks.push(
        this.sendZaloZns({
          phone: params.phone,
          templateId: s.zaloTemplateReceipt || undefined,
          templateData: {
            customer_name: params.fullName,
            invoice_code: params.invoiceCode,
            plan_name: params.planName,
            amount: formattedAmount,
            expiry_date: expiryLabel,
          },
          textPreview: `[ZNS Biên lai] ${params.fullName} — ${params.invoiceCode} (${formattedAmount}) kích hoạt ${params.planName}`,
          eventKey: `receipt-zns-${params.invoiceCode}`,
        })
      );
    }

    await Promise.allSettled(tasks);
  }

  async notifyScheduleUpdate(params: {
    email?: string | null;
    phone?: string | null;
    fullName: string;
    title: string;
    message: string;
    eventKey?: string;
  }): Promise<void> {
    const s = await this.getRawSettings();
    const tasks: Array<Promise<unknown>> = [];

    if (params.email) {
      tasks.push(
        this.sendEmail({
          to: params.email,
          subject: `[FitCore] ${params.title}`,
          html: buildFitCoreEmailHtml(
            params.title,
            [`Xin chào <strong>${params.fullName}</strong>,`, params.message],
            'XEM LỊCH TẬP CỦA TÔI',
            `${resolvePublicWebBaseUrl()}/member`
          ),
          textPreview: `${params.title}: ${params.message}`,
          eventKey: params.eventKey ? `email-${params.eventKey}` : undefined,
        })
      );
    }

    if (params.phone) {
      tasks.push(
        this.sendZaloZns({
          phone: params.phone,
          templateId: s.zaloTemplateSchedule || undefined,
          templateData: {
            customer_name: params.fullName,
            title: params.title,
            detail: params.message,
          },
          textPreview: `[ZNS Lịch tập] ${params.fullName} — ${params.title}`,
          eventKey: params.eventKey ? `zns-${params.eventKey}` : undefined,
        })
      );
    }

    await Promise.allSettled(tasks);
  }

  async notifyMembershipReminder(params: {
    email?: string | null;
    phone?: string | null;
    fullName: string;
    planName: string;
    daysLeft: number;
    eventKey: string;
  }): Promise<void> {
    const s = await this.getRawSettings();
    const title =
      params.daysLeft <= 0
        ? `Gói ${params.planName} của bạn đã hết hạn`
        : `Gói ${params.planName} sắp hết hạn (còn ${params.daysLeft} ngày)`;
    const content =
      params.daysLeft <= 0
        ? `Gói hội viên ${params.planName} đã kết thúc. Gia hạn ngay hôm nay và áp dụng mã ưu đãi trong Ví Voucher FitCore.`
        : `Gói hội viên ${params.planName} chỉ còn ${params.daysLeft} ngày sử dụng. Gia hạn sớm để không gián đoạn lịch tập và nhận ưu đãi Voucher.`;

    const tasks: Array<Promise<unknown>> = [];
    if (params.email) {
      tasks.push(
        this.sendEmail({
          to: params.email,
          subject: `[FitCore] ${title}`,
          html: buildFitCoreEmailHtml(
            title,
            [`Xin chào <strong>${params.fullName}</strong>,`, content],
            'GIA HẠN GÓI NGAY',
            `${resolvePublicWebBaseUrl()}/memberships`
          ),
          textPreview: `${title} — ${params.fullName}`,
          eventKey: `email-${params.eventKey}`,
        })
      );
    }
    if (params.phone) {
      tasks.push(
        this.sendZaloZns({
          phone: params.phone,
          templateId: s.zaloTemplateReminder || undefined,
          templateData: {
            customer_name: params.fullName,
            plan_name: params.planName,
            days_left: params.daysLeft,
          },
          textPreview: `[ZNS Nhắc hạn] ${params.fullName} — ${title}`,
          eventKey: `zns-${params.eventKey}`,
        })
      );
    }
    await Promise.allSettled(tasks);
  }
}

export const integrationsService = new IntegrationsService();
