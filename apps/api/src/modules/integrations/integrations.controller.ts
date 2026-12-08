import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { runExpireMembershipJob } from '../../jobs/expire-membership.job.js';
import { runReminderJob } from '../../jobs/reminder.job.js';
import {
  TestEmailSchema,
  TestZaloSchema,
  UpdateIntegrationSettingsSchema,
} from './integrations.schema.js';
import { buildFitCoreEmailHtml, integrationsService } from './integrations.service.js';

export class IntegrationsController {
  async publicPaymentConfig(_req: Request, res: Response): Promise<void> {
    const data = await integrationsService.getPublicPaymentConfig();
    res.status(200).json({ success: true, data });
  }

  async verifySmtpRelay(req: Request, res: Response): Promise<void> {
    const relayToken = typeof req.body?.relayToken === 'string' ? req.body.relayToken.trim() : '';
    const payloadHash =
      typeof req.body?.payloadHash === 'string' ? req.body.payloadHash.trim() : '';
    const valid = integrationsService.verifyAndConsumeSmtpRelayToken(relayToken, payloadHash);
    if (!valid) {
      res.status(401).json({ success: false, valid: false, message: 'Invalid or expired relay token.' });
      return;
    }
    res.status(200).json({ success: true, valid: true });
  }

  async getSettings(_req: Request, res: Response): Promise<void> {
    const data = await integrationsService.getMaskedSettings();
    res.status(200).json({ success: true, data });
  }

  async updateSettings(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = UpdateIntegrationSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Cấu hình tích hợp không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    const data = await integrationsService.updateSettings(parsed.data, req.user);
    res.status(200).json({ success: true, data });
  }

  async listDeliveries(req: Request, res: Response): Promise<void> {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
    const data = await integrationsService.listDeliveries(Number.isFinite(limit) ? limit : 50);
    res.status(200).json({ success: true, data });
  }

  async testEmail(req: Request, res: Response): Promise<void> {
    const parsed = TestEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Email không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const delivery = await integrationsService.sendEmail({
      to: parsed.data.to,
      subject: '[FitCore] Email kiểm tra kết nối SMTP / Resend thành công',
      html: buildFitCoreEmailHtml(
        'KIỂM TRA KẾT NỐI EMAIL FITCORE',
        [
          'Đây là email kiểm tra tự động gửi từ trang Quản trị Tích hợp FitCore.',
          `Thời gian gửi: <strong>${new Date().toLocaleString('vi-VN')}</strong>.`,
        ],
        'MỞ TRANG QUẢN TRỊ',
        `${env.CLIENT_URL}/admin/integrations`
      ),
      textPreview: `Email kiểm tra kết nối gửi đến ${parsed.data.to}`,
      eventKey: `test-email-${Date.now()}`,
    });

    res.status(200).json({ success: true, data: delivery });
  }

  async testZalo(req: Request, res: Response): Promise<void> {
    const parsed = TestZaloSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Số điện thoại Zalo không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const s = await integrationsService.getRawSettings();
    const delivery = await integrationsService.sendZaloZns({
      phone: parsed.data.phone,
      templateId: s.zaloTemplateReceipt || undefined,
      templateData: {
        customer_name: 'Hội viên Kiểm thử',
        invoice_code: 'INV-TEST-01',
        plan_name: 'Signature Monthly',
        amount: '1.490.000₫',
      },
      textPreview: `Tin Zalo ZNS kiểm tra gửi tới ${parsed.data.phone}`,
      eventKey: `test-zalo-${Date.now()}`,
    });

    if (!delivery) {
      res.status(400).json({
        success: false,
        message: 'Số điện thoại không đúng định dạng Việt Nam.',
        code: 'INVALID_PHONE',
      });
      return;
    }

    res.status(200).json({ success: true, data: delivery });
  }

  async runReminders(_req: Request, res: Response): Promise<void> {
    const [expired, reminders] = await Promise.all([
      runExpireMembershipJob(),
      runReminderJob(),
    ]);
    res.status(200).json({
      success: true,
      data: {
        expiredCount: expired.expiredCount,
        reminderSentCount: reminders.sentCount,
        skippedDuplicates: reminders.skippedDuplicates,
      },
    });
  }
}

export const integrationsController = new IntegrationsController();
