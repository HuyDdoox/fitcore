import { z } from 'zod';

export const ReviewTypeEnum = z.enum(['SERVICE', 'TRAINER']);
export const ReviewStatusEnum = z.enum(['PENDING', 'PUBLISHED', 'HIDDEN']);

export const CreateReviewSchema = z
  .object({
    type: ReviewTypeEnum,
    trainerId: z.string().min(1).optional().nullable(),
    rating: z.number().int().min(1, 'Đánh giá tối thiểu 1 sao.').max(5, 'Đánh giá tối đa 5 sao.'),
    title: z.string().min(5, 'Tiêu đề cần ít nhất 5 ký tự.').max(120),
    content: z.string().min(15, 'Nội dung đánh giá cần ít nhất 15 ký tự.').max(1000),
  })
  .refine((data) => data.type !== 'TRAINER' || Boolean(data.trainerId), {
    message: 'Vui lòng chọn Huấn luyện viên cần đánh giá.',
    path: ['trainerId'],
  });

export const ModerateReviewSchema = z.object({
  status: ReviewStatusEnum.optional(),
  isFeatured: z.boolean().optional(),
  reason: z.string().trim().max(300).optional(),
});

export type CreateReviewInput = z.infer<typeof CreateReviewSchema>;
export type ModerateReviewInput = z.infer<typeof ModerateReviewSchema>;
