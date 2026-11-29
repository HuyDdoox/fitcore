import { z } from 'zod';

export const HomeBannerSourceEnum = z.enum(['BRANCHES', 'PLANS', 'TRAINERS', 'CLASSES']);
export const HomeBannerSortModeEnum = z.enum(['ADMIN_SETUP', 'TOP_POPULAR']);
export const BannerIconEnum = z.enum(['layers', 'dumbbell', 'settings', 'users']);

export const CreateBannerSchema = z.object({
  sortOrder: z.number().int().min(1).max(99).default(1),
  tabLabel: z.string().min(2, 'Tên tab phải có ít nhất 2 ký tự.').max(60),
  iconKey: BannerIconEnum.default('layers'),
  badgeText: z.string().min(1).max(30).default('0PX SWISS'),
  studioTag: z.string().min(1).max(40).default('FITCORE STUDIO'),
  headlineWhite: z.string().min(2, 'Tiêu đề chính không được để trống.').max(80),
  headlineOrange: z.string().min(2, 'Tiêu đề nổi bật không được để trống.').max(80),
  description: z.string().min(5, 'Mô tả ngắn không được để trống.').max(300),
  ctaLabel: z.string().min(2).max(40).default('BẮT ĐẦU NGAY'),
  ctaHref: z.string().min(1).max(120).default('/memberships'),
  imageUrl: z.string().max(300).optional().nullable(),
  dataSource: HomeBannerSourceEnum.default('BRANCHES'),
  sortMode: HomeBannerSortModeEnum.default('ADMIN_SETUP'),
  isActive: z.boolean().default(true),
});

export const UpdateBannerSchema = CreateBannerSchema.partial();

export type CreateBannerInput = z.infer<typeof CreateBannerSchema>;
export type UpdateBannerInput = z.infer<typeof UpdateBannerSchema>;
