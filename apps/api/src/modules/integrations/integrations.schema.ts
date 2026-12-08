import { z } from 'zod';

export const UpdateIntegrationSettingsSchema = z.object({
  activeGateway: z.enum(['SANDBOX', 'SEPAY', 'PAYOS']).optional(),
  bankCode: z.string().trim().min(2).max(20).optional(),
  bankShortName: z.string().trim().min(2).max(40).optional(),
  accountNo: z.string().trim().min(4).max(32).optional(),
  accountName: z.string().trim().min(2).max(120).optional(),
  orderPrefix: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Z0-9]+$/i, 'Tiền tố mã thanh toán chỉ gồm chữ và số.')
    .optional(),
  sepayWebhookApiKey: z.string().trim().max(200).optional(),
  payosEnabled: z.boolean().optional(),
  payosClientId: z.string().trim().max(120).optional(),
  payosApiKey: z.string().trim().max(200).optional(),
  payosChecksumKey: z.string().trim().max(200).optional(),
  emailProvider: z.enum(['SMTP', 'RESEND']).optional(),
  smtpHost: z.string().trim().max(120).optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
  smtpUser: z.string().trim().max(150).optional(),
  smtpPass: z.string().trim().max(200).optional(),
  emailFrom: z.string().trim().max(180).optional(),
  resendApiKey: z.string().trim().max(200).optional(),
  zaloEnabled: z.boolean().optional(),
  zaloAccessToken: z.string().trim().max(1000).optional(),
  zaloTemplateReceipt: z.string().trim().max(80).optional(),
  zaloTemplateSchedule: z.string().trim().max(80).optional(),
  zaloTemplateReminder: z.string().trim().max(80).optional(),
  googleClientId: z.string().trim().max(240).optional(),
});

export const TestEmailSchema = z.object({
  to: z.string().trim().email('Email nhận thử không hợp lệ.'),
});

export const TestZaloSchema = z.object({
  phone: z.string().trim().min(9, 'Số điện thoại Zalo tối thiểu 9 chữ số.').max(20),
});

export type UpdateIntegrationSettingsInput = z.infer<typeof UpdateIntegrationSettingsSchema>;
export type TestEmailInput = z.infer<typeof TestEmailSchema>;
export type TestZaloInput = z.infer<typeof TestZaloSchema>;
