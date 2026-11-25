import { AuditOutcome, Role } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';

export interface AuditLogInput {
  actorId?: string | null;
  actorRole?: Role | null;
  branchId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  outcome?: AuditOutcome;
  beforeJson?: unknown;
  afterJson?: unknown;
  ipAddress?: string | null;
}

export interface AuditLogRecord extends AuditLogInput {
  id: string;
  actorName?: string | null;
  actorEmail?: string | null;
  outcome: AuditOutcome;
  createdAt: Date;
}

const inMemoryAuditLogs: AuditLogRecord[] = [];
const FINANCE_ENTITY_TYPES = ['PAYMENT', 'REFUND', 'VOUCHER', 'MEMBERSHIP'];
const FINANCE_ENTITY_SET = new Set(FINANCE_ENTITY_TYPES);

export class AuditService {
  // Append-only: intentionally no update or delete methods (CORE-012)
  async log(input: AuditLogInput): Promise<AuditLogRecord> {
    const record: AuditLogRecord = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      actorId: input.actorId ?? null,
      actorRole: input.actorRole ?? null,
      branchId: input.branchId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      outcome: input.outcome ?? AuditOutcome.SUCCESS,
      beforeJson: input.beforeJson,
      afterJson: input.afterJson,
      ipAddress: input.ipAddress ?? null,
      createdAt: new Date(),
    };

    inMemoryAuditLogs.unshift(record);
    if (inMemoryAuditLogs.length > 500) {
      inMemoryAuditLogs.pop();
    }

    if (process.env.NODE_ENV !== 'test' && process.env.DATABASE_URL) {
      try {
        await prisma.auditLog.create({
          data: {
            actorId: record.actorId ?? undefined,
            actorRole: record.actorRole ?? undefined,
            branchId: record.branchId ?? undefined,
            action: record.action,
            entityType: record.entityType,
            entityId: record.entityId ?? undefined,
            outcome: record.outcome,
            beforeJson: record.beforeJson ? (record.beforeJson as object) : undefined,
            afterJson: record.afterJson ? (record.afterJson as object) : undefined,
            ipAddress: record.ipAddress ?? undefined,
          },
        });
      } catch {
        // Keep in-memory log if DB write fails transiently
      }
    }

    return record;
  }

  async listLogs(
    actor: AuthenticatedUser,
    filters: { branchId?: string | null; action?: string; limit?: number }
  ): Promise<AuditLogRecord[]> {
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);

    if (await isDatabaseReachable()) {
      const andFilters: Record<string, unknown>[] = [];

      if (actor.role === Role.BRANCH_MANAGER && actor.branchIds.length > 0) {
        andFilters.push({
          OR: [{ branchId: { in: actor.branchIds } }, { branchId: null }],
        });
      }

      if (actor.role === Role.ACCOUNTANT) {
        andFilters.push({ entityType: { in: FINANCE_ENTITY_TYPES } });
        if (actor.branchIds.length > 0) {
          andFilters.push({
            OR: [{ branchId: { in: actor.branchIds } }, { branchId: null }],
          });
        }
      }

      if (filters.branchId) {
        andFilters.push({ branchId: filters.branchId });
      }

      if (filters.action && filters.action.trim()) {
        andFilters.push({
          action: { contains: filters.action.trim(), mode: 'insensitive' },
        });
      }

      const rows = await prisma.auditLog.findMany({
        where: andFilters.length > 0 ? { AND: andFilters } : undefined,
        include: {
          actor: { select: { fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });

      return rows.map((r) => ({
        id: r.id,
        actorId: r.actorId,
        actorName: r.actor?.fullName ?? null,
        actorEmail: r.actor?.email ?? null,
        actorRole: (r.actorRole as Role | null) ?? null,
        branchId: r.branchId,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        outcome: r.outcome as AuditOutcome,
        beforeJson: r.beforeJson ?? undefined,
        afterJson: r.afterJson ?? undefined,
        ipAddress: r.ipAddress,
        createdAt: r.createdAt,
      }));
    }

    return inMemoryAuditLogs
      .filter((entry) => {
        if (actor.role === Role.BRANCH_MANAGER) {
          if (entry.branchId && !actor.branchIds.includes(entry.branchId)) {
            return false;
          }
        }
        if (actor.role === Role.ACCOUNTANT) {
          if (!FINANCE_ENTITY_SET.has(entry.entityType)) {
            return false;
          }
          if (entry.branchId && !actor.branchIds.includes(entry.branchId)) {
            return false;
          }
        }
        if (filters.branchId && entry.branchId !== filters.branchId) {
          return false;
        }
        if (filters.action && !entry.action.toLowerCase().includes(filters.action.toLowerCase())) {
          return false;
        }
        return true;
      })
      .slice(0, limit);
  }
}

export const auditService = new AuditService();
