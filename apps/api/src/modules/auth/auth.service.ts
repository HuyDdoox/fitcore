import crypto from 'crypto';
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
import { buildFitCoreEmailHtml, integrationsService } from '../integrations/integrations.service.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { getAccountLockDetails } from '../../utils/user-notice.js';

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

  async registerMember(input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
  }) {
    const emailNorm = input.email.toLowerCase().trim();
    const passwordHash = await hashPassword(input.password);
    const dbUp = await isDatabaseReachable();

    if (dbUp) {
      const existing = await prisma.user.findUnique({ where: { email: emailNorm } });
      if (existing) {
        throw new Error('Email này đã được đăng ký trong hệ thống.');
      }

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
            phone: input.phone?.trim() || null,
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

      return { user: toSafeUserDto(userRecord), tokens };
    }

    if (inMemoryUsers.has(emailNorm)) {
      throw new Error('Email này đã được đăng ký trong hệ thống.');
    }

    const now = new Date();
    const userRecord: UserRecord = {
      id: `usr_mem_${Date.now()}`,
      email: emailNorm,
      passwordHash,
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      role: Role.MEMBER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const tokens = this.issueTokens(userRecord);
    userRecord.refreshTokenHash = sha256(tokens.refreshToken);
    inMemoryUsers.set(emailNorm, userRecord);
    return { user: toSafeUserDto(userRecord), tokens };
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
    const resetToken = signAccessToken({ email: emailNorm, purpose: 'reset-password' });
    void integrationsService.sendEmail({
      to: emailNorm,
      subject: '[FitCore] Mã xác thực khôi phục mật khẩu',
      html: buildFitCoreEmailHtml(
        'KHÔI PHỤC MẬT KHẨU TÀI KHOẢN FITCORE',
        [
          `Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản <strong>${emailNorm}</strong>.`,
          `Mã xác thực (hiệu lực 15 phút):<br/><code style="display:inline-block;margin-top:8px;padding:8px 12px;background:#F5F5F7;border:1px solid #E4E4E7;word-break:break-all;">${resetToken}</code>`,
          'Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.',
        ],
        'MỞ TRANG ĐẶT LẠI MẬT KHẨU',
        `${env.CLIENT_URL}/login`
      ),
      textPreview: `Yêu cầu đặt lại mật khẩu cho ${emailNorm}`,
      eventKey: `forgot-pwd-${emailNorm}-${Date.now()}`,
    });
    return {
      message: 'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.',
      resetToken,
    };
  }

  async resetPassword(resetToken: string, newPassword: string) {
    let decoded: { email: string; purpose?: string };
    try {
      decoded = verifyAccessToken<{ email: string; purpose?: string }>(resetToken);
    } catch {
      throw new Error('Token đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
    }

    if (decoded.purpose !== 'reset-password') {
      throw new Error('Token không hợp lệ cho thao tác đặt lại mật khẩu.');
    }

    const passwordHash = await hashPassword(newPassword);
    const emailNorm = decoded.email.toLowerCase();

    if (await isDatabaseReachable()) {
      await prisma.user.update({
        where: { email: emailNorm },
        data: { passwordHash, refreshTokenHash: null },
      });
    } else {
      const user = inMemoryUsers.get(emailNorm);
      if (!user) throw new Error('Không tìm thấy tài khoản.');
      user.passwordHash = passwordHash;
      user.refreshTokenHash = null;
      user.updatedAt = new Date();
    }

    return { message: 'Đặt lại mật khẩu thành công!' };
  }

  async changePassword(
    userId: string,
    email: string,
    currentPassword: string,
    newPassword: string,
    ipAddress?: string
  ) {
    if (currentPassword === newPassword) {
      throw new Error('Mật khẩu mới phải khác mật khẩu hiện tại.');
    }

    const emailNorm = email.toLowerCase().trim();

    if (await isDatabaseReachable()) {
      const dbUser = await prisma.user.findUnique({ where: { id: userId } });
      if (!dbUser || dbUser.deletedAt) {
        throw new Error('Không tìm thấy tài khoản.');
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
        throw new Error('Mật khẩu hiện tại không chính xác.');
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
      throw new Error('Không tìm thấy tài khoản.');
    }

    const validCurrent = await comparePassword(currentPassword, mem.passwordHash);
    if (!validCurrent) {
      throw new Error('Mật khẩu hiện tại không chính xác.');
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
