import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { commerceLimiter } from '../../middlewares/security.middleware.js';
import { paymentController } from './payment.controller.js';

export const paymentRoutes: Router = Router();

// Public Bank Webhooks (Generic, SePay Official & PayOS HMAC-SHA256)
paymentRoutes.post('/webhook', (req, res) => void paymentController.webhook(req, res));
paymentRoutes.post('/webhook/sepay', (req, res) => void paymentController.sepayWebhook(req, res));
paymentRoutes.post('/webhook/payos', (req, res) => void paymentController.payosWebhook(req, res));

// Public Signed Mobile QR Virtual Bank Sandbox Endpoints (HMAC-token protected, no laptop auth needed)
paymentRoutes.get('/sandbox/:token', (req, res) => void paymentController.sandboxInfo(req, res));
paymentRoutes.post('/sandbox/:token/authorize', (req, res) => void paymentController.sandboxAuthorize(req, res));

paymentRoutes.use(authMiddleware);

paymentRoutes.get(
  '/',
  roleMiddleware(Role.MEMBER, Role.RECEPTIONIST, Role.ACCOUNTANT, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => void paymentController.list(req, res)
);
paymentRoutes.get(
  '/:id/status',
  roleMiddleware(Role.MEMBER, Role.RECEPTIONIST, Role.ACCOUNTANT, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => void paymentController.status(req, res)
);
paymentRoutes.post('/:id/report-qr-scanned', (req, res) => void paymentController.reportQrScanned(req, res));
paymentRoutes.post('/:id/payos-link', (req, res) => void paymentController.createPayosLink(req, res));
paymentRoutes.post(
  '/:id/simulate-webhook',
  roleMiddleware(Role.RECEPTIONIST, Role.ACCOUNTANT, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => void paymentController.simulateWebhook(req, res)
);
paymentRoutes.get(
  '/:id',
  roleMiddleware(Role.MEMBER, Role.RECEPTIONIST, Role.ACCOUNTANT, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => void paymentController.detail(req, res)
);

// Member or counter staff initiates checkout (PENDING_PAYMENT)
paymentRoutes.post(
  '/checkout',
  commerceLimiter,
  roleMiddleware(Role.MEMBER, Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => paymentController.checkout(req, res)
);

// Member self-cancel or staff cancel for PENDING QR order (preserves voucher as AVAILABLE)
paymentRoutes.post(
  '/:id/cancel',
  roleMiddleware(Role.MEMBER, Role.RECEPTIONIST, Role.ACCOUNTANT, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => paymentController.cancel(req, res)
);

// Confirm receipt (idempotent + atomic voucher redemption & subscription activation)
paymentRoutes.post(
  '/:id/confirm',
  roleMiddleware(Role.RECEPTIONIST, Role.ACCOUNTANT, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => paymentController.confirm(req, res)
);

// Mark payment failed (preserves voucher as AVAILABLE)
paymentRoutes.post(
  '/:id/fail',
  roleMiddleware(Role.RECEPTIONIST, Role.ACCOUNTANT, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => paymentController.fail(req, res)
);

// Refund: ACCOUNTANT & SUPER_ADMIN only (RECEPTIONIST blocked 403)
paymentRoutes.post(
  '/:id/refund',
  roleMiddleware(Role.ACCOUNTANT, Role.SUPER_ADMIN),
  (req, res) => paymentController.refund(req, res)
);

// Manual Freeze / Unfreeze / Cancel: BRANCH_MANAGER & SUPER_ADMIN only (ADR-010)
paymentRoutes.patch(
  '/subscriptions/:subId/freeze',
  roleMiddleware(Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => paymentController.freezeSubscription(req, res)
);

paymentRoutes.patch(
  '/subscriptions/:subId/unfreeze',
  roleMiddleware(Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => paymentController.unfreezeSubscription(req, res)
);

paymentRoutes.patch(
  '/subscriptions/:subId/cancel',
  roleMiddleware(Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => paymentController.cancelSubscription(req, res)
);
