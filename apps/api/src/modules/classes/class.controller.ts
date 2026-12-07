import type { Request, Response } from 'express';
import {
  BatchWeeklyClassSessionSchema,
  CreateClassSessionSchema,
  CreateGymClassSchema,
  MarkAttendanceSchema,
  UpdateClassSessionSchema,
} from './class.schema.js';
import { ClassError, classService } from './class.service.js';

function handleErr(res: Response, err: unknown): void {
  if (err instanceof ClassError) {
    res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
    return;
  }
  res.status(400).json({
    success: false,
    message: err instanceof Error ? err.message : 'Lỗi xử lý lớp học.',
    code: 'BAD_REQUEST',
  });
}

export class ClassController {
  async listCatalog(req: Request, res: Response): Promise<void> {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : null;
    const data = await classService.listCatalog(branchId);
    res.status(200).json({ success: true, data });
  }

  async createCatalog(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = CreateGymClassSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu môn học không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await classService.createGymClass(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async createSession(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = CreateClassSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu lịch buổi học không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await classService.createSession(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async createBatchWeekly(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = BatchWeeklyClassSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu tạo lịch lặp tuần không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await classService.createBatchWeeklySessions(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async updateSession(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = UpdateClassSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật ca dạy không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await classService.updateSession(req.params.sessionId, parsed.data, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async softDeleteCatalog(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await classService.softDeleteGymClass(
        req.params.id,
        req.user,
        req.body?.reason
      );
      res.status(200).json({ success: true, data, message: data.message });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async cancelSession(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await classService.cancelSession(
        req.params.sessionId,
        req.user,
        req.body?.reason
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }
  async listSessions(req: Request, res: Response): Promise<void> {
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : null;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const data = await classService.listSessions(branchId, category);
    res.status(200).json({ success: true, data });
  }

  async myBookings(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const data = await classService.listMyBookings(req.user);
    res.status(200).json({ success: true, data });
  }

  async book(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const onBehalfMemberId =
        typeof req.body?.memberId === 'string' && req.body.memberId.trim().length > 0
          ? req.body.memberId.trim()
          : undefined;
      const data = await classService.bookSession(
        req.params.sessionId,
        req.user,
        onBehalfMemberId
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async cancel(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await classService.cancelBooking(req.params.bookingId, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }

  async markAttendance(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = MarkAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Trạng thái điểm danh không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await classService.markAttendance(
        req.params.bookingId,
        parsed.data.status,
        req.user
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err);
    }
  }
}

export const classController = new ClassController();
