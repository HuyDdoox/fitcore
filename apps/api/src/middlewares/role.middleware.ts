import type { Request, Response, NextFunction } from 'express';
import { AuditOutcome, type Role } from '@gympilot/shared';
import { auditService } from '../modules/audit-logs/audit.service.js';

export function roleMiddleware(...allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Yêu cầu xác thực tài khoản.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      void auditService.log({
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'RBAC_ROLE_DENIED',
        entityType: 'ROUTE',
        entityId: `${req.method} ${req.originalUrl}`,
        outcome: AuditOutcome.DENIED,
        ipAddress: req.ip,
      });

      res.status(403).json({
        success: false,
        message: 'Bạn không có quyền truy cập vào tài nguyên này.',
        code: 'FORBIDDEN',
      });
      return;
    }

    next();
  };
}
