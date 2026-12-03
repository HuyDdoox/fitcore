import { z } from 'zod';

export const PostCategorySchema = z.enum([
  'WORKOUT_GUIDE',
  'NUTRITION',
  'BEGINNER',
  'MOTIVATION',
]);

export const CreatePostSchema = z.object({
  title: z.string().trim().min(5, 'Tiêu đề bài viết tối thiểu 5 ký tự').max(160),
  summary: z.string().trim().min(15, 'Tóm tắt bài viết tối thiểu 15 ký tự').max(360),
  content: z.string().trim().min(30, 'Nội dung bài viết tối thiểu 30 ký tự').max(12000),
  category: PostCategorySchema,
  imageUrl: z.string().trim().max(500).nullable().optional(),
  authorName: z.string().trim().min(2).max(80).default('Ban Huấn Luyện FitCore'),
  authorRole: z.string().trim().min(2).max(80).default('FitCore Coaching Team'),
  readTimeMin: z.coerce.number().int().min(1).max(60).default(5),
  ctaLabel: z.string().trim().max(80).nullable().optional(),
  ctaHref: z.string().trim().max(200).nullable().optional(),
  isFeatured: z.boolean().default(false),
  isPublished: z.boolean().default(true),
});

export const UpdatePostSchema = CreatePostSchema.partial();

export type PostCategoryValue = z.infer<typeof PostCategorySchema>;
export type CreatePostInput = z.infer<typeof CreatePostSchema>;
export type UpdatePostInput = z.infer<typeof UpdatePostSchema>;
