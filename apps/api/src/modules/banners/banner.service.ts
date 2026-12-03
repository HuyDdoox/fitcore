import { AuditOutcome } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { reviewService } from '../reviews/review.service.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CreateBannerInput, UpdateBannerInput } from './banner.schema.js';

export type BannerSource = 'BRANCHES' | 'PLANS' | 'TRAINERS' | 'CLASSES';
export type BannerSortMode = 'ADMIN_SETUP' | 'TOP_POPULAR';

export interface HomeBannerRecord {
  id: string;
  sortOrder: number;
  tabLabel: string;
  iconKey: string;
  badgeText: string;
  studioTag: string;
  headlineWhite: string;
  headlineOrange: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string | null;
  dataSource: BannerSource;
  sortMode: BannerSortMode;
  isActive: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class BannerError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

const now = new Date();

export const inMemoryBanners: HomeBannerRecord[] = [
  {
    id: 'bnr_01',
    sortOrder: 1,
    tabLabel: 'KHÔNG GIAN HIỆN ĐẠI',
    iconKey: 'layers',
    badgeText: '0PX SWISS',
    studioTag: 'FITCORE STUDIO',
    headlineWhite: 'NÂNG TẦM SỨC KHỎE',
    headlineOrange: 'KIẾN TẠO PHIÊN BẢN TỐT HƠN',
    description:
      'Không gian tập luyện chuẩn quốc tế tại vị trí trung tâm. Check-in QR siêu tốc và trải nghiệm tối giản đẳng cấp.',
    ctaLabel: 'KHÁM PHÁ KHÔNG GIAN',
    ctaHref: '/spaces',
    imageUrl: '/images/banners/01-space.jpg',
    dataSource: 'BRANCHES',
    sortMode: 'ADMIN_SETUP',
    isActive: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'bnr_02',
    sortOrder: 2,
    tabLabel: 'THIẾT BỊ CAO CẤP',
    iconKey: 'dumbbell',
    badgeText: 'PRO GEAR',
    studioTag: 'FITCORE EQUIPMENT',
    headlineWhite: 'TRANG THIẾT BỊ',
    headlineOrange: 'CHUẨN THI ĐẤU QUỐC TẾ',
    description:
      'Hệ thống máy tập nhập khẩu đồng bộ cùng các gói hội viên linh hoạt theo tháng, quý hoặc theo buổi. Áp dụng trực tiếp ưu đãi từ Ví Voucher.',
    ctaLabel: 'KHÁM PHÁ THIẾT BỊ',
    ctaHref: '/equipment',
    imageUrl: '/images/banners/02-equipment.jpg',
    dataSource: 'PLANS',
    sortMode: 'ADMIN_SETUP',
    isActive: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'bnr_03',
    sortOrder: 3,
    tabLabel: 'HLV CHUYÊN NGHIỆP',
    iconKey: 'settings',
    badgeText: 'COACHING 1:1',
    studioTag: 'ĐỘI NGŨ HLV',
    headlineWhite: 'HUẤN LUYỆN VIÊN',
    headlineOrange: 'ĐỒNG HÀNH CHUYÊN SÂU',
    description:
      'Đội ngũ HLV đạt chứng chỉ quốc tế xây dựng lộ trình cá nhân hóa, đo InBody định kỳ và theo dõi tiến độ từng tuần trên Member Portal.',
    ctaLabel: 'XEM ĐỘI NGŨ HLV',
    ctaHref: '/member/trainers',
    imageUrl: '/images/banners/03-trainer.jpg',
    dataSource: 'TRAINERS',
    sortMode: 'ADMIN_SETUP',
    isActive: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'bnr_04',
    sortOrder: 4,
    tabLabel: 'CỘNG ĐỒNG NĂNG ĐỘNG',
    iconKey: 'users',
    badgeText: 'GROUP CLASS',
    studioTag: 'LỊCH LỚP NHÓM',
    headlineWhite: 'CỘNG ĐỒNG TẬP LUYỆN',
    headlineOrange: 'BỨT PHÁ MỖI NGÀY',
    description:
      'Tham gia hàng chục lớp Yoga Flow, HIIT Blast và Boxing Core mỗi tuần. Đặt chỗ trực tuyến 1 chạm, tự động xếp hàng chờ FIFO minh bạch.',
    ctaLabel: 'XEM LỊCH LỚP HỌC',
    ctaHref: '/member/classes',
    imageUrl: '/images/banners/04-community.jpg',
    dataSource: 'CLASSES',
    sortMode: 'TOP_POPULAR',
    isActive: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  },
];

export class BannerService {
  async getHomePayload() {
    if (await isDatabaseReachable()) {
      const [banners, branches, plans, trainers, sessions, memberCount, featuredReviews] = await Promise.all([
        prisma.homeBanner.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: { sortOrder: 'asc' },
        }),
        prisma.branch.findMany({
          where: { status: 'ACTIVE', deletedAt: null },
          select: { id: true, code: true, name: true, address: true, openTime: true, closeTime: true },
          orderBy: { code: 'asc' },
        }),
        prisma.plan.findMany({
          where: { isActive: true, deletedAt: null },
          select: {
            id: true,
            name: true,
            type: true,
            price: true,
            durationDays: true,
            totalSessions: true,
            _count: { select: { memberships: true } },
          },
          orderBy: { price: 'asc' },
          take: 6,
        }),
        prisma.trainer.findMany({
          where: { isActive: true, deletedAt: null },
          include: {
            user: { select: { fullName: true } },
            branch: { select: { code: true } },
            _count: { select: { classSessions: true } },
          },
          take: 6,
        }),
        prisma.classSession.findMany({
          where: { status: 'SCHEDULED' },
          include: {
            gymClass: { select: { name: true } },
            trainer: { include: { user: { select: { fullName: true } } } },
          },
          orderBy: { startsAt: 'asc' },
          take: 6,
        }),
        prisma.member.count({ where: { deletedAt: null } }),
        reviewService.listFeaturedForHome(),
      ]);

      return {
        banners: banners.length > 0 ? banners : inMemoryBanners,
        featuredReviews,
        liveData: {
          branches,
          plans: plans.map((p) => ({
            id: p.id,
            name: p.name,
            type: p.type,
            price: p.price,
            durationDays: p.durationDays,
            totalSessions: p.totalSessions,
            subscriberCount: p._count.memberships,
          })),
          trainers: trainers.map((t) => ({
            id: t.id,
            name: t.user.fullName,
            specialty: t.specialty ?? 'Personal Trainer',
            branchCode: t.branch.code,
            sessionCount: t._count.classSessions,
          })),
          sessions: sessions.map((s) => ({
            id: s.id,
            name: s.gymClass.name,
            room: s.room ?? 'Studio 01',
            trainerName: s.trainer?.user.fullName ?? 'HLV FitCore',
            startsAt: s.startsAt,
            bookedCount: s.bookedCount,
            capacity: s.capacity,
            fillRatePct: s.capacity > 0 ? Math.round((s.bookedCount / s.capacity) * 100) : 0,
          })),
        },
        stats: [
          { value: `${branches.length}`, label: 'CHI NHÁNH ĐANG HOẠT ĐỘNG' },
          { value: `${plans.length}`, label: 'GÓI HỘI VIÊN LINH HOẠT' },
          { value: `${trainers.length}+`, label: 'HLV CHUYÊN NGHIỆP' },
          { value: `${Math.max(memberCount, 1)}`, label: 'HỘI VIÊN HỆ THỐNG' },
        ],
      };
    }

    return {
      banners: inMemoryBanners.filter((b) => b.isActive && !b.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder),
      featuredReviews: await reviewService.listFeaturedForHome(),
      liveData: {
        branches: [
          { id: 'branch_q1', code: 'Q1-MAIN', name: 'Gym Signature — Quận 1', address: '128 Nguyễn Huệ, Q1', openTime: '05:30', closeTime: '22:30' },
        ],
        plans: [
          { id: 'p1', name: 'Signature Monthly', type: 'MONTHLY', price: 1490000, durationDays: 30, totalSessions: null, subscriberCount: 1 },
        ],
        trainers: [
          { id: 't1', name: 'Võ Đức Anh', specialty: 'Strength & HIIT', branchCode: 'Q1-MAIN', sessionCount: 3 },
        ],
        sessions: [],
      },
      stats: [
        { value: '1', label: 'CHI NHÁNH ĐANG HOẠT ĐỘNG' },
        { value: '4', label: 'GÓI HỘI VIÊN LINH HOẠT' },
        { value: '3+', label: 'HLV CHUYÊN NGHIỆP' },
        { value: '4.9/5', label: 'ĐÁNH GIÁ HỘI VIÊN' },
      ],
    };
  }

  async listAllAdmin(): Promise<HomeBannerRecord[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.homeBanner.findMany({
        where: { deletedAt: null },
        orderBy: { sortOrder: 'asc' },
      });
      return rows.map((r) => ({
        ...r,
        dataSource: r.dataSource as BannerSource,
        sortMode: r.sortMode as BannerSortMode,
      }));
    }
    return inMemoryBanners.filter((b) => !b.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async create(input: CreateBannerInput, actor: AuthenticatedUser): Promise<HomeBannerRecord> {
    if (await isDatabaseReachable()) {
      const created = await prisma.homeBanner.create({
        data: {
          sortOrder: input.sortOrder,
          tabLabel: input.tabLabel.trim(),
          iconKey: input.iconKey,
          badgeText: input.badgeText.trim(),
          studioTag: input.studioTag.trim(),
          headlineWhite: input.headlineWhite.trim(),
          headlineOrange: input.headlineOrange.trim(),
          description: input.description.trim(),
          ctaLabel: input.ctaLabel.trim(),
          ctaHref: input.ctaHref.trim(),
          imageUrl: input.imageUrl?.trim() || null,
          dataSource: input.dataSource,
          sortMode: input.sortMode,
          isActive: input.isActive,
        },
      });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'BANNER_CREATED',
        entityType: 'HOME_BANNER',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { tabLabel: created.tabLabel, dataSource: created.dataSource, sortMode: created.sortMode },
      });
      return {
        ...created,
        dataSource: created.dataSource as BannerSource,
        sortMode: created.sortMode as BannerSortMode,
      };
    }

    const record: HomeBannerRecord = {
      id: `bnr_${Date.now()}`,
      ...input,
      imageUrl: input.imageUrl ?? null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    inMemoryBanners.push(record);
    return record;
  }

  async update(id: string, input: UpdateBannerInput, actor: AuthenticatedUser): Promise<HomeBannerRecord> {
    if (await isDatabaseReachable()) {
      const existing = await prisma.homeBanner.findFirst({ where: { id, deletedAt: null } });
      if (!existing) {
        throw new BannerError('Không tìm thấy banner cần cập nhật.', 404, 'NOT_FOUND');
      }
      const updated = await prisma.homeBanner.update({
        where: { id },
        data: {
          sortOrder: input.sortOrder,
          tabLabel: input.tabLabel?.trim(),
          iconKey: input.iconKey,
          badgeText: input.badgeText?.trim(),
          studioTag: input.studioTag?.trim(),
          headlineWhite: input.headlineWhite?.trim(),
          headlineOrange: input.headlineOrange?.trim(),
          description: input.description?.trim(),
          ctaLabel: input.ctaLabel?.trim(),
          ctaHref: input.ctaHref?.trim(),
          imageUrl: input.imageUrl !== undefined ? input.imageUrl?.trim() || null : undefined,
          dataSource: input.dataSource,
          sortMode: input.sortMode,
          isActive: input.isActive,
        },
      });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'BANNER_UPDATED',
        entityType: 'HOME_BANNER',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { tabLabel: updated.tabLabel, isActive: updated.isActive, sortMode: updated.sortMode },
      });
      return {
        ...updated,
        dataSource: updated.dataSource as BannerSource,
        sortMode: updated.sortMode as BannerSortMode,
      };
    }

    const idx = inMemoryBanners.findIndex((b) => b.id === id && !b.deletedAt);
    if (idx === -1) throw new BannerError('Không tìm thấy banner cần cập nhật.', 404, 'NOT_FOUND');
    inMemoryBanners[idx] = { ...inMemoryBanners[idx], ...input, updatedAt: new Date() };
    return inMemoryBanners[idx];
  }

  async softDelete(id: string, actor: AuthenticatedUser): Promise<{ id: string; deleted: boolean }> {
    if (await isDatabaseReachable()) {
      const existing = await prisma.homeBanner.findFirst({ where: { id, deletedAt: null } });
      if (!existing) {
        throw new BannerError('Không tìm thấy banner cần xóa.', 404, 'NOT_FOUND');
      }
      await prisma.homeBanner.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false },
      });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'BANNER_DELETED',
        entityType: 'HOME_BANNER',
        entityId: id,
        outcome: AuditOutcome.SUCCESS,
      });
      return { id, deleted: true };
    }

    const idx = inMemoryBanners.findIndex((b) => b.id === id && !b.deletedAt);
    if (idx === -1) throw new BannerError('Không tìm thấy banner cần xóa.', 404, 'NOT_FOUND');
    inMemoryBanners[idx].deletedAt = new Date();
    inMemoryBanners[idx].isActive = false;
    return { id, deleted: true };
  }
}

export const bannerService = new BannerService();
