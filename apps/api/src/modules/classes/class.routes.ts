import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { classController } from './class.controller.js';

export const classRoutes: Router = Router();

// Public & Member schedule + catalog read
classRoutes.get('/catalog', (req, res) => void classController.listCatalog(req, res));
classRoutes.get('/sessions', (req, res) => classController.listSessions(req, res));

// Admin & Branch Manager class catalog and session scheduling
classRoutes.post(
  '/catalog',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void classController.createCatalog(req, res)
);

classRoutes.delete(
  '/catalog/:id',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void classController.softDeleteCatalog(req, res)
);

classRoutes.post(
  '/sessions',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void classController.createSession(req, res)
);

classRoutes.post(
  '/sessions/batch-weekly',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void classController.createBatchWeekly(req, res)
);

classRoutes.patch(
  '/sessions/:sessionId',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void classController.updateSession(req, res)
);

classRoutes.patch(
  '/sessions/:sessionId/cancel',
  authMiddleware,
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void classController.cancelSession(req, res)
);

// Member's own active bookings (BOOKED / WAITLISTED)
classRoutes.get(
  '/my-bookings',
  authMiddleware,
  (req, res) => classController.myBookings(req, res)
);

// Protected booking & attendance endpoints
classRoutes.post(
  '/sessions/:sessionId/book',
  authMiddleware,
  roleMiddleware(Role.MEMBER, Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => classController.book(req, res)
);

classRoutes.patch(
  '/bookings/:bookingId/cancel',
  authMiddleware,
  roleMiddleware(Role.MEMBER, Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => classController.cancel(req, res)
);

classRoutes.patch(
  '/bookings/:bookingId/attendance',
  authMiddleware,
  roleMiddleware(Role.TRAINER, Role.RECEPTIONIST, Role.BRANCH_MANAGER, Role.SUPER_ADMIN),
  (req, res) => classController.markAttendance(req, res)
);
