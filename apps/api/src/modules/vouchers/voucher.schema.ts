import { z } from 'zod';
import { DiscountType } from '@gympilot/shared';

export const PreviewVoucherSchema = z.object({
  memberVoucherId: z.string().min(1, 'Vui lòng chọn mã voucher.'),
  planId: z.string().min(1, 'Vui lòng chọn gói tập.'),
  subtotalAmount: z.number().int().positive('Giá trị đơn hàng phải lớn hơn 0.'),
  // Explicitly reject voucher stacking (ADR-010: max 1 voucher/order)
  additionalVoucherIds: z
    .array(z.string())
    .max(0, 'Không được áp dụng cộng dồn nhiều voucher trên cùng một đơn hàng.')
    .optional(),
});

export const CreateVoucherSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Mã voucher phải có ít nhất 3 ký tự.')
    .max(30)
    .regex(/^[A-Z0-9_-]+$/, 'Mã voucher chỉ gồm chữ in hoa, số, gạch ngang hoặc gạch dưới.'),
  campaignName: z.string().trim().min(2, 'Tên chương trình phải có ít nhất 2 ký tự.'),
  audience: z.enum(['PUBLIC', 'MEMBER_ONLY']).default('PUBLIC'),
  description: z.string().trim().max(300).optional().nullable(),
  discountType: z.enum([DiscountType.PERCENT, DiscountType.FIXED]),
  discountValue: z.number().int().positive('Giá trị giảm phải lớn hơn 0.'),
  maxDiscountAmount: z.number().int().positive().nullable().optional(),
  minOrderAmount: z.number().int().min(0).default(0),
  eligiblePlanIds: z.array(z.string()).default([]),
  maxUses: z.number().int().min(1, 'Số lượt sử dụng tối đa phải >= 1.'),
  validFrom: z.string().datetime(),
  validTo: z.string().datetime(),
  branchId: z.string().nullable().optional(),
});

export const IssueVoucherSchema = z.object({
  voucherId: z.string().min(1),
  memberId: z.string().min(1),
});

export const ClaimVoucherSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Mã ưu đãi phải có ít nhất 3 ký tự.')
    .max(30, 'Mã ưu đãi tối đa 30 ký tự.'),
});

export type PreviewVoucherInput = z.infer<typeof PreviewVoucherSchema>;
export type CreateVoucherInput = z.infer<typeof CreateVoucherSchema>;
export type IssueVoucherInput = z.infer<typeof IssueVoucherSchema>;
export type ClaimVoucherInput = z.infer<typeof ClaimVoucherSchema>;
