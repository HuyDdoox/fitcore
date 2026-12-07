import { AuditOutcome, NotificationType } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import {
  dispatchThreePartUserNotice,
  resolveSupportContact,
} from '../../utils/user-notice.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CreateReviewInput, ModerateReviewInput } from './review.schema.js';

export type ReviewTypeValue = 'SERVICE' | 'TRAINER';
export type ReviewStatusValue = 'PENDING' | 'PUBLISHED' | 'HIDDEN';

export interface ReviewRecord {
  id: string;
  memberId: string;
  memberName: string;
  verifiedBuyer: boolean;
  type: ReviewTypeValue;
  trainerId: string | null;
  trainerName: string | null;
  rating: number;
  title: string;
  content: string;
  status: ReviewStatusValue;
  isFeatured: boolean;
  createdAt: Date;
}

export class ReviewError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

const now = new Date();

export const inMemoryReviews: ReviewRecord[] = [
  {
    id: 'rev_01',
    memberId: 'usr_mem_01',
    memberName: 'Đỗ Gia Hân',
    verifiedBuyer: true,
    type: 'SERVICE',
    trainerId: null,
    trainerName: null,
    rating: 5,
    title: 'Không gian kiến trúc cực chất, check-in QR chưa tới 1 giây',
    content:
      'Phòng tập luôn sạch bóng, dàn tạ Olympic và máy nhập khẩu cực kỳ đầm tay. Giờ cao điểm vẫn thoải mái không phải chờ đợi lâu.',
    status: 'PUBLISHED',
    isFeatured: true,
    createdAt: now,
  },
  {
    id: 'rev_02',
    memberId: 'usr_mem_02',
    memberName: 'Trần Quốc Bảo',
    verifiedBuyer: true,
    type: 'TRAINER',
    trainerId: 't1',
    trainerName: 'Võ Đức Anh',
    rating: 5,
    title: 'HLV chỉnh kỹ thuật rất sát, giảm 4kg mỡ sau 2 tháng',
    content:
      'Mình từng bị đau lưng dưới khi deadlift nhưng được HLV chỉnh lại form chuẩn từng nhịp thở và theo dõi chỉ số InBody định kỳ cực kỳ yên tâm.',
    status: 'PUBLISHED',
    isFeatured: true,
    createdAt: now,
  },
  {
    id: 'rev_03',
    memberId: 'usr_mem_03',
    memberName: 'Nguyễn Thảo Vy',
    verifiedBuyer: true,
    type: 'TRAINER',
    trainerId: 't2',
    trainerName: 'Nguyễn Lan Anh',
    rating: 5,
    title: 'Lộ trình tập giảm mỡ & thực đơn Eat Clean cực kỳ dễ theo',
    content:
      'Cô Lan Anh rất tận tâm, bài tập Pilates và HIIT vừa sức mà đốt calo siêu đã. Sau 6 tuần vòng eo mình giảm 5cm rõ rệt.',
    status: 'PUBLISHED',
    isFeatured: true,
    createdAt: now,
  },
  {
    id: 'rev_04',
    memberId: 'usr_mem_04',
    memberName: 'Lê Minh Khôi',
    verifiedBuyer: true,
    type: 'TRAINER',
    trainerId: 't3',
    trainerName: 'Lê Đức Thịnh',
    rating: 5,
    title: 'Kỹ thuật Boxing cực chuẩn, xả stress sau giờ làm rất đã',
    content:
      'HLV Thịnh hướng dẫn từng nhịp di chuyển chân và bảo vệ cổ tay rất kỹ. Sau 1 tháng vai mình hết đau mỏi văn phòng hẳn.',
    status: 'PUBLISHED',
    isFeatured: true,
    createdAt: now,
  },
];

// For offline unit tests: only usr_mem_01 & usr_sa_01 are verified buyers
const VERIFIED_TEST_BUYERS = new Set(['usr_mem_01', 'usr_sa_01']);

export interface PublicReviewsPageMeta {
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  nextOffset: number | null;
  overallCount: number;
  avgRating: number;
  distinctMembersCount: number;
}

export class ReviewService {
  async listPublic(type?: string): Promise<ReviewRecord[]> {
    const page = await this.listPublicPaginated({ type });
    return page.items;
  }

  async listPublicPaginated(opts?: {
    type?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ items: ReviewRecord[]; meta: PublicReviewsPageMeta }> {
    const filterType: ReviewTypeValue | undefined =
      opts?.type === 'SERVICE' || opts?.type === 'TRAINER' ? opts.type : undefined;
    const offset = Math.max(0, Math.floor(opts?.offset ?? 0));
    const parsedLimit =
      opts?.limit !== undefined && Number.isFinite(opts.limit)
        ? Math.min(50, Math.max(1, Math.floor(opts.limit)))
        : 50;

    if (await isDatabaseReachable()) {
      const where = {
        status: 'PUBLISHED' as const,
        ...(filterType ? { type: filterType } : {}),
      };

      const [total, rows, overallAgg, distinctMembers] = await Promise.all([
        prisma.review.count({ where }),
        prisma.review.findMany({
          where,
          include: {
            member: { include: { user: { select: { fullName: true } } } },
            trainer: { include: { user: { select: { fullName: true } } } },
          },
          orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
          skip: offset,
          take: parsedLimit,
        }),
        prisma.review.aggregate({
          where: { status: 'PUBLISHED' },
          _avg: { rating: true },
          _count: { _all: true },
        }),
        prisma.review.findMany({
          where: { status: 'PUBLISHED' },
          select: { memberId: true },
          distinct: ['memberId'],
        }),
      ]);

      const items: ReviewRecord[] = rows.map((r) => ({
        id: r.id,
        memberId: r.memberId,
        memberName: r.member.user.fullName,
        verifiedBuyer: true,
        type: r.type as ReviewTypeValue,
        trainerId: r.trainerId,
        trainerName: r.trainer?.user.fullName ?? null,
        rating: r.rating,
        title: r.title,
        content: r.content,
        status: r.status as ReviewStatusValue,
        isFeatured: r.isFeatured,
        createdAt: r.createdAt,
      }));
      const nextOffset = offset + items.length < total ? offset + items.length : null;
      const overallCount = overallAgg._count._all;
      const avgRating =
        overallCount > 0 ? Number((overallAgg._avg.rating ?? 5).toFixed(1)) : 5.0;

      return {
        items,
        meta: {
          total,
          limit: parsedLimit,
          offset,
          hasMore: nextOffset !== null,
          nextOffset,
          overallCount,
          avgRating,
          distinctMembersCount: distinctMembers.length,
        },
      };
    }

    const allPublished = inMemoryReviews.filter((r) => r.status === 'PUBLISHED');
    const filtered = allPublished
      .filter((r) => !filterType || r.type === filterType)
      .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
    const total = filtered.length;
    const items = filtered.slice(offset, offset + parsedLimit);
    const nextOffset = offset + items.length < total ? offset + items.length : null;
    const overallCount = allPublished.length;
    const avgRating =
      overallCount > 0
        ? Number(
            (allPublished.reduce((sum, r) => sum + r.rating, 0) / overallCount).toFixed(1)
          )
        : 5.0;
    const distinctMembersCount = new Set(allPublished.map((r) => r.memberName)).size;

    return {
      items,
      meta: {
        total,
        limit: parsedLimit,
        offset,
        hasMore: nextOffset !== null,
        nextOffset,
        overallCount,
        avgRating,
        distinctMembersCount,
      },
    };
  }

  async listAdmin(): Promise<ReviewRecord[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.review.findMany({
        include: {
          member: { include: { user: { select: { fullName: true } } } },
          trainer: { include: { user: { select: { fullName: true } } } },
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 100,
      });

      return rows
        .map((r) => ({
          id: r.id,
          memberId: r.memberId,
          memberName: r.member.user.fullName,
          verifiedBuyer: true,
          type: r.type as ReviewTypeValue,
          trainerId: r.trainerId,
          trainerName: r.trainer?.user.fullName ?? null,
          rating: r.rating,
          title: r.title,
          content: r.content,
          status: r.status as ReviewStatusValue,
          isFeatured: r.isFeatured,
          createdAt: r.createdAt,
        }))
        .sort((a, b) => {
          const rank = (s: ReviewStatusValue) => (s === 'PENDING' ? 0 : s === 'PUBLISHED' ? 1 : 2);
          return rank(a.status) - rank(b.status) || b.createdAt.getTime() - a.createdAt.getTime();
        });
    }

    return [...inMemoryReviews].sort((a, b) => {
      const rank = (s: ReviewStatusValue) => (s === 'PENDING' ? 0 : s === 'PUBLISHED' ? 1 : 2);
      return rank(a.status) - rank(b.status) || b.createdAt.getTime() - a.createdAt.getTime();
    });
  }

  async listFeaturedForHome(): Promise<ReviewRecord[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.review.findMany({
        where: { status: 'PUBLISHED', rating: { gte: 4 } },
        include: {
          member: { include: { user: { select: { fullName: true } } } },
          trainer: { include: { user: { select: { fullName: true } } } },
        },
        orderBy: [{ isFeatured: 'desc' }, { rating: 'desc' }, { createdAt: 'desc' }],
        take: 10,
      });
      return rows.map((r) => ({
        id: r.id,
        memberId: r.memberId,
        memberName: r.member.user.fullName,
        verifiedBuyer: true,
        type: r.type as ReviewTypeValue,
        trainerId: r.trainerId,
        trainerName: r.trainer?.user.fullName ?? null,
        rating: r.rating,
        title: r.title,
        content: r.content,
        status: r.status as ReviewStatusValue,
        isFeatured: r.isFeatured,
        createdAt: r.createdAt,
      }));
    }

    return inMemoryReviews.filter((r) => r.status === 'PUBLISHED' && r.rating >= 4);
  }

  async create(input: CreateReviewInput, actor: AuthenticatedUser): Promise<ReviewRecord> {
    if (await isDatabaseReachable()) {
      const member = await prisma.member.findUnique({
        where: { userId: actor.id },
        include: {
          user: { select: { fullName: true } },
          memberships: {
            where: { status: { in: ['ACTIVE', 'FROZEN', 'EXPIRED'] } },
            take: 1,
          },
        },
      });

      if (!member || member.memberships.length === 0) {
        throw new ReviewError(
          'Chỉ hội viên đã mua và kích hoạt gói tập mới có thể đăng bài đánh giá.',
          403,
          'VERIFIED_BUYER_REQUIRED'
        );
      }

      let trainerId: string | null = null;
      let trainerName: string | null = null;
      if (input.type === 'TRAINER' && input.trainerId) {
        const trainer = await prisma.trainer.findUnique({
          where: { id: input.trainerId },
          include: { user: { select: { fullName: true } } },
        });
        if (!trainer) {
          throw new ReviewError('Không tìm thấy Huấn luyện viên đã chọn.', 404, 'NOT_FOUND');
        }
        trainerId = trainer.id;
        trainerName = trainer.user.fullName;
      }

      const created = await prisma.review.create({
        data: {
          memberId: member.id,
          type: input.type,
          trainerId,
          rating: input.rating,
          title: input.title.trim(),
          content: input.content.trim(),
          status: 'PENDING',
          isFeatured: false,
        },
      });

      return {
        id: created.id,
        memberId: created.memberId,
        memberName: member.user.fullName,
        verifiedBuyer: true,
        type: created.type as ReviewTypeValue,
        trainerId: created.trainerId,
        trainerName,
        rating: created.rating,
        title: created.title,
        content: created.content,
        status: created.status as ReviewStatusValue,
        isFeatured: created.isFeatured,
        createdAt: created.createdAt,
      };
    }

    if (!VERIFIED_TEST_BUYERS.has(actor.id)) {
      throw new ReviewError(
        'Chỉ hội viên đã mua và kích hoạt gói tập mới có thể đăng bài đánh giá.',
        403,
        'VERIFIED_BUYER_REQUIRED'
      );
    }

    const record: ReviewRecord = {
      id: `rev_${Date.now()}`,
      memberId: actor.id,
      memberName: actor.email,
      verifiedBuyer: true,
      type: input.type,
      trainerId: input.type === 'TRAINER' ? input.trainerId ?? null : null,
      trainerName: input.type === 'TRAINER' ? 'HLV FitCore' : null,
      rating: input.rating,
      title: input.title.trim(),
      content: input.content.trim(),
      status: 'PENDING',
      isFeatured: false,
      createdAt: new Date(),
    };
    inMemoryReviews.unshift(record);
    return record;
  }

  async moderate(
    id: string,
    input: ModerateReviewInput,
    actor: AuthenticatedUser
  ): Promise<{ id: string; status: ReviewStatusValue; isFeatured: boolean }> {
    if (await isDatabaseReachable()) {
      const existing = await prisma.review.findUnique({
        where: { id },
        include: {
          member: {
            include: {
              user: { select: { id: true, fullName: true, email: true, phone: true } },
            },
          },
        },
      });
      if (!existing) throw new ReviewError('Không tìm thấy bài đánh giá.', 404, 'NOT_FOUND');

      const updated = await prisma.review.update({
        where: { id },
        data: {
          status: input.status,
          isFeatured: input.isFeatured,
        },
      });

      const hideReason =
        input.reason?.trim() ||
        'Nội dung bài đánh giá chưa phù hợp tiêu chuẩn kiểm duyệt cộng đồng FitCore';

      if (input.status === 'HIDDEN' && existing.status !== 'HIDDEN') {
        const contact = await resolveSupportContact(existing.member.homeBranchId, 'MEMBER');
        dispatchThreePartUserNotice({
          userId: existing.member.user.id,
          email: existing.member.user.email,
          phone: existing.member.user.phone,
          fullName: existing.member.user.fullName,
          type: NotificationType.MEMBERSHIP_EXPIRING,
          title: 'Bài đánh giá cộng đồng của bạn đã tạm ẩn',
          summary: `Đánh giá "${existing.title}" đã được quản trị viên chuyển sang trạng thái ẩn kiểm duyệt.`,
          reason: hideReason,
          contact,
          resolution:
            'Bạn có thể gửi lại đánh giá mới chuẩn mực tại mục Cộng đồng (/community) hoặc liên hệ Hotline CSKH chi nhánh nếu cần rà soát mở hiển thị lại.',
          dedupeKey: `review_hidden_${existing.id}_${Date.now()}`,
        });
      }

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'REVIEW_MODERATED',
        entityType: 'REVIEW',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: {
          status: updated.status,
          isFeatured: updated.isFeatured,
          ...(input.reason ? { reason: input.reason } : {}),
        },
      });

      return {
        id: updated.id,
        status: updated.status as ReviewStatusValue,
        isFeatured: updated.isFeatured,
      };
    }

    const item = inMemoryReviews.find((r) => r.id === id);
    if (!item) throw new ReviewError('Không tìm thấy bài đánh giá.', 404, 'NOT_FOUND');
    const prevStatus = item.status;
    if (input.status) item.status = input.status;
    if (input.isFeatured !== undefined) item.isFeatured = input.isFeatured;
    if (input.status === 'HIDDEN' && prevStatus !== 'HIDDEN') {
      const contact = await resolveSupportContact(null, 'MEMBER');
      dispatchThreePartUserNotice({
        userId: item.memberId,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: 'Bài đánh giá cộng đồng của bạn đã tạm ẩn',
        summary: `Đánh giá "${item.title}" đã được quản trị viên chuyển sang trạng thái ẩn kiểm duyệt.`,
        reason:
          input.reason?.trim() ||
          'Nội dung bài đánh giá chưa phù hợp tiêu chuẩn kiểm duyệt cộng đồng FitCore',
        contact,
        resolution:
          'Bạn có thể gửi lại đánh giá mới chuẩn mực tại mục Cộng đồng (/community) hoặc liên hệ Hotline CSKH chi nhánh nếu cần rà soát mở hiển thị lại.',
        dedupeKey: `review_hidden_${item.id}_${Date.now()}`,
      });
    }
    return { id: item.id, status: item.status, isFeatured: item.isFeatured };
  }
}

export const reviewService = new ReviewService();
