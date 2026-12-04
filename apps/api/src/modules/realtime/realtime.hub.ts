import type { Request, Response } from 'express';
import type { Role } from '@gympilot/shared';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';

export type RealtimeScope =
  | 'home'
  | 'banners'
  | 'plans'
  | 'branches'
  | 'community'
  | 'posts'
  | 'reviews'
  | 'vouchers'
  | 'classes'
  | 'checkins'
  | 'payments'
  | 'trainers'
  | 'trainer'
  | 'staff'
  | 'members'
  | 'overview'
  | 'profile'
  | 'pt-bookings'
  | 'notifications'
  | 'reports'
  | 'auth';

export const PUBLIC_SCOPES = new Set<RealtimeScope>([
  'home',
  'banners',
  'plans',
  'branches',
  'community',
  'posts',
  'reviews',
  'vouchers',
  'classes',
  'trainers',
]);

const PRIVATE_ONLY_USER_SCOPES = new Set<RealtimeScope>(['notifications', 'auth']);

interface RealtimeClient {
  id: string;
  userId: string | null;
  role: Role | null;
  res: Response;
}

export function resolveScopesFromPath(rawUrl: string): RealtimeScope[] {
  const path = rawUrl.split('?')[0].toLowerCase();
  if (path.includes('/banners')) return ['home', 'banners'];
  if (path.includes('/plans')) return ['home', 'plans'];
  if (path.includes('/branches')) return ['home', 'branches'];
  if (path.includes('/posts')) return ['community', 'posts'];
  if (path.includes('/reviews')) return ['home', 'community', 'reviews', 'trainers'];
  if (path.includes('/vouchers')) return ['vouchers', 'overview'];
  if (path.includes('/classes')) return ['home', 'classes', 'overview', 'trainer'];
  if (path.includes('/checkins')) return ['checkins', 'overview', 'profile', 'reports'];
  if (path.includes('/payments')) return ['payments', 'overview', 'profile', 'reports', 'notifications'];
  if (path.includes('/trainer') || path.includes('/staff')) {
    return ['home', 'trainers', 'trainer', 'staff', 'overview', 'pt-bookings'];
  }
  if (path.includes('/portal')) {
    return ['overview', 'profile', 'trainers', 'pt-bookings', 'vouchers', 'notifications', 'trainer', 'reports'];
  }
  if (path.includes('/members')) return ['members', 'overview', 'profile', 'reports'];
  if (path.includes('/notifications')) return ['notifications'];
  if (path.includes('/auth/me/profile')) return ['auth', 'profile'];
  return ['overview'];
}

function safeWrite(res: Response, chunk: string): boolean {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(chunk);
    return true;
  } catch {
    return false;
  }
}

export class RealtimeHub {
  private readonly clients = new Map<string, RealtimeClient>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private seq = 0;

  private ensureHeartbeat(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      if (this.clients.size === 0) return;
      const chunk = `: ping ${Date.now()}\n\n`;
      for (const [id, client] of this.clients) {
        if (!safeWrite(client.res, chunk)) {
          this.clients.delete(id);
        }
      }
    }, 25_000);
    this.heartbeatTimer.unref();
  }

  size(): number {
    return this.clients.size;
  }

  addClient(req: Request, res: Response, user: AuthenticatedUser | null): void {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const connectedPayload = JSON.stringify({
      ok: true,
      authenticated: Boolean(user),
      role: user?.role ?? null,
      ts: Date.now(),
    });
    safeWrite(res, `event: connected\ndata: ${connectedPayload}\n\n`);

    if (req.query.once === '1') {
      res.end();
      return;
    }

    const id = `sse_${Date.now()}_${++this.seq}`;
    this.clients.set(id, {
      id,
      userId: user?.id ?? null,
      role: user?.role ?? null,
      res,
    });
    this.ensureHeartbeat();

    const cleanup = () => {
      this.clients.delete(id);
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
  }

  broadcastInvalidation(input: {
    scopes: RealtimeScope[];
    actorUserId?: string;
    source?: string;
  }): void {
    if (this.clients.size === 0 || input.scopes.length === 0) return;

    const isSelfOnly =
      input.actorUserId !== undefined &&
      input.scopes.every((s) => PRIVATE_ONLY_USER_SCOPES.has(s) || s === 'profile') &&
      input.scopes.some((s) => PRIVATE_ONLY_USER_SCOPES.has(s));

    const ts = Date.now();

    for (const [id, client] of this.clients) {
      if (isSelfOnly && client.userId !== input.actorUserId) {
        continue;
      }

      const allowedScopes = client.userId
        ? input.scopes
        : input.scopes.filter((s) => PUBLIC_SCOPES.has(s));

      if (allowedScopes.length === 0) continue;

      const payload = JSON.stringify({
        type: 'INVALIDATE',
        scopes: allowedScopes,
        source: input.source ?? null,
        ts,
      });

      if (!safeWrite(client.res, `event: invalidate\ndata: ${payload}\n\n`)) {
        this.clients.delete(id);
      }
    }
  }

  notifyUser(userId: string, payload: { title: string; type?: string }): void {
    if (this.clients.size === 0 || !userId) return;
    const data = JSON.stringify({
      type: 'NOTIFICATION',
      scopes: ['notifications', 'overview'] satisfies RealtimeScope[],
      title: payload.title,
      notificationType: payload.type ?? null,
      ts: Date.now(),
    });
    const chunk = `event: notification\ndata: ${data}\n\n`;

    for (const [id, client] of this.clients) {
      if (client.userId !== userId) continue;
      if (!safeWrite(client.res, chunk)) {
        this.clients.delete(id);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();
