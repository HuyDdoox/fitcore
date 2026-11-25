import type { Request, Response } from 'express';
import { z } from 'zod';
import { auditService } from './audit.service.js';

const AuditQuerySchema = z.object({
  branchId: z.string().optional(),
  action: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export class AuditController {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Yêu cầu xác thực tài khoản.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const parsed = AuditQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Tham số truy vấn không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const logs = await auditService.listLogs(req.user, {
      branchId: req.resolvedBranchId ?? parsed.data.branchId ?? null,
      action: parsed.data.action,
      limit: parsed.data.limit,
    });

    res.status(200).json({
      success: true,
      data: logs,
    });
  }
}

export const auditController = new AuditController();
