import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { commerceLimiter } from '../../middlewares/security.middleware.js';
import { voucherController } from './voucher.controller.js';

export const voucherRoutes: Router = Router();

// Public Promotional Offers Catalog (Public & Member-Only Showcase)
voucherRoutes.get('/public', (req, res) => voucherController.listPublic(req, res));

voucherRoutes.use(authMiddleware);

// Member Wallet, Claim by Code & Read-Only Preview (never marks USED directly)
voucherRoutes.get('/wallet', (req, res) => voucherController.wallet(req, res));
voucherRoutes.post('/claim', commerceLimiter, (req, res) => voucherController.claim(req, res));
voucherRoutes.post('/preview', (req, res) => voucherController.preview(req, res));

// Admin & Counter Voucher Management
voucherRoutes.get(
  '/member/:memberId',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.ACCOUNTANT, Role.RECEPTIONIST),
  (req, res) => voucherController.memberWallet(req, res)
);
voucherRoutes.get(
  '/admin',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.ACCOUNTANT, Role.RECEPTIONIST),
  (req, res) => voucherController.listAdmin(req, res)
);
voucherRoutes.post(
  '/admin',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => voucherController.create(req, res)
);
voucherRoutes.post(
  '/admin/issue',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.RECEPTIONIST),
  (req, res) => voucherController.issue(req, res)
);
voucherRoutes.delete(
  '/admin/:id',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => voucherController.deactivate(req, res)
);
