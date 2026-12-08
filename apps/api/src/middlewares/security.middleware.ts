import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import type { Request, RequestHandler } from 'express';

function shouldSkipRateLimit(req: Request): boolean {
  return process.env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== '1';
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getEmailKey(req: Request): string {
  const rawEmail =
    typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return `${getClientIp(req)}:${rawEmail || 'anon'}`;
}

export const helmetMiddleware: RequestHandler = helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
});

export const apiRateLimiter: RequestHandler = rateLimit({
  windowMs: 5 * 60_000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  skip: shouldSkipRateLimit,
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Bạn đang gửi quá nhiều yêu cầu. Vui lòng thử lại sau vài phút.',
  },
});

export const authLoginLimiter: RequestHandler = rateLimit({
  windowMs: 5 * 60_000,
  limit: 25,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  skip: shouldSkipRateLimit,
  keyGenerator: getEmailKey,
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Quá nhiều lần thử đăng nhập cho tài khoản này. Vui lòng thử lại sau 5 phút.',
  },
});

export const authOtpLimiter: RequestHandler = rateLimit({
  windowMs: 10 * 60_000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  skip: shouldSkipRateLimit,
  keyGenerator: getEmailKey,
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Bạn đã yêu cầu mã OTP quá số lần cho phép. Vui lòng chờ 10 phút trước khi thử lại.',
  },
});

export const commerceLimiter: RequestHandler = rateLimit({
  windowMs: 5 * 60_000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  skip: shouldSkipRateLimit,
  keyGenerator: (req: Request) => `${getClientIp(req)}:${req.user?.id ?? 'guest'}`,
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Thao tác thanh toán / nhận ưu đãi quá nhanh. Vui lòng thử lại sau ít phút.',
  },
});
