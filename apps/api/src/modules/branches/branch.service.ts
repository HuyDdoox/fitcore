import { AuditOutcome, BranchStatus, Role, type BranchDto } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CreateBranchInput, UpdateBranchInput } from './branch.schema.js';
import { membershipStore } from '../payments/payment.service.js';
import { classSessionStore } from '../classes/class.service.js';
import { normalizeSoftDeleteReason } from '../../utils/user-notice.js';

export class BranchError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

interface BranchRecord {
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  openTime: string | null;
  closeTime: string | null;
  timezone: string;
  status: BranchStatus;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const inMemoryBranches: Map<string, BranchRecord> = new Map([
  [
    'branch_q1',
    {
      id: 'branch_q1',
      code: 'Q1-MAIN',
      name: 'FitCore Signature — Quận 1',
      address: '128 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM',
      phone: '028-3822-0001',
      openTime: '05:30',
      closeTime: '22:30',
      timezone: 'Asia/Ho_Chi_Minh',
      status: BranchStatus.ACTIVE,
      deletedAt: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'branch_q7',
    {
      id: 'branch_q7',
      code: 'Q7-PMH',
      name: 'FitCore Signature — Phú Mỹ Hưng Q7',
      address: '88 Nguyễn Đức Cảnh, Quận 7, TP.HCM',
      phone: '028-3822-0007',
      openTime: '06:00',
      closeTime: '22:00',
      timezone: 'Asia/Ho_Chi_Minh',
      status: BranchStatus.ACTIVE,
      deletedAt: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
]);

function toDto(b: BranchRecord): BranchDto {
  return {
    id: b.id,
    code: b.code,
    name: b.name,
    address: b.address,
    phone: b.phone,
    openTime: b.openTime,
    closeTime: b.closeTime,
    timezone: b.timezone,
    status: b.status,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

export class BranchService {
  async listBranches(includeInactive = false): Promise<BranchDto[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.branch.findMany({
        where: {
          deletedAt: null,
          ...(includeInactive ? {} : { status: BranchStatus.ACTIVE }),
        },
        orderBy: { createdAt: 'asc' },
      });
      return rows.map((r) =>
        toDto({
          ...r,
          status: r.status as BranchStatus,
        })
      );
    }

    return Array.from(inMemoryBranches.values())
      .filter((b) => !b.deletedAt && (includeInactive || b.status === BranchStatus.ACTIVE))
      .map(toDto);
  }

  async createBranch(input: CreateBranchInput, actor: AuthenticatedUser): Promise<BranchDto> {
    const dbUp = await isDatabaseReachable();
    if (dbUp) {
      const existing = await prisma.branch.findUnique({ where: { code: input.code } });
      if (existing) {
        throw new Error(`Mã chi nhánh "${input.code}" đã tồn tại.`);
      }
      const created = await prisma.branch.create({
        data: {
          code: input.code,
          name: input.name,
          address: input.address ?? null,
          phone: input.phone ?? null,
          openTime: input.openTime ?? null,
          closeTime: input.closeTime ?? null,
          timezone: input.timezone,
          status: BranchStatus.ACTIVE,
        },
      });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: created.id,
        action: 'BRANCH_CREATED',
        entityType: 'BRANCH',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { code: created.code, name: created.name },
      });
      return toDto({ ...created, status: created.status as BranchStatus });
    }

    for (const b of inMemoryBranches.values()) {
      if (b.code === input.code) {
        throw new Error(`Mã chi nhánh "${input.code}" đã tồn tại.`);
      }
    }

    const now = new Date();
    const rec: BranchRecord = {
      id: `branch_${Date.now()}`,
      code: input.code,
      name: input.name,
      address: input.address ?? null,
      phone: input.phone ?? null,
      openTime: input.openTime ?? null,
      closeTime: input.closeTime ?? null,
      timezone: input.timezone,
      status: BranchStatus.ACTIVE,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    inMemoryBranches.set(rec.id, rec);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: rec.id,
      action: 'BRANCH_CREATED',
      entityType: 'BRANCH',
      entityId: rec.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { code: rec.code, name: rec.name },
    });

    return toDto(rec);
  }

  async updateBranch(
    branchId: string,
    input: UpdateBranchInput & { reason?: unknown },
    actor: AuthenticatedUser
  ): Promise<BranchDto> {
    if (input.status !== undefined && actor.role !== Role.SUPER_ADMIN) {
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId,
        action: 'BRANCH_STATUS_CHANGE_DENIED',
        entityType: 'BRANCH',
        entityId: branchId,
        outcome: AuditOutcome.DENIED,
        afterJson: { attemptedStatus: input.status },
      });
      throw new BranchError(
        'Chỉ SUPER_ADMIN mới có quyền thay đổi trạng thái hoạt động của chi nhánh.',
        403,
        'FORBIDDEN'
      );
    }

    const archiveReason =
      input.status === BranchStatus.INACTIVE
        ? normalizeSoftDeleteReason(
            input.reason,
            'Tạm ngưng & lưu trữ chi nhánh theo quyết định vận hành hệ thống'
          )
        : undefined;

    if (await isDatabaseReachable()) {
      const existing = await prisma.branch.findUnique({ where: { id: branchId } });
      if (!existing || existing.deletedAt) {
        throw new BranchError('Không tìm thấy chi nhánh.', 404, 'NOT_FOUND');
      }

      if (input.status === BranchStatus.INACTIVE && existing.status === BranchStatus.ACTIVE) {
        const [activeBranches, activeSubs, upcomingSessions] = await Promise.all([
          prisma.branch.count({ where: { status: 'ACTIVE', deletedAt: null } }),
          prisma.membership.count({
            where: { branchId: existing.id, status: { in: ['ACTIVE', 'FROZEN'] } },
          }),
          prisma.classSession.count({
            where: {
              branchId: existing.id,
              status: 'SCHEDULED',
              startsAt: { gt: new Date() },
            },
          }),
        ]);
        if (activeBranches <= 1) {
          throw new BranchError(
            'Không thể lưu trữ chi nhánh hoạt động cuối cùng của hệ thống FitCore.',
            409,
            'LAST_ACTIVE_BRANCH'
          );
        }
        if (activeSubs > 0 || upcomingSessions > 0) {
          throw new BranchError(
            `Không thể lưu trữ chi nhánh "${existing.name}" vì đang có ${activeSubs} gói hội viên còn hiệu lực và ${upcomingSessions} ca lớp sắp diễn ra. Vui lòng điều chuyển hoặc hoàn tất trước.`,
            409,
            'BRANCH_HAS_ACTIVE_OPERATIONS'
          );
        }
      }

      const updated = await prisma.branch.update({
        where: { id: branchId },
        data: {
          name: input.name ?? existing.name,
          address: input.address !== undefined ? input.address : existing.address,
          phone: input.phone !== undefined ? input.phone : existing.phone,
          openTime: input.openTime !== undefined ? input.openTime : existing.openTime,
          closeTime: input.closeTime !== undefined ? input.closeTime : existing.closeTime,
          timezone: input.timezone ?? existing.timezone,
          status: input.status ?? existing.status,
        },
      });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: updated.id,
        action: input.status === BranchStatus.INACTIVE ? 'BRANCH_ARCHIVED' : 'BRANCH_UPDATED',
        entityType: 'BRANCH',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { name: existing.name, status: existing.status },
        afterJson: {
          name: updated.name,
          status: updated.status,
          ...(archiveReason ? { reason: archiveReason } : {}),
        },
      });
      return toDto({ ...updated, status: updated.status as BranchStatus });
    }

    const existing = inMemoryBranches.get(branchId);
    if (!existing || existing.deletedAt) {
      throw new Error('Không tìm thấy chi nhánh.');
    }

    if (input.status === BranchStatus.INACTIVE && existing.status === BranchStatus.ACTIVE) {
      const activeBranches = Array.from(inMemoryBranches.values()).filter(
        (b) => !b.deletedAt && b.status === BranchStatus.ACTIVE
      ).length;
      if (activeBranches <= 1) {
        throw new BranchError(
          'Không thể lưu trữ chi nhánh hoạt động cuối cùng của hệ thống FitCore.',
          409,
          'LAST_ACTIVE_BRANCH'
        );
      }
      const now = Date.now();
      const activeSubs = Array.from(membershipStore.values()).filter(
        (m) =>
          (m.branchId === existing.id || m.branchId === existing.code) &&
          (m.status === 'ACTIVE' || m.status === 'FROZEN')
      ).length;
      const upcomingSessions = Array.from(classSessionStore.values()).filter(
        (s) =>
          (s.branchId === existing.id || s.branchId === existing.code) &&
          (s.status ?? 'SCHEDULED') === 'SCHEDULED' &&
          s.startsAt.getTime() > now
      ).length;
      if (activeSubs > 0 || upcomingSessions > 0) {
        throw new BranchError(
          `Không thể lưu trữ chi nhánh "${existing.name}" vì đang có ${activeSubs} gói hội viên còn hiệu lực và ${upcomingSessions} ca lớp sắp diễn ra. Vui lòng điều chuyển hoặc hoàn tất trước.`,
          409,
          'BRANCH_HAS_ACTIVE_OPERATIONS'
        );
      }
    }

    const before = { name: existing.name, status: existing.status };
    const updated: BranchRecord = {
      ...existing,
      name: input.name ?? existing.name,
      address: input.address !== undefined ? input.address : existing.address,
      phone: input.phone !== undefined ? input.phone : existing.phone,
      openTime: input.openTime !== undefined ? input.openTime : existing.openTime,
      closeTime: input.closeTime !== undefined ? input.closeTime : existing.closeTime,
      timezone: input.timezone ?? existing.timezone,
      status: input.status ?? existing.status,
      updatedAt: new Date(),
    };
    inMemoryBranches.set(branchId, updated);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId,
      action: input.status === BranchStatus.INACTIVE ? 'BRANCH_ARCHIVED' : 'BRANCH_UPDATED',
      entityType: 'BRANCH',
      entityId: branchId,
      outcome: AuditOutcome.SUCCESS,
      beforeJson: before,
      afterJson: {
        name: updated.name,
        status: updated.status,
        ...(archiveReason ? { reason: archiveReason } : {}),
      },
    });

    return toDto(updated);
  }

  async archiveBranch(
    branchId: string,
    actor: AuthenticatedUser,
    reason?: unknown
  ): Promise<BranchDto> {
    return this.updateBranch(branchId, { status: BranchStatus.INACTIVE, reason }, actor);
  }
}

export const branchService = new BranchService();
