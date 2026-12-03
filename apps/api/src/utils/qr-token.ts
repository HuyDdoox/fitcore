import crypto from 'crypto';
import { env } from '../config/env.js';

export const DYNAMIC_QR_SLOT_MS = 60_000;
const DYNAMIC_QR_PREFIX = 'FCDYN';

function signQrSlot(baseQrToken: string, slot: number): string {
  return crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`${baseQrToken}.${slot}`)
    .digest('hex')
    .slice(0, 16);
}

export interface DynamicQrPayload {
  dynamicQrToken: string;
  qrExpiresAt: string;
  ttlSeconds: number;
  slot: number;
}

export function generateDynamicQrToken(baseQrToken: string, nowMs = Date.now()): DynamicQrPayload {
  const slot = Math.floor(nowMs / DYNAMIC_QR_SLOT_MS);
  const sig = signQrSlot(baseQrToken, slot);
  const expiresAtMs = (slot + 1) * DYNAMIC_QR_SLOT_MS;
  const ttlSeconds = Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000));
  return {
    dynamicQrToken: `${DYNAMIC_QR_PREFIX}.${baseQrToken}.${slot}.${sig}`,
    qrExpiresAt: new Date(expiresAtMs).toISOString(),
    ttlSeconds,
    slot,
  };
}

export type VerifyQrResult =
  | { ok: true; baseQrToken: string; isDynamic: boolean }
  | { ok: false; statusCode: number; code: string; message: string };

export function verifyAndExtractQrToken(rawInput: string, nowMs = Date.now()): VerifyQrResult {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith(`${DYNAMIC_QR_PREFIX}.`)) {
    return { ok: true, baseQrToken: trimmed, isDynamic: false };
  }

  const parts = trimmed.split('.');
  if (parts.length < 4) {
    return {
      ok: false,
      statusCode: 401,
      code: 'INVALID_DYNAMIC_QR',
      message: 'Mã QR động không đúng định dạng bảo mật.',
    };
  }

  const sig = parts[parts.length - 1];
  const slotStr = parts[parts.length - 2];
  const baseQrToken = parts.slice(1, -2).join('.');
  const slot = Number(slotStr);

  if (!baseQrToken || !/^\d+$/.test(slotStr) || !Number.isInteger(slot) || !/^[a-f0-9]{16}$/i.test(sig)) {
    return {
      ok: false,
      statusCode: 401,
      code: 'INVALID_DYNAMIC_QR',
      message: 'Mã QR động không đúng định dạng bảo mật.',
    };
  }

  const expectedSig = signQrSlot(baseQrToken, slot);
  const sigBuf = Buffer.from(sig.toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expectedSig.toLowerCase(), 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return {
      ok: false,
      statusCode: 401,
      code: 'INVALID_DYNAMIC_QR',
      message: 'Chữ ký bảo mật mã QR không hợp lệ (nghi vấn giả mạo).',
    };
  }

  const currentSlot = Math.floor(nowMs / DYNAMIC_QR_SLOT_MS);
  if (Math.abs(currentSlot - slot) > 1) {
    return {
      ok: false,
      statusCode: 422,
      code: 'EXPIRED_DYNAMIC_QR',
      message:
        'Mã QR chụp màn hình đã hết hạn (quá 60 giây). Vui lòng mở trực tiếp ứng dụng hội viên để làm mới mã.',
    };
  }

  return { ok: true, baseQrToken, isDynamic: true };
}
