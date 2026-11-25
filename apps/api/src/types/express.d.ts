import type { Role } from '@gympilot/shared';

export interface AuthUserPayload {
  id: string;
  email: string;
  role: Role;
  gymId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserPayload;
    }
  }
}
