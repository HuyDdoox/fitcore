import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { reviewController } from './review.controller.js';

export const reviewRoutes: Router = Router();

reviewRoutes.get('/', (req, res) => void reviewController.list(req, res));
reviewRoutes.get(
  '/admin',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void reviewController.listAdmin(req, res)
);
reviewRoutes.post('/', authMiddleware, (req, res) => void reviewController.create(req, res));
reviewRoutes.patch(
  '/:id',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void reviewController.moderate(req, res)
);
