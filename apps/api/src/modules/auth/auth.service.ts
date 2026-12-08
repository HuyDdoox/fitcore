import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { Prisma } from '@prisma/client';
import { AuditOutcome, Role } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { hashPassword, comparePassword } from '../../utils/password.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  verifyAccessToken,
} from '../../utils/jwt.js';
import { auditService } from '../audit-logs/audit.service.js';
import {
  buildFitCoreEmailHtml,
  integrationsService,
  isSyntheticTestEmail,
  resolvePublicWebBaseUrl,
} from '../integrations/integrations.service.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getAccountLockDetails } from '../../utils/user-notice.js';

export interface VerifiedGoogleProfile {
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string | null;
}

type OtpPurpose = 'reset-password' | 'register-email' | 'change-password';

interface StoredOtpRecord {
  otpHash: string;
  expiresAt: number;
  attempts: number;
}

const OTP_TTL_MS = 10 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const inMemoryOtpStore = new Map<string, StoredOtpRecord>();
const inMemoryPendingActivations = new Map<string, { createdAt: number; userId: string }>();
const VN_MOBILE_REGEX = /^(0|\+?84)(3|5|7|8|9)\d{8}$/;

function normalizeAndValidateVnPhone(raw: string | undefined): {
  cleaned: string;
  isValid: boolean;
} {
  const cleaned = (raw || '').replace(/[\s.-]/g, '').trim();
  if (!cleaned) return { cleaned: '', isValid: false };
  return { cleaned, isValid: VN_MOBILE_REGEX.test(cleaned) };
}

function pendingActivationKey(emailNorm: string): string {
  return `PENDING_EMAIL_ACTIVATION:${emailNorm}`;
}

async function setPendingEmailActivation(emailNorm: string, userId: string): Promise<void> {
  const key = pendingActivationKey(emailNorm);
  const record = { createdAt: Date.now(), userId };
  inMemoryPendingActivations.set(key, record);
  if (await isDatabaseReachable()) {
    await prisma.systemSetting.upsert({
      where: { key },
      create: { key, valueJson: record as unknown as Prisma.InputJsonValue },
      update: { valueJson: record as unknown as Prisma.InputJsonValue },
    });
  }
}

async function isEmailPendingActivation(emailNorm: string): Promise<boolean> {
  const key = pendingActivationKey(emailNorm);
  if (await isDatabaseReachable()) {
    const row = await prisma.systemSetting.findUnique({ where: { key } });
    if (row) return true;
  }
  return inMemoryPendingActivations.has(key);
}

async function clearPendingEmailActivation(emailNorm: string): Promise<void> {
  const key = pendingActivationKey(emailNorm);
  inMemoryPendingActivations.delete(key);
  if (await isDatabaseReachable()) {
    await prisma.systemSetting.deleteMany({ where: { key } });
  }
}

async function dispatchActivationLinkEmail(emailNorm: string, fullName: string): Promise<string> {
  const activationToken = jwt.sign(
    { email: emailNorm, purpose: 'verify-email' },
    env.JWT_SECRET,
    { expiresIn: '24h' }
  );
  const activationUrl = `${resolvePublicWebBaseUrl()}/verify-email?token=${encodeURIComponent(activationToken)}`;

  await integrationsService.sendEmail({
    to: emailNorm,
    subject: '[FitCore] Kích hoạt tài khoản hội viên — Xác nhận đường dẫn email',
    html: buildFitCoreEmailHtml(
      'KÍCH HOẠT TÀI KHOẢN HỘI VIÊN FITCORE',
      [
        `Xin chào <strong>${fullName}</strong>,`,
        `Tài khoản hội viên FitCore của bạn với email <strong>${emailNorm}</strong> đã được tạo thành công.`,
        'Vui lòng bấm vào nút bên dưới trong vòng <strong>24 giờ</strong> để kích hoạt tài khoản và bắt đầu đăng nhập sử dụng hệ thống.',
        `Nếu nút không hoạt động, hãy sao chép đường dẫn sau dán vào trình duyệt:<br/><span style="font-size:12px;color:#52525B;word-break:break-all;">${activationUrl}</span>`,
      ],
      'KÍCH HOẠT TÀI KHOẢN NGAY',
      activationUrl
    ),
    textPreview: `Kích hoạt tài khoản FitCore (${emailNorm}): ${activationUrl}`,
    eventKey: `activate-email-${emailNorm}-${Date.now()}`,
  });

  return activationUrl;
}

let googleTokenVerifierOverride:
  | ((credential: string, clientId: string) => Promise<VerifiedGoogleProfile>)
  | null = null;

export function setGoogleTokenVerifierForTest(
  fn: ((credential: string, clientId: string) => Promise<VerifiedGoogleProfile>) | null
): void {
  if (process.env.NODE_ENV === 'test') {
    googleTokenVerifierOverride = fn;
  }
}

async function verifyGoogleIdToken(
  credential: string,
  clientId: string
): Promise<VerifiedGoogleProfile> {
  if (process.env.NODE_ENV === 'test' && googleTokenVerifierOverride) {
    return googleTokenVerifierOverride(credential, clientId);
  }
  const trimmed = credential.trim();
  const isJwtIdToken = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed);

  if (isJwtIdToken) {
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({
      idToken: trimmed,
      audience: clientId,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      throw new AppError(
        'Token Google không hợp lệ hoặc thiếu địa chỉ email.',
        401,
        'INVALID_GOOGLE_TOKEN'
      );
    }
    return {
      email: payload.email.toLowerCase().trim(),
      emailVerified: Boolean(payload.email_verified),
      name: payload.name?.trim() || payload.email.split('@')[0],
      picture: payload.picture ?? null,
    };
  }

  // OAuth 2.0 access_token path (from google.accounts.oauth2.initTokenClient)
  const tokenInfoRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(trimmed)}`,
    { signal: AbortSignal.timeout(10_000) }
  );
  if (!tokenInfoRes.ok) {
    throw new AppError(
      'Phiên xác thực Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
      401,
      'INVALID_GOOGLE_TOKEN'
    );
  }
  const tokenInfo = (await tokenInfoRes.json().catch(() => ({}))) as {
    aud?: string;
    azp?: string;
    email?: string;
    email_verified?: string | boolean;
  };
  if (tokenInfo.aud !== clientId && tokenInfo.azp !== clientId) {
    throw new AppError(
      'Mã xác thực Google không thuộc ứng dụng FitCore.',
      401,
      'INVALID_GOOGLE_AUDIENCE'
    );
  }

  let userInfo: {
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  } = {};
  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${trimmed}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (userInfoRes.ok) {
    userInfo = (await userInfoRes.json().catch(() => ({}))) as typeof userInfo;
  }

  const email = (userInfo.email || tokenInfo.email || '').toLowerCase().trim();
  if (!email) {
    throw new AppError(
      'Token Google không hợp lệ hoặc thiếu địa chỉ email.',
      401,
      'INVALID_GOOGLE_TOKEN'
    );
  }
  const emailVerified =
    userInfo.email_verified !== undefined
      ? Boolean(userInfo.email_verified)
      : tokenInfo.email_verified === true || tokenInfo.email_verified === 'true';

  return {
    email,
    emailVerified,
    name: userInfo.name?.trim() || email.split('@')[0],
    picture: userInfo.picture ?? null,
  };
}

function otpStorageKey(purpose: OtpPurpose, emailNorm: string): string {
  return `AUTH_OTP:${purpose}:${emailNorm}`;
}

async function saveOtpRecord(purpose: OtpPurpose, emailNorm: string, otp: string): Promise<void> {
  const key = otpStorageKey(purpose, emailNorm);
  const record: StoredOtpRecord = {
    otpHash: sha256(otp),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
  };
  inMemoryOtpStore.set(key, record);
  if (await isDatabaseReachable()) {
    await prisma.systemSetting.upsert({
      where: { key },
      create: {
        key,
        valueJson: record as unknown as Prisma.InputJsonValue,
      },
      update: {
        valueJson: record as unknown as Prisma.InputJsonValue,
      },
    });
  }
}

async function deleteOtpRecord(key: string): Promise<void> {
  inMemoryOtpStore.delete(key);
  if (await isDatabaseReachable()) {
    await prisma.systemSetting.deleteMany({ where: { key } });
  }
}

async function verifyAndConsumeOtpRecord(
  purpose: OtpPurpose,
  emailNorm: string,
  rawOtp: string
): Promise<void> {
  const key = otpStorageKey(purpose, emailNorm);
  const dbUp = await isDatabaseReachable();
  let record: StoredOtpRecord | null = null;

  if (dbUp) {
    const row = await prisma.systemSetting.findUnique({ where: { key } });
    if (row?.valueJson && typeof row.valueJson === 'object') {
      const parsed = row.valueJson as Partial<StoredOtpRecord>;
      if (typeof parsed.otpHash === 'string' && typeof parsed.expiresAt === 'number') {
        record = {
          otpHash: parsed.otpHash,
          expiresAt: parsed.expiresAt,
          attempts: typeof parsed.attempts === 'number' ? parsed.attempts : 0,
        };
      }
    }
  }
  if (!record) {
    record = inMemoryOtpStore.get(key) ?? null;
  }

  if (!record || Date.now() > record.expiresAt) {
    await deleteOtpRecord(key);
    throw new AppError(
      'Mã xác thực OTP không tồn tại hoặc đã hết hạn (10 phút). Vui lòng yêu cầu mã mới.',
      422,
      'OTP_EXPIRED'
    );
  }

  const incomingHash = sha256(rawOtp.trim());
  if (incomingHash !== record.otpHash) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await deleteOtpRecord(key);
      throw new AppError(
        'Bạn đã nhập sai mã OTP quá 5 lần. Mã đã bị hủy để bảo vệ tài khoản, vui lòng lấy mã mới.',
        422,
        'OTP_MAX_ATTEMPTS'
      );
    }
    const updated: StoredOtpRecord = { ...record, attempts: nextAttempts };
    inMemoryOtpStore.set(key, updated);
    if (dbUp) {
      await prisma.systemSetting.upsert({
        where: { key },
        create: { key, valueJson: updated as unknown as Prisma.InputJsonValue },
        update: { valueJson: updated as unknown as Prisma.InputJsonValue },
      });
    }
    throw new AppError(
      `Mã xác thực OTP không chính xác (còn ${OTP_MAX_ATTEMPTS - nextAttempts} lần thử).`,
      422,
      'INVALID_OTP'
    );
  }

  await deleteOtpRecord(key);
}

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  role: Role;
  branchIds: string[];
  isActive: boolean;
  refreshTokenHash?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// Default demo password hashes: legacy "Gym@123456" (for offline tests) and unified "12345678"
const DEMO_PASS_HASH = '$2b$10$mqobRSCtL7awrofkYQ72ZOfJUbh0ixVBPnPkRKkOLHtKjE5kSYcFa';
const UNIFIED_DEMO_PASS_HASH = '$2b$10$4P/R2ObtFnw12hY9eEJaa.qzDRGXl9S23r1xjSclyVN6PWEvuydLC';

export const inMemoryUsers: Map<string, UserRecord> = new Map([
  [
    'admin@gmail.com',
    {
      id: 'usr_sa_01',
      email: 'admin@gmail.com',
      passwordHash: UNIFIED_DEMO_PASS_HASH,
      fullName: 'Nguyễn Minh Quân (Super Admin)',
      phone: '0901000001',
      role: Role.SUPER_ADMIN,
      branchIds: ['branch_q1', 'branch_q7'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'manager@gmail.com',
    {
      id: 'usr_bm_q1',
      email: 'manager@gmail.com',
      passwordHash: UNIFIED_DEMO_PASS_HASH,
      fullName: 'Trần Hoàng Nam (Branch Manager Q1)',
      phone: '0901000002',
      role: Role.BRANCH_MANAGER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'reception@gmail.com',
    {
      id: 'usr_rec_q1',
      email: 'reception@gmail.com',
      passwordHash: UNIFIED_DEMO_PASS_HASH,
      fullName: 'Lê Thu Hà (Receptionist Q1)',
      phone: '0901000003',
      role: Role.RECEPTIONIST,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'accountant@gmail.com',
    {
      id: 'usr_acc_01',
      email: 'accountant@gmail.com',
      passwordHash: UNIFIED_DEMO_PASS_HASH,
      fullName: 'Phạm Bảo Châu (Accountant)',
      phone: '0901000004',
      role: Role.ACCOUNTANT,
      branchIds: ['branch_q1', 'branch_q7'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'trainer@gmail.com',
    {
      id: 'usr_trn_q1',
      email: 'trainer@gmail.com',
      passwordHash: UNIFIED_DEMO_PASS_HASH,
      fullName: 'Võ Đức Anh (Trainer Q1)',
      phone: '0901000005',
      role: Role.TRAINER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'member@gmail.com',
    {
      id: 'usr_mem_01',
      email: 'member@gmail.com',
      passwordHash: UNIFIED_DEMO_PASS_HASH,
      fullName: 'Đỗ Gia Hân (Member)',
      phone: '0901000006',
      role: Role.MEMBER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'superadmin@gym.vn',
    {
      id: 'usr_sa_01',
      email: 'superadmin@gym.vn',
      passwordHash: DEMO_PASS_HASH,
      fullName: 'Nguyễn Minh Quân (Super Admin)',
      phone: '0901000001',
      role: Role.SUPER_ADMIN,
      branchIds: ['branch_q1', 'branch_q7'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'manager.q1@gym.vn',
    {
      id: 'usr_bm_q1',
      email: 'manager.q1@gym.vn',
      passwordHash: DEMO_PASS_HASH,
      fullName: 'Trần Hoàng Nam (Branch Manager Q1)',
      phone: '0901000002',
      role: Role.BRANCH_MANAGER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'reception.q1@gym.vn',
    {
      id: 'usr_rec_q1',
      email: 'reception.q1@gym.vn',
      passwordHash: DEMO_PASS_HASH,
      fullName: 'Lê Thu Hà (Receptionist Q1)',
      phone: '0901000003',
      role: Role.RECEPTIONIST,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'accountant@gym.vn',
    {
      id: 'usr_acc_01',
      email: 'accountant@gym.vn',
      passwordHash: DEMO_PASS_HASH,
      fullName: 'Phạm Bảo Châu (Accountant)',
      phone: '0901000004',
      role: Role.ACCOUNTANT,
      branchIds: ['branch_q1', 'branch_q7'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'trainer.q1@gym.vn',
    {
      id: 'usr_trn_q1',
      email: 'trainer.q1@gym.vn',
      passwordHash: DEMO_PASS_HASH,
      fullName: 'Võ Đức Anh (Trainer Q1)',
      phone: '0901000005',
      role: Role.TRAINER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
  [
    'member@gym.vn',
    {
      id: 'usr_mem_01',
      email: 'member@gym.vn',
      passwordHash: DEMO_PASS_HASH,
      fullName: 'Đỗ Gia Hân (Member)',
      phone: '0901000006',
      role: Role.MEMBER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
    },
  ],
]);

let dbReachableCache: boolean | null = null;
let lastCheckTime = 0;
let bgRefreshInFlight = false;

function refreshDbReachableBackground(): void {
  if (bgRefreshInFlight) return;
  bgRefreshInFlight = true;
  const timeoutPromise = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000));
  const queryPromise = prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  void Promise.race([queryPromise, timeoutPromise])
    .then((ok) => {
      dbReachableCache = ok;
      lastCheckTime = Date.now();
    })
    .catch(() => {
      dbReachableCache = false;
      lastCheckTime = Date.now();
    })
    .finally(() => {
      bgRefreshInFlight = false;
    });
}

export async function isDatabaseReachable(): Promise<boolean> {
  if (process.env.NODE_ENV === 'test' || !process.env.DATABASE_URL) {
    return false;
  }
  const now = Date.now();
  if (dbReachableCache === true) {
    const age = now - lastCheckTime;
    if (age < 120_000) {
      if (age >= 30_000) {
        refreshDbReachableBackground();
      }
      return true;
    }
  } else if (dbReachableCache === false && now - lastCheckTime < 15_000) {
    return false;
  }
  const timeoutPromise = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000));
  const queryPromise = prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  try {
    dbReachableCache = await Promise.race([queryPromise, timeoutPromise]);
    lastCheckTime = Date.now();
    return dbReachableCache;
  } catch {
    dbReachableCache = false;
    lastCheckTime = Date.now();
    return false;
  }
}

function toSafeUserDto(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone ?? null,
    avatarUrl: user.avatarUrl ?? null,
    role: user.role,
    branchIds: user.branchIds,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export class AuthService {
  private issueTokens(user: UserRecord) {
    const payload = {
      id: user.id,
      email: user.email,
      role: user.role,
      branchIds: user.branchIds,
      fullName: user.fullName,
    };
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken({
      id: user.id,
      email: user.email,
      jti: crypto.randomUUID(),
    });
    return { accessToken, refreshToken };
  }

  async login(input: { email: string; password: string }, ipAddress?: string) {
    const emailNorm = input.email.toLowerCase().trim();
    let user: UserRecord | null = null;
    let isSoftDeleted = false;
    let homeBranchId: string | null = null;
    const dbUp = await isDatabaseReachable();

    if (dbUp) {
      const dbUser = await prisma.user.findUnique({
        where: { email: emailNorm },
        include: {
          branchRoles: { select: { branchId: true } },
          member: {
            select: { id: true, homeBranchId: true, status: true, deletedAt: true },
          },
        },
      });
      if (dbUser) {
        homeBranchId = dbUser.member?.homeBranchId ?? dbUser.branchRoles[0]?.branchId ?? null;
        isSoftDeleted =
          Boolean(dbUser.deletedAt) ||
          Boolean(dbUser.member?.deletedAt) ||
          dbUser.member?.status === 'CANCELLED';
        user = {
          id: dbUser.id,
          email: dbUser.email,
          passwordHash: dbUser.passwordHash,
          fullName: dbUser.fullName,
          phone: dbUser.phone,
          avatarUrl: dbUser.avatarUrl,
          role: dbUser.role as Role,
          branchIds: dbUser.branchRoles.map((b) => b.branchId),
          isActive: dbUser.isActive,
          refreshTokenHash: dbUser.refreshTokenHash,
          createdAt: dbUser.createdAt,
          updatedAt: dbUser.updatedAt,
        };
      }
    } else {
      user = inMemoryUsers.get(emailNorm) ?? null;
      homeBranchId = user?.branchIds[0] ?? null;
    }

    if (!user) {
      await auditService.log({
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'USER',
        entityId: emailNorm,
        outcome: AuditOutcome.FAILED,
        ipAddress,
      });
      throw new Error('Email hoặc mật khẩu không chính xác.');
    }

    // Security: Always verify password BEFORE disclosing account lock details (prevents email enumeration)
    const isDemoShortcut =
      !dbUp &&
      ((input.password === '12345678' && user.passwordHash === UNIFIED_DEMO_PASS_HASH) ||
        (input.password === 'Gym@123456' && user.passwordHash === DEMO_PASS_HASH));
    const isPasswordValid = isDemoShortcut || (await comparePassword(input.password, user.passwordHash));
    if (!isPasswordValid) {
      await auditService.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'USER',
        entityId: user.id,
        outcome: AuditOutcome.FAILED,
        ipAddress,
      });
      throw new Error('Email hoặc mật khẩu không chính xác.');
    }

    if (!user.isActive || isSoftDeleted) {
      const lockDetails = await getAccountLockDetails(
        user.id,
        user.email,
        homeBranchId ?? user.branchIds[0],
        user.role
      );
      await auditService.log({
        actorId: user.id,
        actorRole: user.role,
        branchId: homeBranchId ?? undefined,
        action: 'AUTH_LOGIN_BLOCKED_LOCKED',
        entityType: 'USER',
        entityId: user.id,
        outcome: AuditOutcome.DENIED,
        afterJson: { reason: lockDetails.reason },
        ipAddress,
      });
      throw new AppError(
        `Tài khoản của bạn hiện đang tạm khóa. Nguyên nhân: ${lockDetails.reason}`,
        403,
        'ACCOUNT_LOCKED',
        lockDetails
      );
    }

    if (await isEmailPendingActivation(emailNorm)) {
      await auditService.log({
        actorId: user.id,
        actorRole: user.role,
        branchId: homeBranchId ?? undefined,
        action: 'AUTH_LOGIN_BLOCKED_UNACTIVATED',
        entityType: 'USER',
        entityId: user.id,
        outcome: AuditOutcome.DENIED,
        ipAddress,
      });
      throw new AppError(
        'Tài khoản của bạn chưa được kích hoạt email. Vui lòng mở hộp thư và bấm vào đường dẫn kích hoạt tài khoản FitCore.',
        403,
        'EMAIL_NOT_ACTIVATED',
        { email: emailNorm }
      );
    }

    const tokens = this.issueTokens(user);
    const refreshHash = sha256(tokens.refreshToken);

    if (dbUp) {
      await prisma.user.update({
        where: { id: user.id },
        data: { refreshTokenHash: refreshHash },
      });
    } else {
      user.refreshTokenHash = refreshHash;
    }

    await auditService.log({
      actorId: user.id,
      actorRole: user.role,
      branchId: user.branchIds[0] ?? null,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'USER',
      entityId: user.id,
      outcome: AuditOutcome.SUCCESS,
      ipAddress,
    });

    return {
      user: toSafeUserDto(user),
      tokens,
    };
  }

  async getPublicConfig() {
    return integrationsService.getPublicAuthConfig();
  }

  async sendRegisterOtp(email: string) {
    const emailNorm = email.toLowerCase().trim();
    const dbUp = await isDatabaseReachable();
    if (dbUp) {
      const existing = await prisma.user.findUnique({
        where: { email: emailNorm },
        select: { id: true },
      });
      if (existing) {
        throw new AppError(
          'Email này đã được đăng ký tài khoản. Vui lòng chuyển sang Đăng nhập.',
          409,
          'EMAIL_EXISTS'
        );
      }
    } else if (inMemoryUsers.has(emailNorm)) {
      throw new AppError(
        'Email này đã được đăng ký tài khoản. Vui lòng chuyển sang Đăng nhập.',
        409,
        'EMAIL_EXISTS'
      );
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    await saveOtpRecord('register-email', emailNorm, otp);

    await integrationsService.sendEmail({
      to: emailNorm,
      subject: '[FitCore] Mã OTP 6 chữ số xác thực đăng ký tài khoản',
      html: buildFitCoreEmailHtml(
        'XÁC THỰC ĐĂNG KÝ TÀI KHOẢN HỘI VIÊN FITCORE',
        [
          `Chào bạn, cảm ơn bạn đã đăng ký hội viên FitCore với địa chỉ <strong>${emailNorm}</strong>.`,
          `Mã OTP xác thực của bạn (hiệu lực 10 phút):<br/><span style="display:inline-block;margin-top:10px;padding:12px 24px;background:#0A0A0A;color:#FF5500;font-size:26px;font-weight:800;letter-spacing:8px;font-family:monospace;">${otp}</span>`,
          'Không chia sẻ mã này cho bất kỳ ai. Nếu bạn không thực hiện đăng ký, hãy bỏ qua email này.',
        ],
        'QUAY LẠI TRANG ĐĂNG KÝ',
        `${resolvePublicWebBaseUrl()}/login?mode=register`
      ),
      textPreview: `Mã OTP đăng ký tài khoản FitCore: ${otp} (hiệu lực 10 phút) — ${emailNorm}`,
      eventKey: `reg-otp-${emailNorm}-${Date.now()}`,
    });

    const cfg = await integrationsService.getPublicAuthConfig();
    return {
      message: 'Đã gửi mã OTP 6 chữ số tới hộp thư của bạn (hiệu lực 10 phút).',
      emailOtpLive: cfg.emailOtpLive,
    };
  }

  async loginWithGoogle(credential: string, ipAddress?: string) {
    const cfg = await integrationsService.getPublicAuthConfig();
    const clientId = cfg.googleClientId;
    if (!clientId && !(process.env.NODE_ENV === 'test' && googleTokenVerifierOverride)) {
      throw new AppError(
        'Tính năng đăng nhập Google chưa được cấu hình Client ID. Quản trị viên vui lòng cập nhật tại Cổng tích hợp.',
        503,
        'GOOGLE_AUTH_NOT_CONFIGURED'
      );
    }

    const profile = await verifyGoogleIdToken(credential, clientId || 'test-client-id');
    if (!profile.emailVerified) {
      throw new AppError(
        'Tài khoản Gmail của bạn chưa được Google xác minh địa chỉ email.',
        401,
        'GOOGLE_EMAIL_UNVERIFIED'
      );
    }

    const emailNorm = profile.email.toLowerCase().trim();
    const dbUp = await isDatabaseReachable();

    if (dbUp) {
      const existing = await prisma.user.findUnique({
        where: { email: emailNorm },
        include: {
          branchRoles: { select: { branchId: true } },
          member: {
            select: { id: true, homeBranchId: true, status: true, deletedAt: true },
          },
        },
      });

      if (existing) {
        const homeBranchId =
          existing.member?.homeBranchId ?? existing.branchRoles[0]?.branchId ?? null;
        const isSoftDeleted =
          Boolean(existing.deletedAt) ||
          Boolean(existing.member?.deletedAt) ||
          existing.member?.status === 'CANCELLED';

        if (!existing.isActive || isSoftDeleted) {
          const lockDetails = await getAccountLockDetails(
            existing.id,
            existing.email,
            homeBranchId ?? undefined,
            existing.role as Role
          );
          await auditService.log({
            actorId: existing.id,
            actorRole: existing.role as Role,
            branchId: homeBranchId ?? undefined,
            action: 'AUTH_GOOGLE_BLOCKED_LOCKED',
            entityType: 'USER',
            entityId: existing.id,
            outcome: AuditOutcome.DENIED,
            afterJson: { reason: lockDetails.reason },
            ipAddress,
          });
          throw new AppError(
            `Tài khoản của bạn hiện đang tạm khóa. Nguyên nhân: ${lockDetails.reason}`,
            403,
            'ACCOUNT_LOCKED',
            lockDetails
          );
        }

        await clearPendingEmailActivation(emailNorm);
        const nextAvatar = existing.avatarUrl || profile.picture || null;
        const userRecord: UserRecord = {
          id: existing.id,
          email: existing.email,
          passwordHash: existing.passwordHash,
          fullName: existing.fullName,
          phone: existing.phone,
          avatarUrl: nextAvatar,
          role: existing.role as Role,
          branchIds: existing.branchRoles.map((b) => b.branchId),
          isActive: existing.isActive,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        };
        const tokens = this.issueTokens(userRecord);
        await prisma.user.update({
          where: { id: existing.id },
          data: {
            refreshTokenHash: sha256(tokens.refreshToken),
            ...(nextAvatar && !existing.avatarUrl ? { avatarUrl: nextAvatar } : {}),
          },
        });
        await auditService.log({
          actorId: existing.id,
          actorRole: existing.role as Role,
          branchId: homeBranchId,
          action: 'AUTH_GOOGLE_LOGIN',
          entityType: 'USER',
          entityId: existing.id,
          outcome: AuditOutcome.SUCCESS,
          ipAddress,
        });
        return { user: toSafeUserDto(userRecord), tokens, isNewUser: false };
      }

      const activeBranch =
        (await prisma.branch.findFirst({ where: { status: 'ACTIVE', deletedAt: null } })) ??
        (await prisma.branch.findFirst({ where: { deletedAt: null } }));
      if (!activeBranch) {
        throw new Error('Hệ thống chưa có chi nhánh hoạt động.');
      }

      const randomPassHash = await hashPassword(crypto.randomBytes(32).toString('hex'));
      const created = await prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            email: emailNorm,
            passwordHash: randomPassHash,
            fullName: profile.name,
            avatarUrl: profile.picture ?? null,
            role: Role.MEMBER,
            isActive: true,
          },
        });
        await tx.userBranchRole.create({
          data: {
            userId: newUser.id,
            branchId: activeBranch.id,
            role: Role.MEMBER,
          },
        });
        await tx.member.create({
          data: {
            userId: newUser.id,
            homeBranchId: activeBranch.id,
            status: 'ACTIVE',
          },
        });
        return newUser;
      });

      const userRecord: UserRecord = {
        id: created.id,
        email: created.email,
        passwordHash: created.passwordHash,
        fullName: created.fullName,
        phone: created.phone,
        avatarUrl: created.avatarUrl,
        role: Role.MEMBER,
        branchIds: [activeBranch.id],
        isActive: created.isActive,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };
      const tokens = this.issueTokens(userRecord);
      await prisma.user.update({
        where: { id: created.id },
        data: { refreshTokenHash: sha256(tokens.refreshToken) },
      });
      await auditService.log({
        actorId: created.id,
        actorRole: Role.MEMBER,
        branchId: activeBranch.id,
        action: 'AUTH_GOOGLE_REGISTER',
        entityType: 'USER',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        ipAddress,
      });
      return { user: toSafeUserDto(userRecord), tokens, isNewUser: true };
    }

    // Offline / unit-test branch
    const memExisting = inMemoryUsers.get(emailNorm);
    if (memExisting) {
      if (!memExisting.isActive) {
        const lockDetails = await getAccountLockDetails(
          memExisting.id,
          memExisting.email,
          memExisting.branchIds[0],
          memExisting.role
        );
        throw new AppError(
          `Tài khoản của bạn hiện đang tạm khóa. Nguyên nhân: ${lockDetails.reason}`,
          403,
          'ACCOUNT_LOCKED',
          lockDetails
        );
      }
      await clearPendingEmailActivation(emailNorm);
      if (!memExisting.avatarUrl && profile.picture) {
        memExisting.avatarUrl = profile.picture;
      }
      const tokens = this.issueTokens(memExisting);
      memExisting.refreshTokenHash = sha256(tokens.refreshToken);
      return { user: toSafeUserDto(memExisting), tokens, isNewUser: false };
    }

    const now = new Date();
    const newMem: UserRecord = {
      id: `usr_google_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      email: emailNorm,
      passwordHash: await hashPassword(crypto.randomBytes(32).toString('hex')),
      fullName: profile.name,
      phone: null,
      avatarUrl: profile.picture ?? null,
      role: Role.MEMBER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const tokens = this.issueTokens(newMem);
    newMem.refreshTokenHash = sha256(tokens.refreshToken);
    inMemoryUsers.set(emailNorm, newMem);
    return { user: toSafeUserDto(newMem), tokens, isNewUser: true };
  }

  async registerMember(input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    otpCode?: string;
  }) {
    const emailNorm = input.email.toLowerCase().trim();
    const cfg = await integrationsService.getPublicAuthConfig();
    const enforceRealVerification = cfg.emailOtpLive && !isSyntheticTestEmail(emailNorm);

    const { cleaned: cleanedPhone, isValid: isPhoneValid } = normalizeAndValidateVnPhone(input.phone);
    if (enforceRealVerification && !cleanedPhone) {
      throw new AppError(
        'Vui lòng nhập số điện thoại di động Việt Nam hợp lệ (VD: 0901234567) để đăng ký tài khoản.',
        422,
        'PHONE_REQUIRED'
      );
    }
    if (cleanedPhone && !isPhoneValid) {
      throw new AppError(
        'Số điện thoại không hợp lệ. Vui lòng nhập số di động Việt Nam 10 chữ số (đầu số 03, 05, 07, 08, 09 hoặc +84).',
        422,
        'INVALID_PHONE'
      );
    }

    const dbUp = await isDatabaseReachable();
    if (dbUp) {
      const existing = await prisma.user.findUnique({ where: { email: emailNorm } });
      if (existing) {
        throw new Error('Email này đã được đăng ký trong hệ thống.');
      }
    } else if (inMemoryUsers.has(emailNorm)) {
      throw new Error('Email này đã được đăng ký trong hệ thống.');
    }

    const otpTrim = input.otpCode?.trim() || '';
    if (otpTrim) {
      await verifyAndConsumeOtpRecord('register-email', emailNorm, otpTrim);
    } else if (enforceRealVerification) {
      throw new AppError(
        'Vui lòng bấm Gửi mã OTP và nhập 6 chữ số đã gửi về hộp thư email của bạn.',
        422,
        'OTP_REQUIRED'
      );
    }

    const passwordHash = await hashPassword(input.password);

    if (dbUp) {
      const activeBranch =
        (await prisma.branch.findFirst({ where: { status: 'ACTIVE', deletedAt: null } })) ??
        (await prisma.branch.findFirst({ where: { deletedAt: null } }));
      if (!activeBranch) {
        throw new Error('Hệ thống chưa có chi nhánh hoạt động.');
      }

      const created = await prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            email: emailNorm,
            passwordHash,
            fullName: input.fullName.trim(),
            phone: cleanedPhone || null,
            role: Role.MEMBER,
            isActive: true,
          },
        });
        await tx.userBranchRole.create({
          data: {
            userId: newUser.id,
            branchId: activeBranch.id,
            role: Role.MEMBER,
          },
        });
        await tx.member.create({
          data: {
            userId: newUser.id,
            homeBranchId: activeBranch.id,
            status: 'ACTIVE',
          },
        });
        return newUser;
      });

      const userRecord: UserRecord = {
        id: created.id,
        email: created.email,
        passwordHash: created.passwordHash,
        fullName: created.fullName,
        phone: created.phone,
        role: Role.MEMBER,
        branchIds: [activeBranch.id],
        isActive: created.isActive,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };

      if (enforceRealVerification) {
        await setPendingEmailActivation(emailNorm, created.id);
        await dispatchActivationLinkEmail(emailNorm, created.fullName);
        await auditService.log({
          actorId: created.id,
          actorRole: Role.MEMBER,
          branchId: activeBranch.id,
          action: 'AUTH_MEMBER_REGISTERED_PENDING_ACTIVATION',
          entityType: 'USER',
          entityId: created.id,
          outcome: AuditOutcome.SUCCESS,
        });
        return {
          requiresEmailActivation: true,
          email: emailNorm,
          user: toSafeUserDto(userRecord),
          tokens: null,
          message: `Đăng ký thành công! Chúng tôi đã gửi đường dẫn kích hoạt tới ${emailNorm}. Vui lòng mở email và bấm kích hoạt để đăng nhập.`,
        };
      }

      const tokens = this.issueTokens(userRecord);
      await prisma.user.update({
        where: { id: created.id },
        data: { refreshTokenHash: sha256(tokens.refreshToken) },
      });

      await auditService.log({
        actorId: created.id,
        actorRole: Role.MEMBER,
        branchId: activeBranch.id,
        action: 'AUTH_MEMBER_REGISTERED',
        entityType: 'USER',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
      });

      return {
        requiresEmailActivation: false,
        email: emailNorm,
        user: toSafeUserDto(userRecord),
        tokens,
      };
    }

    const now = new Date();
    const userRecord: UserRecord = {
      id: `usr_mem_${Date.now()}`,
      email: emailNorm,
      passwordHash,
      fullName: input.fullName.trim(),
      phone: cleanedPhone || null,
      role: Role.MEMBER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    inMemoryUsers.set(emailNorm, userRecord);

    if (enforceRealVerification) {
      await setPendingEmailActivation(emailNorm, userRecord.id);
      await dispatchActivationLinkEmail(emailNorm, userRecord.fullName);
      await auditService.log({
        actorId: userRecord.id,
        actorRole: Role.MEMBER,
        branchId: 'branch_q1',
        action: 'AUTH_MEMBER_REGISTERED_PENDING_ACTIVATION',
        entityType: 'USER',
        entityId: userRecord.id,
        outcome: AuditOutcome.SUCCESS,
      });
      return {
        requiresEmailActivation: true,
        email: emailNorm,
        user: toSafeUserDto(userRecord),
        tokens: null,
        message: `Đăng ký thành công! Chúng tôi đã gửi đường dẫn kích hoạt tới ${emailNorm}. Vui lòng mở email và bấm kích hoạt để đăng nhập.`,
      };
    }

    const tokens = this.issueTokens(userRecord);
    userRecord.refreshTokenHash = sha256(tokens.refreshToken);
    return {
      requiresEmailActivation: false,
      email: emailNorm,
      user: toSafeUserDto(userRecord),
      tokens,
    };
  }

  async verifyEmailActivation(token: string, ipAddress?: string) {
    let decoded: { email?: string; purpose?: string };
    try {
      decoded = jwt.verify(token.trim(), env.JWT_SECRET) as { email?: string; purpose?: string };
    } catch {
      throw new AppError(
        'Đường dẫn kích hoạt không hợp lệ hoặc đã hết hạn (24 giờ). Vui lòng yêu cầu gửi lại email kích hoạt mới.',
        422,
        'INVALID_ACTIVATION_TOKEN'
      );
    }
    if (decoded.purpose !== 'verify-email' || !decoded.email) {
      throw new AppError(
        'Mã kích hoạt không hợp lệ cho thao tác xác thực email.',
        422,
        'INVALID_ACTIVATION_TOKEN'
      );
    }

    const emailNorm = decoded.email.toLowerCase().trim();
    const dbUp = await isDatabaseReachable();
    let user: UserRecord | null = null;
    let isSoftDeleted = false;
    let homeBranchId: string | null = null;

    if (dbUp) {
      const dbUser = await prisma.user.findUnique({
        where: { email: emailNorm },
        include: {
          branchRoles: { select: { branchId: true } },
          member: {
            select: { id: true, homeBranchId: true, status: true, deletedAt: true },
          },
        },
      });
      if (dbUser) {
        homeBranchId = dbUser.member?.homeBranchId ?? dbUser.branchRoles[0]?.branchId ?? null;
        isSoftDeleted =
          Boolean(dbUser.deletedAt) ||
          Boolean(dbUser.member?.deletedAt) ||
          dbUser.member?.status === 'CANCELLED';
        user = {
          id: dbUser.id,
          email: dbUser.email,
          passwordHash: dbUser.passwordHash,
          fullName: dbUser.fullName,
          phone: dbUser.phone,
          avatarUrl: dbUser.avatarUrl,
          role: dbUser.role as Role,
          branchIds: dbUser.branchRoles.map((b) => b.branchId),
          isActive: dbUser.isActive,
          refreshTokenHash: dbUser.refreshTokenHash,
          createdAt: dbUser.createdAt,
          updatedAt: dbUser.updatedAt,
        };
      }
    } else {
      user = inMemoryUsers.get(emailNorm) ?? null;
      homeBranchId = user?.branchIds[0] ?? null;
    }

    if (!user) {
      throw new AppError(
        'Không tìm thấy tài khoản tương ứng với đường dẫn kích hoạt.',
        404,
        'USER_NOT_FOUND'
      );
    }
    if (!user.isActive || isSoftDeleted) {
      const lockDetails = await getAccountLockDetails(
        user.id,
        user.email,
        homeBranchId ?? user.branchIds[0],
        user.role
      );
      throw new AppError(
        `Tài khoản của bạn hiện đang tạm khóa. Nguyên nhân: ${lockDetails.reason}`,
        403,
        'ACCOUNT_LOCKED',
        lockDetails
      );
    }

    await clearPendingEmailActivation(emailNorm);

    const tokens = this.issueTokens(user);
    const refreshHash = sha256(tokens.refreshToken);
    if (dbUp) {
      await prisma.user.update({
        where: { id: user.id },
        data: { refreshTokenHash: refreshHash },
      });
    } else {
      user.refreshTokenHash = refreshHash;
    }

    await auditService.log({
      actorId: user.id,
      actorRole: user.role,
      branchId: homeBranchId ?? user.branchIds[0] ?? null,
      action: 'AUTH_EMAIL_ACTIVATED',
      entityType: 'USER',
      entityId: user.id,
      outcome: AuditOutcome.SUCCESS,
      ipAddress,
    });

    return {
      user: toSafeUserDto(user),
      tokens,
      message: 'Kích hoạt tài khoản thành công! Đang đưa bạn vào hệ thống FitCore...',
    };
  }

  async resendActivationEmail(email: string) {
    const emailNorm = email.toLowerCase().trim();
    const dbUp = await isDatabaseReachable();
    let user: { id: string; fullName: string; isActive: boolean; deletedAt?: Date | null } | null = null;

    if (dbUp) {
      user = await prisma.user.findUnique({
        where: { email: emailNorm },
        select: { id: true, fullName: true, isActive: true, deletedAt: true },
      });
    } else {
      const mem = inMemoryUsers.get(emailNorm);
      if (mem) {
        user = { id: mem.id, fullName: mem.fullName, isActive: mem.isActive, deletedAt: null };
      }
    }

    if (!user || user.deletedAt) {
      throw new AppError(
        'Không tìm thấy tài khoản tương ứng với địa chỉ email này.',
        404,
        'USER_NOT_FOUND'
      );
    }

    const pending = await isEmailPendingActivation(emailNorm);
    if (!pending) {
      throw new AppError(
        'Tài khoản này đã được kích hoạt sẵn. Bạn có thể đăng nhập trực tiếp ngay bây giờ.',
        409,
        'ALREADY_ACTIVATED'
      );
    }

    await dispatchActivationLinkEmail(emailNorm, user.fullName);
    return {
      message: `Đã gửi lại email chứa đường dẫn kích hoạt tới ${emailNorm} (hiệu lực 24 giờ).`,
    };
  }

  async registerOwner(input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    gymName: string;
    gymAddress?: string;
  }) {
    const emailNorm = input.email.toLowerCase().trim();
    const passwordHash = await hashPassword(input.password);
    const dbUp = await isDatabaseReachable();

    if (dbUp) {
      const existing = await prisma.user.findUnique({ where: { email: emailNorm } });
      if (existing) {
        throw new Error('Email này đã được đăng ký trong hệ thống.');
      }

      const branchCode = `BR-${Date.now().toString(36).toUpperCase().slice(-5)}`;
      const created = await prisma.$transaction(async (tx) => {
        const branch = await tx.branch.create({
          data: {
            code: branchCode,
            name: input.gymName,
            address: input.gymAddress ?? null,
          },
        });
        const newUser = await tx.user.create({
          data: {
            email: emailNorm,
            passwordHash,
            fullName: input.fullName,
            phone: input.phone ?? null,
            role: Role.SUPER_ADMIN,
            isActive: true,
          },
        });
        await tx.userBranchRole.create({
          data: {
            userId: newUser.id,
            branchId: branch.id,
            role: Role.SUPER_ADMIN,
          },
        });
        return { user: newUser, branchId: branch.id };
      });

      const userRecord: UserRecord = {
        ...created.user,
        role: created.user.role as Role,
        branchIds: [created.branchId],
      };
      const tokens = this.issueTokens(userRecord);
      await prisma.user.update({
        where: { id: userRecord.id },
        data: { refreshTokenHash: sha256(tokens.refreshToken) },
      });

      return { user: toSafeUserDto(userRecord), tokens };
    }

    if (inMemoryUsers.has(emailNorm)) {
      throw new Error('Email này đã được đăng ký trong hệ thống.');
    }

    const now = new Date();
    const newUser: UserRecord = {
      id: `usr_${Date.now()}`,
      email: emailNorm,
      passwordHash,
      fullName: input.fullName,
      phone: input.phone ?? null,
      role: Role.SUPER_ADMIN,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const tokens = this.issueTokens(newUser);
    newUser.refreshTokenHash = sha256(tokens.refreshToken);
    inMemoryUsers.set(emailNorm, newUser);

    return { user: toSafeUserDto(newUser), tokens };
  }

  async refreshToken(token: string) {
    let decoded: { id: string; email: string };
    try {
      decoded = verifyRefreshToken<{ id: string; email: string }>(token);
    } catch {
      throw new Error('Refresh token không hợp lệ hoặc đã hết hạn.');
    }

    const incomingHash = sha256(token);
    const dbUp = await isDatabaseReachable();
    let user: UserRecord | null = null;

    if (dbUp) {
      const dbUser = await prisma.user.findUnique({
        where: { id: decoded.id },
        include: { branchRoles: { select: { branchId: true } } },
      });
      if (dbUser && dbUser.isActive && !dbUser.deletedAt) {
        user = {
          id: dbUser.id,
          email: dbUser.email,
          passwordHash: dbUser.passwordHash,
          fullName: dbUser.fullName,
          phone: dbUser.phone,
          avatarUrl: dbUser.avatarUrl,
          role: dbUser.role as Role,
          branchIds: dbUser.branchRoles.map((b) => b.branchId),
          isActive: dbUser.isActive,
          refreshTokenHash: dbUser.refreshTokenHash,
          createdAt: dbUser.createdAt,
          updatedAt: dbUser.updatedAt,
        };
      }
    } else {
      user = inMemoryUsers.get(decoded.email.toLowerCase()) ?? null;
    }

    if (!user || !user.isActive || user.refreshTokenHash !== incomingHash) {
      throw new Error('Phiên làm việc đã bị thu hồi. Vui lòng đăng nhập lại.');
    }

    const tokens = this.issueTokens(user);
    const nextHash = sha256(tokens.refreshToken);

    if (dbUp) {
      await prisma.user.update({
        where: { id: user.id },
        data: { refreshTokenHash: nextHash },
      });
    } else {
      user.refreshTokenHash = nextHash;
    }

    return {
      user: toSafeUserDto(user),
      tokens,
    };
  }

  async logout(userId?: string, email?: string) {
    const dbUp = await isDatabaseReachable();
    if (dbUp && userId) {
      await prisma.user.updateMany({
        where: { id: userId },
        data: { refreshTokenHash: null },
      });
    } else if (email) {
      const mem = inMemoryUsers.get(email.toLowerCase());
      if (mem) mem.refreshTokenHash = null;
    }

    await auditService.log({
      actorId: userId ?? null,
      action: 'AUTH_LOGOUT',
      entityType: 'USER',
      entityId: userId ?? email ?? null,
      outcome: AuditOutcome.SUCCESS,
    });
  }

  async forgotPassword(email: string) {
    const emailNorm = email.toLowerCase().trim();
    const otp = crypto.randomInt(100000, 1000000).toString();
    await saveOtpRecord('reset-password', emailNorm, otp);

    await integrationsService.sendEmail({
      to: emailNorm,
      subject: '[FitCore] Mã OTP 6 chữ số khôi phục mật khẩu',
      html: buildFitCoreEmailHtml(
        'KHÔI PHỤC MẬT KHẨU TÀI KHOẢN FITCORE',
        [
          `Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản <strong>${emailNorm}</strong>.`,
          `Mã OTP xác thực của bạn (hiệu lực 10 phút, dùng 1 lần):<br/><span style="display:inline-block;margin-top:10px;padding:12px 24px;background:#0A0A0A;color:#FF5500;font-size:26px;font-weight:800;letter-spacing:8px;font-family:monospace;">${otp}</span>`,
          'Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.',
        ],
        'MỞ TRANG ĐẶT LẠI MẬT KHẨU',
        `${resolvePublicWebBaseUrl()}/login`
      ),
      textPreview: `Mã OTP khôi phục mật khẩu FitCore: ${otp} (hiệu lực 10 phút) — tài khoản ${emailNorm}`,
      eventKey: `forgot-pwd-${emailNorm}-${Date.now()}`,
    });

    return {
      message:
        'Nếu email tồn tại trong hệ thống, mã xác thực OTP 6 chữ số đã được gửi tới hộp thư của bạn.',
    };
  }

  async resetPassword(input: {
    email?: string;
    otp?: string;
    resetToken?: string;
    newPassword: string;
  }) {
    const code = (input.otp || input.resetToken || '').trim();
    let emailNorm: string;

    if (input.email && /^\d{6}$/.test(code)) {
      emailNorm = input.email.toLowerCase().trim();
      await verifyAndConsumeOtpRecord('reset-password', emailNorm, code);
    } else if (code.split('.').length === 3) {
      let decoded: { email: string; purpose?: string };
      try {
        decoded = verifyAccessToken<{ email: string; purpose?: string }>(code);
      } catch {
        throw new AppError('Mã xác thực đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.', 422, 'INVALID_OTP');
      }
      if (decoded.purpose !== 'reset-password') {
        throw new AppError('Mã xác thực không hợp lệ cho thao tác đặt lại mật khẩu.', 422, 'INVALID_OTP');
      }
      emailNorm = decoded.email.toLowerCase().trim();
    } else {
      throw new AppError(
        'Vui lòng nhập đúng email và mã OTP 6 chữ số đã được gửi về hộp thư của bạn.',
        422,
        'INVALID_OTP'
      );
    }

    const passwordHash = await hashPassword(input.newPassword);

    if (await isDatabaseReachable()) {
      const existing = await prisma.user.findUnique({ where: { email: emailNorm } });
      if (!existing) {
        throw new AppError('Không tìm thấy tài khoản tương ứng với email này.', 404, 'USER_NOT_FOUND');
      }
      await prisma.user.update({
        where: { email: emailNorm },
        data: { passwordHash, refreshTokenHash: null },
      });
      await auditService.log({
        actorId: existing.id,
        actorRole: existing.role as Role,
        action: 'AUTH_PASSWORD_RESET',
        entityType: 'USER',
        entityId: existing.id,
        outcome: AuditOutcome.SUCCESS,
      });
    } else {
      const user = inMemoryUsers.get(emailNorm);
      if (!user) {
        throw new AppError('Không tìm thấy tài khoản.', 404, 'USER_NOT_FOUND');
      }
      user.passwordHash = passwordHash;
      user.refreshTokenHash = null;
      user.updatedAt = new Date();
      await auditService.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'AUTH_PASSWORD_RESET',
        entityType: 'USER',
        entityId: user.id,
        outcome: AuditOutcome.SUCCESS,
      });
    }

    return { message: 'Đặt lại mật khẩu thành công!' };
  }

  async sendChangePasswordOtp(userId: string, email: string) {
    const emailNorm = email.toLowerCase().trim();
    const dbUp = await isDatabaseReachable();
    let fullName = emailNorm.split('@')[0];

    if (dbUp) {
      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, fullName: true, email: true, deletedAt: true },
      });
      if (!dbUser || dbUser.deletedAt) {
        throw new AppError('Không tìm thấy tài khoản.', 404, 'USER_NOT_FOUND');
      }
      fullName = dbUser.fullName;
    } else {
      let mem = inMemoryUsers.get(emailNorm);
      if (!mem) {
        for (const candidate of inMemoryUsers.values()) {
          if (candidate.id === userId) {
            mem = candidate;
            break;
          }
        }
      }
      if (!mem) {
        throw new AppError('Không tìm thấy tài khoản.', 404, 'USER_NOT_FOUND');
      }
      fullName = mem.fullName;
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    await saveOtpRecord('change-password', emailNorm, otp);

    await integrationsService.sendEmail({
      to: emailNorm,
      subject: '[FitCore] Mã OTP 6 chữ số xác nhận đổi mật khẩu',
      html: buildFitCoreEmailHtml(
        'XÁC NHẬN ĐỔI MẬT KHẨU TÀI KHOẢN FITCORE',
        [
          `Xin chào <strong>${fullName}</strong>,`,
          `Bạn đang thực hiện yêu cầu đổi mật khẩu cho tài khoản <strong>${emailNorm}</strong>.`,
          `Mã OTP xác thực đổi mật khẩu (hiệu lực 10 phút, dùng 1 lần):<br/><span style="display:inline-block;margin-top:10px;padding:12px 24px;background:#0A0A0A;color:#FF5500;font-size:26px;font-weight:800;letter-spacing:8px;font-family:monospace;">${otp}</span>`,
          'Nếu bạn không thực hiện thao tác này, hãy bỏ qua email và kiểm tra bảo mật tài khoản ngay.',
        ],
        'ĐĂNG NHẬP FITCORE',
        `${resolvePublicWebBaseUrl()}/login`
      ),
      textPreview: `Mã OTP đổi mật khẩu FitCore: ${otp} (hiệu lực 10 phút) — ${emailNorm}`,
      eventKey: `chgpwd-otp-${emailNorm}-${Date.now()}`,
    });

    const cfg = await integrationsService.getPublicAuthConfig();
    return {
      message: `Đã gửi mã OTP 6 chữ số xác nhận đổi mật khẩu tới ${emailNorm} (hiệu lực 10 phút).`,
      emailOtpLive: cfg.emailOtpLive,
    };
  }

  async changePassword(
    userId: string,
    email: string,
    currentPassword: string,
    newPassword: string,
    otp?: string,
    ipAddress?: string
  ) {
    if (currentPassword === newPassword) {
      throw new AppError('Mật khẩu mới phải khác mật khẩu hiện tại.', 400, 'SAME_PASSWORD');
    }

    const emailNorm = email.toLowerCase().trim();
    const dbUp = await isDatabaseReachable();

    if (dbUp) {
      const dbUser = await prisma.user.findUnique({ where: { id: userId } });
      if (!dbUser || dbUser.deletedAt) {
        throw new AppError('Không tìm thấy tài khoản.', 404, 'USER_NOT_FOUND');
      }

      const validCurrent = await comparePassword(currentPassword, dbUser.passwordHash);
      if (!validCurrent) {
        await auditService.log({
          actorId: dbUser.id,
          actorRole: dbUser.role as Role,
          action: 'AUTH_PASSWORD_CHANGE_FAILED',
          entityType: 'USER',
          entityId: dbUser.id,
          outcome: AuditOutcome.DENIED,
          ipAddress,
        });
        throw new AppError('Mật khẩu hiện tại không chính xác.', 400, 'INVALID_CURRENT_PASSWORD');
      }

      const otpTrim = otp?.trim() || '';
      if (otpTrim) {
        await verifyAndConsumeOtpRecord('change-password', emailNorm, otpTrim);
      } else {
        const cfg = await integrationsService.getPublicAuthConfig();
        if (cfg.emailOtpLive && !isSyntheticTestEmail(emailNorm)) {
          throw new AppError(
            'Vui lòng bấm Gửi mã OTP và nhập 6 chữ số đã gửi về email để xác nhận đổi mật khẩu.',
            422,
            'OTP_REQUIRED'
          );
        }
      }

      const passwordHash = await hashPassword(newPassword);
      await prisma.user.update({
        where: { id: dbUser.id },
        data: { passwordHash, refreshTokenHash: null },
      });

      await auditService.log({
        actorId: dbUser.id,
        actorRole: dbUser.role as Role,
        action: 'AUTH_PASSWORD_CHANGED',
        entityType: 'USER',
        entityId: dbUser.id,
        outcome: AuditOutcome.SUCCESS,
        ipAddress,
      });

      if (!isSyntheticTestEmail(emailNorm)) {
        void integrationsService
          .sendEmail({
            to: emailNorm,
            subject: '[FitCore] Thông báo bảo mật — Mật khẩu tài khoản vừa được thay đổi',
            html: buildFitCoreEmailHtml(
              'MẬT KHẨU TÀI KHOẢN ĐÃ ĐƯỢC CẬP NHẬT',
              [
                `Xin chào <strong>${dbUser.fullName}</strong>,`,
                `Mật khẩu đăng nhập cho tài khoản <strong>${emailNorm}</strong> vừa được thay đổi thành công vào lúc <strong>${new Date().toLocaleString('vi-VN')}</strong>.`,
                'Nếu đây không phải là thao tác của bạn, hãy sử dụng tính năng Quên mật khẩu hoặc liên hệ ngay bộ phận hỗ trợ FitCore Studio.',
              ],
              'ĐĂNG NHẬP FITCORE',
              `${resolvePublicWebBaseUrl()}/login`
            ),
            textPreview: `Thông báo bảo mật: mật khẩu tài khoản ${emailNorm} vừa được thay đổi.`,
            eventKey: `pwd-changed-${emailNorm}-${Date.now()}`,
          })
          .catch(() => undefined);
      }

      return { message: 'Đổi mật khẩu thành công!' };
    }

    let mem = inMemoryUsers.get(emailNorm);
    if (!mem) {
      for (const candidate of inMemoryUsers.values()) {
        if (candidate.id === userId) {
          mem = candidate;
          break;
        }
      }
    }
    if (!mem) {
      throw new AppError('Không tìm thấy tài khoản.', 404, 'USER_NOT_FOUND');
    }

    const validCurrent = await comparePassword(currentPassword, mem.passwordHash);
    if (!validCurrent) {
      throw new AppError('Mật khẩu hiện tại không chính xác.', 400, 'INVALID_CURRENT_PASSWORD');
    }

    const otpTrim = otp?.trim() || '';
    if (otpTrim) {
      await verifyAndConsumeOtpRecord('change-password', emailNorm, otpTrim);
    } else {
      const cfg = await integrationsService.getPublicAuthConfig();
      if (cfg.emailOtpLive && !isSyntheticTestEmail(emailNorm)) {
        throw new AppError(
          'Vui lòng bấm Gửi mã OTP và nhập 6 chữ số đã gửi về email để xác nhận đổi mật khẩu.',
          422,
          'OTP_REQUIRED'
        );
      }
    }

    mem.passwordHash = await hashPassword(newPassword);
    mem.refreshTokenHash = null;
    mem.updatedAt = new Date();

    await auditService.log({
      actorId: mem.id,
      actorRole: mem.role,
      action: 'AUTH_PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: mem.id,
      outcome: AuditOutcome.SUCCESS,
      ipAddress,
    });

    if (!isSyntheticTestEmail(emailNorm)) {
      void integrationsService
        .sendEmail({
          to: emailNorm,
          subject: '[FitCore] Thông báo bảo mật — Mật khẩu tài khoản vừa được thay đổi',
          html: buildFitCoreEmailHtml(
            'MẬT KHẨU TÀI KHOẢN ĐÃ ĐƯỢC CẬP NHẬT',
            [
              `Xin chào <strong>${mem.fullName}</strong>,`,
              `Mật khẩu đăng nhập cho tài khoản <strong>${emailNorm}</strong> vừa được thay đổi thành công.`,
              'Nếu đây không phải là thao tác của bạn, hãy liên hệ ngay bộ phận hỗ trợ FitCore Studio.',
            ],
            'ĐĂNG NHẬP FITCORE',
            `${resolvePublicWebBaseUrl()}/login`
          ),
          textPreview: `Thông báo bảo mật: mật khẩu tài khoản ${emailNorm} vừa được thay đổi.`,
          eventKey: `pwd-changed-${emailNorm}-${Date.now()}`,
        })
        .catch(() => undefined);
    }

    return { message: 'Đổi mật khẩu thành công!' };
  }

  async getMe(userId: string, email: string) {
    if (await isDatabaseReachable()) {
      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        include: { branchRoles: { select: { branchId: true } } },
      });
      if (!dbUser || dbUser.deletedAt) throw new Error('Không tìm thấy người dùng.');
      return toSafeUserDto({
        id: dbUser.id,
        email: dbUser.email,
        passwordHash: dbUser.passwordHash,
        fullName: dbUser.fullName,
        phone: dbUser.phone,
        avatarUrl: dbUser.avatarUrl,
        role: dbUser.role as Role,
        branchIds: dbUser.branchRoles.map((b) => b.branchId),
        isActive: dbUser.isActive,
        createdAt: dbUser.createdAt,
        updatedAt: dbUser.updatedAt,
      });
    }

    const mem = inMemoryUsers.get(email.toLowerCase());
    if (!mem) throw new Error('Không tìm thấy người dùng.');
    return toSafeUserDto(mem);
  }

  async updateSelfProfile(
    userId: string,
    email: string,
    input: { fullName: string; phone?: string | null; avatarUrl?: string | null },
    ipAddress?: string
  ) {
    const phoneClean =
      input.phone !== undefined
        ? input.phone && input.phone.trim() !== ''
          ? input.phone.trim()
          : null
        : undefined;
    const avatarClean =
      input.avatarUrl !== undefined
        ? input.avatarUrl && input.avatarUrl.trim() !== ''
          ? input.avatarUrl.trim()
          : null
        : undefined;

    if (await isDatabaseReachable()) {
      const updated = await prisma.user.update({
        where: { id: userId },
        data: {
          fullName: input.fullName.trim(),
          ...(phoneClean !== undefined ? { phone: phoneClean } : {}),
          ...(avatarClean !== undefined ? { avatarUrl: avatarClean } : {}),
        },
        include: { branchRoles: { select: { branchId: true } } },
      });

      await auditService.log({
        actorId: updated.id,
        actorRole: updated.role as Role,
        branchId: updated.branchRoles[0]?.branchId ?? null,
        action: 'USER_SELF_PROFILE_UPDATED',
        entityType: 'USER',
        entityId: updated.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { fullName: updated.fullName, phone: updated.phone },
        ipAddress,
      });

      return toSafeUserDto({
        id: updated.id,
        email: updated.email,
        passwordHash: updated.passwordHash,
        fullName: updated.fullName,
        phone: updated.phone,
        avatarUrl: updated.avatarUrl,
        role: updated.role as Role,
        branchIds: updated.branchRoles.map((b) => b.branchId),
        isActive: updated.isActive,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      });
    }

    let mem = inMemoryUsers.get(email.toLowerCase());
    if (!mem) {
      for (const candidate of inMemoryUsers.values()) {
        if (candidate.id === userId) {
          mem = candidate;
          break;
        }
      }
    }
    if (!mem) throw new Error('Không tìm thấy người dùng.');

    mem.fullName = input.fullName.trim();
    if (phoneClean !== undefined) mem.phone = phoneClean;
    if (avatarClean !== undefined) mem.avatarUrl = avatarClean;
    mem.updatedAt = new Date();

    await auditService.log({
      actorId: mem.id,
      actorRole: mem.role,
      branchId: mem.branchIds[0] ?? null,
      action: 'USER_SELF_PROFILE_UPDATED',
      entityType: 'USER',
      entityId: mem.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { fullName: mem.fullName, phone: mem.phone },
      ipAddress,
    });

    return toSafeUserDto(mem);
  }
}

export function setOfflineUserActive(userIdOrEmail: string, isActive: boolean): void {
  const key = userIdOrEmail.toLowerCase().trim();
  const byEmail = inMemoryUsers.get(key);
  if (byEmail) {
    byEmail.isActive = isActive;
    if (!isActive) byEmail.refreshTokenHash = null;
    byEmail.updatedAt = new Date();
  }
  for (const candidate of inMemoryUsers.values()) {
    if (candidate.id === userIdOrEmail || candidate.email.toLowerCase() === key) {
      candidate.isActive = isActive;
      if (!isActive) candidate.refreshTokenHash = null;
      candidate.updatedAt = new Date();
    }
  }
}

export function registerOfflineMemberUser(params: {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  branchId?: string;
}): void {
  const emailNorm = params.email.toLowerCase().trim();
  if (inMemoryUsers.has(emailNorm)) return;
  const now = new Date();
  inMemoryUsers.set(emailNorm, {
    id: params.id,
    email: emailNorm,
    passwordHash: UNIFIED_DEMO_PASS_HASH,
    fullName: params.fullName,
    phone: params.phone ?? null,
    role: Role.MEMBER,
    branchIds: [params.branchId ?? 'branch_q1'],
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
}

export const authService = new AuthService();
