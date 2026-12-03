import { z } from 'zod';
import { Router, type Request, type Response } from 'express';
import { AuditOutcome, Role } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';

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
  notes: z.string().trim().max(300, 'Ghi chú sức khỏe tối đa 300 ký tự.').optional().nullable(),
});

const CreatePtBookingSchema = z.object({
  trainerId: z.string().min(1, 'Vui lòng chọn huấn luyện viên.'),
  scheduledAt: z.string().datetime('Thời gian hẹn tập không hợp lệ.'),
  durationMin: z.number().int().min(30).max(120).default(60),
  note: z.string().trim().max(300, 'Ghi chú tối đa 300 ký tự.').optional(),
});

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
    name: 'TRẦN MINH KHÔI',
    branchId: 'branch_q1',
    branchName: 'Gym Signature — Quận 1',
    spec: 'Strength & Hypertrophy • 8 năm KN',
    bio: 'Chuyên gia phát triển cơ bắp và tối ưu sức mạnh nền tảng.',
    tags: ['TĂNG CƠ', 'THỂ HÌNH'],
    price: 450000,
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
    tags: ['GIẢM MỠ', 'CARDIO'],
    price: 450000,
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
    price: 450000,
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

const inMemoryProfileStore = new Map<
  string,
  {
    fullName: string;
    phone: string | null;
    gender: string | null;
    dateOfBirth: string | null;
    notes: string | null;
  }
>();

function inferTags(specialty: string | null): string[] {
  const s = (specialty ?? '').toLowerCase();
  const tags: string[] = [];
  if (s.includes('strength') || s.includes('cơ') || s.includes('hypertrophy')) tags.push('TĂNG CƠ');
  if (s.includes('hiit') || s.includes('fat') || s.includes('cardio')) tags.push('GIẢM MỠ');
  if (s.includes('boxing')) tags.push('BOXING');
  if (s.includes('yoga') || s.includes('phục hồi')) tags.push('PHỤC HỒI');
  return tags.length > 0 ? tags : ['TĂNG CƠ', 'GIẢM MỠ'];
}

export const portalRoutes: Router = Router();

portalRoutes.get('/trainers', async (req: Request, res: Response) => {
  const tag = typeof req.query.tag === 'string' ? req.query.tag : null;

  if (await isDatabaseReachable()) {
    const [rows, ratingGroups] = await Promise.all([
      prisma.trainer.findMany({
        where: { isActive: true, deletedAt: null, branch: { status: 'ACTIVE' } },
        include: { user: true, branch: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.review.groupBy({
        by: ['trainerId'],
        where: { type: 'TRAINER', status: 'PUBLISHED', trainerId: { not: null } },
        _avg: { rating: true },
        _count: { rating: true },
      }),
    ]);

    const ratingMap = new Map<string, { avg: number; count: number }>();
    for (const g of ratingGroups) {
      if (g.trainerId && g._avg.rating !== null) {
        ratingMap.set(g.trainerId, {
          avg: Number(g._avg.rating.toFixed(1)),
          count: g._count.rating,
        });
      }
    }

    const mapped = rows.map((t) => {
      const stats = ratingMap.get(t.id);
      return {
        id: t.id,
        name: t.user.fullName.toUpperCase(),
        branchId: t.branchId,
        branchName: t.branch.name,
        spec: t.specialty ?? 'Personal Trainer',
        bio: t.bio ?? '',
        tags: inferTags(t.specialty),
        price: 450000,
        rating: stats ? stats.avg : null,
        reviewCount: stats ? stats.count : 0,
        nextSlot: 'Linh hoạt theo lịch hẹn 1:1',
      };
    });
    const data = tag && tag !== 'TẤT CẢ' ? mapped.filter((t) => t.tags.includes(tag)) : mapped;
    res.status(200).json({ success: true, data });
    return;
  }

  const data = tag && tag !== 'TẤT CẢ' ? TRAINERS.filter((t) => t.tags.includes(tag)) : TRAINERS;
  res.status(200).json({ success: true, data });
});

portalRoutes.get('/member-overview', authMiddleware, async (req: Request, res: Response) => {
  if (await isDatabaseReachable()) {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { id: true, fullName: true, email: true, role: true },
    });
    const member = await prisma.member.findUnique({
      where: { userId: req.user!.id },
      include: {
        homeBranch: { select: { id: true, code: true, name: true } },
        memberships: {
          where: { status: 'ACTIVE' },
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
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
    });

    const activeMembership = member?.memberships[0] ?? null;
    const daysLeft = activeMembership?.endDate
      ? Math.max(0, Math.ceil((activeMembership.endDate.getTime() - Date.now()) / 86_400_000))
      : null;

    res.status(200).json({
      success: true,
      data: {
        user,
        memberId: member?.id ?? null,
        qrToken: member?.qrToken ?? null,
        homeBranch: member?.homeBranch ?? null,
        activeMembership: activeMembership
          ? {
              id: activeMembership.id,
              planName: activeMembership.plan.name,
              planType: activeMembership.plan.type,
              status: activeMembership.status,
              startDate: activeMembership.startDate,
              endDate: activeMembership.endDate,
              daysLeft,
              sessionsLeft: activeMembership.sessionsLeft,
            }
          : null,
        totalCheckIns: member?._count.checkIns ?? 0,
        totalPtBookings: member?._count.ptBookings ?? 0,
        availableVouchers: member?.memberVouchers.length ?? 0,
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

  res.status(200).json({
    success: true,
    data: {
      user: req.user,
      memberId: req.user!.id,
      qrToken: 'QR-Q1-MEMBER-001',
      homeBranch: { id: 'branch_q1', code: 'Q1-MAIN', name: 'Gym Signature — Quận 1' },
      activeMembership: {
        id: 'sub_demo',
        planName: 'Signature Monthly',
        planType: 'MONTHLY',
        status: 'ACTIVE',
        daysLeft: 28,
        sessionsLeft: null,
      },
      totalCheckIns: 12,
      totalPtBookings: 0,
      availableVouchers: 2,
      upcomingBookings: [],
    },
  });
});

portalRoutes.get('/profile', authMiddleware, async (req: Request, res: Response) => {
  if (await isDatabaseReachable()) {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { id: true, fullName: true, email: true, phone: true, role: true, createdAt: true },
    });
    if (!user) {
      res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.', code: 'NOT_FOUND' });
      return;
    }

    const member = await prisma.member.findUnique({
      where: { userId: user.id },
      include: {
        homeBranch: { select: { id: true, code: true, name: true, address: true } },
        checkIns: {
          include: { branch: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });

    res.status(200).json({
      success: true,
      data: {
        user,
        member: member
          ? {
              id: member.id,
              qrToken: member.qrToken,
              dateOfBirth: member.dateOfBirth ? member.dateOfBirth.toISOString().slice(0, 10) : null,
              gender: member.gender,
              notes: member.notes,
              status: member.status,
              joinedAt: member.joinedAt,
              homeBranch: member.homeBranch,
            }
          : null,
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
  res.status(200).json({
    success: true,
    data: {
      user: {
        id: req.user!.id,
        fullName: saved?.fullName ?? req.user!.fullName,
        email: req.user!.email,
        phone: saved?.phone ?? '0901234567',
        role: req.user!.role,
      },
      member: {
        id: req.user!.id,
        qrToken: 'QR-Q1-MEMBER-001',
        dateOfBirth: saved?.dateOfBirth ?? '1998-05-20',
        gender: saved?.gender ?? 'MALE',
        notes: saved?.notes ?? '',
        status: 'ACTIVE',
        joinedAt: new Date().toISOString(),
        homeBranch: { id: 'branch_q1', code: 'Q1-MAIN', name: 'Gym Signature — Quận 1', address: 'Quận 1, TP.HCM' },
      },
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

  if (await isDatabaseReachable()) {
    const updatedUser = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        fullName: parsed.data.fullName,
        phone: phoneClean,
      },
      select: { id: true, fullName: true, email: true, phone: true, role: true },
    });

    const existingMember = await prisma.member.findUnique({ where: { userId: req.user!.id } });
    let updatedMember = null;
    if (existingMember) {
      updatedMember = await prisma.member.update({
        where: { id: existingMember.id },
        data: {
          gender: genderClean,
          dateOfBirth: dobDate,
          notes: notesClean,
        },
        include: {
          homeBranch: { select: { id: true, code: true, name: true, address: true } },
        },
      });
    }

    await auditService.log({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      branchId: existingMember?.homeBranchId ?? null,
      action: 'MEMBER_PROFILE_UPDATED',
      entityType: 'MEMBER',
      entityId: existingMember?.id ?? req.user!.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { fullName: parsed.data.fullName, phone: phoneClean, gender: genderClean },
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
              notes: updatedMember.notes,
              status: updatedMember.status,
              joinedAt: updatedMember.joinedAt,
              homeBranch: updatedMember.homeBranch,
            }
          : null,
      },
    });
    return;
  }

  inMemoryProfileStore.set(req.user!.id, {
    fullName: parsed.data.fullName,
    phone: phoneClean,
    gender: genderClean,
    dateOfBirth: dobDate ? dobDate.toISOString().slice(0, 10) : null,
    notes: notesClean,
  });

  res.status(200).json({
    success: true,
    data: {
      user: {
        id: req.user!.id,
        fullName: parsed.data.fullName,
        email: req.user!.email,
        phone: phoneClean,
        role: req.user!.role,
      },
      member: {
        id: req.user!.id,
        qrToken: 'QR-Q1-MEMBER-001',
        dateOfBirth: dobDate ? dobDate.toISOString().slice(0, 10) : null,
        gender: genderClean,
        notes: notesClean,
        status: 'ACTIVE',
      },
    },
  });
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

  const scheduledDate = new Date(parsed.data.scheduledAt);
  if (scheduledDate.getTime() <= Date.now()) {
    res.status(422).json({
      success: false,
      message: 'Thời gian đặt lịch PT phải ở trong tương lai.',
      code: 'INVALID_SCHEDULE_TIME',
    });
    return;
  }

  if (await isDatabaseReachable()) {
    const trainer = await prisma.trainer.findFirst({
      where: { id: parsed.data.trainerId, isActive: true, deletedAt: null },
      include: { user: true, branch: true },
    });
    if (!trainer) {
      res.status(404).json({
        success: false,
        message: 'Không tìm thấy huấn luyện viên đang hoạt động.',
        code: 'TRAINER_NOT_FOUND',
      });
      return;
    }

    const member = await prisma.member.findUnique({
      where: { userId: req.user!.id },
      select: { id: true, homeBranchId: true },
    });
    if (!member) {
      res.status(404).json({
        success: false,
        message: 'Tài khoản của bạn chưa có hồ sơ hội viên.',
        code: 'MEMBER_NOT_FOUND',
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
        message: 'HLV đã có lịch hẹn trong khung giờ này. Vui lòng chọn giờ khác.',
        code: 'PT_SLOT_CONFLICT',
      });
      return;
    }

    const created = await prisma.ptBooking.create({
      data: {
        memberId: member.id,
        trainerId: trainer.id,
        branchId: trainer.branchId,
        scheduledAt: scheduledDate,
        durationMin: parsed.data.durationMin,
        note: parsed.data.note ?? null,
        status: 'PENDING',
      },
    });

    await auditService.log({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      branchId: trainer.branchId,
      action: 'PT_BOOKING_CREATED',
      entityType: 'PT_BOOKING',
      entityId: created.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { trainerId: trainer.id, scheduledAt: scheduledDate.toISOString() },
    });

    res.status(201).json({
      success: true,
      data: {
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

  for (const existing of ptBookingStore.values()) {
    if (
      existing.trainerId === trainer.id &&
      (existing.status === 'PENDING' || existing.status === 'CONFIRMED') &&
      Math.abs(existing.scheduledAt.getTime() - scheduledDate.getTime()) < 59 * 60_000
    ) {
      res.status(409).json({
        success: false,
        message: 'HLV đã có lịch hẹn trong khung giờ này. Vui lòng chọn giờ khác.',
        code: 'PT_SLOT_CONFLICT',
      });
      return;
    }
  }

  const rec: PtBookingRecord = {
    id: `ptb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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
  res.status(201).json({ success: true, data: rec });
});

portalRoutes.patch('/pt-bookings/:id/cancel', authMiddleware, async (req: Request, res: Response) => {
  const bookingId = req.params.id;

  if (await isDatabaseReachable()) {
    const existing = await prisma.ptBooking.findUnique({
      where: { id: bookingId },
      include: { member: true },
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

  const bmi = Number((parsed.data.weightKg / (1.76 * 1.76)).toFixed(1));
  const dateStr = new Date().toLocaleDateString('vi-VN');
  const note = parsed.data.note ?? '';

  if (await isDatabaseReachable()) {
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
