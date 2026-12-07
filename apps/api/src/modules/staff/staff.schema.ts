import { z } from 'zod';

export const StaffRoleEnum = z.enum([
  'SUPER_ADMIN',
  'BRANCH_MANAGER',
  'ACCOUNTANT',
  'RECEPTIONIST',
  'TRAINER',
]);

export const CreateStaffSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(120),
  email: z
    .string()
    .trim()
    .email('Email không hợp lệ.')
    .transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(20).optional().nullable(),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự.').default('12345678'),
  role: StaffRoleEnum,
  branchIds: z.array(z.string().min(1)).min(1, 'Phải gán ít nhất 1 chi nhánh.'),
  specialty: z.string().trim().max(120).optional().nullable(),
  bio: z.string().trim().max(500).optional().nullable(),
});

export const UpdateStaffSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(120).optional(),
  phone: z.string().trim().max(20).optional().nullable(),
  role: StaffRoleEnum.optional(),
  branchIds: z.array(z.string().min(1)).min(1, 'Phải gán ít nhất 1 chi nhánh.').optional(),
  isActive: z.boolean().optional(),
  specialty: z.string().trim().max(120).optional().nullable(),
  bio: z.string().trim().max(500).optional().nullable(),
  reason: z.string().trim().min(5, 'Lý do khóa tài khoản tối thiểu 5 ký tự.').max(300).optional(),
  resolution: z.string().trim().max(400).optional(),
});

export type CreateStaffInput = z.infer<typeof CreateStaffSchema>;
export type UpdateStaffInput = z.infer<typeof UpdateStaffSchema>;
