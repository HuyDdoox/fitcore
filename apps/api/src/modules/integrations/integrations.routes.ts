import { Router } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { integrationsController } from './integrations.controller.js';

export const integrationRoutes: Router = Router();

// Public safe bank config for /checkout VietQR rendering (zero secrets)
integrationRoutes.get('/public-payment-config', (req, res) =>
  void integrationsController.publicPaymentConfig(req, res)
);

// Public one-time HMAC callback used by Vercel HTTPS SMTP Relay to authenticate Render-signed emails
integrationRoutes.post('/verify-smtp-relay', (req, res) =>
  void integrationsController.verifySmtpRelay(req, res)
);

// Protected Admin Integration Console endpoints
integrationRoutes.use(authMiddleware);

integrationRoutes.get(
  '/settings',
  roleMiddleware(Role.SUPER_ADMIN),
  (req, res) => void integrationsController.getSettings(req, res)
);
integrationRoutes.put(
  '/settings',
  roleMiddleware(Role.SUPER_ADMIN),
  (req, res) => void integrationsController.updateSettings(req, res)
);
integrationRoutes.get(
  '/deliveries',
  roleMiddleware(Role.SUPER_ADMIN),
  (req, res) => void integrationsController.listDeliveries(req, res)
);
integrationRoutes.post(
  '/test-email',
  roleMiddleware(Role.SUPER_ADMIN),
  (req, res) => void integrationsController.testEmail(req, res)
);
integrationRoutes.post(
  '/test-zalo',
  roleMiddleware(Role.SUPER_ADMIN),
  (req, res) => void integrationsController.testZalo(req, res)
);
integrationRoutes.post(
  '/run-reminders',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER),
  (req, res) => void integrationsController.runReminders(req, res)
);
