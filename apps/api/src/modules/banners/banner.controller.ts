import type { Request, Response } from 'express';
import { CreateBannerSchema, UpdateBannerSchema } from './banner.schema.js';
import { BannerError, bannerService } from './banner.service.js';

function handleErr(res: Response, err: unknown, fallback: string): void {
  if (err instanceof BannerError) {
    res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
    return;
  }
  res.status(400).json({
    success: false,
    message: err instanceof Error ? err.message : fallback,
    code: 'BAD_REQUEST',
  });
}

export class BannerController {
  async home(_req: Request, res: Response): Promise<void> {
    try {
      const data = await bannerService.getHomePayload();
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tải dữ liệu trang chủ.');
    }
  }

  async listAdmin(_req: Request, res: Response): Promise<void> {
    try {
      const data = await bannerService.listAllAdmin();
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tải danh sách banner.');
    }
  }

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = CreateBannerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu banner không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await bannerService.create(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tạo banner.');
    }
  }

  async update(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = UpdateBannerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật banner không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    try {
      const data = await bannerService.update(req.params.id, parsed.data, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể cập nhật banner.');
    }
  }

  async remove(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await bannerService.softDelete(req.params.id, req.user, req.body?.reason);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể khóa banner.');
    }
  }
}

export const bannerController = new BannerController();
