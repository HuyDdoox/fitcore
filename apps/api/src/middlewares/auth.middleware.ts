import type { Request, Response, NextFunction } from 'express';
import type { Role } from '@gympilot/shared';
import { verifyAccessToken } from '../utils/jwt.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: Role;
  branchIds: string[];
  fullName: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      resolvedBranchId?: string | null;
    }
  }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      message: 'Vui lòng đăng nhập để thực hiện thao tác này.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = verifyAccessToken<AuthenticatedUser>(token);
    req.user = {
      ...decoded,
      branchIds: Array.isArray(decoded.branchIds) ? decoded.branchIds : [],
    };
    next();
  } catch {
    res.status(401).json({
      success: false,
      message: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
      code: 'UNAUTHORIZED',
    });
  }
}
