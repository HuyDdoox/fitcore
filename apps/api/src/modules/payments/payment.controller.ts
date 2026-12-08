import type { Request, Response } from 'express';
import {
  CheckoutSchema,
  PaymentWebhookSchema,
  PayosWebhookSchema,
  ReasonSchema,
  RefundSchema,
  SandboxAuthorizeSchema,
  SepayWebhookSchema,
} from './payment.schema.js';
import { PaymentError, paymentService, VoucherError } from './payment.service.js';
import { integrationsService } from '../integrations/integrations.service.js';

function handleErr(res: Response, err: unknown, fallback: string): void {
  if (err instanceof PaymentError || err instanceof VoucherError) {
    res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
    return;
  }
  res.status(400).json({
    success: false,
    message: err instanceof Error ? err.message : fallback,
    code: 'BAD_REQUEST',
  });
}

function extractWebhookSecret(req: Request): string {
  const headerSecret =
    typeof req.headers['x-webhook-secret'] === 'string' ? req.headers['x-webhook-secret'].trim() : '';
  if (headerSecret) return headerSecret;
  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  if (authHeader) {
    return authHeader.replace(/^(Apikey|Bearer)\s+/i, '').trim();
  }
  return '';
}

export class PaymentController {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const data = await paymentService.listPayments(req.user, branchId);
    res.status(200).json({ success: true, data });
  }

  async status(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await paymentService.getStatus(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể kiểm tra trạng thái thanh toán.');
    }
  }

  async detail(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await paymentService.getDetail(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tải chi tiết hóa đơn.');
    }
  }

  async reportQrScanned(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await paymentService.reportQrScanned(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể ghi nhận xác nhận quét mã QR.');
    }
  }

  async cancel(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 300)
        : undefined;
    try {
      const data = await paymentService.cancelPendingPayment(req.params.id, req.user, reason);
      res.status(200).json({
        success: true,
        data,
        message: 'Đã hủy đơn chờ thanh toán. Mã giảm giá (nếu có) vẫn được giữ nguyên trong ví.',
      });
    } catch (err) {
      handleErr(res, err, 'Không thể hủy đơn chờ thanh toán.');
    }
  }

  async sandboxInfo(req: Request, res: Response): Promise<void> {
    try {
      const data = await paymentService.getSandboxSession(req.params.token);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tải phiên thanh toán ngân hàng ảo.');
    }
  }

  async sandboxAuthorize(req: Request, res: Response): Promise<void> {
    const parsed = SandboxAuthorizeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Yêu cầu xác nhận không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await paymentService.authorizeSandboxPayment(
        req.params.token,
        parsed.data.action
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể xử lý giao dịch ngân hàng ảo.');
    }
  }

  async webhook(req: Request, res: Response): Promise<void> {
    // Auto-delegate if SePay sends its native payload directly to /api/payments/webhook
    if (
      req.body &&
      typeof req.body === 'object' &&
      'transferAmount' in req.body &&
      !('invoiceCode' in req.body)
    ) {
      await this.sepayWebhook(req, res);
      return;
    }

    const settings = await integrationsService.getRawSettings();
    const allowedSecrets = new Set(
      [
        process.env.PAYMENT_WEBHOOK_SECRET || 'fitcore-dev-webhook-secret',
        process.env.SEPAY_WEBHOOK_API_KEY || '',
        settings.sepayWebhookApiKey || '',
      ].filter(Boolean)
    );
    const incomingSecret = extractWebhookSecret(req);

    if (!incomingSecret || !allowedSecrets.has(incomingSecret)) {
      res.status(401).json({
        success: false,
        message: 'Chữ ký webhook không hợp lệ.',
        code: 'INVALID_WEBHOOK_SECRET',
      });
      return;
    }

    const parsed = PaymentWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Payload webhook không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    try {
      const data = await paymentService.processWebhook(parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể xử lý webhook thanh toán.');
    }
  }

  async sepayWebhook(req: Request, res: Response): Promise<void> {
    const settings = await integrationsService.getRawSettings();
    const allowedSecrets = new Set(
      [
        settings.sepayWebhookApiKey || '',
        process.env.SEPAY_WEBHOOK_API_KEY || '',
        process.env.PAYMENT_WEBHOOK_SECRET || 'fitcore-dev-webhook-secret',
      ].filter(Boolean)
    );
    const incomingSecret = extractWebhookSecret(req);

    if (!incomingSecret || !allowedSecrets.has(incomingSecret)) {
      res.status(401).json({
        success: false,
        message: 'API Key SePay không hợp lệ (Authorization: Apikey <key>).',
        code: 'INVALID_SEPAY_API_KEY',
      });
      return;
    }

    const parsed = SepayWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Payload SePay không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    try {
      const data = await paymentService.processSepayWebhook(parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể xử lý SePay Webhook.');
    }
  }

  async payosWebhook(req: Request, res: Response): Promise<void> {
    const parsed = PayosWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Payload PayOS không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    try {
      const data = await paymentService.processPayosWebhook(parsed.data);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể xử lý PayOS Webhook.');
    }
  }

  async createPayosLink(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await paymentService.createPayosPaymentLink(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tạo liên kết thanh toán PayOS.');
    }
  }

  async simulateWebhook(req: Request, res: Response): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      res.status(403).json({
        success: false,
        message: 'Tính năng giả lập chỉ khả dụng ở môi trường phát triển.',
        code: 'FORBIDDEN',
      });
      return;
    }
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const st = await paymentService.getStatus(req.params.id, req.user);
      const data = await paymentService.processWebhook({
        invoiceCode: st.invoiceCode,
        amount: st.finalAmount,
        providerRef: `DEV-BANK-${Date.now()}`,
      });
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể giả lập báo có ngân hàng.');
    }
  }

  async checkout(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = CheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu checkout không hợp lệ.',
        code: 'VALIDATION_ERROR',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const data = await paymentService.checkout(req.user, parsed.data);
      res.status(data.idempotent ? 200 : 201).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể tạo đơn thanh toán.');
    }
  }

  async confirm(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await paymentService.confirmPayment(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể xác nhận thanh toán.');
    }
  }

  async fail(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    try {
      const data = await paymentService.failPayment(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể cập nhật giao dịch thất bại.');
    }
  }

  async refund(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = RefundSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Vui lòng nhập lý do hoàn tiền.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await paymentService.refundPayment(req.params.id, parsed.data, req.user);
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể hoàn tiền.');
    }
  }

  async freezeSubscription(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = ReasonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Vui lòng nhập lý do đóng băng gói.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await paymentService.freezeSubscription(
        req.params.subId,
        parsed.data.reason,
        req.user
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể đóng băng gói hội viên.');
    }
  }

  async unfreezeSubscription(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = ReasonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Vui lòng nhập lý do mở lại gói.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await paymentService.unfreezeSubscription(
        req.params.subId,
        parsed.data.reason,
        req.user
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể mở lại gói hội viên.');
    }
  }

  async cancelSubscription(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Yêu cầu xác thực.', code: 'UNAUTHORIZED' });
      return;
    }
    const parsed = ReasonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Vui lòng nhập lý do hủy gói.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await paymentService.cancelSubscription(
        req.params.subId,
        parsed.data.reason,
        req.user
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      handleErr(res, err, 'Không thể hủy gói hội viên.');
    }
  }
}

export const paymentController = new PaymentController();
