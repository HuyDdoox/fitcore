import express, { type Express, type Request, type Response } from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { API_PREFIX } from './config/constants.js';
import { errorMiddleware } from './middlewares/error.middleware.js';
import { memberRoutes } from './modules/members/index.js';
import { planRoutes } from './modules/plans/index.js';
import { authRoutes, authController } from './modules/auth/index.js';
import { auditRoutes } from './modules/audit-logs/audit.routes.js';
import { branchRoutes } from './modules/branches/branch.routes.js';
import { voucherRoutes } from './modules/vouchers/voucher.routes.js';
import { paymentRoutes } from './modules/payments/payment.routes.js';
import { classRoutes } from './modules/classes/class.routes.js';
import { checkInRoutes } from './modules/checkins/checkin.routes.js';
import { portalRoutes } from './modules/member-portal/portal.routes.js';
import { reportRoutes } from './modules/reports/report.routes.js';
import { notificationRoutes } from './modules/notifications/notification.routes.js';
import { bannerRoutes } from './modules/banners/banner.routes.js';
import { bannerController } from './modules/banners/banner.controller.js';
import { reviewRoutes } from './modules/reviews/review.routes.js';
import { postRoutes } from './modules/posts/post.routes.js';
import { trainerRoutes } from './modules/trainer/trainer.routes.js';
import { staffRoutes } from './modules/staff/staff.routes.js';
import { integrationRoutes } from './modules/integrations/integrations.routes.js';
import { uploadRoutes, UPLOADS_ROOT_DIR } from './modules/uploads/upload.routes.js';
import { realtimeRoutes } from './modules/realtime/realtime.routes.js';
import { performanceMiddleware } from './middlewares/performance.middleware.js';
import { apiRateLimiter, helmetMiddleware } from './middlewares/security.middleware.js';
import { authMiddleware } from './middlewares/auth.middleware.js';

export const app: Express = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmetMiddleware);

const allowedOrigins = [
  ...env.CLIENT_URL.split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  'http://localhost:5173',
  'http://localhost:3000',
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (
        allowedOrigins.includes(origin) ||
        origin.endsWith('.vercel.app') ||
        (env.NODE_ENV !== 'production' && /^http:\/\/localhost:\d+$/.test(origin))
      ) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(API_PREFIX, apiRateLimiter);
app.use(performanceMiddleware);
app.use(
  '/uploads',
  express.static(UPLOADS_ROOT_DIR, {
    setHeaders: (res) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=604800');
    },
  })
);

// Silence Chrome DevTools auto-discovery request (avoids 404 and CSP warning in console)
app.get('/.well-known/appspecific/com.chrome.devtools.json', (_req: Request, res: Response) => {
  res.status(204).end();
});

// Root information endpoint - Displays full API directory when opened in browser
app.get('/', (_req: Request, res: Response) => {
  res.status(200).json({
    name: 'GymPilot API Server',
    status: 'online',
    version: '1.0.0',
    environment: env.NODE_ENV,
    clientUrl: env.CLIENT_URL,
    documentation: 'GymPilot Management System REST API',
    endpoints: {
      health: `${API_PREFIX}/health`,
      auth: {
        register: `POST ${API_PREFIX}/auth/register`,
        login: `POST ${API_PREFIX}/auth/login`,
        refreshToken: `POST ${API_PREFIX}/auth/refresh-token`,
        forgotPassword: `POST ${API_PREFIX}/auth/forgot-password`,
        resetPassword: `POST ${API_PREFIX}/auth/reset-password`,
      },
      members: {
        list: `GET ${API_PREFIX}/members`,
        create: `POST ${API_PREFIX}/members`,
        detail: `GET ${API_PREFIX}/members/:id`,
        update: `PUT ${API_PREFIX}/members/:id`,
        delete: `DELETE ${API_PREFIX}/members/:id`,
        importCsv: `POST ${API_PREFIX}/members/import-csv`,
      },
      plans: {
        list: `GET ${API_PREFIX}/plans`,
        detail: `GET ${API_PREFIX}/plans/:id`,
        create: `POST ${API_PREFIX}/plans (Owner only)`,
        update: `PUT ${API_PREFIX}/plans/:id (Owner only)`,
        delete: `DELETE ${API_PREFIX}/plans/:id (Owner only)`,
      },
    },
  });
});

// API Directory root endpoint
app.get(API_PREFIX, (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'Welcome to GymPilot API',
    version: '1.0.0',
    healthCheck: `${API_PREFIX}/health`,
  });
});

// Health check endpoint
app.get(`${API_PREFIX}/health`, (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
    },
  });
});

// Business module endpoints
app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(`${API_PREFIX}/branches`, branchRoutes);
app.use(`${API_PREFIX}/members`, memberRoutes);
app.use(`${API_PREFIX}/plans`, planRoutes);
app.use(`${API_PREFIX}/vouchers`, voucherRoutes);
app.use(`${API_PREFIX}/payments`, paymentRoutes);
app.use(`${API_PREFIX}/classes`, classRoutes);
app.use(`${API_PREFIX}/checkins`, checkInRoutes);
app.use(`${API_PREFIX}/reports`, reportRoutes);
app.use(`${API_PREFIX}/notifications`, notificationRoutes);
app.use(`${API_PREFIX}/portal`, portalRoutes);
app.use(`${API_PREFIX}`, portalRoutes);
app.get(`${API_PREFIX}/home`, (req, res) => void bannerController.home(req, res));
app.use(`${API_PREFIX}/banners`, bannerRoutes);
app.use(`${API_PREFIX}/reviews`, reviewRoutes);
app.use(`${API_PREFIX}/posts`, postRoutes);
app.use(`${API_PREFIX}/trainer`, trainerRoutes);
app.use(`${API_PREFIX}/staff`, staffRoutes);
app.use(`${API_PREFIX}/integrations`, integrationRoutes);
app.use(`${API_PREFIX}/uploads`, uploadRoutes);
app.use(`${API_PREFIX}/realtime`, realtimeRoutes);
app.use(`${API_PREFIX}/audit-logs`, auditRoutes);

// Backward compatible auth aliases
app.get(`${API_PREFIX}/me`, authMiddleware, (req: Request, res: Response) => {
  return authController.getMe(req, res);
});
app.post(`${API_PREFIX}/auth/refresh`, (req: Request, res: Response) => {
  return authController.refreshToken(req, res);
});

// Fallback 404 handler for undefined API routes (standard error contract)
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: 'Đường dẫn API không tồn tại.',
    code: 'ROUTE_NOT_FOUND',
  });
});

// Centralized error handling
app.use(errorMiddleware);
