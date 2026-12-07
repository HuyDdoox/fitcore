import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { requireBranchScope } from '../../middlewares/branch.middleware.js';
import { membersController } from './members.controller.js';

export const memberRoutes: Router = Router();

const STAFF_READ_WRITE = [Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.RECEPTIONIST];
const MANAGER_ONLY = [Role.SUPER_ADMIN, Role.BRANCH_MANAGER];

// Security hardening (CORE-004): ALL member endpoints require JWT + RBAC + branch scope
memberRoutes.use(authMiddleware);

memberRoutes.get(
  '/template-csv',
  roleMiddleware(...STAFF_READ_WRITE),
  (req, res) => membersController.getTemplateCsv(req, res)
);
memberRoutes.post(
  '/import-preview',
  roleMiddleware(...STAFF_READ_WRITE),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.previewCsv(req, res)
);
memberRoutes.post(
  '/import',
  roleMiddleware(...STAFF_READ_WRITE),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.importCsv(req, res)
);
memberRoutes.get(
  '/',
  roleMiddleware(...STAFF_READ_WRITE, Role.ACCOUNTANT),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.getMembers(req, res)
);
memberRoutes.get(
  '/:id/summary',
  roleMiddleware(...STAFF_READ_WRITE, Role.ACCOUNTANT),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.getMemberSummary(req, res)
);
memberRoutes.get(
  '/:id',
  roleMiddleware(...STAFF_READ_WRITE, Role.ACCOUNTANT),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.getMemberById(req, res)
);
memberRoutes.post(
  '/',
  roleMiddleware(...STAFF_READ_WRITE),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.createMember(req, res)
);
memberRoutes.put(
  '/:id',
  roleMiddleware(...STAFF_READ_WRITE),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.updateMember(req, res)
);
memberRoutes.delete(
  '/:id',
  roleMiddleware(...MANAGER_ONLY),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.deleteMember(req, res)
);
memberRoutes.post(
  '/:id/restore',
  roleMiddleware(...MANAGER_ONLY),
  requireBranchScope({ optional: true }),
  (req, res) => membersController.restoreMember(req, res)
);
