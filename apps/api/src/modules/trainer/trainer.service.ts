import { AuditOutcome, BookingStatus, NotificationType, Role } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { inMemoryUsers, isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { bookingStore, classSessionStore } from '../classes/class.service.js';
import { notificationService } from '../notifications/notification.routes.js';
import { integrationsService } from '../integrations/integrations.service.js';
import { progressStore, ptBookingStore, TRAINERS } from '../member-portal/portal.routes.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type {
  LogClientProgressInput,
  UpdatePtBookingStatusInput,
  UpdateTrainerProfileInput,
} from './trainer.schema.js';

export class TrainerError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

const inMemoryTrainerOverrides = new Map<
  string,
  { fullName: string; phone: string | null; specialty: string | null; bio: string | null }
>();

function findOfflineTrainerByUser(userId: string) {
  return TRAINERS.find((t) => t.userId === userId) ?? null;
}

function findOfflineUserById(userId: string) {
  for (const u of inMemoryUsers.values()) {
    if (u.id === userId) return u;
  }
  return null;
}

export class TrainerService {
  private async resolveTrainerDb(actor: AuthenticatedUser) {
    const trainer = await prisma.trainer.findUnique({
      where: { userId: actor.id },
      include: { user: true, branch: true },
    });
    if (!trainer && actor.role === Role.TRAINER) {
      throw new TrainerError('Tài khoản chưa được gắn hồ sơ huấn luyện viên.', 404, 'TRAINER_PROFILE_NOT_FOUND');
    }
    return trainer;
  }

  async getOverview(actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const trainer = await this.resolveTrainerDb(actor);
      if (!trainer) {
        return {
          trainer: null,
          stats: {
            upcomingClasses: 0,
            pendingPtBookings: 0,
            confirmedPtBookings: 0,
            totalClients: 0,
            avgRating: null,
            reviewCount: 0,
          },
          pendingPtList: [],
          upcomingSessions: [],
        };
      }

      const [sessions, ptBookings, ratingAgg] = await Promise.all([
        prisma.classSession.findMany({
          where: { trainerId: trainer.id, status: 'SCHEDULED' },
          include: {
            gymClass: { include: { category: true } },
            _count: { select: { bookings: { where: { status: { in: ['BOOKED', 'ATTENDED'] } } } } },
          },
          orderBy: { startsAt: 'asc' },
          take: 8,
        }),
        prisma.ptBooking.findMany({
          where: { trainerId: trainer.id },
          include: {
            member: { include: { user: { select: { fullName: true, phone: true } } } },
            branch: { select: { name: true } },
          },
          orderBy: { scheduledAt: 'asc' },
        }),
        prisma.review.aggregate({
          where: { trainerId: trainer.id, type: 'TRAINER', status: 'PUBLISHED' },
          _avg: { rating: true },
          _count: { rating: true },
        }),
      ]);

      const pendingPt = ptBookings.filter((p) => p.status === 'PENDING');
      const confirmedPt = ptBookings.filter((p) => p.status === 'CONFIRMED');
      const uniqueClientIds = new Set(ptBookings.map((p) => p.memberId));

      return {
        trainer: {
          id: trainer.id,
          fullName: trainer.user.fullName,
          email: trainer.user.email,
          specialty: trainer.specialty ?? 'Personal Trainer',
          branchName: trainer.branch.name,
        },
        stats: {
          upcomingClasses: sessions.length,
          pendingPtBookings: pendingPt.length,
          confirmedPtBookings: confirmedPt.length,
          totalClients: uniqueClientIds.size,
          avgRating: ratingAgg._avg.rating !== null ? Number(ratingAgg._avg.rating.toFixed(1)) : null,
          reviewCount: ratingAgg._count.rating,
        },
        pendingPtList: pendingPt.slice(0, 5).map((p) => ({
          id: p.id,
          memberId: p.memberId,
          memberName: p.member.user.fullName,
          memberPhone: p.member.user.phone,
          scheduledAt: p.scheduledAt,
          durationMin: p.durationMin,
          note: p.note,
          status: p.status,
        })),
        upcomingSessions: sessions.slice(0, 5).map((s) => ({
          id: s.id,
          className: s.gymClass.name,
          category: s.gymClass.category?.name ?? 'GENERAL',
          room: s.room ?? 'Studio 01',
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          capacity: s.capacity,
          bookedCount: s.bookedCount,
        })),
      };
    }

    const offlineTr = findOfflineTrainerByUser(actor.id);
    const sessions = Array.from(classSessionStore.values()).filter((s) => s.trainerId === actor.id);
    const ptList = Array.from(ptBookingStore.values()).filter(
      (b) => b.trainerId === offlineTr?.id || b.trainerId === actor.id
    );
    const pendingPt = ptList.filter((p) => p.status === 'PENDING');
    const confirmedPt = ptList.filter((p) => p.status === 'CONFIRMED');
    const uniqueClients = new Set(ptList.map((p) => p.memberId));

    return {
      trainer: {
        id: offlineTr?.id ?? actor.id,
        fullName: actor.fullName,
        email: actor.email,
        specialty: offlineTr?.spec ?? 'Personal Trainer',
        branchName: offlineTr?.branchName ?? 'Gym Signature — Quận 1',
      },
      stats: {
        upcomingClasses: sessions.length,
        pendingPtBookings: pendingPt.length,
        confirmedPtBookings: confirmedPt.length,
        totalClients: uniqueClients.size,
        avgRating: offlineTr?.rating ?? null,
        reviewCount: offlineTr?.reviewCount ?? 0,
      },
      pendingPtList: pendingPt.slice(0, 5).map((p) => {
        const memUser = findOfflineUserById(p.memberId);
        return {
          id: p.id,
          memberId: p.memberId,
          memberName: memUser?.fullName ?? 'Hội viên',
          memberPhone: memUser?.phone ?? null,
          scheduledAt: p.scheduledAt,
          durationMin: p.durationMin,
          note: p.note,
          status: p.status,
        };
      }),
      upcomingSessions: sessions.slice(0, 5).map((s) => ({
        id: s.id,
        className: s.name,
        category: s.category,
        room: s.room,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        capacity: s.capacity,
        bookedCount: s.bookedCount,
      })),
    };
  }

  async listAssignedSessions(actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const trainer = await this.resolveTrainerDb(actor);
      const whereClause =
        actor.role === Role.TRAINER && trainer
          ? { trainerId: trainer.id, status: { not: 'CANCELLED' as const } }
          : { status: { not: 'CANCELLED' as const } };

      const sessions = await prisma.classSession.findMany({
        where: whereClause,
        include: {
          gymClass: { include: { category: true } },
          branch: { select: { id: true, name: true } },
          trainer: { include: { user: { select: { fullName: true } } } },
          bookings: {
            where: { status: { not: 'CANCELLED' } },
            include: {
              member: {
                include: {
                  user: { select: { id: true, fullName: true, email: true, phone: true } },
                },
              },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { startsAt: 'asc' },
      });

      return sessions.map((s) => ({
        id: s.id,
        branchName: s.branch.name,
        className: s.gymClass.name,
        category: s.gymClass.category?.name ?? 'GENERAL',
        room: s.room ?? 'Studio 01',
        trainerName: s.trainer?.user.fullName ?? 'HLV FitCore',
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        capacity: s.capacity,
        bookedCount: s.bookedCount,
        status: s.status,
        roster: s.bookings.map((b) => ({
          bookingId: b.id,
          memberId: b.memberId,
          memberName: b.member.user.fullName,
          memberEmail: b.member.user.email,
          memberPhone: b.member.user.phone,
          status: b.status as BookingStatus,
          waitlistPosition: b.waitlistPosition,
        })),
      }));
    }

    const sessions = Array.from(classSessionStore.values()).filter((s) =>
      actor.role === Role.TRAINER ? s.trainerId === actor.id : true
    );
    return sessions.map((s) => {
      const roster = Array.from(bookingStore.values())
        .filter((b) => b.sessionId === s.id && b.status !== BookingStatus.CANCELLED)
        .map((b) => {
          const u = findOfflineUserById(b.memberId);
          return {
            bookingId: b.id,
            memberId: b.memberId,
            memberName: u?.fullName ?? 'Hội viên',
            memberEmail: u?.email ?? '',
            memberPhone: u?.phone ?? null,
            status: b.status,
            waitlistPosition: b.waitlistPosition,
          };
        });
      return {
        id: s.id,
        branchName: 'Gym Signature — Quận 1',
        className: s.name,
        category: s.category,
        room: s.room,
        trainerName: s.trainerName,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        capacity: s.capacity,
        bookedCount: s.bookedCount,
        status: 'SCHEDULED',
        roster,
      };
    });
  }

  async listPtBookings(actor: AuthenticatedUser, status?: string) {
    if (await isDatabaseReachable()) {
      const trainer = await this.resolveTrainerDb(actor);
      const validStatuses = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const;
      const statusTyped =
        status && (validStatuses as readonly string[]).includes(status)
          ? (status as (typeof validStatuses)[number])
          : undefined;

      const rows = await prisma.ptBooking.findMany({
        where: {
          ...(actor.role === Role.TRAINER && trainer ? { trainerId: trainer.id } : {}),
          ...(statusTyped ? { status: statusTyped } : {}),
        },
        include: {
          member: {
            include: {
              user: { select: { id: true, fullName: true, email: true, phone: true } },
            },
          },
          branch: { select: { name: true } },
        },
        orderBy: { scheduledAt: 'desc' },
        take: 50,
      });

      return rows.map((r) => ({
        id: r.id,
        memberId: r.memberId,
        memberUserId: r.member.userId,
        memberName: r.member.user.fullName,
        memberEmail: r.member.user.email,
        memberPhone: r.member.user.phone,
        memberHealthNotes: r.member.notes,
        branchName: r.branch.name,
        scheduledAt: r.scheduledAt,
        durationMin: r.durationMin,
        note: r.note,
        status: r.status,
        cancelledAt: r.cancelledAt,
        createdAt: r.createdAt,
      }));
    }

    const offlineTr = findOfflineTrainerByUser(actor.id);
    return Array.from(ptBookingStore.values())
      .filter((b) => {
        if (actor.role === Role.TRAINER && b.trainerId !== offlineTr?.id && b.trainerId !== actor.id) {
          return false;
        }
        if (status && status !== 'ALL' && b.status !== status) return false;
        return true;
      })
      .sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime())
      .map((r) => {
        const u = findOfflineUserById(r.memberId);
        return {
          id: r.id,
          memberId: r.memberId,
          memberUserId: r.memberId,
          memberName: u?.fullName ?? 'Hội viên',
          memberEmail: u?.email ?? '',
          memberPhone: u?.phone ?? null,
          memberHealthNotes: null,
          branchName: r.branchName,
          scheduledAt: r.scheduledAt,
          durationMin: r.durationMin,
          note: r.note,
          status: r.status,
          cancelledAt: r.cancelledAt,
          createdAt: r.createdAt,
        };
      });
  }

  async updatePtBookingStatus(
    bookingId: string,
    input: UpdatePtBookingStatusInput,
    actor: AuthenticatedUser
  ) {
    if (await isDatabaseReachable()) {
      const booking = await prisma.ptBooking.findUnique({
        where: { id: bookingId },
        include: {
          trainer: { include: { user: { select: { id: true, fullName: true } } } },
          member: {
            include: {
              user: { select: { id: true, fullName: true, email: true, phone: true } },
            },
          },
        },
      });
      if (!booking) {
        throw new TrainerError('Không tìm thấy lịch hẹn PT.', 404, 'NOT_FOUND');
      }
      if (actor.role === Role.TRAINER && booking.trainer.userId !== actor.id) {
        await auditService.log({
          actorId: actor.id,
          actorRole: actor.role,
          branchId: booking.branchId,
          action: 'PT_BOOKING_STATUS_DENIED',
          entityType: 'PT_BOOKING',
          entityId: bookingId,
          outcome: AuditOutcome.DENIED,
        });
        throw new TrainerError('Bạn chỉ được xử lý lịch hẹn PT của chính mình.', 403, 'FORBIDDEN');
      }
      if (booking.status === 'CANCELLED' || booking.status === 'COMPLETED') {
        throw new TrainerError('Lịch hẹn này đã kết thúc hoặc đã bị hủy trước đó.', 409, 'INVALID_STATUS_TRANSITION');
      }
      if (booking.status === input.status) {
        throw new TrainerError(`Lịch hẹn đã ở trạng thái ${input.status}.`, 409, 'INVALID_STATUS_TRANSITION');
      }

      const nextNote =
        input.note && input.note.length > 0
          ? booking.note
            ? `${booking.note} | HLV: ${input.note}`
            : `HLV: ${input.note}`
          : booking.note;

      const updated = await prisma.ptBooking.update({
        where: { id: booking.id },
        data: {
          status: input.status,
          note: nextNote,
          cancelledAt: input.status === 'CANCELLED' ? new Date() : null,
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: booking.branchId,
        action: `PT_BOOKING_${input.status}`,
        entityType: 'PT_BOOKING',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { status: booking.status },
        afterJson: { status: updated.status, note: input.note ?? null },
      });

      const formattedTime = booking.scheduledAt.toLocaleString('vi-VN');
      const titleMap: Record<typeof input.status, string> = {
        CONFIRMED: `HLV ${booking.trainer.user.fullName} đã xác nhận lịch PT 1:1`,
        COMPLETED: `Hoàn thành buổi tập PT 1:1 cùng ${booking.trainer.user.fullName}`,
        CANCELLED: `Lịch hẹn PT 1:1 ngày ${formattedTime} đã bị hủy`,
      };
      const contentMap: Record<typeof input.status, string> = {
        CONFIRMED: `Buổi tập PT của bạn vào lúc ${formattedTime} (${booking.durationMin} phút) đã được xác nhận.`,
        COMPLETED: input.note
          ? `Ghi chú sau buổi tập từ HLV: ${input.note}`
          : `Cảm ơn bạn đã hoàn thành buổi tập lúc ${formattedTime}.`,
        CANCELLED: input.note
          ? `Lý do từ HLV: ${input.note}`
          : 'HLV đã hủy khung giờ này. Vui lòng chọn khung giờ khác phù hợp.',
      };

      notificationService.createWithDedupe({
        userId: booking.member.userId,
        type: NotificationType.BOOKING_CONFIRMATION,
        title: titleMap[input.status],
        content: contentMap[input.status],
        dedupeKey: `pt_${updated.id}_${input.status}`,
      });

      if (input.status === 'CONFIRMED' || input.status === 'CANCELLED') {
        void integrationsService.notifyScheduleUpdate({
          email: booking.member.user.email,
          phone: booking.member.user.phone,
          fullName: booking.member.user.fullName,
          title: titleMap[input.status],
          message: contentMap[input.status],
          eventKey: `pt_${updated.id}_${input.status}`,
        });
      }

      return updated;
    }

    const rec = ptBookingStore.get(bookingId);
    if (!rec) {
      throw new TrainerError('Không tìm thấy lịch hẹn PT.', 404, 'NOT_FOUND');
    }
    const offlineTr = findOfflineTrainerByUser(actor.id);
    if (actor.role === Role.TRAINER && rec.trainerId !== offlineTr?.id && rec.trainerId !== actor.id) {
      throw new TrainerError('Bạn chỉ được xử lý lịch hẹn PT của chính mình.', 403, 'FORBIDDEN');
    }
    if (rec.status === 'CANCELLED' || rec.status === 'COMPLETED') {
      throw new TrainerError('Lịch hẹn này đã kết thúc hoặc đã bị hủy trước đó.', 409, 'INVALID_STATUS_TRANSITION');
    }
    if (rec.status === input.status) {
      throw new TrainerError(`Lịch hẹn đã ở trạng thái ${input.status}.`, 409, 'INVALID_STATUS_TRANSITION');
    }

    rec.status = input.status;
    if (input.note) {
      rec.note = rec.note ? `${rec.note} | HLV: ${input.note}` : `HLV: ${input.note}`;
    }
    if (input.status === 'CANCELLED') {
      rec.cancelledAt = new Date();
    }

    notificationService.createWithDedupe({
      userId: rec.memberId,
      type: NotificationType.BOOKING_CONFIRMATION,
      title: `Cập nhật lịch hẹn PT 1:1 (${input.status})`,
      content: input.note ?? `HLV ${actor.fullName} đã cập nhật trạng thái lịch hẹn sang ${input.status}.`,
      dedupeKey: `pt_${rec.id}_${input.status}`,
    });

    return rec;
  }

  async listClients(actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const trainer = await this.resolveTrainerDb(actor);
      if (!trainer) return [];

      const [ptRows, classBookingRows] = await Promise.all([
        prisma.ptBooking.findMany({
          where: { trainerId: trainer.id },
          include: {
            member: {
              include: {
                user: { select: { id: true, fullName: true, email: true, phone: true } },
              },
            },
          },
          orderBy: { scheduledAt: 'desc' },
        }),
        prisma.booking.findMany({
          where: { classSession: { trainerId: trainer.id }, status: { not: 'CANCELLED' } },
          include: {
            member: {
              include: {
                user: { select: { id: true, fullName: true, email: true, phone: true } },
              },
            },
          },
        }),
      ]);

      const clientMap = new Map<
        string,
        {
          memberId: string;
          userId: string;
          fullName: string;
          email: string;
          phone: string | null;
          gender: string | null;
          notes: string | null;
          ptSessionCount: number;
          completedPtCount: number;
          lastSessionAt: Date | null;
        }
      >();

      for (const r of ptRows) {
        const existing = clientMap.get(r.memberId);
        if (!existing) {
          clientMap.set(r.memberId, {
            memberId: r.memberId,
            userId: r.member.userId,
            fullName: r.member.user.fullName,
            email: r.member.user.email,
            phone: r.member.user.phone,
            gender: r.member.gender,
            notes: r.member.notes,
            ptSessionCount: 1,
            completedPtCount: r.status === 'COMPLETED' ? 1 : 0,
            lastSessionAt: r.scheduledAt,
          });
        } else {
          existing.ptSessionCount += 1;
          if (r.status === 'COMPLETED') existing.completedPtCount += 1;
          if (!existing.lastSessionAt || r.scheduledAt > existing.lastSessionAt) {
            existing.lastSessionAt = r.scheduledAt;
          }
        }
      }

      for (const cb of classBookingRows) {
        if (!clientMap.has(cb.memberId)) {
          clientMap.set(cb.memberId, {
            memberId: cb.memberId,
            userId: cb.member.userId,
            fullName: cb.member.user.fullName,
            email: cb.member.user.email,
            phone: cb.member.user.phone,
            gender: cb.member.gender,
            notes: cb.member.notes,
            ptSessionCount: 0,
            completedPtCount: 0,
            lastSessionAt: cb.createdAt,
          });
        }
      }

      const clients = Array.from(clientMap.values());
      const userIds = clients.map((c) => c.userId);
      const metricLogs =
        userIds.length > 0
          ? await prisma.auditLog.findMany({
              where: {
                entityType: 'BODY_METRIC',
                action: 'BODY_METRIC_LOGGED',
                entityId: { in: userIds },
              },
              orderBy: { createdAt: 'desc' },
              take: 100,
            })
          : [];

      return clients.map((c) => {
        const metrics = metricLogs
          .filter((l) => l.entityId === c.userId)
          .slice(0, 5)
          .map((l) => {
            const payload = (l.afterJson ?? {}) as Record<string, unknown>;
            return {
              id: l.id,
              date: typeof payload.date === 'string' ? payload.date : l.createdAt.toLocaleDateString('vi-VN'),
              weightKg: typeof payload.weightKg === 'number' ? payload.weightKg : 0,
              bodyFatPct: typeof payload.bodyFatPct === 'number' ? payload.bodyFatPct : 0,
              muscleMassKg: typeof payload.muscleMassKg === 'number' ? payload.muscleMassKg : 0,
              bmi: typeof payload.bmi === 'number' ? payload.bmi : 0,
              note: typeof payload.note === 'string' ? payload.note : '',
            };
          });
        return { ...c, recentMetrics: metrics };
      });
    }

    const offlineTr = findOfflineTrainerByUser(actor.id);
    const memberIds = new Set<string>();
    for (const b of ptBookingStore.values()) {
      if (b.trainerId === offlineTr?.id || b.trainerId === actor.id) {
        memberIds.add(b.memberId);
      }
    }
    for (const b of bookingStore.values()) {
      const s = classSessionStore.get(b.sessionId);
      if (s && s.trainerId === actor.id && b.status !== BookingStatus.CANCELLED) {
        memberIds.add(b.memberId);
      }
    }

    return Array.from(memberIds).map((mid) => {
      const u = findOfflineUserById(mid);
      const pts = Array.from(ptBookingStore.values()).filter(
        (p) => p.memberId === mid && (p.trainerId === offlineTr?.id || p.trainerId === actor.id)
      );
      return {
        memberId: mid,
        userId: mid,
        fullName: u?.fullName ?? 'Hội viên',
        email: u?.email ?? '',
        phone: u?.phone ?? null,
        gender: null,
        notes: null,
        ptSessionCount: pts.length,
        completedPtCount: pts.filter((p) => p.status === 'COMPLETED').length,
        lastSessionAt: pts[0]?.scheduledAt ?? null,
        recentMetrics: progressStore.filter((m) => m.memberId === mid).slice(0, 5),
      };
    });
  }

  async logClientProgress(
    memberOrUserId: string,
    input: LogClientProgressInput,
    actor: AuthenticatedUser
  ) {
    const bmi = Number((input.weightKg / (1.76 * 1.76)).toFixed(1));
    const dateStr = new Date().toLocaleDateString('vi-VN');
    const note = input.note ? `[HLV ${actor.fullName}] ${input.note}` : `Đo bởi HLV ${actor.fullName}`;

    if (await isDatabaseReachable()) {
      const member = await prisma.member.findFirst({
        where: { OR: [{ id: memberOrUserId }, { userId: memberOrUserId }] },
        include: { user: { select: { id: true, fullName: true } } },
      });
      if (!member) {
        throw new TrainerError('Không tìm thấy hồ sơ hội viên.', 404, 'MEMBER_NOT_FOUND');
      }

      if (actor.role === Role.TRAINER) {
        const trainer = await this.resolveTrainerDb(actor);
        if (!trainer) {
          throw new TrainerError('Không tìm thấy hồ sơ HLV.', 403, 'FORBIDDEN');
        }
        const [ptCount, classCount] = await Promise.all([
          prisma.ptBooking.count({ where: { trainerId: trainer.id, memberId: member.id } }),
          prisma.booking.count({
            where: { memberId: member.id, classSession: { trainerId: trainer.id } },
          }),
        ]);
        if (ptCount === 0 && classCount === 0) {
          throw new TrainerError(
            'HLV chỉ được ghi nhận chỉ số InBody cho học viên do mình phụ trách.',
            403,
            'FORBIDDEN_CLIENT_SCOPE'
          );
        }
      }

      const created = await prisma.auditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          branchId: member.homeBranchId,
          action: 'BODY_METRIC_LOGGED',
          entityType: 'BODY_METRIC',
          entityId: member.userId,
          outcome: AuditOutcome.SUCCESS,
          afterJson: {
            date: dateStr,
            weightKg: input.weightKg,
            bodyFatPct: input.bodyFatPct,
            muscleMassKg: input.muscleMassKg,
            bmi,
            note,
          },
        },
      });

      return {
        id: created.id,
        memberId: member.userId,
        date: dateStr,
        weightKg: input.weightKg,
        bodyFatPct: input.bodyFatPct,
        muscleMassKg: input.muscleMassKg,
        bmi,
        note,
      };
    }

    const offlineTr = findOfflineTrainerByUser(actor.id);
    if (actor.role === Role.TRAINER) {
      const hasPt = Array.from(ptBookingStore.values()).some(
        (p) => p.memberId === memberOrUserId && (p.trainerId === offlineTr?.id || p.trainerId === actor.id)
      );
      const hasClass = Array.from(bookingStore.values()).some((b) => {
        const s = classSessionStore.get(b.sessionId);
        return b.memberId === memberOrUserId && s?.trainerId === actor.id;
      });
      if (!hasPt && !hasClass) {
        throw new TrainerError(
          'HLV chỉ được ghi nhận chỉ số InBody cho học viên do mình phụ trách.',
          403,
          'FORBIDDEN_CLIENT_SCOPE'
        );
      }
    }

    const rec = {
      id: `inb_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      memberId: memberOrUserId,
      date: dateStr,
      weightKg: input.weightKg,
      bodyFatPct: input.bodyFatPct,
      muscleMassKg: input.muscleMassKg,
      bmi,
      note,
    };
    progressStore.unshift(rec);
    return rec;
  }

  async getProfile(actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const trainer = await this.resolveTrainerDb(actor);
      if (!trainer) {
        throw new TrainerError('Không tìm thấy hồ sơ HLV.', 404, 'NOT_FOUND');
      }

      const reviews = await prisma.review.findMany({
        where: { trainerId: trainer.id, type: 'TRAINER', status: 'PUBLISHED' },
        include: {
          member: { include: { user: { select: { fullName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });

      const avgRating =
        reviews.length > 0
          ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
          : null;

      return {
        user: {
          id: trainer.user.id,
          fullName: trainer.user.fullName,
          email: trainer.user.email,
          phone: trainer.user.phone,
          role: trainer.user.role,
        },
        trainer: {
          id: trainer.id,
          specialty: trainer.specialty,
          bio: trainer.bio,
          isActive: trainer.isActive,
          branch: { id: trainer.branch.id, code: trainer.branch.code, name: trainer.branch.name },
        },
        stats: {
          avgRating,
          reviewCount: reviews.length,
        },
        reviews: reviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          title: r.title,
          content: r.content,
          authorName: r.member.user.fullName,
          createdAt: r.createdAt,
        })),
      };
    }

    const offlineTr = findOfflineTrainerByUser(actor.id);
    const saved = inMemoryTrainerOverrides.get(actor.id);
    return {
      user: {
        id: actor.id,
        fullName: saved?.fullName ?? actor.fullName,
        email: actor.email,
        phone: saved?.phone ?? '0901000005',
        role: actor.role,
      },
      trainer: {
        id: offlineTr?.id ?? actor.id,
        specialty: saved?.specialty ?? offlineTr?.spec ?? 'Strength & Conditioning',
        bio: saved?.bio ?? offlineTr?.bio ?? '',
        isActive: true,
        branch: { id: 'branch_q1', code: 'Q1-MAIN', name: 'Gym Signature — Quận 1' },
      },
      stats: {
        avgRating: offlineTr?.rating ?? 5.0,
        reviewCount: offlineTr?.reviewCount ?? 1,
      },
      reviews: [],
    };
  }

  async updateProfile(input: UpdateTrainerProfileInput, actor: AuthenticatedUser) {
    const phoneClean = input.phone && input.phone.trim() !== '' ? input.phone.trim() : null;
    const specClean = input.specialty && input.specialty.trim() !== '' ? input.specialty.trim() : null;
    const bioClean = input.bio && input.bio.trim() !== '' ? input.bio.trim() : null;

    if (await isDatabaseReachable()) {
      const trainer = await this.resolveTrainerDb(actor);
      if (!trainer) {
        throw new TrainerError('Không tìm thấy hồ sơ HLV.', 404, 'NOT_FOUND');
      }

      const [updatedUser, updatedTrainer] = await prisma.$transaction([
        prisma.user.update({
          where: { id: actor.id },
          data: { fullName: input.fullName, phone: phoneClean },
          select: { id: true, fullName: true, email: true, phone: true, role: true },
        }),
        prisma.trainer.update({
          where: { id: trainer.id },
          data: { specialty: specClean, bio: bioClean },
          include: { branch: { select: { id: true, code: true, name: true } } },
        }),
      ]);

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: trainer.branchId,
        action: 'TRAINER_PROFILE_UPDATED',
        entityType: 'TRAINER',
        entityId: trainer.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { fullName: input.fullName, specialty: specClean },
      });

      return {
        user: updatedUser,
        trainer: {
          id: updatedTrainer.id,
          specialty: updatedTrainer.specialty,
          bio: updatedTrainer.bio,
          isActive: updatedTrainer.isActive,
          branch: updatedTrainer.branch,
        },
      };
    }

    inMemoryTrainerOverrides.set(actor.id, {
      fullName: input.fullName,
      phone: phoneClean,
      specialty: specClean,
      bio: bioClean,
    });

    return {
      user: {
        id: actor.id,
        fullName: input.fullName,
        email: actor.email,
        phone: phoneClean,
        role: actor.role,
      },
      trainer: {
        id: findOfflineTrainerByUser(actor.id)?.id ?? actor.id,
        specialty: specClean,
        bio: bioClean,
        isActive: true,
        branch: { id: 'branch_q1', code: 'Q1-MAIN', name: 'Gym Signature — Quận 1' },
      },
    };
  }
}

export const trainerService = new TrainerService();
