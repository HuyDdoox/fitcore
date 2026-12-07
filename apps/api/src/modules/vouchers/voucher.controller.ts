import type { Request, Response } from 'express';
import {
  ClaimVoucherSchema,
  CreateVoucherSchema,
  IssueVoucherSchema,
  PreviewVoucherSchema,
} from './voucher.schema.js';
import { VoucherError, voucherService } from './voucher.service.js';

export class VoucherController {
  async listPublic(_req: Request, res: Response): Promise<void> {
    const data = await voucherService.listPublic();
    res.status(200).json({ success: true, data });
  }

  async wallet(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const data = await voucherService.getWallet(req.user.id);
    res.status(200).json({ success: true, data });
  }

  async memberWallet(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const all = await voucherService.getWallet(req.params.memberId);
    const available = all.filter((mv) => mv.status === 'AVAILABLE' && mv.voucher);
    res.status(200).json({ success: true, data: available });
  }

  async claim(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = ClaimVoucherSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Mã ưu đãi không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    try {
      const data = await voucherService.claimByCode(parsed.data.code, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      if (err instanceof VoucherError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(400).json({ success: false, message: 'Không thể lưu mã ưu đãi.', code: 'BAD_REQUEST' });
    }
  }

  async preview(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = PreviewVoucherSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu kiểm tra voucher không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const data = await voucherService.preview(req.user, parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      if (err instanceof VoucherError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(400).json({ success: false, message: 'Không thể áp dụng voucher.', code: 'BAD_REQUEST' });
    }
  }

  async listAdmin(_req: Request, res: Response): Promise<void> {
    const data = await voucherService.listAllAdmin();
    res.status(200).json({ success: true, data });
  }

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = CreateVoucherSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu tạo voucher không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const data = await voucherService.createVoucher(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      if (err instanceof VoucherError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(400).json({ success: false, message: 'Không thể tạo voucher.', code: 'BAD_REQUEST' });
    }
  }

  async issue(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = IssueVoucherSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Dữ liệu phát hành voucher không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    try {
      const data = await voucherService.issueToMember(parsed.data, req.user);
      res.status(201).json({ success: true, data });
    } catch (err) {
      if (err instanceof VoucherError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(400).json({ success: false, message: 'Không thể phát hành voucher.', code: 'BAD_REQUEST' });
    }
  }

  async deactivate(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await voucherService.softDeactivateVoucher(
        req.params.id,
        req.user,
        req.body?.reason
      );
      res.status(200).json({ success: true, data, message: data.message });
    } catch (err) {
      if (err instanceof VoucherError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      const status = (err as { statusCode?: number })?.statusCode ?? 400;
      const code = (err as { code?: string })?.code ?? 'BAD_REQUEST';
      res.status(status).json({
        success: false,
        message: err instanceof Error ? err.message : 'Không thể thu hồi voucher.',
        code,
      });
    }
  }
}

export const voucherController = new VoucherController();
