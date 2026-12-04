import { Router, type Request, type Response } from 'express';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import { microCache } from '../../middlewares/performance.middleware.js';
import { verifyAccessToken } from '../../utils/jwt.js';
import { realtimeHub } from './realtime.hub.js';

export const realtimeRoutes: Router = Router();

realtimeRoutes.get('/stream', (req: Request, res: Response) => {
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const authHeader = req.headers.authorization;
  const headerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  const token = queryToken || headerToken;

  let decodedUser: AuthenticatedUser | null = null;
  if (token) {
    try {
      const decoded = verifyAccessToken<AuthenticatedUser>(token);
      decodedUser = {
        ...decoded,
        branchIds: Array.isArray(decoded.branchIds) ? decoded.branchIds : [],
      };
    } catch {
      decodedUser = null;
    }
  }

  if (req.query.requireAuth === '1' && !decodedUser) {
    res.status(401).json({
      success: false,
      message: 'Yêu cầu xác thực cho luồng thời gian thực.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  realtimeHub.addClient(req, res, decodedUser);
});

realtimeRoutes.get('/stats', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: {
      activeConnections: realtimeHub.size(),
      cacheEntries: microCache.size(),
    },
  });
});
