import { z } from 'zod';
import { PaymentMethod } from '@gympilot/shared';

export const CheckoutSchema = z.object({
  planId: z.string().min(1, 'Vui lòng chọn gói hội viên.'),
  branchId: z.string().min(1, 'Vui lòng chọn chi nhánh.'),
  method: z.enum([
    PaymentMethod.BANK_TRANSFER,
    PaymentMethod.CASH,
    PaymentMethod.MOMO,
    PaymentMethod.VNPAY,
  ]),
  memberId: z.string().min(1).optional(),
  autoConfirmCash: z.boolean().optional(),
  memberVoucherId: z.string().optional(),
  idempotencyKey: z.string().min(4, 'Thiếu khóa chống trùng idempotencyKey.'),
  note: z.string().max(300).optional(),
});

export const ReasonSchema = z.object({
  reason: z.string().trim().min(5, 'Vui lòng nhập lý do tối thiểu 5 ký tự.'),
});

export const RefundSchema = z.object({
  reason: z.string().trim().min(5, 'Vui lòng nhập lý do hoàn tiền tối thiểu 5 ký tự.'),
  amount: z.coerce.number().positive('Số tiền hoàn phải lớn hơn 0.').optional(),
  revokeMembership: z.boolean().optional(),
});

export const PaymentWebhookSchema = z.object({
  invoiceCode: z.string().trim().min(3, 'Thiếu mã hóa đơn invoiceCode.'),
  amount: z.coerce.number().positive('Số tiền thanh toán phải lớn hơn 0.'),
  providerRef: z.string().trim().min(3, 'Thiếu mã giao dịch ngân hàng providerRef.'),
});

export const SepayWebhookSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  gateway: z.string().optional(),
  transactionDate: z.string().optional(),
  accountNumber: z.string().optional(),
  code: z.string().nullable().optional(),
  content: z.string().default(''),
  transferType: z.enum(['in', 'out']).default('in'),
  transferAmount: z.coerce.number().positive('Số tiền giao dịch phải lớn hơn 0.'),
  referenceCode: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
});

export const PayosWebhookSchema = z.object({
  code: z.string(),
  desc: z.string().optional(),
  success: z.boolean().optional(),
  data: z.record(z.unknown()),
  signature: z.string().min(8, 'Thiếu chữ ký HMAC PayOS.'),
});

export const SandboxAuthorizeSchema = z.object({
  action: z.enum(['APPROVE', 'CANCEL']),
});

export type CheckoutInput = z.infer<typeof CheckoutSchema>;
export type ReasonInput = z.infer<typeof ReasonSchema>;
export type RefundInput = z.infer<typeof RefundSchema>;
export type PaymentWebhookInput = z.infer<typeof PaymentWebhookSchema>;
export type SepayWebhookInput = z.infer<typeof SepayWebhookSchema>;
export type PayosWebhookInput = z.infer<typeof PayosWebhookSchema>;
export type SandboxAuthorizeInput = z.infer<typeof SandboxAuthorizeSchema>;
