import type { Request, Response } from 'express';
import { CreatePostSchema, UpdatePostSchema } from './post.schema.js';
import { PostError, postService } from './post.service.js';

export class PostController {
  async listPublic(req: Request, res: Response): Promise<void> {
    try {
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const data = await postService.listPublic(category);
      res.status(200).json({ success: true, data });
    } catch {
      res.status(500).json({
        success: false,
        message: 'Không thể tải danh sách bài viết cộng đồng.',
        code: 'INTERNAL_SERVER_ERROR',
      });
    }
  }

  async listAdmin(_req: Request, res: Response): Promise<void> {
    try {
      const data = await postService.listAdmin();
      res.status(200).json({ success: true, data });
    } catch {
      res.status(500).json({
        success: false,
        message: 'Không thể tải danh sách quản trị bài viết.',
        code: 'INTERNAL_SERVER_ERROR',
      });
    }
  }

  async create(req: Request, res: Response): Promise<void> {
    const parsed = CreatePostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message ?? 'Dữ liệu bài viết không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const data = await postService.create(parsed.data, req.user!);
      res.status(201).json({ success: true, data });
    } catch (err) {
      if (err instanceof PostError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        success: false,
        message: 'Không thể tạo bài viết mới.',
        code: 'INTERNAL_SERVER_ERROR',
      });
    }
  }

  async update(req: Request, res: Response): Promise<void> {
    const parsed = UpdatePostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message ?? 'Dữ liệu cập nhật không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const data = await postService.update(String(req.params.id), parsed.data, req.user!);
      res.status(200).json({ success: true, data });
    } catch (err) {
      if (err instanceof PostError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        success: false,
        message: 'Không thể cập nhật bài viết.',
        code: 'INTERNAL_SERVER_ERROR',
      });
    }
  }

  async softDelete(req: Request, res: Response): Promise<void> {
    try {
      const data = await postService.softDelete(String(req.params.id), req.user!);
      res.status(200).json({ success: true, data });
    } catch (err) {
      if (err instanceof PostError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        success: false,
        message: 'Không thể xóa bài viết.',
        code: 'INTERNAL_SERVER_ERROR',
      });
    }
  }
}

export const postController = new PostController();
