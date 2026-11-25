import type { Request, Response } from 'express';
import { CreateStaffSchema, UpdateStaffSchema } from './staff.schema.js';
import { StaffError, staffService } from './staff.service.js';

function handleErr(res: Response, err: unknown, fallback: string): void {
  if (err instanceof StaffError) {
    res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
    return;
  }
  res.status(400).json({
    success: false,
    message: err instanceof Error ? err.message : fallback,
    code: 'BAD_REQUEST',
  });
}

export class StaffController {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : null;
      const role = typeof req.query.role === 'string' ? req.query.role : undefined;
      const data = await staffService.listStaff(req.user, branchId, role);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tải danh sách nhân sự.');
    }
  }

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = CreateStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu nhân sự không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await staffService.createStaff(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tạo tài khoản nhân sự.');
    }
  }

  async update(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = UpdateStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật nhân sự không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await staffService.updateStaff(req.params.id, parsed.data, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể cập nhật thông tin nhân sự.');
    }
  }
}

export const staffController = new StaffController();
