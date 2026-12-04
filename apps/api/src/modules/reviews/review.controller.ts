import type { Request, Response } from 'express';
import { CreateReviewSchema, ModerateReviewSchema } from './review.schema.js';
import { ReviewError, reviewService } from './review.service.js';

function handleErr(res: Response, err: unknown, fallback: string): void {
  if (err instanceof ReviewError) {
    res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
    return;
  }
  res.status(400).json({
    success: false,
    message: err instanceof Error ? err.message : fallback,
    code: 'BAD_REQUEST',
  });
}

export class ReviewController {
  async list(req: Request, res: Response): Promise<void> {
    try {
      const type = typeof req.query.type === 'string' ? req.query.type : undefined;
      const limit =
        typeof req.query.limit === 'string' && req.query.limit.trim() !== ''
          ? Number(req.query.limit)
          : undefined;
      const offset =
        typeof req.query.offset === 'string' && req.query.offset.trim() !== ''
          ? Number(req.query.offset)
          : undefined;
      const result = await reviewService.listPublicPaginated({ type, limit, offset });
      res.status(200).json({ success: true, data: result.items, meta: result.meta });
    } catch (err) {
      handleErr(res, err, 'Không thể tải danh sách đánh giá.');
    }
  }

  async listAdmin(_req: Request, res: Response): Promise<void> {
    try {
      const data = await reviewService.listAdmin();
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tải danh sách kiểm duyệt đánh giá.');
    }
  }

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để viết đánh giá.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = CreateReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu đánh giá không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await reviewService.create(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể đăng bài đánh giá.');
    }
  }

  async moderate(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = ModerateReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Dữ liệu kiểm duyệt không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await reviewService.moderate(req.params.id, parsed.data, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể cập nhật trạng thái đánh giá.');
    }
  }
}

export const reviewController = new ReviewController();
