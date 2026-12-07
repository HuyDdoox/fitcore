import type { Request, Response } from 'express';
import { CreateBranchSchema, UpdateBranchSchema } from './branch.schema.js';
import { BranchError, branchService } from './branch.service.js';

export class BranchController {
  async list(req: Request, res: Response): Promise<void> {
    const includeInactive = req.query.includeInactive === 'true';
    const data = await branchService.listBranches(includeInactive);
    res.status(200).json({ success: true, data });
  }

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }

    const parsed = CreateBranchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu chi nhánh không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const data = await branchService.createBranch(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      res.status(409).json({
        success: false,
        message: err instanceof Error ? err.message : 'Không thể tạo chi nhánh.',
        code: 'CONFLICT',
      });
    }
  }

  async update(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }

    const parsed = UpdateBranchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const data = await branchService.updateBranch(req.params.branchId, parsed.data, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      if (err instanceof BranchError) {
        res.status(err.statusCode).json({
          success: false,
          message: err.message,
          code: err.code,
        });
        return;
      }
      res.status(404).json({
        success: false,
        message: err instanceof Error ? err.message : 'Không tìm thấy chi nhánh.',
        code: 'NOT_FOUND',
      });
    }
  }

  async archive(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }

    try {
      const data = await branchService.archiveBranch(
        req.params.branchId,
        req.user,
        req.body?.reason
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      if (err instanceof BranchError) {
        res.status(err.statusCode).json({
          success: false,
          message: err.message,
          code: err.code,
        });
        return;
      }
      res.status(404).json({
        success: false,
        message: err instanceof Error ? err.message : 'Không tìm thấy chi nhánh.',
        code: 'NOT_FOUND',
      });
    }
  }
}

export const branchController = new BranchController();
