import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { requireBranchScope } from '../../middlewares/branch.middleware.js';
import { branchController } from './branch.controller.js';

export const branchRoutes: Router = Router();

// Public & Authenticated catalog read
branchRoutes.get('/', (req, res) => branchController.list(req, res));

// SUPER_ADMIN only: create & archive (soft-status INACTIVE, never hard delete)
branchRoutes.post(
  '/',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN),
  (req, res) => branchController.create(req, res)
);

branchRoutes.patch(
  '/:branchId/archive',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN),
  (req, res) => branchController.archive(req, res)
);

// SUPER_ADMIN (all) or BRANCH_MANAGER (assigned branch only)
branchRoutes.put(
  '/:branchId',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  requireBranchScope(),
  (req, res) => branchController.update(req, res)
);
