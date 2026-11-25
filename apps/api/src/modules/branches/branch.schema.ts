import { z } from 'zod';
import { BranchStatus } from '@gympilot/shared';

export const CreateBranchSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Mã chi nhánh phải có ít nhất 2 ký tự.')
    .max(20, 'Mã chi nhánh tối đa 20 ký tự.')
    .regex(/^[A-Z0-9-]+$/, 'Mã chi nhánh chỉ gồm chữ in hoa, số và dấu gạch ngang.'),
  name: z.string().trim().min(2, 'Tên chi nhánh phải có ít nhất 2 ký tự.'),
  address: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  openTime: z.string().trim().optional(),
  closeTime: z.string().trim().optional(),
  timezone: z.string().trim().default('Asia/Ho_Chi_Minh'),
});

export const UpdateBranchSchema = z.object({
  name: z.string().trim().min(2, 'Tên chi nhánh phải có ít nhất 2 ký tự.').optional(),
  address: z.string().trim().nullable().optional(),
  phone: z.string().trim().nullable().optional(),
  openTime: z.string().trim().nullable().optional(),
  closeTime: z.string().trim().nullable().optional(),
  timezone: z.string().trim().optional(),
  status: z.enum([BranchStatus.ACTIVE, BranchStatus.INACTIVE]).optional(),
});

export type CreateBranchInput = z.infer<typeof CreateBranchSchema>;
export type UpdateBranchInput = z.infer<typeof UpdateBranchSchema>;
