import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { requireBranchScope } from '../../middlewares/branch.middleware.js';
import { auditController } from './audit.controller.js';

export const auditRoutes: Router = Router();

// Append-only read endpoint — no POST/PUT/DELETE routes exist (CORE-012)
auditRoutes.get(
  '/',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.ACCOUNTANT),
  requireBranchScope({ optional: true }),
  (req, res) => auditController.list(req, res)
);
