import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { staffController } from './staff.controller.js';

export const staffRoutes: Router = Router();

staffRoutes.use(authMiddleware, roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER));

staffRoutes.get('/', (req, res) => void staffController.list(req, res));
staffRoutes.post('/', (req, res) => void staffController.create(req, res));
staffRoutes.patch('/:id', (req, res) => void staffController.update(req, res));
