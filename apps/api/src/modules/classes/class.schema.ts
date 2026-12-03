import { z } from 'zod';
import { BookingStatus } from '@gympilot/shared';

export const MarkAttendanceSchema = z.object({
  status: z.enum([BookingStatus.ATTENDED, BookingStatus.NO_SHOW]),
});

export const CreateGymClassSchema = z.object({
  branchId: z.string().min(1, 'Vui lòng chọn chi nhánh.'),
  categoryName: z.string().trim().min(2, 'Tên danh mục tối thiểu 2 ký tự.').max(60),
  name: z.string().trim().min(2, 'Tên môn học tối thiểu 2 ký tự.').max(120),
  description: z.string().trim().max(400).optional().nullable(),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  capacity: z.coerce.number().int().min(1, 'Sức chứa tối thiểu 1.').max(100),
  durationMin: z.coerce.number().int().min(15).max(180).default(60),
  requiresSession: z.boolean().default(false),
});

export const CreateClassSessionSchema = z.object({
  branchId: z.string().min(1, 'Vui lòng chọn chi nhánh.'),
  classId: z.string().min(1, 'Vui lòng chọn môn học.'),
  trainerId: z.string().optional().nullable(),
  room: z.string().trim().min(1, 'Vui lòng nhập phòng tập.').max(80),
  startsAt: z.string().datetime('Thời gian bắt đầu phải đúng chuẩn ISO datetime.'),
  endsAt: z.string().datetime('Thời gian kết thúc phải đúng chuẩn ISO datetime.'),
  capacity: z.coerce.number().int().min(1, 'Sức chứa tối thiểu 1.').max(100),
});

export const UpdateClassSessionSchema = z.object({
  trainerId: z.string().optional().nullable(),
  room: z.string().trim().min(1, 'Vui lòng nhập phòng tập.').max(80).optional(),
  startsAt: z.string().datetime('Thời gian bắt đầu không hợp lệ.').optional(),
  endsAt: z.string().datetime('Thời gian kết thúc không hợp lệ.').optional(),
  capacity: z.coerce.number().int().min(1, 'Sức chứa tối thiểu 1.').max(100).optional(),
});

export const BatchWeeklyClassSessionSchema = CreateClassSessionSchema.extend({
  weeks: z.coerce.number().int().min(1, 'Số tuần tối thiểu 1.').max(8, 'Số tuần tối đa 8.').default(4),
});

export type MarkAttendanceInput = z.infer<typeof MarkAttendanceSchema>;
export type CreateGymClassInput = z.infer<typeof CreateGymClassSchema>;
export type CreateClassSessionInput = z.infer<typeof CreateClassSessionSchema>;
export type UpdateClassSessionInput = z.infer<typeof UpdateClassSessionSchema>;
export type BatchWeeklyClassSessionInput = z.infer<typeof BatchWeeklyClassSessionSchema>;
