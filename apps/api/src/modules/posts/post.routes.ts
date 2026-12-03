import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { postController } from './post.controller.js';

export const postRoutes: Router = Router();

// Public Community Knowledge Hub articles
postRoutes.get('/', (req, res) => void postController.listPublic(req, res));

// Official Gym CMS: strictly BRANCH_MANAGER & SUPER_ADMIN
postRoutes.get(
  '/admin',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void postController.listAdmin(req, res)
);

postRoutes.post(
  '/',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void postController.create(req, res)
);

postRoutes.patch(
  '/:id',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void postController.update(req, res)
);

postRoutes.delete(
  '/:id',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void postController.softDelete(req, res)
);
