import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';
import { realtimeHub, resolveScopesFromPath } from '../modules/realtime/realtime.hub.js';

interface CacheEntry {
  status: number;
  rawBuffer: Buffer;
  gzipBuffer: Buffer | null;
  etag: string;
  expiresAt: number;
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SKIP_REALTIME_PREFIXES = [
  '/api/auth/login',
  '/api/auth/refresh',
  '/api/auth/refresh-token',
  '/api/auth/session',
  '/api/auth/logout',
];
const GZIP_MIN_BYTES = 1024;
const MAX_CACHE_ENTRIES = 120;

function getPublicCacheTtlMs(req: Request): number | null {
  if (req.method !== 'GET') return null;
  if (req.headers['x-bypass-cache'] === '1') return null;
  if (Boolean(req.headers.authorization)) return null;
  if (process.env.NODE_ENV === 'test' && req.headers['x-test-cache'] !== '1') {
    return null;
  }

  const path = req.path.replace(/\/+$/, '') || '/';
  if (path === '/api/home') return 20_000;
  if (path === '/api/plans') return 30_000;
  if (path === '/api/branches') return 30_000;
  if (path === '/api/vouchers/public') return 20_000;
  if (path === '/api/posts') return 20_000;
  if (path === '/api/reviews') return 20_000;
  if (path === '/api/classes/catalog' || path === '/api/classes/sessions') return 15_000;
  if (path === '/api/portal/trainers' || path === '/api/trainers') return 20_000;
  return null;
}

function acceptsGzip(req: Request): boolean {
  const enc = req.headers['accept-encoding'];
  return typeof enc === 'string' && enc.toLowerCase().includes('gzip');
}

function makeWeakEtag(buf: Buffer): string {
  const hash = crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 16);
  return `W/"${buf.length.toString(16)}-${hash}"`;
}

export class MemoryMicroCache {
  private readonly store = new Map<string, CacheEntry>();

  size(): number {
    return this.store.size;
  }

  get(key: string): CacheEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  set(key: string, entry: CacheEntry): void {
    if (this.store.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, entry);
  }

  clear(): void {
    this.store.clear();
  }
}

export const microCache = new MemoryMicroCache();

export function performanceMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Never buffer or compress SSE streams
  if (req.path.startsWith('/api/realtime/stream')) {
    next();
    return;
  }

  if (req.method === 'GET' && Boolean(req.headers.authorization)) {
    res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
  }

  const cacheTtlMs = getPublicCacheTtlMs(req);
  const cacheKey = req.originalUrl;
  const wantGzip = acceptsGzip(req);

  if (cacheTtlMs !== null) {
    const hit = microCache.get(cacheKey);
    if (hit) {
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('ETag', hit.etag);
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      res.setHeader('X-FitCore-Cache', 'HIT');

      if (req.headers['if-none-match'] === hit.etag) {
        res.status(304).end();
        return;
      }

      res.status(hit.status);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (wantGzip && hit.gzipBuffer) {
        res.setHeader('Content-Encoding', 'gzip');
        res.send(hit.gzipBuffer);
      } else {
        res.send(hit.rawBuffer);
      }
      return;
    }
  }

  const originalJson = res.json.bind(res);

  res.json = ((body: unknown) => {
    const statusCode = res.statusCode || 200;

    // 1. Synchronously invalidate cache & broadcast SSE invalidation on 2xx mutations
    if (
      MUTATION_METHODS.has(req.method) &&
      statusCode >= 200 &&
      statusCode < 300 &&
      !SKIP_REALTIME_PREFIXES.some((prefix) => req.originalUrl.startsWith(prefix))
    ) {
      microCache.clear();
      const scopes = resolveScopesFromPath(req.originalUrl);
      realtimeHub.broadcastInvalidation({
        scopes,
        actorUserId: req.user?.id,
        source: `${req.method} ${req.path}`,
      });
    }

    const contentType = String(res.getHeader('Content-Type') ?? '');
    if (
      res.headersSent ||
      res.getHeader('Content-Encoding') ||
      contentType.includes('text/event-stream')
    ) {
      return originalJson(body);
    }

    const jsonText = JSON.stringify(body);
    if (typeof jsonText !== 'string') {
      return originalJson(body);
    }

    const rawBuffer = Buffer.from(jsonText, 'utf8');
    const shouldCompress = rawBuffer.length >= GZIP_MIN_BYTES;
    let gzipBuffer: Buffer | null = null;

    if (cacheTtlMs !== null && statusCode === 200) {
      const etag = makeWeakEtag(rawBuffer);
      gzipBuffer = shouldCompress
        ? zlib.gzipSync(rawBuffer, { level: zlib.constants.Z_BEST_SPEED })
        : null;

      microCache.set(cacheKey, {
        status: statusCode,
        rawBuffer,
        gzipBuffer,
        etag,
        expiresAt: Date.now() + cacheTtlMs,
      });

      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      res.setHeader('X-FitCore-Cache', 'MISS');

      if (req.headers['if-none-match'] === etag) {
        res.setHeader('Vary', 'Accept-Encoding');
        return res.status(304).end();
      }
    }

    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (wantGzip && shouldCompress) {
      const compressed =
        gzipBuffer ?? zlib.gzipSync(rawBuffer, { level: zlib.constants.Z_BEST_SPEED });
      res.setHeader('Content-Encoding', 'gzip');
      return res.send(compressed);
    }

    return res.send(rawBuffer);
  }) as typeof res.json;

  next();
}
