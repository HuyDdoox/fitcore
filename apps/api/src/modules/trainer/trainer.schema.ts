import { z } from 'zod';

export const UpdatePtBookingStatusSchema = z.object({
  status: z.enum(['CONFIRMED', 'COMPLETED', 'CANCELLED'], {
    errorMap: () => ({ message: 'Trạng thái phải là CONFIRMED, COMPLETED hoặc CANCELLED.' }),
  }),
  note: z.string().trim().max(300, 'Ghi chú buổi tập tối đa 300 ký tự.').optional(),
});

export const LogClientProgressSchema = z.object({
  weightKg: z.number().positive('Cân nặng phải lớn hơn 0.'),
  bodyFatPct: z.number().min(3, 'Tỷ lệ mỡ tối thiểu 3%.').max(60, 'Tỷ lệ mỡ tối đa 60%.'),
  muscleMassKg: z.number().positive('Khối lượng cơ phải lớn hơn 0.'),
  note: z.string().trim().max(250, 'Ghi chú tối đa 250 ký tự.').optional(),
});

export const UpdateTrainerProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ và tên phải có ít nhất 2 ký tự.').max(100),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{8,15}$/, 'Số điện thoại không hợp lệ.')
    .optional()
    .or(z.literal(''))
    .nullable(),
  specialty: z.string().trim().max(150, 'Chuyên môn tối đa 150 ký tự.').optional().nullable(),
  bio: z.string().trim().max(500, 'Giới thiệu tối đa 500 ký tự.').optional().nullable(),
});

export type UpdatePtBookingStatusInput = z.infer<typeof UpdatePtBookingStatusSchema>;
export type LogClientProgressInput = z.infer<typeof LogClientProgressSchema>;
export type UpdateTrainerProfileInput = z.infer<typeof UpdateTrainerProfileSchema>;
