import { Role, MemberStatus, MembershipStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import { AuditOutcome, NotificationType } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { hashPassword } from '../../utils/password.js';
import {
  isDatabaseReachable,
  registerOfflineMemberUser,
  setOfflineUserActive,
} from '../auth/auth.service.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { auditService } from '../audit-logs/audit.service.js';
import { membershipStore, paymentStore } from '../payments/payment.service.js';
import { bookingStore, classSessionStore } from '../classes/class.service.js';
import { ptBookingStore } from '../member-portal/portal.routes.js';
import {
  clearAccountLock,
  dispatchThreePartUserNotice,
  normalizeSoftDeleteReason,
  recordAccountLock,
  resolveSupportContact,
} from '../../utils/user-notice.js';
import { notificationService } from '../notifications/notification.routes.js';
import { integrationsService } from '../integrations/integrations.service.js';

export interface GetMembersQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  branchId?: string;
  actor?: AuthenticatedUser;
}

export interface CreateMemberInput {
  fullName: string;
  email: string;
  phone?: string;
  gender?: string;
  dateOfBirth?: string;
  notes?: string;
  planId?: string;
  branchId?: string;
  actor?: AuthenticatedUser;
}

export interface UpdateMemberInput {
  fullName?: string;
  phone?: string;
  gender?: string;
  dateOfBirth?: string;
  notes?: string;
  status?: MemberStatus;
}

export interface CsvRowError {
  row: number;
  field: string;
  message: string;
}

export interface CsvPreviewRow {
  row: number;
  fullName: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
  notes: string;
  isValid: boolean;
  errors: string[];
}

export interface MemberRecord {
  id: string;
  userId: string;
  homeBranchId?: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl?: string | null;
  gender: string;
  dateOfBirth: string | null;
  status: MemberStatus;
  qrToken: string;
  notes: string | null;
  joinedAt: string;
  activeMembership: {
    id: string;
    planName: string;
    planType: string;
    price: number;
    startDate: string;
    endDate: string | null;
    sessionsLeft: number | null;
    status: string;
  } | null;
}

// Real-DB-only mode: zero hardcoded fake members in memory
const initialSeedMembers: MemberRecord[] = [];

export const inMemoryMembersList: MemberRecord[] = [...initialSeedMembers];

export class MembersService {
  async getMembers(query: GetMembersQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    if (await isDatabaseReachable()) {
      const whereClause: Record<string, unknown> = {};
      const actor = query.actor;
      const requestedBranch =
        query.branchId && query.branchId !== 'ALL' ? query.branchId.trim() : undefined;

      if (actor && actor.role !== Role.SUPER_ADMIN) {
        if (requestedBranch) {
          if (!actor.branchIds.includes(requestedBranch)) {
            return {
              members: [],
              pagination: { page, limit, totalItems: 0, totalPages: 0 },
            };
          }
          whereClause.homeBranchId = requestedBranch;
        } else {
          whereClause.homeBranchId = { in: actor.branchIds };
        }
      } else if (requestedBranch) {
        const matchedBranch = await prisma.branch.findFirst({
          where: { OR: [{ id: requestedBranch }, { code: requestedBranch }] },
          select: { id: true },
        });
        whereClause.homeBranchId = matchedBranch?.id ?? requestedBranch;
      }

      if (query.status && query.status !== 'ALL' && Object.values(MemberStatus).includes(query.status as MemberStatus)) {
        whereClause.status = query.status as MemberStatus;
      }

      if (query.search && query.search.trim()) {
        const term = query.search.trim();
        whereClause.OR = [
          { user: { fullName: { contains: term, mode: 'insensitive' } } },
          { user: { email: { contains: term, mode: 'insensitive' } } },
          { user: { phone: { contains: term, mode: 'insensitive' } } },
        ];
      }

      const [members, totalItems] = await Promise.all([
        prisma.member.findMany({
          where: whereClause,
          include: {
            user: {
              select: {
                id: true,
                email: true,
                fullName: true,
                phone: true,
                avatarUrl: true,
                role: true,
                isActive: true,
              },
            },
            memberships: {
              where: { status: MembershipStatus.ACTIVE },
              include: {
                plan: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 5,
            },
          },
          orderBy: { joinedAt: 'desc' },
          skip,
          take: limit,
        }),
        prisma.member.count({ where: whereClause }),
      ]);

      const formattedMembers = members.map((m) => {
        const activeMembership =
          m.memberships.find((sub) => sub.plan.type !== 'PT_PACK') ?? m.memberships[0];
        return {
          id: m.id,
          userId: m.userId,
          homeBranchId: m.homeBranchId,
          fullName: m.user.fullName,
          email: m.user.email,
          phone: m.user.phone || 'Chưa cập nhật',
          avatarUrl: m.user.avatarUrl ?? null,
          gender: m.gender || 'Khác',
          dateOfBirth: m.dateOfBirth ? m.dateOfBirth.toISOString().split('T')[0] : null,
          status: m.status,
          qrToken: m.qrToken,
          notes: m.notes,
          joinedAt: m.joinedAt.toISOString(),
          activeMembership: activeMembership
            ? {
                id: activeMembership.id,
                planName: activeMembership.plan.name,
                planType: activeMembership.plan.type,
                price: activeMembership.plan.price,
                startDate: activeMembership.startDate.toISOString().split('T')[0],
                endDate: activeMembership.endDate ? activeMembership.endDate.toISOString().split('T')[0] : null,
                sessionsLeft: activeMembership.sessionsLeft,
                status: activeMembership.status,
              }
            : null,
        };
      });

      return {
        members: formattedMembers,
        pagination: {
          page,
          limit,
          totalItems,
          totalPages: Math.ceil(totalItems / limit),
        },
      };
    } else {
      // In-memory fallback
      let filtered = [...inMemoryMembersList];
      const actor = query.actor;
      const requestedBranch =
        query.branchId && query.branchId !== 'ALL' ? query.branchId.trim() : undefined;

      if (actor && actor.role !== Role.SUPER_ADMIN) {
        if (requestedBranch) {
          if (!actor.branchIds.includes(requestedBranch)) {
            filtered = [];
          } else {
            filtered = filtered.filter((m) => (m.homeBranchId ?? 'branch_q1') === requestedBranch);
          }
        } else {
          filtered = filtered.filter((m) => actor.branchIds.includes(m.homeBranchId ?? 'branch_q1'));
        }
      } else if (requestedBranch) {
        filtered = filtered.filter((m) => (m.homeBranchId ?? 'branch_q1') === requestedBranch);
      }

      if (query.status && query.status !== 'ALL') {
        filtered = filtered.filter((m) => m.status === query.status);
      }

      if (query.search && query.search.trim()) {
        const term = query.search.trim().toLowerCase();
        filtered = filtered.filter(
          (m) =>
            m.fullName.toLowerCase().includes(term) ||
            m.email.toLowerCase().includes(term) ||
            m.phone.toLowerCase().includes(term)
        );
      }

      const totalItems = filtered.length;
      const paginatedMembers = filtered.slice(skip, skip + limit);

      return {
        members: paginatedMembers,
        pagination: {
          page,
          limit,
          totalItems,
          totalPages: Math.ceil(totalItems / limit),
        },
      };
    }
  }

  async getMemberById(id: string) {
    if (await isDatabaseReachable()) {
      const member = await prisma.member.findUnique({
        where: { id },
        include: {
          user: true,
          memberships: {
            include: { plan: true, payments: true },
            orderBy: { createdAt: 'desc' },
          },
          checkIns: {
            orderBy: { createdAt: 'desc' },
            take: 10,
          },
        },
      });

      if (!member) {
        throw new Error('Không tìm thấy thông tin hội viên với mã đã cung cấp.');
      }

      const activeMembership = member.memberships.find((ms) => ms.status === MembershipStatus.ACTIVE);

      return {
        id: member.id,
        userId: member.userId,
        fullName: member.user.fullName,
        email: member.user.email,
        phone: member.user.phone || 'Chưa cập nhật',
        gender: member.gender || 'Khác',
        dateOfBirth: member.dateOfBirth ? member.dateOfBirth.toISOString().split('T')[0] : null,
        status: member.status,
        qrToken: member.qrToken,
        notes: member.notes,
        joinedAt: member.joinedAt.toISOString(),
        activeMembership: activeMembership
          ? {
              id: activeMembership.id,
              planName: activeMembership.plan.name,
              planType: activeMembership.plan.type,
              price: activeMembership.plan.price,
              startDate: activeMembership.startDate.toISOString().split('T')[0],
              endDate: activeMembership.endDate ? activeMembership.endDate.toISOString().split('T')[0] : null,
              sessionsLeft: activeMembership.sessionsLeft,
              status: activeMembership.status,
            }
          : null,
        recentCheckIns: member.checkIns.map((c) => ({
          id: c.id,
          method: c.method,
          createdAt: c.createdAt.toISOString(),
          note: c.note,
        })),
      };
    } else {
      const member = inMemoryMembersList.find((m) => m.id === id || m.userId === id);
      if (!member) {
        throw new Error('Không tìm thấy thông tin hội viên với mã đã cung cấp.');
      }
      return {
        ...member,
        recentCheckIns: [
          {
            id: 'ci_01',
            method: 'QR_CODE',
            createdAt: new Date().toISOString(),
            note: 'Check-in tại cổng chính',
          },
          {
            id: 'ci_02',
            method: 'BARCODE',
            createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
            note: 'Check-in phòng tập Gym',
          },
        ],
      };
    }
  }

  async createMember(data: CreateMemberInput) {
    const emailNorm = data.email.toLowerCase().trim();

    if (await isDatabaseReachable()) {
      const requestedBranchId =
        data.branchId ??
        (data.actor && data.actor.role !== Role.SUPER_ADMIN ? data.actor.branchIds[0] : undefined);
      const defaultBranch =
        (requestedBranchId
          ? await prisma.branch.findFirst({
              where: { OR: [{ id: requestedBranchId }, { code: requestedBranchId }] },
            })
          : null) ?? (await prisma.branch.findFirst({ where: { status: 'ACTIVE' } }));
      if (!defaultBranch) {
        throw new Error('Chưa có chi nhánh nào trong hệ thống. Vui lòng tạo chi nhánh trước.');
      }

      const existingUser = await prisma.user.findUnique({
        where: { email: emailNorm },
      });
      if (existingUser) {
        throw new Error(`Email "${data.email}" đã được sử dụng bởi tài khoản khác.`);
      }

      const defaultPasswordHash = await hashPassword('12345678');

      const result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: emailNorm,
            passwordHash: defaultPasswordHash,
            fullName: data.fullName.trim(),
            phone: data.phone?.trim() || null,
            role: Role.MEMBER,
            isActive: true,
          },
        });

        const member = await tx.member.create({
          data: {
            userId: user.id,
            homeBranchId: defaultBranch.id,
            gender: data.gender || 'Khác',
            dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
            notes: data.notes?.trim() || null,
            status: MemberStatus.ACTIVE,
          },
        });

        if (data.planId) {
          const plan = await tx.plan.findUnique({
            where: { id: data.planId },
          });

          if (plan) {
            const startDate = new Date();
            let endDate: Date | null = null;
            let sessionsLeft: number | null = null;

            if (plan.durationDays) {
              endDate = new Date(startDate.getTime() + plan.durationDays * 86400000);
            }
            if (plan.totalSessions) {
              sessionsLeft = plan.totalSessions;
            }

            const membership = await tx.membership.create({
              data: {
                memberId: member.id,
                planId: plan.id,
                branchId: defaultBranch.id,
                priceSnapshot: plan.price,
                startDate,
                endDate,
                sessionsLeft,
                status: MembershipStatus.ACTIVE,
              },
            });

            await tx.payment.create({
              data: {
                invoiceCode: `INV-${Date.now()}`,
                membershipId: membership.id,
                branchId: defaultBranch.id,
                memberId: member.id,
                subtotalAmount: plan.price,
                discountAmount: 0,
                finalAmount: plan.price,
                method: PaymentMethod.CASH,
                status: PaymentStatus.PAID,
                idempotencyKey: `member-init-${membership.id}`,
                paidAt: startDate,
                createdById: user.id,
                note: `Thanh toán kích hoạt gói ${plan.name}`,
              },
            });
          }
        }

        return {
          id: member.id,
          userId: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          status: member.status,
          qrToken: member.qrToken,
        };
      });

      return result;
    } else {
      // In-memory fallback
      const exists = inMemoryMembersList.some((m) => m.email.toLowerCase() === emailNorm);
      if (exists) {
        throw new Error(`Email "${data.email}" đã được sử dụng bởi tài khoản khác.`);
      }

      const newId = `mem_${Date.now()}`;
      const newUserId = `usr_${Date.now()}`;
      const resolvedBranchId =
        data.branchId ??
        (data.actor && data.actor.role !== Role.SUPER_ADMIN
          ? data.actor.branchIds[0]
          : undefined) ??
        'branch_q1';
      const newMember: MemberRecord = {
        id: newId,
        userId: newUserId,
        homeBranchId: resolvedBranchId,
        fullName: data.fullName.trim(),
        email: emailNorm,
        phone: data.phone?.trim() || 'Chưa cập nhật',
        gender: data.gender || 'Khác',
        dateOfBirth: data.dateOfBirth || null,
        status: MemberStatus.ACTIVE,
        qrToken: `qr_token_${newId}`,
        notes: data.notes?.trim() || null,
        joinedAt: new Date().toISOString(),
        activeMembership: data.planId
          ? {
              id: `ms_${Date.now()}`,
              planName: 'Gói tập kích hoạt mới',
              planType: 'MONTHLY',
              price: 1200000,
              startDate: new Date().toISOString().split('T')[0],
              endDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
              sessionsLeft: null,
              status: 'ACTIVE',
            }
          : null,
      };

      inMemoryMembersList.unshift(newMember);
      registerOfflineMemberUser({
        id: newUserId,
        email: emailNorm,
        fullName: newMember.fullName,
        phone: data.phone?.trim() || null,
        branchId: resolvedBranchId,
      });
      return newMember;
    }
  }

  async updateMember(id: string, data: UpdateMemberInput) {
    if (await isDatabaseReachable()) {
      const member = await prisma.member.findUnique({
        where: { id },
        include: { user: true },
      });

      if (!member) {
        throw new Error('Không tìm thấy hội viên cần cập nhật.');
      }

      const result = await prisma.$transaction(async (tx) => {
        if (data.fullName || data.phone !== undefined) {
          await tx.user.update({
            where: { id: member.userId },
            data: {
              fullName: data.fullName ? data.fullName.trim() : undefined,
              phone: data.phone !== undefined ? data.phone.trim() : undefined,
            },
          });
        }

        const updatedMember = await tx.member.update({
          where: { id },
          data: {
            gender: data.gender !== undefined ? data.gender : undefined,
            dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : undefined,
            notes: data.notes !== undefined ? data.notes.trim() : undefined,
            status: data.status ? data.status : undefined,
          },
          include: { user: true },
        });

        return updatedMember;
      });

      return result;
    } else {
      const member = inMemoryMembersList.find((m) => m.id === id);
      if (!member) {
        throw new Error('Không tìm thấy hội viên cần cập nhật.');
      }

      if (data.fullName) member.fullName = data.fullName.trim();
      if (data.phone !== undefined) member.phone = data.phone.trim();
      if (data.gender !== undefined) member.gender = data.gender;
      if (data.dateOfBirth !== undefined) member.dateOfBirth = data.dateOfBirth;
      if (data.notes !== undefined) member.notes = data.notes.trim();
      if (data.status) member.status = data.status;

      return member;
    }
  }

  async deleteMember(
    id: string,
    opts?: { reason?: unknown; resolution?: unknown; actor?: AuthenticatedUser }
  ) {
    const reason = normalizeSoftDeleteReason(
      opts?.reason,
      'Tạm khóa & xóa mềm hồ sơ hội viên theo quy định quản trị'
    );
    const customResolution =
      typeof opts?.resolution === 'string' && opts.resolution.trim().length > 0
        ? opts.resolution.trim().slice(0, 400)
        : 'Mang theo Email/SĐT đăng ký tới trực tiếp Quầy Lễ tân chi nhánh hoặc gọi Hotline Quản lý để đối chiếu nguyên nhân và yêu cầu mở khóa lại tài khoản.';

    if (await isDatabaseReachable()) {
      const member = await prisma.member.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true, isActive: true } },
        },
      });
      if (!member) {
        throw new AppError('Hội viên không tồn tại.', 404, 'NOT_FOUND');
      }

      const now = new Date();
      const [activeSubs, pendingPays, upcomingClasses, upcomingPt] = await Promise.all([
        prisma.membership.count({
          where: { memberId: member.id, status: { in: ['ACTIVE', 'FROZEN'] } },
        }),
        prisma.payment.count({
          where: { memberId: member.id, status: 'PENDING' },
        }),
        prisma.booking.count({
          where: {
            memberId: member.id,
            status: { in: ['BOOKED', 'WAITLISTED'] },
            classSession: { startsAt: { gt: now }, status: 'SCHEDULED' },
          },
        }),
        prisma.ptBooking.count({
          where: {
            memberId: member.id,
            status: { in: ['PENDING', 'CONFIRMED'] },
            scheduledAt: { gt: now },
          },
        }),
      ]);

      if (activeSubs > 0 || pendingPays > 0 || upcomingClasses > 0 || upcomingPt > 0) {
        const blockers: string[] = [];
        if (activeSubs > 0) blockers.push(`${activeSubs} gói tập đang ACTIVE/FROZEN`);
        if (pendingPays > 0) blockers.push(`${pendingPays} hóa đơn chờ thanh toán (PENDING)`);
        if (upcomingClasses > 0) blockers.push(`${upcomingClasses} lịch lớp học sắp tới`);
        if (upcomingPt > 0) blockers.push(`${upcomingPt} lịch PT 1:1 sắp diễn ra`);
        throw new AppError(
          `Không thể xóa mềm hội viên "${member.user.fullName}" vì đang còn ${blockers.join(', ')}. Vui lòng hủy/hoàn tất gói tập và lịch hẹn trước.`,
          409,
          'MEMBER_HAS_ACTIVE_COMMITMENTS'
        );
      }

      const lockedAt = new Date().toISOString();
      await prisma.$transaction(async (tx) => {
        await tx.member.update({
          where: { id: member.id },
          data: { status: MemberStatus.CANCELLED, deletedAt: new Date() },
        });
        await tx.user.update({
          where: { id: member.userId },
          data: { isActive: false, refreshTokenHash: null },
        });
      });

      const contact = await resolveSupportContact(member.homeBranchId, 'MEMBER');
      recordAccountLock(member.userId, member.user.email, {
        ...contact,
        reason,
        lockedAt,
        resolution: customResolution,
      });

      await auditService.log({
        actorId: opts?.actor?.id,
        actorRole: opts?.actor?.role,
        branchId: member.homeBranchId,
        action: 'MEMBER_SOFT_DELETED',
        entityType: 'USER',
        entityId: member.userId,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { memberId: member.id, status: member.status, isActive: member.user.isActive },
        afterJson: {
          memberId: member.id,
          status: MemberStatus.CANCELLED,
          isActive: false,
          reason,
          resolution: customResolution,
          lockedAt,
        },
      });

      dispatchThreePartUserNotice({
        userId: member.userId,
        email: member.user.email,
        phone: member.user.phone,
        fullName: member.user.fullName,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: 'Thông báo tạm khóa & ngừng kích hoạt tài khoản Hội viên',
        summary: `Tài khoản hội viên ${member.user.fullName} đã được tạm khóa mềm bởi Ban Quản lý FitCore.`,
        reason,
        contact,
        resolution: customResolution,
        dedupeKey: `member_lock_${member.id}_${Date.now()}`,
      });

      return {
        success: true,
        message: 'Đã xóa mềm & khóa tài khoản hội viên, đồng thời gửi thông báo giải trình 3 phần.',
      };
    } else {
      const idx = inMemoryMembersList.findIndex((m) => m.id === id);
      if (idx === -1) {
        throw new AppError('Hội viên không tồn tại.', 404, 'NOT_FOUND');
      }
      const target = inMemoryMembersList[idx];
      const now = Date.now();

      const hasActiveMemStore = Array.from(membershipStore.values()).some(
        (m) =>
          (m.memberId === target.id || m.memberId === target.userId) &&
          (m.status === 'ACTIVE' || m.status === 'FROZEN')
      );
      const hasInlineActive = Boolean(
        target.activeMembership &&
          (target.activeMembership.status === 'ACTIVE' ||
            target.activeMembership.status === 'FROZEN')
      );
      const hasPendingPay = Array.from(paymentStore.values()).some(
        (p) =>
          (p.memberId === target.id || p.memberId === target.userId) && p.status === 'PENDING'
      );
      const hasUpcomingClass = Array.from(bookingStore.values()).some((b) => {
        if (
          (b.memberId !== target.id && b.memberId !== target.userId) ||
          (b.status !== 'BOOKED' && b.status !== 'WAITLISTED')
        ) {
          return false;
        }
        const sess = classSessionStore.get(b.sessionId);
        return Boolean(sess && sess.startsAt.getTime() > now);
      });
      const hasUpcomingPt = Array.from(ptBookingStore.values()).some(
        (pt) =>
          (pt.memberId === target.id || pt.memberId === target.userId) &&
          (pt.status === 'PENDING' || pt.status === 'CONFIRMED') &&
          pt.scheduledAt.getTime() > now
      );

      if (hasActiveMemStore || hasInlineActive || hasPendingPay || hasUpcomingClass || hasUpcomingPt) {
        throw new AppError(
          `Không thể xóa mềm hội viên "${target.fullName}" vì đang còn gói tập ACTIVE/FROZEN, hóa đơn chờ thanh toán hoặc lịch tập sắp tới. Vui lòng hủy/hoàn tất trước.`,
          409,
          'MEMBER_HAS_ACTIVE_COMMITMENTS'
        );
      }

      const lockedAt = new Date().toISOString();
      target.status = MemberStatus.CANCELLED;
      setOfflineUserActive(target.userId, false);
      setOfflineUserActive(target.email, false);

      const contact = await resolveSupportContact(target.homeBranchId, 'MEMBER');
      recordAccountLock(target.userId, target.email, {
        ...contact,
        reason,
        lockedAt,
        resolution: customResolution,
      });

      await auditService.log({
        actorId: opts?.actor?.id,
        actorRole: opts?.actor?.role,
        branchId: target.homeBranchId,
        action: 'MEMBER_SOFT_DELETED',
        entityType: 'USER',
        entityId: target.userId,
        outcome: AuditOutcome.SUCCESS,
        afterJson: {
          memberId: target.id,
          status: MemberStatus.CANCELLED,
          isActive: false,
          reason,
          resolution: customResolution,
          lockedAt,
        },
      });

      dispatchThreePartUserNotice({
        userId: target.userId,
        email: target.email,
        phone: target.phone,
        fullName: target.fullName,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: 'Thông báo tạm khóa & ngừng kích hoạt tài khoản Hội viên',
        summary: `Tài khoản hội viên ${target.fullName} đã được tạm khóa mềm bởi Ban Quản lý FitCore.`,
        reason,
        contact,
        resolution: customResolution,
        dedupeKey: `member_lock_${target.id}_${Date.now()}`,
      });

      return {
        success: true,
        message: 'Đã xóa mềm & khóa tài khoản hội viên, đồng thời gửi thông báo giải trình 3 phần.',
      };
    }
  }

  async restoreMember(id: string, opts?: { reason?: unknown; actor?: AuthenticatedUser }) {
    const reason = normalizeSoftDeleteReason(
      opts?.reason,
      'Đã xác minh xử lý xong yêu cầu — khôi phục hoạt động tài khoản hội viên'
    );

    if (await isDatabaseReachable()) {
      const member = await prisma.member.findUnique({
        where: { id },
        include: { user: { select: { id: true, fullName: true, email: true, phone: true } } },
      });
      if (!member) {
        throw new AppError('Hội viên không tồn tại.', 404, 'NOT_FOUND');
      }

      await prisma.$transaction(async (tx) => {
        await tx.member.update({
          where: { id: member.id },
          data: { status: MemberStatus.ACTIVE, deletedAt: null },
        });
        await tx.user.update({
          where: { id: member.userId },
          data: { isActive: true, deletedAt: null },
        });
      });

      clearAccountLock(member.userId, member.user.email);

      await auditService.log({
        actorId: opts?.actor?.id,
        actorRole: opts?.actor?.role,
        branchId: member.homeBranchId,
        action: 'MEMBER_RESTORED',
        entityType: 'USER',
        entityId: member.userId,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { memberId: member.id, status: MemberStatus.ACTIVE, isActive: true, reason },
      });

      const reopenContent = `Tài khoản hội viên ${member.user.fullName} đã được mở khóa & kích hoạt trở lại. Ghi chú: ${reason}`;
      notificationService.createWithDedupe({
        userId: member.userId,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: 'Tài khoản Hội viên đã được mở khóa trở lại',
        content: reopenContent,
        dedupeKey: `member_restore_${member.id}_${Date.now()}`,
      });
      void integrationsService
        .notifyScheduleUpdate({
          email: member.user.email,
          phone: member.user.phone,
          fullName: member.user.fullName,
          title: 'Tài khoản FitCore của bạn đã được mở khóa trở lại',
          message: reopenContent,
          eventKey: `member_restore_${member.id}_${Date.now()}`,
        })
        .catch(() => {});

      return { success: true, message: 'Đã mở khóa và khôi phục tài khoản hội viên thành công.' };
    } else {
      const idx = inMemoryMembersList.findIndex((m) => m.id === id);
      if (idx === -1) {
        throw new AppError('Hội viên không tồn tại.', 404, 'NOT_FOUND');
      }
      const target = inMemoryMembersList[idx];
      target.status = MemberStatus.ACTIVE;
      setOfflineUserActive(target.userId, true);
      setOfflineUserActive(target.email, true);
      clearAccountLock(target.userId, target.email);

      await auditService.log({
        actorId: opts?.actor?.id,
        actorRole: opts?.actor?.role,
        branchId: target.homeBranchId,
        action: 'MEMBER_RESTORED',
        entityType: 'USER',
        entityId: target.userId,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { memberId: target.id, status: MemberStatus.ACTIVE, isActive: true, reason },
      });

      notificationService.createWithDedupe({
        userId: target.userId,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: 'Tài khoản Hội viên đã được mở khóa trở lại',
        content: `Tài khoản hội viên ${target.fullName} đã được mở khóa & kích hoạt trở lại. Ghi chú: ${reason}`,
        dedupeKey: `member_restore_${target.id}_${Date.now()}`,
      });

      return { success: true, message: 'Đã mở khóa và khôi phục tài khoản hội viên thành công.' };
    }
  }

  // Preview CSV without inserting to database
  previewCsv(csvContent: string): {
    totalRows: number;
    validCount: number;
    invalidCount: number;
    previewRows: CsvPreviewRow[];
    errors: CsvRowError[];
  } {
    if (!csvContent || !csvContent.trim()) {
      throw new Error('Tập tin CSV không có nội dung hoặc rỗng.');
    }

    const lines = csvContent
      .replace(/^\uFEFF/, '') // Strip UTF-8 BOM
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length < 2) {
      throw new Error('Tệp CSV phải có ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu.');
    }

    const headers = lines[0].split(',').map((h) => h.replace(/["']/g, '').trim().toLowerCase());

    // Validate expected columns
    const hasName = headers.some((h) => h.includes('tên') || h.includes('name'));
    const hasEmail = headers.some((h) => h.includes('email') || h.includes('mail'));

    if (!hasName || !hasEmail) {
      throw new Error('Tệp CSV thiếu các cột bắt buộc: "Họ và tên", "Email".');
    }

    const previewRows: CsvPreviewRow[] = [];
    const errors: CsvRowError[] = [];
    const seenEmails = new Set<string>();

    for (let i = 1; i < lines.length; i++) {
      const rawCols = lines[i].split(',').map((c) => c.replace(/^["']|["']$/g, '').trim());
      const fullName = rawCols[0] || '';
      const email = (rawCols[1] || '').toLowerCase();
      const phone = rawCols[2] || '';
      const gender = rawCols[3] || 'Khác';
      const dateOfBirth = rawCols[4] || '';
      const notes = rawCols[5] || '';

      const rowErrors: string[] = [];

      if (!fullName || fullName.length < 2) {
        rowErrors.push('Họ tên hội viên phải từ 2 ký tự trở lên.');
        errors.push({ row: i + 1, field: 'fullName', message: 'Họ tên hội viên phải từ 2 ký tự trở lên.' });
      }

      if (!email) {
        rowErrors.push('Email không được để trống.');
        errors.push({ row: i + 1, field: 'email', message: 'Email không được để trống.' });
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        rowErrors.push('Email không đúng định dạng hợp lệ.');
        errors.push({ row: i + 1, field: 'email', message: 'Email không đúng định dạng hợp lệ.' });
      } else if (seenEmails.has(email)) {
        rowErrors.push('Email bị trùng lặp trong tệp CSV này.');
        errors.push({ row: i + 1, field: 'email', message: 'Email bị trùng lặp trong tệp CSV này.' });
      } else {
        seenEmails.add(email);
      }

      if (phone && !/^(0|\+84)[0-9]{9,10}$/.test(phone)) {
        rowErrors.push('Số điện thoại không đúng định dạng 10 số.');
        errors.push({ row: i + 1, field: 'phone', message: 'Số điện thoại không đúng định dạng 10 số.' });
      }

      previewRows.push({
        row: i + 1,
        fullName,
        email,
        phone,
        gender,
        dateOfBirth,
        notes,
        isValid: rowErrors.length === 0,
        errors: rowErrors,
      });
    }

    const validCount = previewRows.filter((r) => r.isValid).length;
    const invalidCount = previewRows.filter((r) => !r.isValid).length;

    return {
      totalRows: previewRows.length,
      validCount,
      invalidCount,
      previewRows,
      errors,
    };
  }

  // Import confirmed valid rows into Database/Store
  async importCsv(rows: Array<{
    fullName: string;
    email: string;
    phone?: string;
    gender?: string;
    dateOfBirth?: string;
    notes?: string;
  }>) {
    let importedCount = 0;
    let failedCount = 0;
    const errors: Array<{ row: number; email: string; message: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      try {
        await this.createMember({
          fullName: row.fullName,
          email: row.email,
          phone: row.phone,
          gender: row.gender,
          dateOfBirth: row.dateOfBirth,
          notes: row.notes,
        });
        importedCount++;
      } catch (err) {
        failedCount++;
        errors.push({
          row: i + 1,
          email: row.email,
          message: err instanceof Error ? err.message : 'Lỗi không xác định khi lưu hội viên',
        });
      }
    }

    return {
      totalSubmitted: rows.length,
      importedCount,
      failedCount,
      errors,
    };
  }

  // Return standard CSV template with UTF-8 BOM
  getTemplateCsv(): string {
    const BOM = '\uFEFF';
    const csvContent =
      'Họ và tên,Email,Số điện thoại,Giới tính,Ngày sinh (YYYY-MM-DD),Ghi chú\n' +
      'Nguyễn Văn An,nguyenvanan@gmail.com,0901234567,Nam,1995-05-15,Hội viên mới đăng ký\n' +
      'Trần Thị Mai,tranmai@gmail.com,0987654321,Nữ,1998-08-20,Ưu tiên lớp Yoga sáng\n' +
      'Lê Hoàng Long,hoanglong@gmail.com,0912345678,Nam,1992-12-01,Tập Gym tăng cơ';

    return BOM + csvContent;
  }

  async getMemberSummary(id: string) {
    if (process.env.NODE_ENV !== 'test' && (await isDatabaseReachable())) {
      const member = await prisma.member.findFirst({
        where: { OR: [{ id }, { userId: id }] },
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true } },
          homeBranch: { select: { id: true, code: true, name: true } },
          memberships: {
            include: { plan: { select: { id: true, name: true, type: true, price: true } } },
            orderBy: { createdAt: 'desc' },
            take: 10,
          },
          checkIns: {
            include: { branch: { select: { name: true } } },
            orderBy: { createdAt: 'desc' },
            take: 15,
          },
          payments: {
            include: { membership: { include: { plan: { select: { name: true } } } } },
            orderBy: { createdAt: 'desc' },
            take: 15,
          },
          memberVouchers: {
            include: { voucher: { select: { code: true, discountType: true, discountValue: true } } },
            orderBy: { assignedAt: 'desc' },
            take: 15,
          },
        },
      });
      if (!member) {
        throw new Error('Không tìm thấy hồ sơ hội viên.');
      }
      return {
        member: {
          id: member.id,
          userId: member.userId,
          fullName: member.user.fullName,
          email: member.user.email,
          phone: member.user.phone,
          gender: member.gender,
          dateOfBirth: member.dateOfBirth ? member.dateOfBirth.toISOString().slice(0, 10) : null,
          notes: member.notes,
          status: member.status,
          qrToken: member.qrToken,
          joinedAt: member.joinedAt,
          homeBranch: member.homeBranch,
        },
        memberships: member.memberships.map((ms) => ({
          id: ms.id,
          planName: ms.plan.name,
          planType: ms.plan.type,
          priceSnapshot: ms.priceSnapshot,
          startDate: ms.startDate,
          endDate: ms.endDate,
          sessionsLeft: ms.sessionsLeft,
          status: ms.status,
        })),
        checkIns: member.checkIns.map((c) => ({
          id: c.id,
          method: c.method,
          branchName: c.branch.name,
          note: c.note,
          createdAt: c.createdAt,
        })),
        payments: member.payments.map((p) => ({
          id: p.id,
          invoiceCode: p.invoiceCode,
          planName: p.membership.plan.name,
          finalAmount: p.finalAmount,
          method: p.method,
          status: p.status,
          createdAt: p.createdAt,
        })),
        vouchers: member.memberVouchers.map((mv) => ({
          id: mv.id,
          code: mv.voucher.code,
          discountType: mv.voucher.discountType,
          discountValue: mv.voucher.discountValue,
          status: mv.status,
          expiresAt: mv.expiresAt,
        })),
      };
    }

    const mem = inMemoryMembersList.find((m) => m.id === id || m.userId === id);
    if (!mem) {
      throw new Error('Không tìm thấy hồ sơ hội viên.');
    }
    return {
      member: {
        id: mem.id,
        userId: mem.userId,
        fullName: mem.fullName,
        email: mem.email,
        phone: mem.phone,
        gender: mem.gender,
        dateOfBirth: mem.dateOfBirth,
        notes: mem.notes,
        status: mem.status,
        qrToken: mem.qrToken,
        joinedAt: mem.joinedAt,
        homeBranch: { id: 'branch_q1', code: 'Q1-MAIN', name: 'Gym Signature — Quận 1' },
      },
      memberships: mem.activeMembership
        ? [
            {
              id: mem.activeMembership.id,
              planName: mem.activeMembership.planName,
              planType: mem.activeMembership.planType,
              priceSnapshot: mem.activeMembership.price,
              startDate: mem.activeMembership.startDate,
              endDate: mem.activeMembership.endDate,
              sessionsLeft: mem.activeMembership.sessionsLeft,
              status: mem.activeMembership.status,
            },
          ]
        : [],
      checkIns: [],
      payments: [],
      vouchers: [],
    };
  }
}

export const membersService = new MembersService();
