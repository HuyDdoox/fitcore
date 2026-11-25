import type { Request, Response, NextFunction } from 'express';
import { AuditOutcome, Role } from '@gympilot/shared';
import { auditService } from '../modules/audit-logs/audit.service.js';

interface BranchScopeOptions {
  optional?: boolean;
}

function extractRequestedBranchId(req: Request): string | null {
  const headerVal = req.headers['x-branch-id'];
  if (typeof headerVal === 'string' && headerVal.trim() && headerVal.trim() !== 'ALL') {
    return headerVal.trim();
  }
  const paramVal = req.params?.branchId;
  if (typeof paramVal === 'string' && paramVal.trim()) {
    return paramVal.trim();
  }
  const queryVal = req.query?.branchId;
  if (typeof queryVal === 'string' && queryVal.trim() && queryVal.trim() !== 'ALL') {
    return queryVal.trim();
  }
  const body = req.body as { branchId?: unknown; homeBranchId?: unknown } | undefined;
  if (body && typeof body.branchId === 'string' && body.branchId.trim()) {
    return body.branchId.trim();
  }
  if (body && typeof body.homeBranchId === 'string' && body.homeBranchId.trim()) {
    return body.homeBranchId.trim();
  }
  return null;
}

export function requireBranchScope(options: BranchScopeOptions = {}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Yêu cầu xác thực tài khoản.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const requestedBranchId = extractRequestedBranchId(req);

    // SUPER_ADMIN has global branch visibility
    if (req.user.role === Role.SUPER_ADMIN) {
      req.resolvedBranchId = requestedBranchId;
      next();
      return;
    }

    if (!requestedBranchId) {
      if (options.optional) {
        req.resolvedBranchId = req.user.branchIds[0] ?? null;
        next();
        return;
      }
      res.status(400).json({
        success: false,
        message: 'Thiếu thông tin chi nhánh (branchId).',
        code: 'BAD_REQUEST',
      });
      return;
    }

    if (!req.user.branchIds.includes(requestedBranchId)) {
      void auditService.log({
        actorId: req.user.id,
        actorRole: req.user.role,
        branchId: requestedBranchId,
        action: 'BRANCH_SCOPE_DENIED',
        entityType: 'BRANCH',
        entityId: requestedBranchId,
        outcome: AuditOutcome.DENIED,
        ipAddress: req.ip,
      });

      res.status(403).json({
        success: false,
        message: 'Bạn không có quyền truy cập dữ liệu của chi nhánh này.',
        code: 'FORBIDDEN_BRANCH_SCOPE',
      });
      return;
    }

    req.resolvedBranchId = requestedBranchId;
    next();
  };
}
