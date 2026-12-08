import { AuditOutcome, BookingStatus, NotificationType, Role } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { integrationsService } from '../integrations/integrations.service.js';
import { notificationService } from '../notifications/notification.routes.js';
import {
  formatThreePartNotice,
  normalizeSoftDeleteReason,
  resolveSupportContact,
} from '../../utils/user-notice.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type {
  BatchWeeklyClassSessionInput,
  CreateClassSessionInput,
  CreateGymClassInput,
  UpdateClassSessionInput,
} from './class.schema.js';

export interface GymClassCatalogItem {
  id: string;
  branchId: string;
  branchName: string;
  categoryName: string;
  name: string;
  description: string | null;
  imageUrl?: string | null;
  capacity: number;
  durationMin: number;
  requiresSession: boolean;
  isActive: boolean;
}

export interface ClassSessionRecord {
  id: string;
  branchId: string;
  classId?: string;
  category: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  room: string;
  trainerId: string;
  trainerName: string;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  bookedCount: number;
  status?: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
}

export interface BookingRecord {
  id: string;
  sessionId: string;
  memberId: string;
  status: BookingStatus;
  waitlistPosition: number | null;
  cancelledAt: Date | null;
  attendanceMarkedById: string | null;
  createdAt: Date;
}

export class ClassError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

const now = Date.now();
const hour = 3_600_000;
export const MAX_UPCOMING_CLASS_BOOKINGS = 3;

export const classSessionStore = new Map<string, ClassSessionRecord>([
  [
    'sess_yoga_race',
    {
      id: 'sess_yoga_race',
      branchId: 'branch_q1',
      category: 'YOGA',
      name: 'YOGA FLOW',
      room: 'Phòng 02',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV Võ Đức Anh',
      startsAt: new Date(now + 6 * hour),
      endsAt: new Date(now + 7 * hour),
      capacity: 1,
      bookedCount: 0,
    },
  ],
  [
    'sess_hiit_late',
    {
      id: 'sess_hiit_late',
      branchId: 'branch_q1',
      category: 'HIIT',
      name: 'HIIT BLAST',
      room: 'Phòng 01',
      trainerId: 'usr_trn_other',
      trainerName: 'HLV Jordan Reed',
      startsAt: new Date(now + 1 * hour),
      endsAt: new Date(now + 2 * hour),
      capacity: 20,
      bookedCount: 0,
    },
  ],
  [
    'sess_boxing_1',
    {
      id: 'sess_boxing_1',
      branchId: 'branch_q7',
      category: 'BOXING',
      name: 'BOXING CORE',
      room: 'Studio Q7',
      trainerId: 'usr_trn_q1',
      trainerName: 'HLV Võ Đức Anh',
      startsAt: new Date(now + 10 * hour),
      endsAt: new Date(now + 11 * hour),
      capacity: 18,
      bookedCount: 5,
    },
  ],
]);

export const bookingStore = new Map<string, BookingRecord>();

async function resolveOrCreateMemberId(userId: string, branchId: string): Promise<string> {
  const existing = await prisma.member.findFirst({
    where: { OR: [{ userId }, { id: userId }] },
    select: { id: true },
  });
  if (existing) return existing.id;
  const created = await prisma.member.create({
    data: { userId, homeBranchId: branchId },
    select: { id: true },
  });
  return created.id;
}

export class ClassService {
  async listSessions(branchId?: string | null, category?: string): Promise<ClassSessionRecord[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.classSession.findMany({
        where: {
          status: 'SCHEDULED',
          startsAt: { gte: new Date(Date.now() - 30 * 60_000) },
          ...(branchId ? { branchId } : {}),
        },
        include: {
          gymClass: { include: { category: true } },
          trainer: { include: { user: true } },
        },
        orderBy: { startsAt: 'asc' },
      });

      return rows
        .map((s) => ({
          id: s.id,
          branchId: s.branchId,
          category: s.gymClass.category?.name ?? 'GENERAL',
          name: s.gymClass.name,
          description: s.gymClass.description ?? null,
          imageUrl: s.gymClass.imageUrl ?? null,
          room: s.room ?? 'Studio 01',
          trainerId: s.trainer?.userId ?? '',
          trainerName: s.trainer ? s.trainer.user.fullName : 'HLV FitCore',
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          capacity: s.capacity,
          bookedCount: s.bookedCount,
        }))
        .filter((s) => !category || category === 'ALL' || s.category.toUpperCase() === category.toUpperCase());
    }

    return Array.from(classSessionStore.values()).filter((s) => {
      if ((s.status ?? 'SCHEDULED') !== 'SCHEDULED') return false;
      if (branchId && s.branchId !== branchId) return false;
      if (category && category !== 'ALL' && s.category !== category) return false;
      return true;
    });
  }

  async listMyBookings(actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const member = await prisma.member.findFirst({
        where: { OR: [{ userId: actor.id }, { id: actor.id }] },
        select: { id: true },
      });
      if (!member) return [];

      const rows = await prisma.booking.findMany({
        where: {
          memberId: member.id,
          status: { in: ['BOOKED', 'WAITLISTED'] },
        },
        include: {
          classSession: {
            include: {
              gymClass: true,
              trainer: { include: { user: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      return rows.map((b) => ({
        id: b.id,
        sessionId: b.sessionId,
        memberId: b.memberId,
        status: b.status as BookingStatus,
        waitlistPosition: b.waitlistPosition,
        createdAt: b.createdAt,
        className: b.classSession.gymClass.name,
        room: b.classSession.room ?? 'Studio 01',
        trainerName: b.classSession.trainer?.user.fullName ?? 'HLV FitCore',
        startsAt: b.classSession.startsAt,
        endsAt: b.classSession.endsAt,
      }));
    }

    return Array.from(bookingStore.values())
      .filter(
        (b) =>
          b.memberId === actor.id &&
          (b.status === BookingStatus.BOOKED || b.status === BookingStatus.WAITLISTED)
      )
      .map((b) => {
        const s = classSessionStore.get(b.sessionId);
        return {
          id: b.id,
          sessionId: b.sessionId,
          memberId: b.memberId,
          status: b.status,
          waitlistPosition: b.waitlistPosition,
          createdAt: b.createdAt,
          className: s?.name ?? 'Lớp học',
          room: s?.room ?? 'Studio 01',
          trainerName: s?.trainerName ?? 'HLV FitCore',
          startsAt: s?.startsAt ?? b.createdAt,
          endsAt: s?.endsAt ?? b.createdAt,
        };
      });
  }

  async bookSession(
    sessionId: string,
    actor: AuthenticatedUser,
    onBehalfMemberId?: string
  ): Promise<BookingRecord> {
    if (actor.role === Role.MEMBER && onBehalfMemberId && onBehalfMemberId !== actor.id) {
      throw new ClassError('Hội viên không thể đặt lớp hộ tài khoản khác.', 403, 'FORBIDDEN');
    }

    if (await isDatabaseReachable()) {
      const session = await prisma.classSession.findUnique({ where: { id: sessionId } });
      if (!session) {
        throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
      }

      let memberId: string;
      if (actor.role !== Role.MEMBER && onBehalfMemberId) {
        const foundMember = await prisma.member.findFirst({
          where: { OR: [{ id: onBehalfMemberId }, { userId: onBehalfMemberId }] },
          select: { id: true },
        });
        if (!foundMember) {
          throw new ClassError('Không tìm thấy hồ sơ hội viên để đặt lớp hộ.', 404, 'MEMBER_NOT_FOUND');
        }
        memberId = foundMember.id;
      } else {
        memberId = await resolveOrCreateMemberId(actor.id, session.branchId);
      }
      const existing = await prisma.booking.findUnique({
        where: { memberId_sessionId: { memberId, sessionId } },
      });
      if (existing && existing.status !== 'CANCELLED') {
        throw new ClassError('Bạn đã đặt chỗ cho buổi học này rồi.', 409, 'ALREADY_BOOKED');
      }

      // Guardrails: block overlapping class time slots & cap simultaneous upcoming bookings (anti-hoarding)
      const activeUpcoming = await prisma.booking.findMany({
        where: {
          memberId,
          status: { in: ['BOOKED', 'WAITLISTED'] },
          classSession: {
            status: 'SCHEDULED',
            endsAt: { gt: new Date() },
          },
        },
        include: {
          classSession: { select: { id: true, startsAt: true, endsAt: true } },
        },
      });
      const overlapping = activeUpcoming.find(
        (b) =>
          b.sessionId !== sessionId &&
          b.classSession.startsAt < session.endsAt &&
          b.classSession.endsAt > session.startsAt
      );
      if (overlapping) {
        throw new ClassError(
          'Bạn đã có lịch đặt một lớp học khác trùng khung giờ này.',
          409,
          'TIME_CONFLICT'
        );
      }
      if (activeUpcoming.length >= MAX_UPCOMING_CLASS_BOOKINGS) {
        throw new ClassError(
          `Mỗi hội viên chỉ được giữ chỗ tối đa ${MAX_UPCOMING_CLASS_BOOKINGS} lớp sắp diễn ra cùng lúc để đảm bảo công bằng.`,
          422,
          'MAX_ACTIVE_BOOKINGS_REACHED'
        );
      }

      const result = await prisma.$transaction(async (tx) => {
        const incremented = await tx.classSession.updateMany({
          where: { id: sessionId, bookedCount: { lt: session.capacity } },
          data: { bookedCount: { increment: 1 } },
        });

        if (incremented.count > 0) {
          if (existing) {
            return tx.booking.update({
              where: { id: existing.id },
              data: { status: 'BOOKED', waitlistPosition: null, cancelledAt: null },
            });
          }
          return tx.booking.create({
            data: { memberId, sessionId, status: 'BOOKED' },
          });
        }

        const maxWait = await tx.booking.aggregate({
          where: { sessionId, status: 'WAITLISTED' },
          _max: { waitlistPosition: true },
        });
        const nextPos = (maxWait._max.waitlistPosition ?? 0) + 1;
        if (existing) {
          return tx.booking.update({
            where: { id: existing.id },
            data: { status: 'WAITLISTED', waitlistPosition: nextPos, cancelledAt: null },
          });
        }
        return tx.booking.create({
          data: { memberId, sessionId, status: 'WAITLISTED', waitlistPosition: nextPos },
        });
      });

      return {
        id: result.id,
        sessionId: result.sessionId,
        memberId: result.memberId,
        status: result.status as BookingStatus,
        waitlistPosition: result.waitlistPosition,
        cancelledAt: result.cancelledAt,
        attendanceMarkedById: result.attendanceMarkedById,
        createdAt: result.createdAt,
      };
    }

    const session = classSessionStore.get(sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
    }

    const targetMemberId =
      actor.role !== Role.MEMBER && onBehalfMemberId ? onBehalfMemberId : actor.id;

    const nowTime = Date.now();
    let activeUpcomingCount = 0;
    for (const b of bookingStore.values()) {
      if (b.memberId !== targetMemberId || b.status === BookingStatus.CANCELLED) continue;
      if (b.sessionId === sessionId) {
        throw new ClassError('Bạn đã đặt chỗ cho buổi học này rồi.', 409, 'ALREADY_BOOKED');
      }
      if (b.status === BookingStatus.BOOKED || b.status === BookingStatus.WAITLISTED) {
        const otherSession = classSessionStore.get(b.sessionId);
        if (otherSession && otherSession.status !== 'CANCELLED' && otherSession.endsAt.getTime() > nowTime) {
          if (otherSession.startsAt < session.endsAt && otherSession.endsAt > session.startsAt) {
            throw new ClassError(
              'Bạn đã có lịch đặt một lớp học khác trùng khung giờ này.',
              409,
              'TIME_CONFLICT'
            );
          }
          activeUpcomingCount += 1;
        }
      }
    }
    if (activeUpcomingCount >= MAX_UPCOMING_CLASS_BOOKINGS) {
      throw new ClassError(
        `Mỗi hội viên chỉ được giữ chỗ tối đa ${MAX_UPCOMING_CLASS_BOOKINGS} lớp sắp diễn ra cùng lúc để đảm bảo công bằng.`,
        422,
        'MAX_ACTIVE_BOOKINGS_REACHED'
      );
    }

    const id = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (session.bookedCount < session.capacity) {
      session.bookedCount += 1;
      const booking: BookingRecord = {
        id,
        sessionId,
        memberId: targetMemberId,
        status: BookingStatus.BOOKED,
        waitlistPosition: null,
        cancelledAt: null,
        attendanceMarkedById: null,
        createdAt: new Date(),
      };
      bookingStore.set(id, booking);
      return booking;
    }

    let maxPos = 0;
    for (const b of bookingStore.values()) {
      if (b.sessionId === sessionId && b.status === BookingStatus.WAITLISTED) {
        maxPos = Math.max(maxPos, b.waitlistPosition ?? 0);
      }
    }
    const waitlisted: BookingRecord = {
      id,
      sessionId,
      memberId: targetMemberId,
      status: BookingStatus.WAITLISTED,
      waitlistPosition: maxPos + 1,
      cancelledAt: null,
      attendanceMarkedById: null,
      createdAt: new Date(),
    };
    bookingStore.set(id, waitlisted);
    return waitlisted;
  }

  async cancelBooking(bookingId: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { member: true, classSession: true },
      });
      if (!booking) {
        throw new ClassError('Không tìm thấy lượt đặt lớp.', 404, 'NOT_FOUND');
      }
      if (actor.role === Role.MEMBER && booking.member.userId !== actor.id) {
        throw new ClassError('Bạn không thể hủy lịch đặt của hội viên khác.', 403, 'FORBIDDEN');
      }
      if (booking.status === 'CANCELLED') {
        throw new ClassError('Lượt đặt lớp đã được hủy trước đó.', 409, 'CONFLICT');
      }

      const hoursUntilStart = (booking.classSession.startsAt.getTime() - Date.now()) / hour;
      if (actor.role === Role.MEMBER && hoursUntilStart < 4) {
        throw new ClassError(
          'Chỉ được hủy lớp miễn phí trước giờ bắt đầu tối thiểu 4 tiếng.',
          422,
          'CANCEL_WINDOW_PASSED'
        );
      }

      const wasBooked = booking.status === 'BOOKED';
      const result = await prisma.$transaction(async (tx) => {
        const cancelled = await tx.booking.update({
          where: { id: booking.id },
          data: { status: 'CANCELLED', cancelledAt: new Date(), waitlistPosition: null },
        });

        let promoted = null;
        if (wasBooked) {
          const nextWait = await tx.booking.findFirst({
            where: { sessionId: booking.sessionId, status: 'WAITLISTED' },
            orderBy: { waitlistPosition: 'asc' },
          });
          if (nextWait) {
            promoted = await tx.booking.update({
              where: { id: nextWait.id },
              data: { status: 'BOOKED', waitlistPosition: null },
            });
          } else {
            await tx.classSession.update({
              where: { id: booking.sessionId },
              data: { bookedCount: { decrement: 1 } },
            });
          }
        }
        return { booking: cancelled, promotedBooking: promoted };
      });
      return result;
    }

    const booking = bookingStore.get(bookingId);
    if (!booking) {
      throw new ClassError('Không tìm thấy lượt đặt lớp.', 404, 'NOT_FOUND');
    }
    if (actor.role === Role.MEMBER && booking.memberId !== actor.id) {
      throw new ClassError('Bạn không thể hủy lịch đặt của hội viên khác.', 403, 'FORBIDDEN');
    }
    if (booking.status === BookingStatus.CANCELLED) {
      throw new ClassError('Lượt đặt lớp đã được hủy trước đó.', 409, 'CONFLICT');
    }

    const session = classSessionStore.get(booking.sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học liên kết.', 404, 'NOT_FOUND');
    }

    const hoursUntilStart = (session.startsAt.getTime() - Date.now()) / hour;
    if (actor.role === Role.MEMBER && hoursUntilStart < 4) {
      throw new ClassError(
        'Chỉ được hủy lớp miễn phí trước giờ bắt đầu tối thiểu 4 tiếng.',
        422,
        'CANCEL_WINDOW_PASSED'
      );
    }

    const wasBooked = booking.status === BookingStatus.BOOKED;
    booking.status = BookingStatus.CANCELLED;
    booking.cancelledAt = new Date();

    let promotedBooking: BookingRecord | null = null;
    if (wasBooked) {
      session.bookedCount = Math.max(0, session.bookedCount - 1);

      const waitlisted = Array.from(bookingStore.values())
        .filter((b) => b.sessionId === session.id && b.status === BookingStatus.WAITLISTED)
        .sort((a, b) => (a.waitlistPosition ?? 999) - (b.waitlistPosition ?? 999));

      if (waitlisted.length > 0) {
        promotedBooking = waitlisted[0];
        promotedBooking.status = BookingStatus.BOOKED;
        promotedBooking.waitlistPosition = null;
        session.bookedCount += 1;
      }
    }

    return { booking, promotedBooking };
  }

  async markAttendance(
    bookingId: string,
    status: typeof BookingStatus.ATTENDED | typeof BookingStatus.NO_SHOW,
    actor: AuthenticatedUser
  ) {
    if (await isDatabaseReachable()) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { classSession: { include: { trainer: true } } },
      });
      if (!booking) {
        throw new ClassError('Không tìm thấy lượt đặt lớp.', 404, 'NOT_FOUND');
      }
      const session = booking.classSession;
      if (actor.role === Role.TRAINER && session.trainer?.userId !== actor.id) {
        await auditService.log({
          actorId: actor.id,
          actorRole: actor.role,
          branchId: session.branchId,
          action: 'ATTENDANCE_DENIED_NOT_ASSIGNED_TRAINER',
          entityType: 'BOOKING',
          entityId: bookingId,
          outcome: AuditOutcome.DENIED,
        });
        throw new ClassError('HLV chỉ được điểm danh cho lớp do mình phụ trách.', 403, 'FORBIDDEN');
      }
      if (
        actor.role !== Role.SUPER_ADMIN &&
        actor.role !== Role.TRAINER &&
        !actor.branchIds.includes(session.branchId)
      ) {
        throw new ClassError('Không có quyền điểm danh lớp thuộc chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
      }
      return prisma.booking.update({
        where: { id: booking.id },
        data: { status, attendanceMarkedById: actor.id },
      });
    }

    const booking = bookingStore.get(bookingId);
    if (!booking) {
      throw new ClassError('Không tìm thấy lượt đặt lớp.', 404, 'NOT_FOUND');
    }
    const session = classSessionStore.get(booking.sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
    }

    if (actor.role === Role.TRAINER && session.trainerId !== actor.id) {
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: session.branchId,
        action: 'ATTENDANCE_DENIED_NOT_ASSIGNED_TRAINER',
        entityType: 'BOOKING',
        entityId: bookingId,
        outcome: AuditOutcome.DENIED,
      });
      throw new ClassError('HLV chỉ được điểm danh cho lớp do mình phụ trách.', 403, 'FORBIDDEN');
    }

    if (
      actor.role !== Role.SUPER_ADMIN &&
      actor.role !== Role.TRAINER &&
      !actor.branchIds.includes(session.branchId)
    ) {
      throw new ClassError('Không có quyền điểm danh lớp thuộc chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
    }

    booking.status = status;
    booking.attendanceMarkedById = actor.id;
    return booking;
  }

  private inMemoryCatalog: GymClassCatalogItem[] = [
    {
      id: 'cls_yoga_01',
      branchId: 'branch_q1',
      branchName: 'FitCore Signature — Quận 1',
      categoryName: 'YOGA',
      name: 'YOGA FLOW',
      description: 'Cân bằng hơi thở và kéo giãn cơ chuyên sâu.',
      capacity: 15,
      durationMin: 60,
      requiresSession: false,
      isActive: true,
    },
    {
      id: 'cls_boxing_01',
      branchId: 'branch_q7',
      branchName: 'FitCore Signature — Phú Mỹ Hưng Q7',
      categoryName: 'BOXING',
      name: 'BOXING CORE',
      description: 'Đốt mỡ toàn thân cường độ cao kết hợp kỹ thuật đấm.',
      capacity: 18,
      durationMin: 60,
      requiresSession: false,
      isActive: true,
    },
  ];

  async listCatalog(branchId?: string | null): Promise<GymClassCatalogItem[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.gymClass.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          ...(branchId && branchId !== 'ALL' ? { branchId } : {}),
        },
        include: {
          category: { select: { name: true } },
          branch: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      return rows.map((c) => ({
        id: c.id,
        branchId: c.branchId,
        branchName: c.branch.name,
        categoryName: c.category?.name ?? 'GENERAL',
        name: c.name,
        description: c.description,
        imageUrl: c.imageUrl ?? null,
        capacity: c.capacity,
        durationMin: c.durationMin,
        requiresSession: c.requiresSession,
        isActive: c.isActive,
      }));
    }

    return this.inMemoryCatalog.filter(
      (c) => c.isActive && (!branchId || branchId === 'ALL' || c.branchId === branchId)
    );
  }

  async createGymClass(
    input: CreateGymClassInput,
    actor: AuthenticatedUser
  ): Promise<GymClassCatalogItem> {
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(input.branchId)) {
      throw new ClassError(
        'Không có quyền tạo môn học cho chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }

    const catName = input.categoryName.trim().toUpperCase();

    if (await isDatabaseReachable()) {
      const branch = await prisma.branch.findUnique({ where: { id: input.branchId } });
      if (!branch || branch.deletedAt) {
        throw new ClassError('Không tìm thấy chi nhánh.', 404, 'BRANCH_NOT_FOUND');
      }

      const category = await prisma.classCategory.upsert({
        where: { name: catName },
        create: { name: catName, isActive: true },
        update: { isActive: true },
      });

      const created = await prisma.gymClass.create({
        data: {
          branchId: input.branchId,
          categoryId: category.id,
          name: input.name.trim(),
          description: input.description?.trim() || null,
          imageUrl: input.imageUrl?.trim() || null,
          capacity: input.capacity,
          durationMin: input.durationMin,
          requiresSession: input.requiresSession,
          isActive: true,
        },
        include: {
          branch: { select: { name: true } },
          category: { select: { name: true } },
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: input.branchId,
        action: 'CLASS_CATALOG_CREATED',
        entityType: 'GYM_CLASS',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { name: created.name, category: catName, capacity: created.capacity },
      });

      return {
        id: created.id,
        branchId: created.branchId,
        branchName: created.branch.name,
        categoryName: created.category?.name ?? catName,
        name: created.name,
        description: created.description,
        imageUrl: created.imageUrl ?? null,
        capacity: created.capacity,
        durationMin: created.durationMin,
        requiresSession: created.requiresSession,
        isActive: created.isActive,
      };
    }

    const item: GymClassCatalogItem = {
      id: `cls_${Date.now()}`,
      branchId: input.branchId,
      branchName: input.branchId === 'branch_q7' ? 'FitCore Q7' : 'FitCore Quận 1',
      categoryName: catName,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      imageUrl: input.imageUrl?.trim() || null,
      capacity: input.capacity,
      durationMin: input.durationMin,
      requiresSession: input.requiresSession,
      isActive: true,
    };
    this.inMemoryCatalog.unshift(item);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: input.branchId,
      action: 'CLASS_CATALOG_CREATED',
      entityType: 'GYM_CLASS',
      entityId: item.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { name: item.name, category: catName },
    });

    return item;
  }

  private async assertNoScheduleConflict(params: {
    branchId: string;
    room: string;
    trainerId?: string | null;
    trainerUserId?: string | null;
    startsAt: Date;
    endsAt: Date;
    excludeSessionId?: string;
    useDb: boolean;
  }): Promise<void> {
    const normRoom = params.room.trim().toLowerCase();
    if (params.useDb) {
      const roomConflict = await prisma.classSession.findFirst({
        where: {
          branchId: params.branchId,
          status: 'SCHEDULED',
          ...(params.excludeSessionId ? { id: { not: params.excludeSessionId } } : {}),
          room: { equals: params.room.trim(), mode: 'insensitive' },
          startsAt: { lt: params.endsAt },
          endsAt: { gt: params.startsAt },
        },
        include: { gymClass: { select: { name: true } } },
      });
      if (roomConflict) {
        throw new ClassError(
          `Phòng "${params.room.trim()}" đã có lớp "${roomConflict.gymClass.name}" trong khung giờ này.`,
          409,
          'ROOM_CONFLICT'
        );
      }

      if (params.trainerId) {
        const trainerClassConflict = await prisma.classSession.findFirst({
          where: {
            trainerId: params.trainerId,
            status: 'SCHEDULED',
            ...(params.excludeSessionId ? { id: { not: params.excludeSessionId } } : {}),
            startsAt: { lt: params.endsAt },
            endsAt: { gt: params.startsAt },
          },
          include: { gymClass: { select: { name: true } } },
        });
        if (trainerClassConflict) {
          throw new ClassError(
            `HLV đã có lịch dạy lớp "${trainerClassConflict.gymClass.name}" trong khung giờ này.`,
            409,
            'TRAINER_CONFLICT'
          );
        }

        const ptConflict = await prisma.ptBooking.findFirst({
          where: {
            trainerId: params.trainerId,
            status: 'CONFIRMED',
            scheduledAt: {
              gte: new Date(params.startsAt.getTime() - 59 * 60_000),
              lt: params.endsAt,
            },
          },
        });
        if (ptConflict) {
          throw new ClassError(
            'HLV đã có lịch dạy PT 1:1 (CONFIRMED) trong khung giờ này.',
            409,
            'TRAINER_CONFLICT'
          );
        }
      }
      return;
    }

    for (const s of classSessionStore.values()) {
      if (params.excludeSessionId && s.id === params.excludeSessionId) continue;
      const overlaps = s.startsAt < params.endsAt && s.endsAt > params.startsAt;
      if (!overlaps) continue;
      if (s.branchId === params.branchId && s.room.trim().toLowerCase() === normRoom) {
        throw new ClassError(
          `Phòng "${params.room.trim()}" đã có lớp "${s.name}" trong khung giờ này.`,
          409,
          'ROOM_CONFLICT'
        );
      }
      if (
        params.trainerUserId &&
        s.trainerId === params.trainerUserId
      ) {
        throw new ClassError(
          `HLV đã có lịch dạy lớp "${s.name}" trong khung giờ này.`,
          409,
          'TRAINER_CONFLICT'
        );
      }
    }
  }

  async createSession(
    input: CreateClassSessionInput,
    actor: AuthenticatedUser
  ): Promise<ClassSessionRecord> {
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(input.branchId)) {
      throw new ClassError(
        'Không có quyền xếp lịch buổi học cho chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }

    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
      throw new ClassError(
        'Thời gian kết thúc phải sau thời gian bắt đầu.',
        400,
        'INVALID_TIME_RANGE'
      );
    }

    if (await isDatabaseReachable()) {
      const gymClass = await prisma.gymClass.findUnique({
        where: { id: input.classId },
        include: { category: { select: { name: true } } },
      });
      if (!gymClass || gymClass.deletedAt) {
        throw new ClassError('Không tìm thấy môn học.', 404, 'CLASS_NOT_FOUND');
      }

      let resolvedTrainerId: string | null = null;
      let resolvedTrainerUserId = '';
      let resolvedTrainerName = 'HLV FitCore';

      if (input.trainerId && input.trainerId.trim()) {
        const trainer = await prisma.trainer.findFirst({
          where: { OR: [{ id: input.trainerId.trim() }, { userId: input.trainerId.trim() }] },
          include: { user: { select: { fullName: true } } },
        });
        if (!trainer) {
          throw new ClassError('Không tìm thấy Huấn luyện viên đã chọn.', 404, 'TRAINER_NOT_FOUND');
        }
        resolvedTrainerId = trainer.id;
        resolvedTrainerUserId = trainer.userId;
        resolvedTrainerName = trainer.user.fullName;
      }

      await this.assertNoScheduleConflict({
        branchId: input.branchId,
        room: input.room,
        trainerId: resolvedTrainerId,
        trainerUserId: resolvedTrainerUserId || null,
        startsAt,
        endsAt,
        useDb: true,
      });

      const created = await prisma.classSession.create({
        data: {
          branchId: input.branchId,
          classId: gymClass.id,
          trainerId: resolvedTrainerId,
          room: input.room.trim(),
          startsAt,
          endsAt,
          capacity: input.capacity,
          bookedCount: 0,
          status: 'SCHEDULED',
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: input.branchId,
        action: 'CLASS_SESSION_CREATED',
        entityType: 'CLASS_SESSION',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { className: gymClass.name, room: created.room, startsAt: created.startsAt },
      });

      return {
        id: created.id,
        branchId: created.branchId,
        category: gymClass.category?.name ?? 'GENERAL',
        name: gymClass.name,
        room: created.room ?? input.room.trim(),
        trainerId: resolvedTrainerUserId,
        trainerName: resolvedTrainerName,
        startsAt: created.startsAt,
        endsAt: created.endsAt,
        capacity: created.capacity,
        bookedCount: created.bookedCount,
      };
    }

    const offlineTrainerId = input.trainerId?.trim() || 'usr_trn_q1';
    await this.assertNoScheduleConflict({
      branchId: input.branchId,
      room: input.room,
      trainerUserId: offlineTrainerId,
      startsAt,
      endsAt,
      useDb: false,
    });

    const catItem = this.inMemoryCatalog.find((c) => c.id === input.classId);
    const rec: ClassSessionRecord = {
      id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      branchId: input.branchId,
      category: catItem?.categoryName ?? 'GENERAL',
      name: catItem?.name ?? 'LỚP TẬP FITCORE',
      room: input.room.trim(),
      trainerId: offlineTrainerId,
      trainerName: 'HLV FitCore',
      startsAt,
      endsAt,
      capacity: input.capacity,
      bookedCount: 0,
    };
    classSessionStore.set(rec.id, rec);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: input.branchId,
      action: 'CLASS_SESSION_CREATED',
      entityType: 'CLASS_SESSION',
      entityId: rec.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { className: rec.name, room: rec.room },
    });

    return rec;
  }

  async createBatchWeeklySessions(
    input: BatchWeeklyClassSessionInput,
    actor: AuthenticatedUser
  ): Promise<{ createdCount: number; sessions: ClassSessionRecord[] }> {
    const baseStart = new Date(input.startsAt);
    const baseEnd = new Date(input.endsAt);
    if (Number.isNaN(baseStart.getTime()) || Number.isNaN(baseEnd.getTime()) || baseEnd <= baseStart) {
      throw new ClassError('Thời gian kết thúc phải sau thời gian bắt đầu.', 400, 'INVALID_TIME_RANGE');
    }

    const created: ClassSessionRecord[] = [];
    for (let w = 0; w < input.weeks; w++) {
      const offsetMs = w * 7 * 86_400_000;
      const sess = await this.createSession(
        {
          branchId: input.branchId,
          classId: input.classId,
          trainerId: input.trainerId,
          room: input.room,
          startsAt: new Date(baseStart.getTime() + offsetMs).toISOString(),
          endsAt: new Date(baseEnd.getTime() + offsetMs).toISOString(),
          capacity: input.capacity,
        },
        actor
      );
      created.push(sess);
    }
    return { createdCount: created.length, sessions: created };
  }

  async updateSession(
    sessionId: string,
    input: UpdateClassSessionInput,
    actor: AuthenticatedUser
  ): Promise<ClassSessionRecord> {
    if (await isDatabaseReachable()) {
      const existing = await prisma.classSession.findUnique({
        where: { id: sessionId },
        include: {
          gymClass: { include: { category: { select: { name: true } } } },
          trainer: { include: { user: { select: { id: true, fullName: true } } } },
        },
      });
      if (!existing || existing.status === 'CANCELLED') {
        throw new ClassError('Không tìm thấy buổi học đang mở.', 404, 'NOT_FOUND');
      }
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(existing.branchId)) {
        throw new ClassError('Không có quyền sửa buổi học của chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
      }

      const nextStartsAt = input.startsAt ? new Date(input.startsAt) : existing.startsAt;
      const nextEndsAt = input.endsAt ? new Date(input.endsAt) : existing.endsAt;
      if (nextEndsAt <= nextStartsAt) {
        throw new ClassError('Thời gian kết thúc phải sau thời gian bắt đầu.', 400, 'INVALID_TIME_RANGE');
      }
      const nextRoom = input.room ? input.room.trim() : (existing.room ?? 'Studio 01');
      let nextTrainerId = existing.trainerId;
      let nextTrainerUserId = existing.trainer?.user.id ?? '';
      let nextTrainerName = existing.trainer?.user.fullName ?? 'HLV FitCore';

      if (input.trainerId !== undefined) {
        if (!input.trainerId) {
          nextTrainerId = null;
          nextTrainerUserId = '';
          nextTrainerName = 'HLV FitCore';
        } else {
          const tr = await prisma.trainer.findFirst({
            where: { OR: [{ id: input.trainerId.trim() }, { userId: input.trainerId.trim() }] },
            include: { user: { select: { id: true, fullName: true } } },
          });
          if (!tr) {
            throw new ClassError('Không tìm thấy HLV được phân công.', 404, 'TRAINER_NOT_FOUND');
          }
          nextTrainerId = tr.id;
          nextTrainerUserId = tr.user.id;
          nextTrainerName = tr.user.fullName;
        }
      }

      await this.assertNoScheduleConflict({
        branchId: existing.branchId,
        room: nextRoom,
        trainerId: nextTrainerId,
        trainerUserId: nextTrainerUserId || null,
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
        excludeSessionId: existing.id,
        useDb: true,
      });

      const updated = await prisma.classSession.update({
        where: { id: existing.id },
        data: {
          trainerId: nextTrainerId,
          room: nextRoom,
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
          ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: existing.branchId,
        action: 'CLASS_SESSION_UPDATED',
        entityType: 'CLASS_SESSION',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { room: nextRoom, trainerId: nextTrainerId, startsAt: nextStartsAt },
      });

      return {
        id: updated.id,
        branchId: updated.branchId,
        category: existing.gymClass.category?.name ?? 'GENERAL',
        name: existing.gymClass.name,
        room: updated.room ?? nextRoom,
        trainerId: nextTrainerUserId,
        trainerName: nextTrainerName,
        startsAt: updated.startsAt,
        endsAt: updated.endsAt,
        capacity: updated.capacity,
        bookedCount: updated.bookedCount,
      };
    }

    const session = classSessionStore.get(sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(session.branchId)) {
      throw new ClassError('Không có quyền sửa buổi học của chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
    }

    const nextStartsAt = input.startsAt ? new Date(input.startsAt) : session.startsAt;
    const nextEndsAt = input.endsAt ? new Date(input.endsAt) : session.endsAt;
    if (nextEndsAt <= nextStartsAt) {
      throw new ClassError('Thời gian kết thúc phải sau thời gian bắt đầu.', 400, 'INVALID_TIME_RANGE');
    }
    const nextRoom = input.room ? input.room.trim() : session.room;
    const nextTrainerId = input.trainerId !== undefined ? (input.trainerId?.trim() || '') : session.trainerId;

    await this.assertNoScheduleConflict({
      branchId: session.branchId,
      room: nextRoom,
      trainerUserId: nextTrainerId || null,
      startsAt: nextStartsAt,
      endsAt: nextEndsAt,
      excludeSessionId: session.id,
      useDb: false,
    });

    session.room = nextRoom;
    session.trainerId = nextTrainerId;
    session.startsAt = nextStartsAt;
    session.endsAt = nextEndsAt;
    if (input.capacity !== undefined) session.capacity = input.capacity;

    return session;
  }

  async softDeleteGymClass(
    classId: string,
    actor: AuthenticatedUser,
    rawReason?: unknown
  ): Promise<{ id: string; deleted: boolean; message: string }> {
    const reason = normalizeSoftDeleteReason(
      rawReason,
      'Ngưng mở môn học theo kế hoạch đào tạo chi nhánh'
    );

    if (await isDatabaseReachable()) {
      const existing = await prisma.gymClass.findFirst({
        where: { id: classId, deletedAt: null },
      });
      if (!existing) {
        throw new ClassError('Không tìm thấy môn học cần xóa.', 404, 'NOT_FOUND');
      }
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(existing.branchId)) {
        throw new ClassError(
          'Không có quyền xóa môn học của chi nhánh khác.',
          403,
          'FORBIDDEN_BRANCH_SCOPE'
        );
      }

      const upcomingCount = await prisma.classSession.count({
        where: {
          classId: existing.id,
          status: 'SCHEDULED',
          startsAt: { gt: new Date() },
        },
      });
      if (upcomingCount > 0) {
        throw new ClassError(
          `Không thể khóa môn học "${existing.name}" vì đang có ${upcomingCount} ca dạy sắp diễn ra. Vui lòng hủy các ca dạy tương lai trước.`,
          409,
          'CLASS_HAS_UPCOMING_SESSIONS'
        );
      }

      await prisma.gymClass.update({
        where: { id: existing.id },
        data: { isActive: false, deletedAt: new Date() },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: existing.branchId,
        action: 'GYM_CLASS_SOFT_DELETED',
        entityType: 'GYM_CLASS',
        entityId: existing.id,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { name: existing.name, isActive: existing.isActive },
        afterJson: { isActive: false, deletedAt: new Date().toISOString(), reason },
      });

      return {
        id: existing.id,
        deleted: true,
        message: `Đã khóa & tạm ngưng môn học "${existing.name}" thành công.`,
      };
    }

    const found = this.inMemoryCatalog.find((c) => c.id === classId && c.isActive);
    if (!found) {
      throw new ClassError('Không tìm thấy môn học cần khóa.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(found.branchId)) {
      throw new ClassError(
        'Không có quyền khóa môn học của chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }

    const now = Date.now();
    const upcomingCount = Array.from(classSessionStore.values()).filter(
      (s) =>
        (s.classId === found.id || s.name.toLowerCase() === found.name.toLowerCase()) &&
        (s.status ?? 'SCHEDULED') === 'SCHEDULED' &&
        s.startsAt.getTime() > now
    ).length;
    if (upcomingCount > 0) {
      throw new ClassError(
        `Không thể khóa môn học "${found.name}" vì đang có ${upcomingCount} ca dạy sắp diễn ra. Vui lòng hủy các ca dạy tương lai trước.`,
        409,
        'CLASS_HAS_UPCOMING_SESSIONS'
      );
    }

    found.isActive = false;
    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: found.branchId,
      action: 'GYM_CLASS_SOFT_DELETED',
      entityType: 'GYM_CLASS',
      entityId: found.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { isActive: false, reason },
    });
    return {
      id: found.id,
      deleted: true,
      message: `Đã khóa & tạm ngưng môn học "${found.name}" thành công.`,
    };
  }

  async cancelSession(
    sessionId: string,
    actor: AuthenticatedUser,
    rawReason?: unknown
  ): Promise<{ id: string; status: 'CANCELLED'; notifiedCount: number }> {
    const reason = normalizeSoftDeleteReason(
      rawReason,
      'Điều chỉnh lịch vận hành phòng tập / HLV đột xuất'
    );
    const resolution =
      'Lượt đặt chỗ của bạn đã được hủy miễn phí (không bị trừ buổi tập). Bạn có thể chọn ngay khung giờ khác tại mục Lịch lớp học (/member/classes) hoặc gọi Hotline để Lễ tân hỗ trợ xếp lớp.';

    if (await isDatabaseReachable()) {
      const session = await prisma.classSession.findUnique({
        where: { id: sessionId },
        include: { gymClass: { select: { name: true } } },
      });
      if (!session) {
        throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
      }
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(session.branchId)) {
        throw new ClassError(
          'Không có quyền hủy buổi học của chi nhánh khác.',
          403,
          'FORBIDDEN_BRANCH_SCOPE'
        );
      }
      if (session.status === 'CANCELLED') {
        throw new ClassError('Buổi học này đã được hủy trước đó.', 409, 'CONFLICT');
      }

      const contact = await resolveSupportContact(session.branchId, 'MEMBER');
      const noticeContent = formatThreePartNotice({
        summary: `Lớp ${session.gymClass.name} (${session.room ?? 'Studio'}) đã được tạm hủy bởi Ban Quản lý.`,
        reason,
        contact,
        resolution,
      });

      const affectedMembers = await prisma.$transaction(async (tx) => {
        await tx.classSession.update({
          where: { id: session.id },
          data: { status: 'CANCELLED' },
        });

        const activeBookings = await tx.booking.findMany({
          where: {
            sessionId: session.id,
            status: { in: ['BOOKED', 'WAITLISTED'] },
          },
          include: {
            member: {
              include: {
                user: { select: { id: true, fullName: true, email: true, phone: true } },
              },
            },
          },
        });

        if (activeBookings.length > 0) {
          await tx.booking.updateMany({
            where: { id: { in: activeBookings.map((b) => b.id) } },
            data: { status: 'CANCELLED', cancelledAt: new Date() },
          });

          await tx.notification.createMany({
            data: activeBookings.map((b) => ({
              userId: b.member.userId,
              type: 'CLASS_REMINDER',
              title: `Buổi học ${session.gymClass.name} đã tạm hủy`,
              content: noticeContent,
            })),
          });
        }

        return activeBookings.map((b) => b.member.user);
      });

      const notifiedCount = affectedMembers.length;
      for (const mUser of affectedMembers) {
        void integrationsService.notifyScheduleUpdate({
          email: mUser.email,
          phone: mUser.phone,
          fullName: mUser.fullName,
          title: `Buổi học ${session.gymClass.name} đã tạm hủy`,
          message: noticeContent,
          eventKey: `class_cancel_${session.id}_${mUser.id}`,
        });
      }

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: session.branchId,
        action: 'CLASS_SESSION_CANCELLED',
        entityType: 'CLASS_SESSION',
        entityId: session.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { notifiedCount, reason },
      });

      return { id: session.id, status: 'CANCELLED', notifiedCount };
    }

    const session = classSessionStore.get(sessionId);
    if (!session) {
      throw new ClassError('Không tìm thấy buổi học.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(session.branchId)) {
      throw new ClassError(
        'Không có quyền hủy buổi học của chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }
    if (session.status === 'CANCELLED') {
      throw new ClassError('Buổi học này đã được hủy trước đó.', 409, 'CONFLICT');
    }

    // Soft-cancel in memory (never hard-delete session record)
    session.status = 'CANCELLED';
    const contact = await resolveSupportContact(session.branchId, 'MEMBER');
    const noticeContent = formatThreePartNotice({
      summary: `Lớp ${session.name} (${session.room}) đã được tạm hủy bởi Ban Quản lý.`,
      reason,
      contact,
      resolution,
    });

    let notifiedCount = 0;
    for (const b of bookingStore.values()) {
      if (
        b.sessionId === sessionId &&
        (b.status === BookingStatus.BOOKED || b.status === BookingStatus.WAITLISTED)
      ) {
        b.status = BookingStatus.CANCELLED;
        b.cancelledAt = new Date();
        notifiedCount += 1;
        notificationService.createWithDedupe({
          userId: b.memberId,
          type: NotificationType.CLASS_REMINDER,
          title: `Buổi học ${session.name} đã tạm hủy`,
          content: noticeContent,
          dedupeKey: `class_cancel_${session.id}_${b.memberId}`,
        });
      }
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: session.branchId,
      action: 'CLASS_SESSION_CANCELLED',
      entityType: 'CLASS_SESSION',
      entityId: sessionId,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { notifiedCount, reason },
    });

    return { id: sessionId, status: 'CANCELLED', notifiedCount };
  }
}

export const classService = new ClassService();
