import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { bannerController } from './banner.controller.js';

export const bannerRoutes: Router = Router();

// Admin CMS CRUD for Homepage Banners
bannerRoutes.get(
  '/',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void bannerController.listAdmin(req, res)
);

bannerRoutes.post(
  '/',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void bannerController.create(req, res)
);

bannerRoutes.put(
  '/:id',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void bannerController.update(req, res)
);

bannerRoutes.delete(
  '/:id',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void bannerController.remove(req, res)
);
