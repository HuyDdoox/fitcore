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
  avatarUrl: z.string().trim().max(500, 'URL ảnh đại diện tối đa 500 ký tự.').optional().nullable(),
  workStartHour: z.coerce.number().int().min(0).max(23).optional(),
  workEndHour: z.coerce.number().int().min(1).max(24).optional(),
  offDays: z.array(z.coerce.number().int().min(0).max(6)).max(6).optional(),
});

export const CreateWorkoutPlanSchema = z.object({
  title: z.string().trim().min(3, 'Tiêu đề giáo án phải có ít nhất 3 ký tự.').max(120),
  goal: z.string().trim().max(150).optional(),
  schedule: z.string().trim().min(2, 'Vui lòng nhập lịch tập tuần (VD: T2-T4-T6).').max(150),
  exercises: z.string().trim().min(5, 'Vui lòng nhập danh sách bài tập chi tiết.').max(2000),
  notes: z.string().trim().max(500).optional(),
});

export type UpdatePtBookingStatusInput = z.infer<typeof UpdatePtBookingStatusSchema>;
export type LogClientProgressInput = z.infer<typeof LogClientProgressSchema>;
export type UpdateTrainerProfileInput = z.infer<typeof UpdateTrainerProfileSchema>;
export type CreateWorkoutPlanInput = z.infer<typeof CreateWorkoutPlanSchema>;
