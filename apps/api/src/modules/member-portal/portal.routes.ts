import { z } from 'zod';
import { Router, type Request, type Response } from 'express';
import {
  AuditOutcome,
  MembershipStatus,
  NotificationType,
  PlanType,
  Role,
  SubscriptionEventType,
} from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { generateDynamicQrToken } from '../../utils/qr-token.js';
import { membershipStore, PLAN_CATALOG } from '../payments/payment.service.js';
import { classSessionStore } from '../classes/class.service.js';
import { notificationService } from '../notifications/notification.routes.js';
import { inMemoryReviews } from '../reviews/review.service.js';
import { offlineTrainerScheduleStore, workoutPlanStore } from '../trainer/trainer.store.js';

const BodyMetricSchema = z.object({
  weightKg: z.number().positive(),
  bodyFatPct: z.number().min(3).max(60),
  muscleMassKg: z.number().positive(),
  note: z.string().max(200).optional(),
});

const UpdateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ và tên phải có ít nhất 2 ký tự.').max(100),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{8,15}$/, 'Số điện thoại không hợp lệ.')
    .optional()
    .or(z.literal(''))
    .nullable(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', '']).optional().nullable(),
  dateOfBirth: z.string().trim().optional().nullable(),
  heightCm: z.coerce.number().min(100, 'Chiều cao tối thiểu 100cm.').max(250, 'Chiều cao tối đa 250cm.').optional().nullable(),
  notes: z.string().trim().max(300, 'Ghi chú sức khỏe tối đa 300 ký tự.').optional().nullable(),
  avatarUrl: z.string().trim().max(500, 'URL ảnh đại diện tối đa 500 ký tự.').optional().nullable(),
  goals: z.array(z.string().trim().min(1).max(40)).max(6).optional(),
  emergencyContactName: z.string().trim().max(100).optional().nullable(),
  emergencyContactPhone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{8,15}$/, 'Số điện thoại liên hệ khẩn cấp không hợp lệ.')
    .optional()
    .or(z.literal(''))
    .nullable(),
  weeklyGoalSessions: z.coerce.number().int().min(1).max(7).optional(),
});

const MemberFreezeSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Vui lòng nhập lý do bảo lưu tối thiểu 5 ký tự.')
    .max(200)
    .optional(),
});

const CreatePtBookingSchema = z
  .object({
    trainerId: z.string().min(1, 'Vui lòng chọn huấn luyện viên.'),
    scheduledAt: z.string().datetime('Thời gian hẹn tập không hợp lệ.').optional(),
    scheduledSlots: z
      .array(z.string().datetime('Thời gian hẹn tập không hợp lệ.'))
      .min(1, 'Vui lòng chọn ít nhất 1 buổi tập.')
      .max(24, 'Tối đa 24 buổi mỗi lần đặt lịch định kỳ.')
      .optional(),
    bookingMode: z.enum(['SINGLE', 'WEEKLY', 'MONTHLY']).optional(),
    durationMin: z.number().int().min(30).max(120).default(60),
    note: z.string().trim().max(300, 'Ghi chú tối đa 300 ký tự.').optional(),
  })
  .refine((d) => Boolean(d.scheduledAt) || Boolean(d.scheduledSlots && d.scheduledSlots.length > 0), {
    message: 'Vui lòng chọn thời gian hẹn tập.',
    path: ['scheduledAt'],
  });

const VN_OFFSET_MS = 7 * 3_600_000;

export function getVietnamHourAndDay(date: Date): { hour: number; day: number } {
  const vnTime = new Date(date.getTime() + VN_OFFSET_MS);
  return {
    hour: vnTime.getUTCHours(),
    day: vnTime.getUTCDay(),
  };
}

function formatVietnamDateTime(date: Date): string {
  return date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

interface BodyMetricRecord {
  id: string;
  memberId: string;
  date: string;
  weightKg: number;
  bodyFatPct: number;
  muscleMassKg: number;
  bmi: number;
  note: string;
}

export interface PtBookingRecord {
  id: string;
  memberId: string;
  trainerId: string;
  trainerName: string;
  trainerSpecialty: string;
  branchId: string;
  branchName: string;
  scheduledAt: Date;
  durationMin: number;
  note: string | null;
  status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
  cancelledAt: Date | null;
  createdAt: Date;
}

export const TRAINERS = [
  {
    id: 't1',
    userId: 'usr_trn_q1',
    name: 'VÕ ĐỨC ANH',
    branchId: 'branch_q1',
    branchName: 'Gym Signature — Quận 1',
    spec: 'Strength & Hypertrophy • 8 năm KN',
    bio: 'Chuyên gia phát triển cơ bắp và tối ưu sức mạnh nền tảng.',
    tags: ['TĂNG CƠ', 'PHỤC HỒI'],
    price: 550000,
    rating: 4.9,
    reviewCount: 12,
    nextSlot: 'Hôm nay 17:00',
  },
  {
    id: 't2',
    userId: 'usr_trn_other',
    name: 'NGUYỄN LAN ANH',
    branchId: 'branch_q1',
    branchName: 'Gym Signature — Quận 1',
    spec: 'Fat Loss & Conditioning • 6 năm KN',
    bio: 'Đồng hành thiết kế lộ trình giảm mỡ bền vững và cải thiện thể lực.',
    tags: ['GIẢM MỠ', 'YOGA'],
    price: 500000,
    rating: 4.9,
    reviewCount: 9,
    nextSlot: 'Hôm nay 18:30',
  },
  {
    id: 't3',
    userId: 'usr_trn_box',
    name: 'LÊ ĐỨC THỊNH',
    branchId: 'branch_q1',
    branchName: 'Gym Signature — Quận 1',
    spec: 'Boxing & Functional • 7 năm KN',
    bio: 'Huấn luyện Boxing đối kháng, phản xạ và phục hồi vận động.',
    tags: ['BOXING', 'PHỤC HỒI'],
    price: 500000,
    rating: 4.8,
    reviewCount: 7,
    nextSlot: 'Ngày mai 09:00',
  },
];

export const progressStore: BodyMetricRecord[] = [
  { id: 'inb_1', memberId: 'usr_mem_01', date: '12/11/2026', weightKg: 68.5, bodyFatPct: 16.2, muscleMassKg: 34.8, bmi: 22.1, note: 'Tiến bộ tốt, tiếp tục duy trì' },
  { id: 'inb_2', memberId: 'usr_mem_01', date: '12/10/2026', weightKg: 69.2, bodyFatPct: 16.8, muscleMassKg: 34.5, bmi: 22.3, note: 'Tập luyện đều 4 buổi/tuần' },
];

export const ptBookingStore = new Map<string, PtBookingRecord>();

interface MemberPreferences {
  goals: string[];
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  weeklyGoalSessions: number;
}

const DEFAULT_PREFERENCES: MemberPreferences = {
  goals: [],
  emergencyContactName: null,
  emergencyContactPhone: null,
  weeklyGoalSessions: 4,
};

function getVietnamWeekStartDate(now = new Date()): Date {
  const vnNow = new Date(now.getTime() + VN_OFFSET_MS);
  const day = vnNow.getUTCDay(); // 0=Sun..6=Sat
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  const mondayVnUtcMs = Date.UTC(
    vnNow.getUTCFullYear(),
    vnNow.getUTCMonth(),
    vnNow.getUTCDate() - daysSinceMonday,
    0,
    0,
    0,
    0
  );
  return new Date(mondayVnUtcMs - VN_OFFSET_MS);
}

async function loadDbMemberPreferences(entityId: string): Promise<MemberPreferences> {
  const latestLog = await prisma.auditLog.findFirst({
    where: {
      entityType: 'MEMBER',
      entityId,
      action: 'MEMBER_PROFILE_UPDATED',
    },
    orderBy: { createdAt: 'desc' },
    select: { afterJson: true },
  });
  const json = (latestLog?.afterJson ?? {}) as Record<string, unknown>;
  const goals = Array.isArray(json.goals)
    ? json.goals.filter((g): g is string => typeof g === 'string' && g.trim().length > 0).slice(0, 6)
    : [];
  const emergencyContactName =
    typeof json.emergencyContactName === 'string' && json.emergencyContactName.trim() !== ''
      ? json.emergencyContactName.trim()
      : null;
  const emergencyContactPhone =
    typeof json.emergencyContactPhone === 'string' && json.emergencyContactPhone.trim() !== ''
      ? json.emergencyContactPhone.trim()
      : null;
  const weeklyGoalSessions =
    typeof json.weeklyGoalSessions === 'number' &&
    json.weeklyGoalSessions >= 1 &&
    json.weeklyGoalSessions <= 7
      ? Math.round(json.weeklyGoalSessions)
      : 4;
  return { goals, emergencyContactName, emergencyContactPhone, weeklyGoalSessions };
}

const inMemoryProfileStore = new Map<
  string,
  {
    fullName: string;
    phone: string | null;
    gender: string | null;
    dateOfBirth: string | null;
    heightCm?: number | null;
    notes: string | null;
    avatarUrl?: string | null;
    goals?: string[];
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    weeklyGoalSessions?: number;
  }
>();

function inferTags(specialty: string | null): string[] {
  const s = (specialty ?? '').toLowerCase();
  const tags: string[] = [];
  if (
    s.includes('strength') ||
    s.includes('tăng cơ') ||
    s.includes('powerlifting') ||
    s.includes('hypertrophy') ||
    s.includes('vóc dáng') ||
    s.includes('glutes') ||
    s.includes('thể hình')
  ) {
    tags.push('TĂNG CƠ');
  }
  if (
    s.includes('hiit') ||
    s.includes('fat') ||
    s.includes('cardio') ||
    s.includes('cycling') ||
    s.includes('giảm mỡ') ||
    s.includes('đốt mỡ') ||
    s.includes('giảm cân') ||
    s.includes('siết eo')
  ) {
    tags.push('GIẢM MỠ');
  }
  if (s.includes('yoga') || s.includes('pilates')) {
    tags.push('YOGA');
  }
  if (s.includes('boxing') || s.includes('kickboxing') || s.includes('đối kháng')) {
    tags.push('BOXING');
  }
  if (
    s.includes('phục hồi') ||
    s.includes('trị liệu') ||
    s.includes('chấn thương') ||
    s.includes('cột sống') ||
    s.includes('rehab') ||
    s.includes('mobility')
  ) {
    tags.push('PHỤC HỒI');
  }
  return tags.length > 0 ? tags : ['TĂNG CƠ', 'GIẢM MỠ'];
}

function normalizeCategoryTag(categoryName: string | null | undefined): string | null {
  const c = (categoryName ?? '').trim().toLowerCase();
  if (!c) return null;
  if (c.includes('yoga') || c.includes('pilates') || c.includes('mind')) return 'YOGA';
  if (c.includes('boxing') || c.includes('kick')) return 'BOXING';
  if (c.includes('hiit') || c.includes('cardio') || c.includes('cycling') || c.includes('giảm')) return 'GIẢM MỠ';
  if (c.includes('strength') || c.includes('cơ') || c.includes('power')) return 'TĂNG CƠ';
  if (c.includes('phục hồi') || c.includes('rehab') || c.includes('recovery')) return 'PHỤC HỒI';
  return categoryName!.trim().toUpperCase();
}

export const portalRoutes: Router = Router();

portalRoutes.get('/trainers', async (req: Request, res: Response) => {
  const tag = typeof req.query.tag === 'string' ? req.query.tag.trim() : null;
  const branchIdFilter =
    typeof req.query.branchId === 'string' && req.query.branchId.trim() !== 'ALL'
      ? req.query.branchId.trim()
      : null;

  if (await isDatabaseReachable()) {
    const [rows, publishedReviews] = await Promise.all([
      prisma.trainer.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          branch: { status: 'ACTIVE' },
          ...(branchIdFilter ? { branchId: branchIdFilter } : {}),
        },
        include: {
          user: true,
          branch: true,
          classSessions: {
            where: { status: 'SCHEDULED' },
            include: { gymClass: { include: { category: { select: { name: true } } } } },
            take: 15,
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.review.findMany({
        where: { type: 'TRAINER', status: 'PUBLISHED', trainerId: { not: null } },
        include: { member: { include: { user: { select: { fullName: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
    ]);

    const reviewsByTrainer = new Map<
      string,
      Array<{ memberName: string; rating: number; title: string; content: string }>
    >();
    for (const r of publishedReviews) {
      if (!r.trainerId) continue;
      const list = reviewsByTrainer.get(r.trainerId) ?? [];
      list.push({
        memberName: r.member.user.fullName,
        rating: r.rating,
        title: r.title,
        content: r.content,
      });
      reviewsByTrainer.set(r.trainerId, list);
    }

    const mapped = rows.map((t) => {
      const revs = reviewsByTrainer.get(t.id) ?? [];
      const avgRating =
        revs.length > 0
          ? Number((revs.reduce((sum, x) => sum + x.rating, 0) / revs.length).toFixed(1))
          : null;
      const classesTaught = Array.from(new Set(t.classSessions.map((cs) => cs.gymClass.name)));
      const mergedTags = Array.from(
        new Set([
          ...inferTags(t.specialty),
          ...t.classSessions
            .map((cs) => normalizeCategoryTag(cs.gymClass.category?.name))
            .filter((c): c is string => Boolean(c)),
        ])
      );
      return {
        id: t.id,
        name: t.user.fullName.toUpperCase(),
        avatarUrl: t.user.avatarUrl ?? null,
        branchId: t.branchId,
        branchCode: t.branch.code,
        branchName: t.branch.name,
        spec: t.specialty ?? 'Personal Trainer',
        bio: t.bio ?? '',
        tags: mergedTags,
        classesTaught,
        price: t.pricePerSession ?? 450000,
        rating: avgRating,
        reviewCount: revs.length,
        latestReview: revs[0] ?? null,
        workStartHour: t.workStartHour,
        workEndHour: t.workEndHour,
        offDays: t.offDays,
        nextSlot: `Nhận lịch ${String(t.workStartHour).padStart(2, '0')}:00–${String(t.workEndHour).padStart(2, '0')}:00`,
      };
    });
    const data = tag && tag !== 'TẤT CẢ' ? mapped.filter((t) => t.tags.includes(tag)) : mapped;
    res.status(200).json({ success: true, data });
    return;
  }

  const enrichedOffline = TRAINERS.filter(
    (t) => !branchIdFilter || t.branchId === branchIdFilter
  ).map((t) => {
    const revs = inMemoryReviews.filter(
      (r) => r.type === 'TRAINER' && r.status === 'PUBLISHED' && r.trainerId === t.id
    );
    const sessions = Array.from(classSessionStore.values()).filter(
      (s) => s.trainerId === t.userId || s.trainerId === t.id
    );
    const classesTaught = Array.from(new Set(sessions.map((s) => s.name)));
    const sched = offlineTrainerScheduleStore.get(t.id) ?? offlineTrainerScheduleStore.get(t.userId);
    const workStartHour = sched?.workStartHour ?? 5;
    const workEndHour = sched?.workEndHour ?? 22;
    const offDays = sched?.offDays ?? [];
    return {
      ...t,
      avatarUrl: null as string | null,
      branchCode: 'Q1-MAIN',
      classesTaught,
      latestReview: revs[0]
        ? {
            memberName: revs[0].memberName,
            rating: revs[0].rating,
            title: revs[0].title,
            content: revs[0].content,
          }
        : null,
      workStartHour,
      workEndHour,
      offDays,
    };
  });
  const data =
    tag && tag !== 'TẤT CẢ' ? enrichedOffline.filter((t) => t.tags.includes(tag)) : enrichedOffline;
  res.status(200).json({ success: true, data });
});

portalRoutes.get('/trainers/:id', async (req: Request, res: Response) => {
  const trainerIdParam = req.params.id;

  if (await isDatabaseReachable()) {
    const trainer = await prisma.trainer.findFirst({
      where: {
        OR: [{ id: trainerIdParam }, { userId: trainerIdParam }],
        isActive: true,
        deletedAt: null,
      },
      include: { user: true, branch: true },
    });
    if (!trainer) {
      res.status(404).json({
        success: false,
        message: 'Không tìm thấy huấn luyện viên.',
        code: 'NOT_FOUND',
      });
      return;
    }

    const [reviews, upcomingSessions, allSessions, completedPtSessions] = await Promise.all([
      prisma.review.findMany({
        where: { trainerId: trainer.id, type: 'TRAINER', status: 'PUBLISHED' },
        include: { member: { include: { user: { select: { fullName: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      prisma.classSession.findMany({
        where: { trainerId: trainer.id, status: 'SCHEDULED', startsAt: { gte: new Date() } },
        include: { gymClass: { include: { category: true } } },
        orderBy: { startsAt: 'asc' },
        take: 8,
      }),
      prisma.classSession.findMany({
        where: { trainerId: trainer.id, status: 'SCHEDULED' },
        include: { gymClass: { include: { category: true } } },
        take: 25,
      }),
      prisma.ptBooking.count({
        where: { trainerId: trainer.id, status: 'COMPLETED' },
      }),
    ]);

    const classMap = new Map<
      string,
      { id: string; name: string; categoryName: string; durationMin: number }
    >();
    for (const s of allSessions) {
      if (!classMap.has(s.gymClass.id)) {
        classMap.set(s.gymClass.id, {
          id: s.gymClass.id,
          name: s.gymClass.name,
          categoryName: s.gymClass.category?.name ?? 'FITNESS',
          durationMin: s.gymClass.durationMin,
        });
      }
    }
    const classesTaught = Array.from(classMap.values());
    const mergedTags = Array.from(
      new Set([
        ...inferTags(trainer.specialty),
        ...classesTaught
          .map((c) => normalizeCategoryTag(c.categoryName))
          .filter((c): c is string => Boolean(c)),
      ])
    );
    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
        : null;

    res.status(200).json({
      success: true,
      data: {
        id: trainer.id,
        userId: trainer.userId,
        name: trainer.user.fullName.toUpperCase(),
        avatarUrl: trainer.user.avatarUrl ?? null,
        branchId: trainer.branchId,
        branchCode: trainer.branch.code,
        branchName: trainer.branch.name,
        branchAddress: trainer.branch.address,
        spec: trainer.specialty ?? 'Personal Trainer',
        bio: trainer.bio ?? '',
        tags: mergedTags,
        classesTaught,
        upcomingClassSessions: upcomingSessions.map((s) => ({
          id: s.id,
          className: s.gymClass.name,
          categoryName: s.gymClass.category?.name ?? 'FITNESS',
          room: s.room ?? 'Studio 01',
          startsAt: s.startsAt,
          bookedCount: s.bookedCount,
          capacity: s.capacity,
        })),
        price: trainer.pricePerSession ?? 450000,
        workStartHour: trainer.workStartHour,
        workEndHour: trainer.workEndHour,
        offDays: trainer.offDays,
        nextSlot: `Nhận lịch ${String(trainer.workStartHour).padStart(2, '0')}:00–${String(trainer.workEndHour).padStart(2, '0')}:00`,
        completedPtSessions,
        rating: avgRating,
        reviewCount: reviews.length,
        reviews: reviews.map((r) => ({
          id: r.id,
          memberName: r.member.user.fullName,
          verifiedBuyer: true,
          rating: r.rating,
          title: r.title,
          content: r.content,
          createdAt: r.createdAt,
        })),
      },
    });
    return;
  }

  const offlineTr = TRAINERS.find((t) => t.id === trainerIdParam || t.userId === trainerIdParam);
  if (!offlineTr) {
    res.status(404).json({
      success: false,
      message: 'Không tìm thấy huấn luyện viên.',
      code: 'NOT_FOUND',
    });
    return;
  }

  const revs = inMemoryReviews.filter(
    (r) => r.type === 'TRAINER' && r.status === 'PUBLISHED' && r.trainerId === offlineTr.id
  );
  const sessions = Array.from(classSessionStore.values()).filter(
    (s) => s.trainerId === offlineTr.userId || s.trainerId === offlineTr.id
  );
  const sched =
    offlineTrainerScheduleStore.get(offlineTr.id) ??
    offlineTrainerScheduleStore.get(offlineTr.userId);
  const workStartHour = sched?.workStartHour ?? 5;
  const workEndHour = sched?.workEndHour ?? 22;
  const offDays = sched?.offDays ?? [];

  res.status(200).json({
    success: true,
    data: {
      id: offlineTr.id,
      userId: offlineTr.userId,
      name: offlineTr.name,
      avatarUrl: null,
      branchId: offlineTr.branchId,
      branchCode: 'Q1-MAIN',
      branchName: offlineTr.branchName,
      branchAddress: '128 Nguyễn Huệ, Quận 1, TP.HCM',
      spec: offlineTr.spec,
      bio: offlineTr.bio,
      tags: offlineTr.tags,
      classesTaught: Array.from(new Set(sessions.map((s) => s.name))).map((name, idx) => ({
        id: `cls_off_${idx}`,
        name,
        categoryName: sessions.find((s) => s.name === name)?.category ?? 'FITNESS',
        durationMin: 60,
      })),
      upcomingClassSessions: sessions.map((s) => ({
        id: s.id,
        className: s.name,
        categoryName: s.category,
        room: s.room,
        startsAt: s.startsAt,
        bookedCount: s.bookedCount,
        capacity: s.capacity,
      })),
      price: offlineTr.price,
      workStartHour,
      workEndHour,
      offDays,
      nextSlot: `Nhận lịch ${String(workStartHour).padStart(2, '0')}:00–${String(workEndHour).padStart(2, '0')}:00`,
      completedPtSessions: 12,
      rating:
        revs.length > 0
          ? Number((revs.reduce((sum, r) => sum + r.rating, 0) / revs.length).toFixed(1))
          : offlineTr.rating,
      reviewCount: revs.length > 0 ? revs.length : offlineTr.reviewCount,
      reviews: revs.map((r) => ({
        id: r.id,
        memberName: r.memberName,
        verifiedBuyer: r.verifiedBuyer,
        rating: r.rating,
        title: r.title,
        content: r.content,
        createdAt: r.createdAt,
      })),
    },
  });
});

portalRoutes.get('/qr-token', authMiddleware, async (req: Request, res: Response) => {
  if (await isDatabaseReachable()) {
    const member = await prisma.member.findUnique({
      where: { userId: req.user!.id },
      select: { qrToken: true },
    });
    if (!member) {
      res.status(404).json({
        success: false,
        message: 'Tài khoản chưa có thẻ hội viên để phát hành mã QR.',
        code: 'MEMBER_NOT_FOUND',
      });
      return;
    }
    const dynamic = generateDynamicQrToken(member.qrToken);
    res.status(200).json({
      success: true,
      data: {
        qrToken: member.qrToken,
        ...dynamic,
      },
    });
    return;
  }

  const base = 'QR-Q1-MEMBER-001';
  res.status(200).json({
    success: true,
    data: {
      qrToken: base,
      ...generateDynamicQrToken(base),
    },
  });
});

portalRoutes.get('/member-overview', authMiddleware, async (req: Request, res: Response) => {
  if (await isDatabaseReachable()) {
    const [user, member, metricLogs] = await Promise.all([
      prisma.user.findUnique({
        where: { id: req.user!.id },
        select: { id: true, fullName: true, email: true, role: true, avatarUrl: true },
      }),
      prisma.member.findUnique({
        where: { userId: req.user!.id },
        include: {
          homeBranch: { select: { id: true, code: true, name: true } },
          memberships: {
            where: { status: 'ACTIVE' },
            include: { plan: true },
            orderBy: { endDate: 'desc' },
            take: 10,
          },
          bookings: {
            where: { status: { in: ['BOOKED', 'WAITLISTED'] } },
            include: {
              classSession: {
                include: { gymClass: true, trainer: { include: { user: true } } },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: 5,
          },
          memberVouchers: {
            where: { status: 'AVAILABLE' },
          },
          _count: {
            select: { checkIns: true, ptBookings: true },
          },
        },
      }),
      prisma.auditLog.findMany({
        where: {
          entityId: req.user!.id,
          entityType: 'BODY_METRIC',
          action: 'BODY_METRIC_LOGGED',
        },
        orderBy: { createdAt: 'desc' },
        take: 2,
      }),
    ]);

    const now = new Date();
    const activeGymMembership =
      member?.memberships.find((m) => m.plan.type !== 'PT_PACK') ?? null;
    const activePtPacks = (member?.memberships ?? []).filter(
      (m) =>
        m.plan.type === 'PT_PACK' &&
        (m.sessionsLeft ?? 0) > 0 &&
        (!m.endDate || m.endDate.getTime() > now.getTime())
    );
    const activePtPrimary = activePtPacks[0] ?? null;
    const totalPtSessionsLeft = activePtPacks.reduce((sum, m) => sum + (m.sessionsLeft ?? 0), 0);

    const weekStart = getVietnamWeekStartDate(now);
    const [reservedPtSessions, upcomingPtRows, weeklyCheckInRows, memberPrefs] = await Promise.all([
      member
        ? prisma.ptBooking.count({
            where: {
              memberId: member.id,
              status: { in: ['PENDING', 'CONFIRMED'] },
              scheduledAt: { gt: now },
            },
          })
        : Promise.resolve(0),
      member
        ? prisma.ptBooking.findMany({
            where: {
              memberId: member.id,
              status: { in: ['PENDING', 'CONFIRMED'] },
              scheduledAt: { gt: now },
            },
            include: {
              trainer: { include: { user: { select: { fullName: true } } } },
              branch: { select: { name: true } },
            },
            orderBy: { scheduledAt: 'asc' },
            take: 5,
          })
        : Promise.resolve([]),
      member
        ? prisma.checkIn.findMany({
            where: {
              memberId: member.id,
              createdAt: { gte: weekStart },
            },
            select: { createdAt: true },
          })
        : Promise.resolve([]),
      loadDbMemberPreferences(member?.id ?? req.user!.id),
    ]);

    const checkedInDaysSet = new Set<number>();
    for (const c of weeklyCheckInRows) {
      checkedInDaysSet.add(getVietnamHourAndDay(c.createdAt).day);
    }

    const parseMetric = (l: (typeof metricLogs)[number] | undefined) => {
      if (!l) return null;
      const payload = (l.afterJson ?? {}) as Record<string, unknown>;
      return {
        date: typeof payload.date === 'string' ? payload.date : l.createdAt.toLocaleDateString('vi-VN'),
        weightKg: typeof payload.weightKg === 'number' ? payload.weightKg : 0,
        bodyFatPct: typeof payload.bodyFatPct === 'number' ? payload.bodyFatPct : 0,
        muscleMassKg: typeof payload.muscleMassKg === 'number' ? payload.muscleMassKg : 0,
        bmi: typeof payload.bmi === 'number' ? payload.bmi : 0,
      };
    };
    const latestMetric = parseMetric(metricLogs[0]);
    const prevMetric = parseMetric(metricLogs[1]);

    const totalPtPackSessions = activePtPacks.reduce(
      (sum, m) => sum + (m.plan.totalSessions ?? 0),
      0
    );

    const daysLeft = activeGymMembership?.endDate
      ? Math.max(0, Math.ceil((activeGymMembership.endDate.getTime() - Date.now()) / 86_400_000))
      : null;
    const dynamicQr = member?.qrToken ? generateDynamicQrToken(member.qrToken) : null;

    res.status(200).json({
      success: true,
      data: {
        user,
        memberId: member?.id ?? null,
        qrToken: member?.qrToken ?? null,
        dynamicQrToken: dynamicQr?.dynamicQrToken ?? null,
        qrExpiresAt: dynamicQr?.qrExpiresAt ?? null,
        homeBranch: member?.homeBranch ?? null,
        activeMembership: activeGymMembership
          ? {
              id: activeGymMembership.id,
              planName: activeGymMembership.plan.name,
              planType: activeGymMembership.plan.type,
              status: activeGymMembership.status,
              startDate: activeGymMembership.startDate,
              endDate: activeGymMembership.endDate,
              daysLeft,
              totalDurationDays: activeGymMembership.plan.durationDays,
              sessionsLeft: activeGymMembership.sessionsLeft,
            }
          : null,
        activePtMembership: activePtPrimary
          ? {
              id: activePtPrimary.id,
              planName:
                activePtPacks.length > 1
                  ? `${activePtPrimary.plan.name} (+${activePtPacks.length - 1} gói PT)`
                  : activePtPrimary.plan.name,
              sessionsLeft: totalPtSessionsLeft,
              reservedSessions: reservedPtSessions,
              bookableSessions: Math.max(0, totalPtSessionsLeft - reservedPtSessions),
              totalSessions: totalPtPackSessions || activePtPrimary.plan.totalSessions,
              endDate: activePtPrimary.endDate,
            }
          : null,
        totalCheckIns: member?._count.checkIns ?? 0,
        totalPtBookings: member?._count.ptBookings ?? 0,
        availableVouchers: member?.memberVouchers.length ?? 0,
        weeklyStreak: {
          checkedInDays: Array.from(checkedInDaysSet),
          weekCount: checkedInDaysSet.size,
          weeklyGoal: memberPrefs.weeklyGoalSessions,
        },
        bodyMetricSummary: latestMetric
          ? {
              latest: latestMetric,
              weightDeltaKg: prevMetric
                ? Number((latestMetric.weightKg - prevMetric.weightKg).toFixed(1))
                : null,
              bodyFatDeltaPct: prevMetric
                ? Number((latestMetric.bodyFatPct - prevMetric.bodyFatPct).toFixed(1))
                : null,
              muscleDeltaKg: prevMetric
                ? Number((latestMetric.muscleMassKg - prevMetric.muscleMassKg).toFixed(1))
                : null,
            }
          : null,
        upcomingPtBookings: upcomingPtRows.map((p) => ({
          id: p.id,
          status: p.status,
          trainerName: p.trainer.user.fullName,
          trainerSpecialty: p.trainer.specialty ?? 'Personal Trainer',
          branchName: p.branch.name,
          scheduledAt: p.scheduledAt,
          durationMin: p.durationMin,
          note: p.note,
        })),
        upcomingBookings: (member?.bookings ?? []).map((b) => ({
          id: b.id,
          status: b.status,
          className: b.classSession.gymClass.name,
          room: b.classSession.room ?? 'Studio 01',
          trainerName: b.classSession.trainer?.user.fullName ?? 'HLV FitCore',
          startsAt: b.classSession.startsAt,
        })),
      },
    });
    return;
  }

  const dynOffline = generateDynamicQrToken('QR-Q1-MEMBER-001');
  const offlinePtPacks = Array.from(membershipStore.values()).filter(
    (m) =>
      m.memberId === req.user!.id &&
      m.status === MembershipStatus.ACTIVE &&
      PLAN_CATALOG.get(m.planId)?.type === PlanType.PT_PACK &&
      (m.sessionsLeft ?? 0) > 0 &&
      (!m.endDate || m.endDate.getTime() > Date.now())
  );
  const offlinePtPrimary = offlinePtPacks[0] ?? null;
  const offlineTotalPtLeft = offlinePtPacks.reduce((sum, m) => sum + (m.sessionsLeft ?? 0), 0);
  const offlineUpcomingPts = Array.from(ptBookingStore.values())
    .filter(
      (b) =>
        b.memberId === req.user!.id &&
        (b.status === 'PENDING' || b.status === 'CONFIRMED') &&
        b.scheduledAt.getTime() > Date.now()
    )
    .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
  const offlineReservedPt = offlineUpcomingPts.length;
  const offlineTotalPtCap = offlinePtPacks.reduce(
    (sum, m) => sum + (PLAN_CATALOG.get(m.planId)?.totalSessions ?? 0),
    0
  );
  const offlineMetrics = progressStore.filter((p) => p.memberId === req.user!.id);
  const offlineLatest = offlineMetrics[0] ?? null;
  const offlinePrev = offlineMetrics[1] ?? null;
  const offlineProfile = inMemoryProfileStore.get(req.user!.id);

  res.status(200).json({
    success: true,
    data: {
      user: req.user,
      memberId: req.user!.id,
      qrToken: 'QR-Q1-MEMBER-001',
      dynamicQrToken: dynOffline.dynamicQrToken,
      qrExpiresAt: dynOffline.qrExpiresAt,
      homeBranch: { id: 'branch_q1', code: 'Q1-MAIN', name: 'Gym Signature — Quận 1' },
      activeMembership: {
        id: 'sub_demo',
        planName: 'Signature Monthly',
        planType: 'MONTHLY',
        status: 'ACTIVE',
        daysLeft: 28,
        totalDurationDays: 30,
        sessionsLeft: null,
      },
      activePtMembership: offlinePtPrimary
        ? {
            id: offlinePtPrimary.id,
            planName:
              offlinePtPacks.length > 1
                ? `${PLAN_CATALOG.get(offlinePtPrimary.planId)?.name ?? 'Gói PT 1:1'} (+${offlinePtPacks.length - 1} gói PT)`
                : (PLAN_CATALOG.get(offlinePtPrimary.planId)?.name ?? 'Gói PT 1:1'),
            sessionsLeft: offlineTotalPtLeft,
            reservedSessions: offlineReservedPt,
            bookableSessions: Math.max(0, offlineTotalPtLeft - offlineReservedPt),
            totalSessions: offlineTotalPtCap || (PLAN_CATALOG.get(offlinePtPrimary.planId)?.totalSessions ?? null),
            endDate: offlinePtPrimary.endDate,
          }
        : null,
      totalCheckIns: 12,
      totalPtBookings: Array.from(ptBookingStore.values()).filter((b) => b.memberId === req.user!.id).length,
      availableVouchers: 2,
      weeklyStreak: {
        checkedInDays: [1, 3],
        weekCount: 2,
        weeklyGoal: offlineProfile?.weeklyGoalSessions ?? 4,
      },
      bodyMetricSummary: offlineLatest
        ? {
            latest: offlineLatest,
            weightDeltaKg: offlinePrev
              ? Number((offlineLatest.weightKg - offlinePrev.weightKg).toFixed(1))
              : null,
            bodyFatDeltaPct: offlinePrev
              ? Number((offlineLatest.bodyFatPct - offlinePrev.bodyFatPct).toFixed(1))
              : null,
            muscleDeltaKg: offlinePrev
              ? Number((offlineLatest.muscleMassKg - offlinePrev.muscleMassKg).toFixed(1))
              : null,
          }
        : null,
      upcomingPtBookings: offlineUpcomingPts.slice(0, 5).map((p) => ({
        id: p.id,
        status: p.status,
        trainerName: p.trainerName,
        trainerSpecialty: p.trainerSpecialty,
        branchName: p.branchName,
        scheduledAt: p.scheduledAt,
        durationMin: p.durationMin,
        note: p.note,
      })),
      upcomingBookings: [],
    },
  });
});

portalRoutes.get('/profile', authMiddleware, async (req: Request, res: Response) => {
  if (await isDatabaseReachable()) {
    const [user, member, latestMetricLog] = await Promise.all([
      prisma.user.findUnique({
        where: { id: req.user!.id },
        select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true, role: true, createdAt: true },
      }),
      prisma.member.findUnique({
        where: { userId: req.user!.id },
        include: {
          homeBranch: { select: { id: true, code: true, name: true, address: true } },
          memberships: {
            include: { plan: true },
            orderBy: { createdAt: 'desc' },
            take: 15,
          },
          checkIns: {
            include: { branch: { select: { name: true } } },
            orderBy: { createdAt: 'desc' },
            take: 30,
          },
        },
      }),
      prisma.auditLog.findFirst({
        where: {
          entityId: req.user!.id,
          entityType: 'BODY_METRIC',
          action: 'BODY_METRIC_LOGGED',
        },
        orderBy: { createdAt: 'desc' },
        select: { afterJson: true },
      }),
    ]);

    if (!user) {
      res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.', code: 'NOT_FOUND' });
      return;
    }

    const preferences = await loadDbMemberPreferences(member?.id ?? user.id);

    const latestWeightKg =
      latestMetricLog &&
      typeof (latestMetricLog.afterJson as Record<string, unknown>)?.weightKg === 'number'
        ? ((latestMetricLog.afterJson as Record<string, unknown>).weightKg as number)
        : null;

    const dynamicQr = member?.qrToken ? generateDynamicQrToken(member.qrToken) : null;

    res.status(200).json({
      success: true,
      data: {
        user,
        member: member
          ? {
              id: member.id,
              qrToken: member.qrToken,
              dynamicQrToken: dynamicQr?.dynamicQrToken ?? member.qrToken,
              qrExpiresAt: dynamicQr?.qrExpiresAt ?? null,
              dateOfBirth: member.dateOfBirth ? member.dateOfBirth.toISOString().slice(0, 10) : null,
              gender: member.gender,
              heightCm: member.heightCm ?? null,
              notes: member.notes,
              status: member.status,
              joinedAt: member.joinedAt,
              homeBranch: member.homeBranch,
            }
          : null,
        preferences,
        latestWeightKg,
        memberships: (member?.memberships ?? []).map((m) => {
          const daysLeft = m.endDate
            ? Math.max(0, Math.ceil((m.endDate.getTime() - Date.now()) / 86_400_000))
            : null;
          const eligibleFreeze =
            m.status === 'ACTIVE' &&
            ((m.plan.durationDays ?? 0) >= 30 ||
              m.plan.type === 'MONTHLY' ||
              m.plan.type === 'QUARTERLY' ||
              m.plan.type === 'YEARLY');
          return {
            id: m.id,
            planName: m.plan.name,
            planType: m.plan.type,
            status: m.status,
            startDate: m.startDate,
            endDate: m.endDate,
            daysLeft,
            sessionsLeft: m.sessionsLeft,
            totalSessions: m.plan.totalSessions,
            durationDays: m.plan.durationDays,
            canFreeze: eligibleFreeze,
            canUnfreeze: m.status === 'FROZEN',
          };
        }),
        checkIns: (member?.checkIns ?? []).map((c) => ({
          id: c.id,
          method: c.method,
          branchName: c.branch.name,
          note: c.note,
          createdAt: c.createdAt,
        })),
      },
    });
    return;
  }

  const saved = inMemoryProfileStore.get(req.user!.id);
  const dynOffline = generateDynamicQrToken('QR-Q1-MEMBER-001');
  const offlineMemberships = Array.from(membershipStore.values())
    .filter((m) => m.memberId === req.user!.id)
    .map((m) => {
      const plan = PLAN_CATALOG.get(m.planId);
      const durationDays = plan?.durationDays ?? null;
      const planType = plan?.type ?? PlanType.MONTHLY;
      const daysLeft = m.endDate
        ? Math.max(0, Math.ceil((m.endDate.getTime() - Date.now()) / 86_400_000))
        : null;
      return {
        id: m.id,
        planName: plan?.name ?? m.planId,
        planType,
        status: m.status,
        startDate: m.startDate,
        endDate: m.endDate,
        daysLeft,
        sessionsLeft: m.sessionsLeft,
        totalSessions: plan?.totalSessions ?? null,
        durationDays,
        canFreeze:
          m.status === MembershipStatus.ACTIVE &&
          ((durationDays ?? 0) >= 30 ||
            planType === PlanType.MONTHLY ||
            planType === PlanType.QUARTERLY ||
            planType === PlanType.YEARLY),
        canUnfreeze: m.status === MembershipStatus.FROZEN,
      };
    });
  const offlineWeight = progressStore.find((p) => p.memberId === req.user!.id)?.weightKg ?? null;

  res.status(200).json({
    success: true,
    data: {
      user: {
        id: req.user!.id,
        fullName: saved?.fullName ?? req.user!.fullName,
        email: req.user!.email,
        phone: saved?.phone ?? '0901234567',
        avatarUrl: saved?.avatarUrl ?? null,
        role: req.user!.role,
      },
      member: {
        id: req.user!.id,
        qrToken: 'QR-Q1-MEMBER-001',
        dynamicQrToken: dynOffline.dynamicQrToken,
        qrExpiresAt: dynOffline.qrExpiresAt,
        dateOfBirth: saved?.dateOfBirth ?? '1998-05-20',
        gender: saved?.gender ?? 'MALE',
        heightCm: saved?.heightCm ?? null,
        notes: saved?.notes ?? '',
        status: 'ACTIVE',
        joinedAt: new Date().toISOString(),
        homeBranch: { id: 'branch_q1', code: 'Q1-MAIN', name: 'Gym Signature — Quận 1', address: 'Quận 1, TP.HCM' },
      },
      preferences: {
        goals: saved?.goals ?? DEFAULT_PREFERENCES.goals,
        emergencyContactName: saved?.emergencyContactName ?? null,
        emergencyContactPhone: saved?.emergencyContactPhone ?? null,
        weeklyGoalSessions: saved?.weeklyGoalSessions ?? 4,
      },
      latestWeightKg: offlineWeight,
      memberships: offlineMemberships,
      checkIns: [],
    },
  });
});

portalRoutes.patch('/profile', authMiddleware, async (req: Request, res: Response) => {
  const parsed = UpdateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Thông tin hồ sơ không hợp lệ.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const phoneClean = parsed.data.phone && parsed.data.phone.trim() !== '' ? parsed.data.phone.trim() : null;
  const genderClean = parsed.data.gender ? parsed.data.gender : null;
  const notesClean = parsed.data.notes && parsed.data.notes.trim() !== '' ? parsed.data.notes.trim() : null;
  let dobDate: Date | null = null;
  if (parsed.data.dateOfBirth && parsed.data.dateOfBirth.trim() !== '') {
    const parsedDate = new Date(parsed.data.dateOfBirth);
    if (Number.isNaN(parsedDate.getTime())) {
      res.status(400).json({
        success: false,
        message: 'Ngày sinh không đúng định dạng YYYY-MM-DD.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    dobDate = parsedDate;
  }

  const avatarUpdate =
    parsed.data.avatarUrl !== undefined
      ? parsed.data.avatarUrl && parsed.data.avatarUrl.trim() !== ''
        ? parsed.data.avatarUrl.trim()
        : null
      : undefined;

  if (await isDatabaseReachable()) {
    const updatedUser = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        fullName: parsed.data.fullName,
        phone: phoneClean,
        ...(avatarUpdate !== undefined ? { avatarUrl: avatarUpdate } : {}),
      },
      select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true, role: true },
    });

    const existingMember = await prisma.member.findUnique({ where: { userId: req.user!.id } });
    let updatedMember = null;
    if (existingMember) {
      updatedMember = await prisma.member.update({
        where: { id: existingMember.id },
        data: {
          gender: genderClean,
          dateOfBirth: dobDate,
          ...(parsed.data.heightCm !== undefined ? { heightCm: parsed.data.heightCm } : {}),
          notes: notesClean,
        },
        include: {
          homeBranch: { select: { id: true, code: true, name: true, address: true } },
        },
      });
    }

    const prevPrefs = await loadDbMemberPreferences(existingMember?.id ?? req.user!.id);
    const nextPrefs: MemberPreferences = {
      goals: parsed.data.goals !== undefined ? parsed.data.goals : prevPrefs.goals,
      emergencyContactName:
        parsed.data.emergencyContactName !== undefined
          ? parsed.data.emergencyContactName && parsed.data.emergencyContactName.trim() !== ''
            ? parsed.data.emergencyContactName.trim()
            : null
          : prevPrefs.emergencyContactName,
      emergencyContactPhone:
        parsed.data.emergencyContactPhone !== undefined
          ? parsed.data.emergencyContactPhone && parsed.data.emergencyContactPhone.trim() !== ''
            ? parsed.data.emergencyContactPhone.trim()
            : null
          : prevPrefs.emergencyContactPhone,
      weeklyGoalSessions:
        parsed.data.weeklyGoalSessions !== undefined
          ? parsed.data.weeklyGoalSessions
          : prevPrefs.weeklyGoalSessions,
    };

    await auditService.log({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      branchId: existingMember?.homeBranchId ?? null,
      action: 'MEMBER_PROFILE_UPDATED',
      entityType: 'MEMBER',
      entityId: existingMember?.id ?? req.user!.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: {
        fullName: parsed.data.fullName,
        phone: phoneClean,
        gender: genderClean,
        ...nextPrefs,
      },
    });

    res.status(200).json({
      success: true,
      data: {
        user: updatedUser,
        member: updatedMember
          ? {
              id: updatedMember.id,
              qrToken: updatedMember.qrToken,
              dateOfBirth: updatedMember.dateOfBirth
                ? updatedMember.dateOfBirth.toISOString().slice(0, 10)
                : null,
              gender: updatedMember.gender,
              heightCm: updatedMember.heightCm ?? null,
              notes: updatedMember.notes,
              status: updatedMember.status,
              joinedAt: updatedMember.joinedAt,
              homeBranch: updatedMember.homeBranch,
            }
          : null,
        preferences: nextPrefs,
      },
    });
    return;
  }

  const prevProfile = inMemoryProfileStore.get(req.user!.id);
  const nextAvatar = avatarUpdate !== undefined ? avatarUpdate : (prevProfile?.avatarUrl ?? null);
  const nextHeight =
    parsed.data.heightCm !== undefined ? parsed.data.heightCm : (prevProfile?.heightCm ?? null);
  const nextGoals = parsed.data.goals !== undefined ? parsed.data.goals : (prevProfile?.goals ?? []);
  const nextEmergencyName =
    parsed.data.emergencyContactName !== undefined
      ? parsed.data.emergencyContactName?.trim() || null
      : (prevProfile?.emergencyContactName ?? null);
  const nextEmergencyPhone =
    parsed.data.emergencyContactPhone !== undefined
      ? parsed.data.emergencyContactPhone?.trim() || null
      : (prevProfile?.emergencyContactPhone ?? null);
  const nextWeeklyGoal =
    parsed.data.weeklyGoalSessions !== undefined
      ? parsed.data.weeklyGoalSessions
      : (prevProfile?.weeklyGoalSessions ?? 4);

  inMemoryProfileStore.set(req.user!.id, {
    fullName: parsed.data.fullName,
    phone: phoneClean,
    gender: genderClean,
    dateOfBirth: dobDate ? dobDate.toISOString().slice(0, 10) : null,
    heightCm: nextHeight,
    notes: notesClean,
    avatarUrl: nextAvatar,
    goals: nextGoals,
    emergencyContactName: nextEmergencyName,
    emergencyContactPhone: nextEmergencyPhone,
    weeklyGoalSessions: nextWeeklyGoal,
  });

  res.status(200).json({
    success: true,
    data: {
      user: {
        id: req.user!.id,
        fullName: parsed.data.fullName,
        email: req.user!.email,
        phone: phoneClean,
        avatarUrl: nextAvatar,
        role: req.user!.role,
      },
      member: {
        id: req.user!.id,
        qrToken: 'QR-Q1-MEMBER-001',
        dateOfBirth: dobDate ? dobDate.toISOString().slice(0, 10) : null,
        gender: genderClean,
        heightCm: nextHeight,
        notes: notesClean,
        status: 'ACTIVE',
      },
      preferences: {
        goals: nextGoals,
        emergencyContactName: nextEmergencyName,
        emergencyContactPhone: nextEmergencyPhone,
        weeklyGoalSessions: nextWeeklyGoal,
      },
    },
  });
});

portalRoutes.post('/memberships/:id/freeze', authMiddleware, async (req: Request, res: Response) => {
  const parsed = MemberFreezeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Lý do bảo lưu không hợp lệ.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }
  const reason = parsed.data.reason ?? 'Hội viên chủ động tạm bảo lưu gói tập trên Member Portal';
  const subId = req.params.id;

  if (await isDatabaseReachable()) {
    const sub = await prisma.membership.findUnique({
      where: { id: subId },
      include: { member: { select: { userId: true } }, plan: true },
    });
    if (!sub) {
      res.status(404).json({ success: false, message: 'Không tìm thấy gói hội viên.', code: 'NOT_FOUND' });
      return;
    }
    if (sub.member.userId !== req.user!.id) {
      res.status(403).json({
        success: false,
        message: 'Bạn không thể thao tác bảo lưu gói tập của hội viên khác.',
        code: 'FORBIDDEN',
      });
      return;
    }
    if (sub.status !== 'ACTIVE') {
      res.status(409).json({
        success: false,
        message: 'Chỉ có thể tạm bảo lưu gói tập đang ở trạng thái ACTIVE.',
        code: 'CONFLICT',
      });
      return;
    }
    const eligible =
      (sub.plan.durationDays ?? 0) >= 30 ||
      sub.plan.type === 'MONTHLY' ||
      sub.plan.type === 'QUARTERLY' ||
      sub.plan.type === 'YEARLY';
    if (!eligible) {
      res.status(422).json({
        success: false,
        message: 'Chỉ hỗ trợ tự bảo lưu cho gói từ 30 ngày trở lên (Tháng / Quý / Năm / Gói PT 12 buổi).',
        code: 'FREEZE_NOT_ELIGIBLE',
      });
      return;
    }

    const updated = await prisma.membership.update({
      where: { id: sub.id },
      data: {
        status: 'FROZEN',
        events: { create: { type: 'FROZEN', reason, actorId: req.user!.id } },
      },
    });

    await auditService.log({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      branchId: sub.branchId,
      action: 'SUBSCRIPTION_FROZEN',
      entityType: 'MEMBERSHIP',
      entityId: sub.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { reason, selfService: true },
    });

    notificationService.createWithDedupe({
      userId: req.user!.id,
      type: NotificationType.MEMBERSHIP_EXPIRING,
      title: `Đã tạm bảo lưu gói ${sub.plan.name}`,
      content: `Gói tập của bạn đã được đóng băng tạm thời (${reason}). Khi quay lại tập, bấm "Mở lại gói" để hệ thống tự động cộng bù số ngày đã nghỉ.`,
      dedupeKey: `self_freeze_${sub.id}_${Date.now()}`,
    });

    res.status(200).json({ success: true, data: updated });
    return;
  }

  const sub = membershipStore.get(subId);
  if (!sub) {
    res.status(404).json({ success: false, message: 'Không tìm thấy gói hội viên.', code: 'NOT_FOUND' });
    return;
  }
  if (sub.memberId !== req.user!.id) {
    res.status(403).json({
      success: false,
      message: 'Bạn không thể thao tác bảo lưu gói tập của hội viên khác.',
      code: 'FORBIDDEN',
    });
    return;
  }
  if (sub.status !== MembershipStatus.ACTIVE) {
    res.status(409).json({
      success: false,
      message: 'Chỉ có thể tạm bảo lưu gói tập đang ở trạng thái ACTIVE.',
      code: 'CONFLICT',
    });
    return;
  }
  const plan = PLAN_CATALOG.get(sub.planId);
  const eligible =
    (plan?.durationDays ?? 0) >= 30 ||
    plan?.type === PlanType.MONTHLY ||
    plan?.type === PlanType.QUARTERLY ||
    plan?.type === PlanType.YEARLY;
  if (!eligible) {
    res.status(422).json({
      success: false,
      message: 'Chỉ hỗ trợ tự bảo lưu cho gói từ 30 ngày trở lên (Tháng / Quý / Năm / Gói PT 12 buổi).',
      code: 'FREEZE_NOT_ELIGIBLE',
    });
    return;
  }

  sub.status = MembershipStatus.FROZEN;
  sub.events.push({ type: SubscriptionEventType.FROZEN, reason, at: new Date() });
  res.status(200).json({ success: true, data: sub });
});

portalRoutes.post('/memberships/:id/unfreeze', authMiddleware, async (req: Request, res: Response) => {
  const reason =
    typeof req.body?.reason === 'string' && req.body.reason.trim().length >= 3
      ? req.body.reason.trim()
      : 'Hội viên chủ động mở lại gói tập trên Member Portal';
  const subId = req.params.id;

  if (await isDatabaseReachable()) {
    const sub = await prisma.membership.findUnique({
      where: { id: subId },
      include: {
        member: { select: { userId: true } },
        plan: true,
        events: {
          where: { type: 'FROZEN' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!sub) {
      res.status(404).json({ success: false, message: 'Không tìm thấy gói hội viên.', code: 'NOT_FOUND' });
      return;
    }
    if (sub.member.userId !== req.user!.id) {
      res.status(403).json({
        success: false,
        message: 'Bạn không thể thao tác mở lại gói tập của hội viên khác.',
        code: 'FORBIDDEN',
      });
      return;
    }
    if (sub.status !== 'FROZEN') {
      res.status(409).json({
        success: false,
        message: 'Chỉ có thể mở lại gói tập đang ở trạng thái FROZEN.',
        code: 'CONFLICT',
      });
      return;
    }

    const now = new Date();
    const frozenAt = sub.events[0]?.createdAt ?? sub.updatedAt;
    const frozenMs = Math.max(0, now.getTime() - frozenAt.getTime());
    const compensatedEndDate = sub.endDate ? new Date(sub.endDate.getTime() + frozenMs) : null;

    const updated = await prisma.membership.update({
      where: { id: sub.id },
      data: {
        status: 'ACTIVE',
        endDate: compensatedEndDate,
        events: { create: { type: 'UNFROZEN', reason, actorId: req.user!.id } },
      },
    });

    await auditService.log({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      branchId: sub.branchId,
      action: 'SUBSCRIPTION_UNFROZEN',
      entityType: 'MEMBERSHIP',
      entityId: sub.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { reason, selfService: true, compensatedEndDate: compensatedEndDate?.toISOString() ?? null },
    });

    notificationService.createWithDedupe({
      userId: req.user!.id,
      type: NotificationType.BOOKING_CONFIRMATION,
      title: `Đã kích hoạt lại gói ${sub.plan.name}`,
      content: `Chào mừng bạn quay trở lại tập luyện! Hệ thống đã tự động cộng bù thời gian bảo lưu vào hạn sử dụng của gói.`,
      dedupeKey: `self_unfreeze_${sub.id}_${Date.now()}`,
    });

    res.status(200).json({ success: true, data: updated });
    return;
  }

  const sub = membershipStore.get(subId);
  if (!sub) {
    res.status(404).json({ success: false, message: 'Không tìm thấy gói hội viên.', code: 'NOT_FOUND' });
    return;
  }
  if (sub.memberId !== req.user!.id) {
    res.status(403).json({
      success: false,
      message: 'Bạn không thể thao tác mở lại gói tập của hội viên khác.',
      code: 'FORBIDDEN',
    });
    return;
  }
  if (sub.status !== MembershipStatus.FROZEN) {
    res.status(409).json({
      success: false,
      message: 'Chỉ có thể mở lại gói tập đang ở trạng thái FROZEN.',
      code: 'CONFLICT',
    });
    return;
  }

  const frozenEvent = [...sub.events].reverse().find((e) => e.type === SubscriptionEventType.FROZEN);
  const frozenMs = frozenEvent ? Math.max(0, Date.now() - frozenEvent.at.getTime()) : 0;
  if (sub.endDate) {
    sub.endDate = new Date(sub.endDate.getTime() + frozenMs);
  }
  sub.status = MembershipStatus.ACTIVE;
  sub.events.push({ type: SubscriptionEventType.UNFROZEN, reason, at: new Date() });
  res.status(200).json({ success: true, data: sub });
});

portalRoutes.get('/pt-bookings', authMiddleware, async (req: Request, res: Response) => {
  if (await isDatabaseReachable()) {
    const member = await prisma.member.findUnique({
      where: { userId: req.user!.id },
      select: { id: true },
    });
    if (!member) {
      res.status(200).json({ success: true, data: [] });
      return;
    }

    const rows = await prisma.ptBooking.findMany({
      where: { memberId: member.id },
      include: {
        trainer: { include: { user: true } },
        branch: { select: { name: true } },
      },
      orderBy: { scheduledAt: 'desc' },
      take: 30,
    });

    const data: PtBookingRecord[] = rows.map((r) => ({
      id: r.id,
      memberId: r.memberId,
      trainerId: r.trainerId,
      trainerName: r.trainer.user.fullName,
      trainerSpecialty: r.trainer.specialty ?? 'Personal Trainer',
      branchId: r.branchId,
      branchName: r.branch.name,
      scheduledAt: r.scheduledAt,
      durationMin: r.durationMin,
      note: r.note,
      status: r.status,
      cancelledAt: r.cancelledAt,
      createdAt: r.createdAt,
    }));

    res.status(200).json({ success: true, data });
    return;
  }

  const data = Array.from(ptBookingStore.values())
    .filter((b) => b.memberId === req.user!.id)
    .sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime());
  res.status(200).json({ success: true, data });
});

portalRoutes.post('/pt-bookings', authMiddleware, async (req: Request, res: Response) => {
  const parsed = CreatePtBookingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Thông tin đặt lịch PT không hợp lệ.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const rawSlots =
    parsed.data.scheduledSlots && parsed.data.scheduledSlots.length > 0
      ? parsed.data.scheduledSlots
      : [parsed.data.scheduledAt!];
  const slotDates = Array.from(new Set(rawSlots.map((s) => new Date(s).toISOString())))
    .map((iso) => new Date(iso))
    .sort((a, b) => a.getTime() - b.getTime());

  const nowMs = Date.now();
  for (let i = 0; i < slotDates.length; i += 1) {
    const slotDate = slotDates[i]!;
    if (Number.isNaN(slotDate.getTime()) || slotDate.getTime() <= nowMs) {
      res.status(422).json({
        success: false,
        message: 'Thời gian đặt lịch PT phải ở trong tương lai.',
        code: 'INVALID_SCHEDULE_TIME',
      });
      return;
    }
    if (i > 0 && slotDate.getTime() - slotDates[i - 1]!.getTime() < 59 * 60_000) {
      res.status(422).json({
        success: false,
        message: 'Các buổi tập trong cùng đợt đặt lịch phải cách nhau tối thiểu 60 phút.',
        code: 'INVALID_SCHEDULE_TIME',
      });
      return;
    }
  }

  if (await isDatabaseReachable()) {
    const [trainer, member] = await Promise.all([
      prisma.trainer.findFirst({
        where: { id: parsed.data.trainerId, isActive: true, deletedAt: null },
        include: { user: true, branch: true },
      }),
      prisma.member.findUnique({
        where: { userId: req.user!.id },
        select: { id: true, homeBranchId: true },
      }),
    ]);
    if (!trainer) {
      res.status(404).json({
        success: false,
        message: 'Không tìm thấy huấn luyện viên đang hoạt động.',
        code: 'TRAINER_NOT_FOUND',
      });
      return;
    }
    if (!member) {
      res.status(404).json({
        success: false,
        message: 'Tài khoản của bạn chưa có hồ sơ hội viên.',
        code: 'MEMBER_NOT_FOUND',
      });
      return;
    }

    const nowDate = new Date();
    const [activePtPacks, upcomingReservedCount] = await Promise.all([
      prisma.membership.findMany({
        where: {
          memberId: member.id,
          status: 'ACTIVE',
          sessionsLeft: { gt: 0 },
          plan: { type: 'PT_PACK' },
          OR: [{ endDate: null }, { endDate: { gt: nowDate } }],
        },
        select: { id: true, sessionsLeft: true },
      }),
      prisma.ptBooking.count({
        where: {
          memberId: member.id,
          status: { in: ['PENDING', 'CONFIRMED'] },
          scheduledAt: { gt: nowDate },
        },
      }),
    ]);
    const totalPtSessionsLeft = activePtPacks.reduce((sum, p) => sum + (p.sessionsLeft ?? 0), 0);
    if (totalPtSessionsLeft <= 0) {
      res.status(422).json({
        success: false,
        message: 'Bạn cần đăng ký Gói PT 1:1 còn buổi hiệu lực để đặt lịch kèm riêng với HLV.',
        code: 'PT_PACK_REQUIRED',
      });
      return;
    }
    const availableBookableSessions = Math.max(0, totalPtSessionsLeft - upcomingReservedCount);
    if (slotDates.length > availableBookableSessions) {
      res.status(422).json({
        success: false,
        message: `Số buổi đặt (${slotDates.length} buổi) vượt quá số buổi PT khả dụng còn lại (${availableBookableSessions} buổi chưa đặt / tổng ${totalPtSessionsLeft} buổi). Vui lòng giảm số buổi hoặc mua thêm gói PT 1:1.`,
        code: 'PT_QUOTA_EXCEEDED',
      });
      return;
    }

    for (const scheduledDate of slotDates) {
      // Check Trainer working hours & off-days in Vietnam timezone (UTC+7)
      const { hour: schedHour, day: schedDay } = getVietnamHourAndDay(scheduledDate);
      if (
        trainer.offDays.includes(schedDay) ||
        schedHour < trainer.workStartHour ||
        schedHour >= trainer.workEndHour
      ) {
        res.status(422).json({
          success: false,
          message: `Khung giờ ${formatVietnamDateTime(scheduledDate)} nằm ngoài lịch làm việc của HLV (${String(trainer.workStartHour).padStart(2, '0')}:00–${String(trainer.workEndHour).padStart(2, '0')}:00) hoặc rơi vào ngày nghỉ của HLV.`,
          code: 'OUTSIDE_TRAINER_HOURS',
        });
        return;
      }

      // Cross-conflict check against Trainer's scheduled Group Classes
      const bookingEnd = new Date(scheduledDate.getTime() + parsed.data.durationMin * 60_000);
      const classConflict = await prisma.classSession.findFirst({
        where: {
          trainerId: trainer.id,
          status: 'SCHEDULED',
          startsAt: { lt: bookingEnd },
          endsAt: { gt: scheduledDate },
        },
        include: { gymClass: { select: { name: true } } },
      });
      if (classConflict) {
        res.status(409).json({
          success: false,
          message: `HLV đang đứng lớp nhóm ${classConflict.gymClass.name} vào khung giờ ${formatVietnamDateTime(scheduledDate)}. Vui lòng chọn giờ khác.`,
          code: 'PT_CLASS_CONFLICT',
        });
        return;
      }

      const windowStart = new Date(scheduledDate.getTime() - 59 * 60_000);
      const windowEnd = new Date(scheduledDate.getTime() + 59 * 60_000);
      const conflict = await prisma.ptBooking.findFirst({
        where: {
          trainerId: trainer.id,
          status: { in: ['PENDING', 'CONFIRMED'] },
          scheduledAt: { gte: windowStart, lte: windowEnd },
        },
      });
      if (conflict) {
        res.status(409).json({
          success: false,
          message: `HLV đã có lịch hẹn vào khung giờ ${formatVietnamDateTime(scheduledDate)}. Vui lòng chọn ngày hoặc giờ khác.`,
          code: 'PT_SLOT_CONFLICT',
        });
        return;
      }
    }

    const createdList = await prisma.$transaction(
      slotDates.map((scheduledDate) =>
        prisma.ptBooking.create({
          data: {
            memberId: member.id,
            trainerId: trainer.id,
            branchId: trainer.branchId,
            scheduledAt: scheduledDate,
            durationMin: parsed.data.durationMin,
            note: parsed.data.note ?? null,
            status: 'PENDING',
          },
        })
      )
    );

    const firstCreated = createdList[0]!;
    const mappedBookings: PtBookingRecord[] = createdList.map((created) => ({
      id: created.id,
      memberId: created.memberId,
      trainerId: created.trainerId,
      trainerName: trainer.user.fullName,
      trainerSpecialty: trainer.specialty ?? 'Personal Trainer',
      branchId: created.branchId,
      branchName: trainer.branch.name,
      scheduledAt: created.scheduledAt,
      durationMin: created.durationMin,
      note: created.note,
      status: created.status,
      cancelledAt: created.cancelledAt,
      createdAt: created.createdAt,
    }));

    notificationService.createWithDedupe({
      userId: trainer.userId,
      type: NotificationType.BOOKING_CONFIRMATION,
      title:
        mappedBookings.length > 1
          ? `Yêu cầu đặt lịch PT định kỳ (${mappedBookings.length} buổi) từ ${req.user!.fullName}`
          : `Yêu cầu đặt lịch PT 1:1 mới từ ${req.user!.fullName}`,
      content:
        mappedBookings.length > 1
          ? `Học viên ${req.user!.fullName} vừa đặt chuỗi ${mappedBookings.length} buổi PT (${parsed.data.durationMin} phút/buổi), bắt đầu từ ${formatVietnamDateTime(slotDates[0]!)}.`
          : `Học viên ${req.user!.fullName} vừa đặt lịch PT lúc ${formatVietnamDateTime(slotDates[0]!)} (${parsed.data.durationMin} phút).`,
      dedupeKey: `pt_req_trainer_${firstCreated.id}`,
    });

    await auditService.log({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      branchId: trainer.branchId,
      action: 'PT_BOOKING_CREATED',
      entityType: 'PT_BOOKING',
      entityId: firstCreated.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: {
        trainerId: trainer.id,
        bookingMode: parsed.data.bookingMode ?? (mappedBookings.length > 1 ? 'WEEKLY' : 'SINGLE'),
        createdCount: mappedBookings.length,
        scheduledAt: slotDates[0]!.toISOString(),
        scheduledSlots: slotDates.map((d) => d.toISOString()),
      },
    });

    res.status(201).json({
      success: true,
      data: {
        ...mappedBookings[0]!,
        createdCount: mappedBookings.length,
        bookings: mappedBookings,
      },
    });
    return;
  }

  const trainer = TRAINERS.find((t) => t.id === parsed.data.trainerId);
  if (!trainer) {
    res.status(404).json({
      success: false,
      message: 'Không tìm thấy huấn luyện viên.',
      code: 'TRAINER_NOT_FOUND',
    });
    return;
  }

  // Offline quota check: if member holds memberships in memory, require an ACTIVE PT_PACK with sufficient sessions
  const userMemberships = Array.from(membershipStore.values()).filter(
    (m) => m.memberId === req.user!.id
  );
  if (userMemberships.length > 0) {
    const activePtPacks = userMemberships.filter(
      (m) =>
        m.status === MembershipStatus.ACTIVE &&
        PLAN_CATALOG.get(m.planId)?.type === PlanType.PT_PACK &&
        (m.sessionsLeft ?? 0) > 0 &&
        (!m.endDate || m.endDate.getTime() > Date.now())
    );
    const totalPtSessionsLeft = activePtPacks.reduce((sum, m) => sum + (m.sessionsLeft ?? 0), 0);
    if (totalPtSessionsLeft <= 0) {
      res.status(422).json({
        success: false,
        message: 'Bạn cần đăng ký Gói PT 1:1 còn buổi hiệu lực để đặt lịch kèm riêng với HLV.',
        code: 'PT_PACK_REQUIRED',
      });
      return;
    }

    const upcomingReservedCount = Array.from(ptBookingStore.values()).filter(
      (b) =>
        b.memberId === req.user!.id &&
        (b.status === 'PENDING' || b.status === 'CONFIRMED') &&
        b.scheduledAt.getTime() > Date.now()
    ).length;
    const availableBookableSessions = Math.max(0, totalPtSessionsLeft - upcomingReservedCount);
    if (slotDates.length > availableBookableSessions) {
      res.status(422).json({
        success: false,
        message: `Số buổi đặt (${slotDates.length} buổi) vượt quá số buổi PT khả dụng còn lại (${availableBookableSessions} buổi chưa đặt / tổng ${totalPtSessionsLeft} buổi). Vui lòng giảm số buổi hoặc mua thêm gói PT 1:1.`,
        code: 'PT_QUOTA_EXCEEDED',
      });
      return;
    }
  }

  // Offline Trainer schedule override & conflict checks for every slot
  const offlineSched =
    offlineTrainerScheduleStore.get(trainer.userId) ?? offlineTrainerScheduleStore.get(trainer.id);
  for (const scheduledDate of slotDates) {
    if (offlineSched) {
      const { hour: schedHour, day: schedDay } = getVietnamHourAndDay(scheduledDate);
      if (
        offlineSched.offDays.includes(schedDay) ||
        schedHour < offlineSched.workStartHour ||
        schedHour >= offlineSched.workEndHour
      ) {
        res.status(422).json({
          success: false,
          message: `Khung giờ ${formatVietnamDateTime(scheduledDate)} nằm ngoài lịch làm việc của HLV (${String(offlineSched.workStartHour).padStart(2, '0')}:00–${String(offlineSched.workEndHour).padStart(2, '0')}:00) hoặc rơi vào ngày nghỉ của HLV.`,
          code: 'OUTSIDE_TRAINER_HOURS',
        });
        return;
      }
    }

    const bookingEnd = new Date(scheduledDate.getTime() + parsed.data.durationMin * 60_000);
    for (const sess of classSessionStore.values()) {
      if (
        (sess.trainerId === trainer.userId || sess.trainerId === trainer.id) &&
        sess.startsAt < bookingEnd &&
        sess.endsAt > scheduledDate
      ) {
        res.status(409).json({
          success: false,
          message: `HLV đang đứng lớp nhóm ${sess.name} vào khung giờ ${formatVietnamDateTime(scheduledDate)}. Vui lòng chọn giờ khác.`,
          code: 'PT_CLASS_CONFLICT',
        });
        return;
      }
    }

    for (const existing of ptBookingStore.values()) {
      if (
        existing.trainerId === trainer.id &&
        (existing.status === 'PENDING' || existing.status === 'CONFIRMED') &&
        Math.abs(existing.scheduledAt.getTime() - scheduledDate.getTime()) < 59 * 60_000
      ) {
        res.status(409).json({
          success: false,
          message: `HLV đã có lịch hẹn vào khung giờ ${formatVietnamDateTime(scheduledDate)}. Vui lòng chọn ngày hoặc giờ khác.`,
          code: 'PT_SLOT_CONFLICT',
        });
        return;
      }
    }
  }

  const createdRecords: PtBookingRecord[] = slotDates.map((scheduledDate, idx) => {
    const rec: PtBookingRecord = {
      id: `ptb_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      memberId: req.user!.id,
      trainerId: trainer.id,
      trainerName: trainer.name,
      trainerSpecialty: trainer.spec,
      branchId: trainer.branchId,
      branchName: trainer.branchName,
      scheduledAt: scheduledDate,
      durationMin: parsed.data.durationMin,
      note: parsed.data.note ?? null,
      status: 'PENDING',
      cancelledAt: null,
      createdAt: new Date(),
    };
    ptBookingStore.set(rec.id, rec);
    return rec;
  });

  const firstRec = createdRecords[0]!;
  notificationService.createWithDedupe({
    userId: trainer.userId,
    type: NotificationType.BOOKING_CONFIRMATION,
    title:
      createdRecords.length > 1
        ? `Yêu cầu đặt lịch PT định kỳ (${createdRecords.length} buổi) từ ${req.user!.fullName}`
        : `Yêu cầu đặt lịch PT 1:1 mới từ ${req.user!.fullName}`,
    content:
      createdRecords.length > 1
        ? `Học viên ${req.user!.fullName} vừa đặt chuỗi ${createdRecords.length} buổi PT (${parsed.data.durationMin} phút/buổi), bắt đầu từ ${formatVietnamDateTime(slotDates[0]!)}.`
        : `Học viên ${req.user!.fullName} vừa đặt lịch PT lúc ${formatVietnamDateTime(slotDates[0]!)} (${parsed.data.durationMin} phút).`,
    dedupeKey: `pt_req_trainer_${firstRec.id}`,
  });

  res.status(201).json({
    success: true,
    data: {
      ...firstRec,
      createdCount: createdRecords.length,
      bookings: createdRecords,
    },
  });
});

portalRoutes.patch('/pt-bookings/:id/cancel', authMiddleware, async (req: Request, res: Response) => {
  const bookingId = req.params.id;

  if (await isDatabaseReachable()) {
    const existing = await prisma.ptBooking.findUnique({
      where: { id: bookingId },
      include: { member: true, trainer: true },
    });
    if (!existing) {
      res.status(404).json({
        success: false,
        message: 'Không tìm thấy lịch hẹn PT.',
        code: 'NOT_FOUND',
      });
      return;
    }
    if (req.user!.role === Role.MEMBER && existing.member.userId !== req.user!.id) {
      res.status(403).json({
        success: false,
        message: 'Bạn không thể hủy lịch hẹn PT của hội viên khác.',
        code: 'FORBIDDEN',
      });
      return;
    }
    if (existing.status === 'CANCELLED' || existing.status === 'COMPLETED') {
      res.status(409).json({
        success: false,
        message: 'Lịch hẹn này đã hoàn tất hoặc đã được hủy trước đó.',
        code: 'INVALID_STATUS',
      });
      return;
    }

    const updated = await prisma.ptBooking.update({
      where: { id: existing.id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });

    await auditService.log({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      branchId: existing.branchId,
      action: 'PT_BOOKING_CANCELLED',
      entityType: 'PT_BOOKING',
      entityId: updated.id,
      outcome: AuditOutcome.SUCCESS,
    });

    await notificationService.createWithDedupe({
      userId: existing.trainer.userId,
      type: NotificationType.BOOKING_CONFIRMATION,
      title: `Học viên đã hủy lịch PT 1:1`,
      content: `${req.user!.fullName} vừa hủy lịch PT lúc ${formatVietnamDateTime(existing.scheduledAt)}.`,
      dedupeKey: `pt_cancel_trainer_${updated.id}`,
    });

    res.status(200).json({ success: true, data: updated });
    return;
  }

  const rec = ptBookingStore.get(bookingId);
  if (!rec) {
    res.status(404).json({
      success: false,
      message: 'Không tìm thấy lịch hẹn PT.',
      code: 'NOT_FOUND',
    });
    return;
  }
  if (req.user!.role === Role.MEMBER && rec.memberId !== req.user!.id) {
    res.status(403).json({
      success: false,
      message: 'Bạn không thể hủy lịch hẹn PT của hội viên khác.',
      code: 'FORBIDDEN',
    });
    return;
  }
  if (rec.status === 'CANCELLED' || rec.status === 'COMPLETED') {
    res.status(409).json({
      success: false,
      message: 'Lịch hẹn này đã hoàn tất hoặc đã được hủy trước đó.',
      code: 'INVALID_STATUS',
    });
    return;
  }

  rec.status = 'CANCELLED';
  rec.cancelledAt = new Date();
  const offlineTrainer = TRAINERS.find((t) => t.id === rec.trainerId);
  if (offlineTrainer) {
    await notificationService.createWithDedupe({
      userId: offlineTrainer.userId,
      type: NotificationType.BOOKING_CONFIRMATION,
      title: `Học viên đã hủy lịch PT 1:1`,
      content: `${req.user!.fullName} vừa hủy lịch PT lúc ${formatVietnamDateTime(new Date(rec.scheduledAt))}.`,
      dedupeKey: `pt_cancel_trainer_${rec.id}`,
    });
  }
  res.status(200).json({ success: true, data: rec });
});

portalRoutes.get('/progress', authMiddleware, async (req: Request, res: Response) => {
  if (await isDatabaseReachable()) {
    const logs = await prisma.auditLog.findMany({
      where: {
        entityId: req.user!.id,
        entityType: 'BODY_METRIC',
        action: 'BODY_METRIC_LOGGED',
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const data: BodyMetricRecord[] = logs.map((l) => {
      const payload = (l.afterJson ?? {}) as Record<string, unknown>;
      return {
        id: l.id,
        memberId: req.user!.id,
        date: typeof payload.date === 'string' ? payload.date : l.createdAt.toLocaleDateString('vi-VN'),
        weightKg: typeof payload.weightKg === 'number' ? payload.weightKg : 0,
        bodyFatPct: typeof payload.bodyFatPct === 'number' ? payload.bodyFatPct : 0,
        muscleMassKg: typeof payload.muscleMassKg === 'number' ? payload.muscleMassKg : 0,
        bmi: typeof payload.bmi === 'number' ? payload.bmi : 0,
        note: typeof payload.note === 'string' ? payload.note : '',
      };
    });
    res.status(200).json({ success: true, data });
    return;
  }

  const data = progressStore.filter((p) => p.memberId === req.user!.id);
  res.status(200).json({ success: true, data });
});

portalRoutes.post('/progress', authMiddleware, async (req: Request, res: Response) => {
  const parsed = BodyMetricSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: 'Chỉ số cơ thể không hợp lệ.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const dateStr = new Date().toLocaleDateString('vi-VN');
  const note = parsed.data.note ?? '';

  if (await isDatabaseReachable()) {
    const memberProfile = await prisma.member.findUnique({
      where: { userId: req.user!.id },
      select: { heightCm: true },
    });
    const heightM = (memberProfile?.heightCm ?? 170) / 100;
    const bmi = Number((parsed.data.weightKg / (heightM * heightM)).toFixed(1));

    const created = await prisma.auditLog.create({
      data: {
        actorId: req.user!.id,
        actorRole: req.user!.role,
        action: 'BODY_METRIC_LOGGED',
        entityType: 'BODY_METRIC',
        entityId: req.user!.id,
        outcome: 'SUCCESS',
        afterJson: {
          date: dateStr,
          weightKg: parsed.data.weightKg,
          bodyFatPct: parsed.data.bodyFatPct,
          muscleMassKg: parsed.data.muscleMassKg,
          bmi,
          note,
        },
      },
    });
    res.status(201).json({
      success: true,
      data: {
        id: created.id,
        memberId: req.user!.id,
        date: dateStr,
        weightKg: parsed.data.weightKg,
        bodyFatPct: parsed.data.bodyFatPct,
        muscleMassKg: parsed.data.muscleMassKg,
        bmi,
        note,
      },
    });
    return;
  }

  const savedHeightCm = inMemoryProfileStore.get(req.user!.id)?.heightCm ?? 170;
  const offlineHeightM = savedHeightCm / 100;
  const bmi = Number((parsed.data.weightKg / (offlineHeightM * offlineHeightM)).toFixed(1));

  const rec: BodyMetricRecord = {
    id: `inb_${Date.now()}`,
    memberId: req.user!.id,
    date: dateStr,
    ...parsed.data,
    bmi,
    note,
  };
  progressStore.unshift(rec);
  res.status(201).json({ success: true, data: rec });
});

portalRoutes.get('/workout-plans', authMiddleware, async (req: Request, res: Response) => {
  if (await isDatabaseReachable()) {
    const member = await prisma.member.findUnique({
      where: { userId: req.user!.id },
      select: { id: true },
    });
    if (!member) {
      res.status(200).json({ success: true, data: [] });
      return;
    }
    const rows = await prisma.workoutPlan.findMany({
      where: { memberId: member.id },
      include: { trainer: { include: { user: { select: { fullName: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    res.status(200).json({
      success: true,
      data: rows.map((w) => ({
        id: w.id,
        trainerId: w.trainerId,
        trainerName: w.trainer.user.fullName,
        title: w.title,
        goal: w.goal,
        schedule: w.schedule,
        exercises: w.exercises,
        notes: w.notes,
        createdAt: w.createdAt,
      })),
    });
    return;
  }

  const data = workoutPlanStore.filter((w) => w.memberId === req.user!.id);
  res.status(200).json({ success: true, data });
});
