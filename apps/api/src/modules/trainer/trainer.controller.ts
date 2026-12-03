import type { Request, Response } from 'express';
import {
  CreateWorkoutPlanSchema,
  LogClientProgressSchema,
  UpdatePtBookingStatusSchema,
  UpdateTrainerProfileSchema,
} from './trainer.schema.js';
import { TrainerError, trainerService } from './trainer.service.js';

function handleErr(res: Response, err: unknown): void {
  if (err instanceof TrainerError) {
    res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
    return;
  }
  res.status(400).json({
    success: false,
    message: err instanceof Error ? err.message : 'Lỗi xử lý dữ liệu huấn luyện viên.',
    code: 'BAD_REQUEST',
  });
}

export class TrainerController {
  async overview(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await trainerService.getOverview(req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async sessions(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await trainerService.listAssignedSessions(req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async ptBookings(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const data = await trainerService.listPtBookings(req.user, status);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async updatePtStatus(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = UpdatePtBookingStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Trạng thái cập nhật không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await trainerService.updatePtBookingStatus(req.params.id, parsed.data, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async clients(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await trainerService.listClients(req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async logClientProgress(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = LogClientProgressSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Chỉ số cơ thể không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await trainerService.logClientProgress(
        req.params.memberId,
        parsed.data,
        req.user
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async createWorkoutPlan(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = CreateWorkoutPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Nội dung giáo án không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await trainerService.createWorkoutPlan(
        req.params.memberId,
        parsed.data,
        req.user
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async getProfile(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await trainerService.getProfile(req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async updateProfile(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = UpdateTrainerProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Thông tin hồ sơ HLV không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await trainerService.updateProfile(parsed.data, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }
}

export const trainerController = new TrainerController();
