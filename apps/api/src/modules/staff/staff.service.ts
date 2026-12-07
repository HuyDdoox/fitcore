import { AuditOutcome, NotificationType, Role } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { hashPassword } from '../../utils/password.js';
import { inMemoryUsers, isDatabaseReachable, type UserRecord } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CreateStaffInput, UpdateStaffInput } from './staff.schema.js';
import { classSessionStore } from '../classes/class.service.js';
import { ptBookingStore } from '../member-portal/portal.routes.js';
import { notificationService } from '../notifications/notification.routes.js';
import {
  clearAccountLock,
  dispatchThreePartUserNotice,
  recordAccountLock,
  resolveSupportContact,
} from '../../utils/user-notice.js';

export interface StaffDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  branchIds: string[];
  branches: Array<{ id: string; code: string; name: string }>;
  trainerProfile: { id: string; specialty: string | null; bio: string | null } | null;
  createdAt: string;
}

export class StaffError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

const MANAGER_ALLOWED_ROLES = new Set<string>([Role.RECEPTIONIST, Role.TRAINER]);

const inMemoryTrainerMeta = new Map<
  string,
  { id: string; specialty: string | null; bio: string | null }
>([
  [
    'usr_trn_q1',
    {
      id: 't1',
      specialty: 'Strength & Hypertrophy',
      bio: 'Chuyên gia huấn luyện sức mạnh và chỉnh kỹ thuật nền tảng.',
    },
  ],
]);

const FALLBACK_BRANCH_LABELS: Record<string, { code: string; name: string }> = {
  branch_q1: { code: 'Q1-MAIN', name: 'FitCore Signature — Quận 1' },
  branch_q7: { code: 'Q7-PMH', name: 'FitCore Signature — Phú Mỹ Hưng Q7' },
};

function toOfflineDto(u: UserRecord): StaffDto {
  const tMeta = inMemoryTrainerMeta.get(u.id);
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone ?? null,
    role: u.role,
    isActive: u.isActive,
    branchIds: u.branchIds,
    branches: u.branchIds.map((bid) => ({
      id: bid,
      code: FALLBACK_BRANCH_LABELS[bid]?.code ?? bid.toUpperCase(),
      name: FALLBACK_BRANCH_LABELS[bid]?.name ?? bid,
    })),
    trainerProfile:
      u.role === Role.TRAINER
        ? tMeta ?? { id: `trn_${u.id}`, specialty: null, bio: null }
        : null,
    createdAt: u.createdAt.toISOString(),
  };
}

export class StaffService {
  async listStaff(
    actor: AuthenticatedUser,
    branchIdFilter?: string | null,
    roleFilter?: string
  ): Promise<StaffDto[]> {
    if (
      branchIdFilter &&
      branchIdFilter !== 'ALL' &&
      actor.role === Role.BRANCH_MANAGER &&
      !actor.branchIds.includes(branchIdFilter)
    ) {
      throw new StaffError(
        'Bạn không có quyền xem nhân sự của chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }

    if (await isDatabaseReachable()) {
      const rows = await prisma.user.findMany({
        where: {
          role: { not: 'MEMBER' },
          deletedAt: null,
          ...(roleFilter && roleFilter !== 'ALL' ? { role: roleFilter as Role } : {}),
        },
        include: {
          branchRoles: {
            include: {
              branch: { select: { id: true, code: true, name: true } },
            },
          },
          trainer: {
            select: { id: true, specialty: true, bio: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      const mapped: StaffDto[] = rows.map((u) => {
        const branchIds = u.branchRoles.map((br) => br.branchId);
        return {
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          phone: u.phone,
          role: u.role as Role,
          isActive: u.isActive,
          branchIds,
          branches: u.branchRoles.map((br) => ({
            id: br.branch.id,
            code: br.branch.code,
            name: br.branch.name,
          })),
          trainerProfile: u.trainer
            ? {
                id: u.trainer.id,
                specialty: u.trainer.specialty,
                bio: u.trainer.bio,
              }
            : null,
          createdAt: u.createdAt.toISOString(),
        };
      });

      return mapped.filter((s) => {
        if (actor.role === Role.BRANCH_MANAGER) {
          const sharesBranch = s.branchIds.some((bid) => actor.branchIds.includes(bid));
          if (!sharesBranch) return false;
        }
        if (branchIdFilter && branchIdFilter !== 'ALL') {
          if (!s.branchIds.includes(branchIdFilter)) return false;
        }
        return true;
      });
    }

    return Array.from(inMemoryUsers.values())
      .filter((u) => u.role !== Role.MEMBER)
      .filter((u) => {
        if (roleFilter && roleFilter !== 'ALL' && u.role !== roleFilter) return false;
        if (actor.role === Role.BRANCH_MANAGER) {
          if (!u.branchIds.some((bid) => actor.branchIds.includes(bid))) return false;
        }
        if (branchIdFilter && branchIdFilter !== 'ALL') {
          if (!u.branchIds.includes(branchIdFilter)) return false;
        }
        return true;
      })
      .map(toOfflineDto);
  }

  async createStaff(input: CreateStaffInput, actor: AuthenticatedUser): Promise<StaffDto> {
    const uniqueBranches = Array.from(new Set(input.branchIds));

    if (actor.role === Role.BRANCH_MANAGER) {
      if (!MANAGER_ALLOWED_ROLES.has(input.role)) {
        await auditService.log({
          actorId: actor.id,
          actorRole: actor.role,
          branchId: uniqueBranches[0],
          action: 'STAFF_ROLE_ESCALATION_DENIED',
          entityType: 'USER',
          outcome: AuditOutcome.DENIED,
          afterJson: { attemptedRole: input.role, email: input.email },
        });
        throw new StaffError(
          'Quản lý chi nhánh chỉ được tạo nhân sự Lễ tân hoặc Huấn luyện viên.',
          403,
          'FORBIDDEN_ROLE_ESCALATION'
        );
      }

      const outOfScope = uniqueBranches.some((bid) => !actor.branchIds.includes(bid));
      if (outOfScope) {
        await auditService.log({
          actorId: actor.id,
          actorRole: actor.role,
          branchId: uniqueBranches[0],
          action: 'STAFF_BRANCH_SCOPE_DENIED',
          entityType: 'USER',
          outcome: AuditOutcome.DENIED,
          afterJson: { attemptedBranches: uniqueBranches },
        });
        throw new StaffError(
          'Không thể phân công nhân sự sang chi nhánh ngoài phạm vi quản lý.',
          403,
          'FORBIDDEN_BRANCH_SCOPE'
        );
      }
    }

    const passwordHash = await hashPassword(input.password);

    if (await isDatabaseReachable()) {
      const existing = await prisma.user.findUnique({ where: { email: input.email } });
      if (existing) {
        throw new StaffError(`Email "${input.email}" đã tồn tại trong hệ thống.`, 409, 'EMAIL_EXISTS');
      }

      const branchesFound = await prisma.branch.findMany({
        where: { id: { in: uniqueBranches }, deletedAt: null },
        select: { id: true, code: true, name: true },
      });
      if (branchesFound.length !== uniqueBranches.length) {
        throw new StaffError('Một hoặc nhiều chi nhánh được chọn không tồn tại.', 404, 'BRANCH_NOT_FOUND');
      }

      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            fullName: input.fullName,
            phone: input.phone?.trim() || null,
            role: input.role as Role,
            isActive: true,
          },
        });

        await tx.userBranchRole.createMany({
          data: uniqueBranches.map((branchId) => ({
            userId: user.id,
            branchId,
            role: input.role as Role,
          })),
        });

        let trainerRow: { id: string; specialty: string | null; bio: string | null } | null = null;
        if (input.role === Role.TRAINER) {
          const t = await tx.trainer.create({
            data: {
              userId: user.id,
              branchId: uniqueBranches[0],
              specialty: input.specialty?.trim() || 'Strength & Conditioning',
              bio: input.bio?.trim() || null,
              isActive: true,
            },
            select: { id: true, specialty: true, bio: true },
          });
          trainerRow = t;
        }

        return { user, trainerRow };
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: uniqueBranches[0],
        action: 'STAFF_CREATED',
        entityType: 'USER',
        entityId: created.user.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { email: created.user.email, role: created.user.role, branchIds: uniqueBranches },
      });

      return {
        id: created.user.id,
        email: created.user.email,
        fullName: created.user.fullName,
        phone: created.user.phone,
        role: created.user.role as Role,
        isActive: created.user.isActive,
        branchIds: uniqueBranches,
        branches: branchesFound,
        trainerProfile: created.trainerRow,
        createdAt: created.user.createdAt.toISOString(),
      };
    }

    if (inMemoryUsers.has(input.email)) {
      throw new StaffError(`Email "${input.email}" đã tồn tại trong hệ thống.`, 409, 'EMAIL_EXISTS');
    }

    const now = new Date();
    const userRec: UserRecord = {
      id: `usr_stf_${Date.now()}`,
      email: input.email,
      passwordHash,
      fullName: input.fullName,
      phone: input.phone?.trim() || null,
      role: input.role as Role,
      branchIds: uniqueBranches,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    inMemoryUsers.set(userRec.email, userRec);

    if (input.role === Role.TRAINER) {
      inMemoryTrainerMeta.set(userRec.id, {
        id: `trn_${Date.now()}`,
        specialty: input.specialty?.trim() || 'Strength & Conditioning',
        bio: input.bio?.trim() || null,
      });
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: uniqueBranches[0],
      action: 'STAFF_CREATED',
      entityType: 'USER',
      entityId: userRec.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { email: userRec.email, role: userRec.role, branchIds: uniqueBranches },
    });

    return toOfflineDto(userRec);
  }

  async updateStaff(
    userId: string,
    input: UpdateStaffInput,
    actor: AuthenticatedUser
  ): Promise<StaffDto> {
    if (userId === actor.id && input.isActive === false) {
      throw new StaffError('Không thể tự khóa tài khoản của chính mình.', 400, 'SELF_DEACTIVATION');
    }

    if (await isDatabaseReachable()) {
      const target = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          branchRoles: { include: { branch: { select: { id: true, code: true, name: true } } } },
          trainer: { select: { id: true, specialty: true, bio: true } },
        },
      });
      if (!target || target.deletedAt || target.role === Role.MEMBER) {
        throw new StaffError('Không tìm thấy hồ sơ nhân sự.', 404, 'NOT_FOUND');
      }

      const currentBranchIds = target.branchRoles.map((br) => br.branchId);
      const nextRole = (input.role ?? target.role) as Role;
      const nextBranchIds = input.branchIds ? Array.from(new Set(input.branchIds)) : currentBranchIds;

      if (actor.role === Role.BRANCH_MANAGER) {
        if (!MANAGER_ALLOWED_ROLES.has(target.role) || !MANAGER_ALLOWED_ROLES.has(nextRole)) {
          await auditService.log({
            actorId: actor.id,
            actorRole: actor.role,
            action: 'STAFF_ROLE_ESCALATION_DENIED',
            entityType: 'USER',
            entityId: target.id,
            outcome: AuditOutcome.DENIED,
            afterJson: { existingRole: target.role, attemptedRole: nextRole },
          });
          throw new StaffError(
            'Quản lý chi nhánh chỉ được chỉnh sửa Lễ tân hoặc Huấn luyện viên.',
            403,
            'FORBIDDEN_ROLE_ESCALATION'
          );
        }

        const targetInManagerBranch = currentBranchIds.some((bid) => actor.branchIds.includes(bid));
        const nextBranchesValid = nextBranchIds.every((bid) => actor.branchIds.includes(bid));
        if (!targetInManagerBranch || !nextBranchesValid) {
          throw new StaffError(
            'Không có quyền quản lý nhân sự thuộc chi nhánh khác.',
            403,
            'FORBIDDEN_BRANCH_SCOPE'
          );
        }
      }

      // Business guardrails when locking/soft-deactivating a staff account
      if (input.isActive === false && target.isActive) {
        if (target.role === Role.SUPER_ADMIN) {
          const activeAdmins = await prisma.user.count({
            where: { role: Role.SUPER_ADMIN, isActive: true, deletedAt: null },
          });
          if (activeAdmins <= 1) {
            throw new StaffError(
              'Không thể khóa tài khoản SUPER_ADMIN hoạt động cuối cùng của hệ thống.',
              409,
              'LAST_SUPER_ADMIN'
            );
          }
        }
        if (target.trainer) {
          const now = new Date();
          const [upcomingClasses, upcomingPt] = await Promise.all([
            prisma.classSession.count({
              where: {
                trainerId: target.trainer.id,
                status: 'SCHEDULED',
                startsAt: { gt: now },
              },
            }),
            prisma.ptBooking.count({
              where: {
                trainerId: target.trainer.id,
                status: { in: ['PENDING', 'CONFIRMED'] },
                scheduledAt: { gt: now },
              },
            }),
          ]);
          if (upcomingClasses > 0 || upcomingPt > 0) {
            throw new StaffError(
              `Không thể khóa tài khoản HLV "${target.fullName}" vì đang có ${upcomingClasses} ca dạy lớp nhóm và ${upcomingPt} lịch PT 1:1 sắp diễn ra. Vui lòng phân công HLV thay thế hoặc hủy lịch trước.`,
              409,
              'TRAINER_HAS_UPCOMING_SCHEDULE'
            );
          }
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const user = await tx.user.update({
          where: { id: target.id },
          data: {
            fullName: input.fullName ?? target.fullName,
            phone: input.phone !== undefined ? input.phone?.trim() || null : target.phone,
            role: nextRole,
            isActive: input.isActive !== undefined ? input.isActive : target.isActive,
            ...(input.isActive === false ? { refreshTokenHash: null } : {}),
          },
        });

        if (input.branchIds || (input.role && input.role !== target.role)) {
          await tx.userBranchRole.deleteMany({ where: { userId: target.id } });
          await tx.userBranchRole.createMany({
            data: nextBranchIds.map((branchId) => ({
              userId: target.id,
              branchId,
              role: nextRole,
            })),
          });
        }

        let trainerRow = target.trainer;
        if (nextRole === Role.TRAINER) {
          trainerRow = await tx.trainer.upsert({
            where: { userId: target.id },
            create: {
              userId: target.id,
              branchId: nextBranchIds[0] ?? 'branch_q1',
              specialty: input.specialty?.trim() || 'Strength & Conditioning',
              bio: input.bio?.trim() || null,
              isActive: user.isActive,
            },
            update: {
              branchId: nextBranchIds[0] ?? 'branch_q1',
              specialty:
                input.specialty !== undefined
                  ? input.specialty?.trim() || null
                  : target.trainer?.specialty ?? null,
              bio:
                input.bio !== undefined ? input.bio?.trim() || null : target.trainer?.bio ?? null,
              isActive: user.isActive,
            },
            select: { id: true, specialty: true, bio: true },
          });
        } else if (target.trainer && input.isActive === false) {
          await tx.trainer.update({
            where: { userId: target.id },
            data: { isActive: false },
          });
        }

        const refreshedBranches = await tx.userBranchRole.findMany({
          where: { userId: target.id },
          include: { branch: { select: { id: true, code: true, name: true } } },
        });

        return { user, trainerRow, refreshedBranches };
      });

      const isLockAction = input.isActive === false && target.isActive;
      const isUnlockAction = input.isActive === true && !target.isActive;
      const lockReason =
        input.reason?.trim() ||
        'Tạm khóa tài khoản nhân sự để rà soát / bàn giao công việc theo quyết định quản lý';
      const lockResolution =
        input.resolution?.trim() ||
        'Vui lòng liên hệ trực tiếp Quản lý Chi nhánh hoặc Ban Giám đốc FitCore để đối chiếu bàn giao công việc và mở khóa lại tài khoản.';
      const lockedAt = new Date().toISOString();

      if (isLockAction) {
        const contact = await resolveSupportContact(nextBranchIds[0] ?? currentBranchIds[0], 'STAFF');
        recordAccountLock(target.id, target.email, {
          ...contact,
          reason: lockReason,
          lockedAt,
          resolution: lockResolution,
        });
        dispatchThreePartUserNotice({
          userId: target.id,
          email: target.email,
          phone: target.phone,
          fullName: target.fullName,
          type: NotificationType.MEMBERSHIP_EXPIRING,
          title: 'Thông báo tạm khóa tài khoản Nhân sự / HLV',
          summary: `Tài khoản công tác của bạn (${target.email}) đã được tạm khóa bởi ${actor.fullName}.`,
          reason: lockReason,
          contact,
          resolution: lockResolution,
          dedupeKey: `staff_lock_${target.id}_${Date.now()}`,
        });
      } else if (isUnlockAction) {
        clearAccountLock(target.id, target.email);
        notificationService.createWithDedupe({
          userId: target.id,
          type: NotificationType.MEMBERSHIP_EXPIRING,
          title: 'Tài khoản Nhân sự / HLV đã được mở khóa trở lại',
          content: `Tài khoản công tác của bạn đã được ${actor.fullName} kích hoạt hoạt động trở lại.`,
          dedupeKey: `staff_unlock_${target.id}_${Date.now()}`,
        });
      }

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: nextBranchIds[0],
        action: isLockAction ? 'STAFF_LOCKED' : isUnlockAction ? 'STAFF_UNLOCKED' : 'STAFF_UPDATED',
        entityType: 'USER',
        entityId: target.id,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { role: target.role, isActive: target.isActive },
        afterJson: {
          role: updated.user.role,
          isActive: updated.user.isActive,
          branchIds: nextBranchIds,
          ...(isLockAction ? { reason: lockReason, resolution: lockResolution, lockedAt } : {}),
        },
      });

      return {
        id: updated.user.id,
        email: updated.user.email,
        fullName: updated.user.fullName,
        phone: updated.user.phone,
        role: updated.user.role as Role,
        isActive: updated.user.isActive,
        branchIds: updated.refreshedBranches.map((br) => br.branchId),
        branches: updated.refreshedBranches.map((br) => br.branch),
        trainerProfile: nextRole === Role.TRAINER ? updated.trainerRow : null,
        createdAt: updated.user.createdAt.toISOString(),
      };
    }

    // Offline fallback mode
    const found = Array.from(inMemoryUsers.values()).find((u) => u.id === userId && u.role !== Role.MEMBER);
    if (!found) {
      throw new StaffError('Không tìm thấy hồ sơ nhân sự.', 404, 'NOT_FOUND');
    }

    const nextRole = (input.role ?? found.role) as Role;
    const nextBranchIds = input.branchIds ? Array.from(new Set(input.branchIds)) : found.branchIds;

    if (actor.role === Role.BRANCH_MANAGER) {
      if (!MANAGER_ALLOWED_ROLES.has(found.role) || !MANAGER_ALLOWED_ROLES.has(nextRole)) {
        await auditService.log({
          actorId: actor.id,
          actorRole: actor.role,
          action: 'STAFF_ROLE_ESCALATION_DENIED',
          entityType: 'USER',
          entityId: found.id,
          outcome: AuditOutcome.DENIED,
        });
        throw new StaffError(
          'Quản lý chi nhánh chỉ được chỉnh sửa Lễ tân hoặc Huấn luyện viên.',
          403,
          'FORBIDDEN_ROLE_ESCALATION'
        );
      }
      const sharesBranch = found.branchIds.some((bid) => actor.branchIds.includes(bid));
      const allAllowed = nextBranchIds.every((bid) => actor.branchIds.includes(bid));
      if (!sharesBranch || !allAllowed) {
        throw new StaffError(
          'Không có quyền quản lý nhân sự thuộc chi nhánh khác.',
          403,
          'FORBIDDEN_BRANCH_SCOPE'
        );
      }
    }

    const wasActive = found.isActive;
    if (input.isActive === false && wasActive) {
      if (found.role === Role.SUPER_ADMIN) {
        const activeAdmins = Array.from(inMemoryUsers.values()).filter(
          (u) => u.role === Role.SUPER_ADMIN && u.isActive
        ).length;
        if (activeAdmins <= 1) {
          throw new StaffError(
            'Không thể khóa tài khoản SUPER_ADMIN hoạt động cuối cùng của hệ thống.',
            409,
            'LAST_SUPER_ADMIN'
          );
        }
      }
      if (found.role === Role.TRAINER) {
        const now = Date.now();
        const trainerMetaId = inMemoryTrainerMeta.get(found.id)?.id;
        const upcomingClasses = Array.from(classSessionStore.values()).filter(
          (s) =>
            (s.trainerId === found.id || (trainerMetaId && s.trainerId === trainerMetaId)) &&
            (s.status ?? 'SCHEDULED') === 'SCHEDULED' &&
            s.startsAt.getTime() > now
        ).length;
        const upcomingPt = Array.from(ptBookingStore.values()).filter(
          (pt) =>
            (pt.trainerId === found.id || (trainerMetaId && pt.trainerId === trainerMetaId)) &&
            (pt.status === 'PENDING' || pt.status === 'CONFIRMED') &&
            pt.scheduledAt.getTime() > now
        ).length;
        if (upcomingClasses > 0 || upcomingPt > 0) {
          throw new StaffError(
            `Không thể khóa tài khoản HLV "${found.fullName}" vì đang có ${upcomingClasses} ca dạy lớp nhóm và ${upcomingPt} lịch PT 1:1 sắp diễn ra. Vui lòng phân công HLV thay thế hoặc hủy lịch trước.`,
            409,
            'TRAINER_HAS_UPCOMING_SCHEDULE'
          );
        }
      }
    }

    found.fullName = input.fullName ?? found.fullName;
    if (input.phone !== undefined) found.phone = input.phone?.trim() || null;
    found.role = nextRole;
    found.branchIds = nextBranchIds;
    if (input.isActive !== undefined) found.isActive = input.isActive;
    if (input.isActive === false) found.refreshTokenHash = null;
    found.updatedAt = new Date();

    if (nextRole === Role.TRAINER) {
      const existingMeta = inMemoryTrainerMeta.get(found.id);
      inMemoryTrainerMeta.set(found.id, {
        id: existingMeta?.id ?? `trn_${found.id}`,
        specialty:
          input.specialty !== undefined
            ? input.specialty?.trim() || null
            : existingMeta?.specialty ?? null,
        bio: input.bio !== undefined ? input.bio?.trim() || null : existingMeta?.bio ?? null,
      });
    }

    const isLockAction = input.isActive === false && wasActive;
    const isUnlockAction = input.isActive === true && !wasActive;
    const lockReason =
      input.reason?.trim() ||
      'Tạm khóa tài khoản nhân sự để rà soát / bàn giao công việc theo quyết định quản lý';
    const lockResolution =
      input.resolution?.trim() ||
      'Vui lòng liên hệ trực tiếp Quản lý Chi nhánh hoặc Ban Giám đốc FitCore để đối chiếu bàn giao công việc và mở khóa lại tài khoản.';
    const lockedAt = new Date().toISOString();

    if (isLockAction) {
      const contact = await resolveSupportContact(nextBranchIds[0], 'STAFF');
      recordAccountLock(found.id, found.email, {
        ...contact,
        reason: lockReason,
        lockedAt,
        resolution: lockResolution,
      });
      dispatchThreePartUserNotice({
        userId: found.id,
        email: found.email,
        phone: found.phone,
        fullName: found.fullName,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: 'Thông báo tạm khóa tài khoản Nhân sự / HLV',
        summary: `Tài khoản công tác của bạn (${found.email}) đã được tạm khóa bởi ${actor.fullName}.`,
        reason: lockReason,
        contact,
        resolution: lockResolution,
        dedupeKey: `staff_lock_${found.id}_${Date.now()}`,
      });
    } else if (isUnlockAction) {
      clearAccountLock(found.id, found.email);
      notificationService.createWithDedupe({
        userId: found.id,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: 'Tài khoản Nhân sự / HLV đã được mở khóa trở lại',
        content: `Tài khoản công tác của bạn đã được ${actor.fullName} kích hoạt hoạt động trở lại.`,
        dedupeKey: `staff_unlock_${found.id}_${Date.now()}`,
      });
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: nextBranchIds[0],
      action: isLockAction ? 'STAFF_LOCKED' : isUnlockAction ? 'STAFF_UNLOCKED' : 'STAFF_UPDATED',
      entityType: 'USER',
      entityId: found.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: {
        role: found.role,
        isActive: found.isActive,
        branchIds: nextBranchIds,
        ...(isLockAction ? { reason: lockReason, resolution: lockResolution, lockedAt } : {}),
      },
    });

    return toOfflineDto(found);
  }
}

export const staffService = new StaffService();
