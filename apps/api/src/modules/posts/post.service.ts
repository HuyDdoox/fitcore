import { AuditOutcome } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { normalizeSoftDeleteReason } from '../../utils/user-notice.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CreatePostInput, PostCategoryValue, UpdatePostInput } from './post.schema.js';

export interface CommunityPostRecord {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: PostCategoryValue;
  imageUrl: string | null;
  authorName: string;
  authorRole: string;
  readTimeMin: number;
  ctaLabel: string | null;
  ctaHref: string | null;
  isFeatured: boolean;
  isPublished: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class PostError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

const VALID_CATEGORIES = new Set<PostCategoryValue>([
  'WORKOUT_GUIDE',
  'NUTRITION',
  'BEGINNER',
  'MOTIVATION',
]);

const now = new Date();

export const inMemoryPosts: CommunityPostRecord[] = [
  {
    id: 'post_01',
    title: 'Chuẩn hóa kỹ thuật Squat, Deadlift & Bench Press không đau lưng dưới',
    summary:
      'Ba bài tập Compound cốt lõi giúp xây dựng sức mạnh toàn thân. Tìm hiểu cách gồng Core (Bracing) và giữ trục cột sống trung lập chuẩn thi đấu.',
    content:
      '1. Kỹ thuật gồng Core (Bracing): Trước mỗi lần hạ tạ, hít sâu bằng mũi vào bụng 360 độ rồi siết chặt cơ bụng như chuẩn bị đón lực.\n\n2. Back Squat an toàn: Đặt chân rộng hơn vai một chút, mũi chân mở 15–30 độ, chủ động đẩy gối theo hướng mũi chân.\n\n3. Deadlift không gù lưng: Thanh đòn luôn sát ống chân, kéo ngực mở (lấy độ căng thanh đòn) trước khi đạp chân xuống sàn.',
    category: 'WORKOUT_GUIDE',
    imageUrl: '/images/posts/workout-guide.jpg',
    authorName: 'HLV Võ Đức Anh',
    authorRole: 'Strength & Conditioning (NASM-CPT)',
    readTimeMin: 6,
    ctaLabel: 'Đặt lịch PT chỉnh form 1:1',
    ctaHref: '/trainers',
    isFeatured: true,
    isPublished: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'post_02',
    title: 'Thực đơn Eat Clean món Việt 2.000 kcal tăng cơ giảm mỡ cho người đi làm',
    summary:
      'Không cần ăn ức gà luộc khô khốc. Gợi ý thực đơn cơm gạo lứt, cá hồi áp chảo, trứng luộc và rau xanh dễ chuẩn bị trong 20 phút mỗi tối.',
    content:
      'Nguyên tắc vàng 40-30-30:\n• 40% Tinh bột hấp thu chậm (cơm gạo lứt, khoai lang, yến mạch).\n• 30% Đạm nạc chất lượng cao (ức gà áp chảo, cá hồi, thịt bò thăn, trứng gà).\n• 30% Chất béo tốt & rau xanh (bơ, dầu ô liu, bông cải xanh).\n\nBữa sáng: 2 trứng ốp la + 2 lát bánh mì nguyên cám + 1 quả chuối.\nBữa trưa: 150g ức gà áp chảo tiêu đen + 150g cơm gạo lứt + bông cải luộc.\nBữa tối: 150g cá hồi nướng nồi chiên không dầu + salad dầu giấm.',
    category: 'NUTRITION',
    imageUrl: '/images/posts/nutrition.jpg',
    authorName: 'HLV Nguyễn Lan Anh',
    authorRole: 'Fat Loss & Nutrition Coach (ACE)',
    readTimeMin: 6,
    ctaLabel: 'Xem các lớp HIIT đốt mỡ',
    ctaHref: '/member/classes',
    isFeatured: true,
    isPublished: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'post_03',
    title: 'Cẩm nang 30 ngày đầu tiên đến phòng Gym cho người mới bắt đầu',
    summary:
      'Mới bước chân vào phòng tập chưa biết bắt đầu từ máy nào? Áp dụng lịch Full Body 3 buổi/tuần cực dễ theo dõi để làm quen cơ thể an toàn.',
    content:
      'Tuần 1–2 (Làm quen chuyển động): Tập 3 buổi/tuần cách ngày (Thứ 2 – 4 – 6), mỗi buổi 45 phút với 5 bài máy cơ bản: Leg Press, Seated Cable Row, Chest Press Machine, Lat Pulldown và Plank.\n\nTránh 5 lỗi kinh điển của người mới:\n1. Tập quá nặng ngay tuần đầu dẫn đến chấn thương.\n2. Bỏ qua 10 phút khởi động khớp vai và hông.\n3. Nhịn ăn hoàn toàn để ép cân nhanh.\n4. Không uống đủ 2–2.5 lít nước/ngày.\n5. Ngại hỏi HLV hoặc Lễ tân hướng dẫn cách chỉnh ghế máy.',
    category: 'BEGINNER',
    imageUrl: '/images/posts/beginner.jpg',
    authorName: 'Ban Huấn Luyện FitCore',
    authorRole: 'FitCore Signature — Quận 1',
    readTimeMin: 7,
    ctaLabel: 'Trải nghiệm Gói Tập Tuần 7 Ngày',
    ctaHref: '/memberships',
    isFeatured: true,
    isPublished: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'post_04',
    title: 'Hành trình 90 ngày giảm 7.5kg mỡ bụng của dân văn phòng — Kỷ luật thắng cảm xúc',
    summary:
      'Bận rộn 9–10 tiếng mỗi ngày tại công sở vẫn có thể lột xác nếu giữ vững cam kết 4 buổi tập/tuần và ngủ đủ 7 tiếng mỗi đêm.',
    content:
      'Động lực giúp bạn bắt đầu buổi đầu tiên, nhưng kỷ luật và môi trường tập luyện mới là thứ giữ bạn đi hết 90 ngày.\n\nBí quyết duy trì đều đặn:\n• Đặt lịch cố định trên lịch làm việc như một cuộc họp quan trọng.\n• Mang sẵn túi đồ tập đi làm để tan ca ghé thẳng phòng gym, không về nhà nằm nghỉ trước.\n• Theo dõi chỉ số InBody mỗi 3 tuần thay vì chỉ nhìn số cân nặng dao động hàng ngày.',
    category: 'MOTIVATION',
    imageUrl: '/images/posts/motivation.jpg',
    authorName: 'HLV Lê Đức Thịnh',
    authorRole: 'Boxing & Recovery Specialist (ISSA)',
    readTimeMin: 5,
    ctaLabel: 'Khám phá đội ngũ PT FitCore',
    ctaHref: '/trainers',
    isFeatured: false,
    isPublished: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  },
];

export interface PublicPostsPageMeta {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  nextOffset: number | null;
}

export class PostService {
  async listPublic(category?: string): Promise<CommunityPostRecord[]> {
    const page = await this.listPublicPaginated({ category });
    return page.items;
  }

  async listPublicPaginated(opts?: {
    category?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ items: CommunityPostRecord[]; meta: PublicPostsPageMeta }> {
    const validCat =
      opts?.category && VALID_CATEGORIES.has(opts.category as PostCategoryValue)
        ? (opts.category as PostCategoryValue)
        : undefined;
    const offset = Math.max(0, Math.floor(opts?.offset ?? 0));
    const parsedLimit =
      opts?.limit !== undefined && Number.isFinite(opts.limit)
        ? Math.min(50, Math.max(1, Math.floor(opts.limit)))
        : 40;

    if (await isDatabaseReachable()) {
      const where = {
        isPublished: true,
        deletedAt: null,
        ...(validCat ? { category: validCat } : {}),
      };

      const [total, rows] = await Promise.all([
        prisma.communityPost.count({ where }),
        prisma.communityPost.findMany({
          where,
          orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
          skip: offset,
          take: parsedLimit,
        }),
      ]);

      const items = rows.map((r) => ({
        ...r,
        category: r.category as PostCategoryValue,
      }));
      const nextOffset = offset + items.length < total ? offset + items.length : null;
      return {
        items,
        meta: {
          total,
          limit: parsedLimit,
          offset,
          hasMore: nextOffset !== null,
          nextOffset,
        },
      };
    }

    const filtered = inMemoryPosts
      .filter((p) => p.isPublished && !p.deletedAt && (!validCat || p.category === validCat))
      .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
    const total = filtered.length;
    const items = filtered.slice(offset, offset + parsedLimit);
    const nextOffset = offset + items.length < total ? offset + items.length : null;
    return {
      items,
      meta: {
        total,
        limit: parsedLimit,
        offset,
        hasMore: nextOffset !== null,
        nextOffset,
      },
    };
  }

  async listAdmin(): Promise<CommunityPostRecord[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.communityPost.findMany({
        where: { deletedAt: null },
        orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      });
      return rows.map((r) => ({
        ...r,
        category: r.category as PostCategoryValue,
      }));
    }

    return inMemoryPosts.filter((p) => !p.deletedAt);
  }

  async create(input: CreatePostInput, actor: AuthenticatedUser): Promise<CommunityPostRecord> {
    if (await isDatabaseReachable()) {
      const created = await prisma.communityPost.create({
        data: {
          title: input.title,
          summary: input.summary,
          content: input.content,
          category: input.category,
          imageUrl: input.imageUrl ?? null,
          authorName: input.authorName,
          authorRole: input.authorRole,
          readTimeMin: input.readTimeMin,
          ctaLabel: input.ctaLabel ?? null,
          ctaHref: input.ctaHref ?? null,
          isFeatured: input.isFeatured,
          isPublished: input.isPublished,
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'COMMUNITY_POST_CREATED',
        entityType: 'COMMUNITY_POST',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { title: created.title, category: created.category },
      });

      return { ...created, category: created.category as PostCategoryValue };
    }

    const record: CommunityPostRecord = {
      id: `post_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: input.title,
      summary: input.summary,
      content: input.content,
      category: input.category,
      imageUrl: input.imageUrl ?? null,
      authorName: input.authorName,
      authorRole: input.authorRole,
      readTimeMin: input.readTimeMin,
      ctaLabel: input.ctaLabel ?? null,
      ctaHref: input.ctaHref ?? null,
      isFeatured: input.isFeatured,
      isPublished: input.isPublished,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    inMemoryPosts.unshift(record);
    return record;
  }

  async update(
    id: string,
    input: UpdatePostInput,
    actor: AuthenticatedUser
  ): Promise<CommunityPostRecord> {
    if (await isDatabaseReachable()) {
      const existing = await prisma.communityPost.findFirst({
        where: { id, deletedAt: null },
      });
      if (!existing) {
        throw new PostError('Không tìm thấy bài viết cộng đồng.', 404, 'NOT_FOUND');
      }

      const updated = await prisma.communityPost.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
          ...(input.authorName !== undefined ? { authorName: input.authorName } : {}),
          ...(input.authorRole !== undefined ? { authorRole: input.authorRole } : {}),
          ...(input.readTimeMin !== undefined ? { readTimeMin: input.readTimeMin } : {}),
          ...(input.ctaLabel !== undefined ? { ctaLabel: input.ctaLabel } : {}),
          ...(input.ctaHref !== undefined ? { ctaHref: input.ctaHref } : {}),
          ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
          ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'COMMUNITY_POST_UPDATED',
        entityType: 'COMMUNITY_POST',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { isPublished: updated.isPublished, isFeatured: updated.isFeatured },
      });

      return { ...updated, category: updated.category as PostCategoryValue };
    }

    const found = inMemoryPosts.find((p) => p.id === id && !p.deletedAt);
    if (!found) {
      throw new PostError('Không tìm thấy bài viết cộng đồng.', 404, 'NOT_FOUND');
    }
    Object.assign(found, input, { updatedAt: new Date() });
    return found;
  }

  async softDelete(
    id: string,
    actor: AuthenticatedUser,
    rawReason?: unknown
  ): Promise<{ id: string; deleted: boolean }> {
    const reason = normalizeSoftDeleteReason(
      rawReason,
      'Gỡ bỏ mềm bài viết cộng đồng theo rà soát biên tập'
    );

    if (await isDatabaseReachable()) {
      const existing = await prisma.communityPost.findFirst({
        where: { id, deletedAt: null },
      });
      if (!existing) {
        throw new PostError('Không tìm thấy bài viết cộng đồng.', 404, 'NOT_FOUND');
      }

      await prisma.communityPost.update({
        where: { id },
        data: { deletedAt: new Date(), isPublished: false },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'COMMUNITY_POST_SOFT_DELETED',
        entityType: 'COMMUNITY_POST',
        entityId: id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { title: existing.title, reason },
      });

      return { id, deleted: true };
    }

    const found = inMemoryPosts.find((p) => p.id === id && !p.deletedAt);
    if (!found) {
      throw new PostError('Không tìm thấy bài viết cộng đồng.', 404, 'NOT_FOUND');
    }
    found.deletedAt = new Date();
    found.isPublished = false;
    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'COMMUNITY_POST_SOFT_DELETED',
      entityType: 'COMMUNITY_POST',
      entityId: id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { title: found.title, reason },
    });
    return { id, deleted: true };
  }
}

export const postService = new PostService();
