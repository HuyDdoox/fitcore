import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { trainerController } from './trainer.controller.js';

export const trainerRoutes: Router = Router();

trainerRoutes.use(authMiddleware);
trainerRoutes.use(roleMiddleware(Role.TRAINER, Role.BRANCH_MANAGER, Role.SUPER_ADMIN));

trainerRoutes.get('/overview', (req, res) => trainerController.overview(req, res));
trainerRoutes.get('/sessions', (req, res) => trainerController.sessions(req, res));
trainerRoutes.get('/pt-bookings', (req, res) => trainerController.ptBookings(req, res));
trainerRoutes.patch('/pt-bookings/:id/status', (req, res) => trainerController.updatePtStatus(req, res));
trainerRoutes.get('/clients', (req, res) => trainerController.clients(req, res));
trainerRoutes.post('/clients/:memberId/progress', (req, res) =>
  trainerController.logClientProgress(req, res)
);
trainerRoutes.post('/clients/:memberId/workout-plans', (req, res) =>
  trainerController.createWorkoutPlan(req, res)
);
trainerRoutes.get('/profile', (req, res) => trainerController.getProfile(req, res));
trainerRoutes.patch('/profile', (req, res) => trainerController.updateProfile(req, res));
