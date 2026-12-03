import { AuditOutcome, BranchStatus, Role, type BranchDto } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CreateBranchInput, UpdateBranchInput } from './branch.schema.js';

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
    input: UpdateBranchInput,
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

    if (await isDatabaseReachable()) {
      const existing = await prisma.branch.findUnique({ where: { id: branchId } });
      if (!existing || existing.deletedAt) {
        throw new BranchError('Không tìm thấy chi nhánh.', 404, 'NOT_FOUND');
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
        action: 'BRANCH_UPDATED',
        entityType: 'BRANCH',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { name: existing.name, status: existing.status },
        afterJson: { name: updated.name, status: updated.status },
      });
      return toDto({ ...updated, status: updated.status as BranchStatus });
    }

    const existing = inMemoryBranches.get(branchId);
    if (!existing || existing.deletedAt) {
      throw new Error('Không tìm thấy chi nhánh.');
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
      action: 'BRANCH_UPDATED',
      entityType: 'BRANCH',
      entityId: branchId,
      outcome: AuditOutcome.SUCCESS,
      beforeJson: before,
      afterJson: { name: updated.name, status: updated.status },
    });

    return toDto(updated);
  }

  async archiveBranch(branchId: string, actor: AuthenticatedUser): Promise<BranchDto> {
    return this.updateBranch(branchId, { status: BranchStatus.INACTIVE }, actor);
  }
}

export const branchService = new BranchService();
