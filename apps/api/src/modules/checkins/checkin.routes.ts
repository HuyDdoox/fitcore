import { z } from 'zod';
import { AuditOutcome, CheckInMethod, MembershipStatus, PlanType, Role } from '@gympilot/shared';
import { Router, type Request, type Response } from 'express';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { authMiddleware, type AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { requireBranchScope } from '../../middlewares/branch.middleware.js';
import { auditService } from '../audit-logs/audit.service.js';
import { verifyAndExtractQrToken } from '../../utils/qr-token.js';

const QrCheckInSchema = z.object({
  qrToken: z.string().min(3, 'Mã QR không hợp lệ.'),
  branchId: z.string().min(1, 'Thiếu thông tin chi nhánh.'),
  note: z.string().max(200).optional(),
});

const ManualCheckInSchema = z.object({
  memberId: z.string().min(1, 'Vui lòng chọn hội viên cần check-in.'),
  branchId: z.string().min(1, 'Thiếu thông tin chi nhánh.'),
  note: z.string().max(200).optional(),
});

interface MemberEligibilityRecord {
  memberId: string;
  fullName: string;
  phone: string | null;
  qrToken: string;
  branchId: string;
  allBranches?: boolean;
  planName: string;
  planType: PlanType;
  status: MembershipStatus;
  sessionsLeft: number | null;
  daysLeft: number | null;
}

export interface CheckInRecord {
  id: string;
  memberId: string;
  memberName?: string;
  memberPhone?: string | null;
  memberAvatarUrl?: string | null;
  planName?: string;
  daysLeft?: number | null;
  branchId: string;
  method: CheckInMethod;
  checkedInById: string | null;
  sessionsLeftAfter: number | null;
  note?: string | null;
  createdAt: Date;
}

const memberEligibilityStore = new Map<string, MemberEligibilityRecord>([
  [
    'QR-Q1-MEMBER-001',
    {
      memberId: 'usr_mem_01',
      fullName: 'Đỗ Gia Hân',
      phone: '0901000006',
      qrToken: 'QR-Q1-MEMBER-001',
      branchId: 'branch_q1',
      planName: 'Signature Monthly',
      planType: PlanType.MONTHLY,
      status: MembershipStatus.ACTIVE,
      sessionsLeft: null,
      daysLeft: 28,
    },
  ],
  [
    'QR-Q1-PACK-1',
    {
      memberId: 'usr_mem_pack',
      fullName: 'Lý Gia Bảo',
      phone: '0901000007',
      qrToken: 'QR-Q1-PACK-1',
      branchId: 'branch_q1',
      planName: 'Gói 12 Buổi Linh Hoạt',
      planType: PlanType.SESSION_PACK,
      status: MembershipStatus.ACTIVE,
      sessionsLeft: 1,
      daysLeft: 60,
    },
  ],
  [
    'QR-Q1-EXPIRED',
    {
      memberId: 'usr_mem_exp',
      fullName: 'Trần Hết Hạn',
      phone: '0901000008',
      qrToken: 'QR-Q1-EXPIRED',
      branchId: 'branch_q1',
      planName: 'Signature Monthly',
      planType: PlanType.MONTHLY,
      status: MembershipStatus.EXPIRED,
      sessionsLeft: null,
      daysLeft: 0,
    },
  ],
  [
    'QR-Q1-MANUAL-TEST',
    {
      memberId: 'usr_mem_manual',
      fullName: 'Nguyễn Minh Tâm',
      phone: '0909888777',
      qrToken: 'QR-Q1-MANUAL-TEST',
      branchId: 'branch_q1',
      planName: 'Gói 12 Buổi Linh Hoạt',
      planType: PlanType.SESSION_PACK,
      status: MembershipStatus.ACTIVE,
      sessionsLeft: 5,
      daysLeft: 45,
    },
  ],
  [
    'QR-VIP-ALL',
    {
      memberId: 'usr_mem_vip_all',
      fullName: 'Phạm Hoàng VIP',
      phone: '0901999999',
      qrToken: 'QR-VIP-ALL',
      branchId: 'branch_q1',
      allBranches: true,
      planName: 'Elite Quarterly (All-Access)',
      planType: PlanType.QUARTERLY,
      status: MembershipStatus.ACTIVE,
      sessionsLeft: null,
      daysLeft: 90,
    },
  ],
]);

export const checkInStore: CheckInRecord[] = [];
const COOLDOWN_MS = 30 * 60 * 1000;

class CheckInError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

export class CheckInService {
  private async executeDbCheckIn(params: {
    whereMember: { qrToken?: string; idOrUserId?: string };
    branchId: string;
    method: CheckInMethod;
    note?: string;
    actor: AuthenticatedUser;
  }): Promise<CheckInRecord> {
    const member = params.whereMember.qrToken
      ? await prisma.member.findUnique({
          where: { qrToken: params.whereMember.qrToken },
          include: {
            user: { select: { fullName: true, phone: true, avatarUrl: true } },
            memberships: {
              where: { status: 'ACTIVE' },
              include: { plan: true },
              orderBy: { endDate: 'desc' },
              take: 10,
            },
          },
        })
      : await prisma.member.findFirst({
          where: {
            OR: [{ id: params.whereMember.idOrUserId }, { userId: params.whereMember.idOrUserId }],
          },
          include: {
            user: { select: { fullName: true, phone: true, avatarUrl: true } },
            memberships: {
              where: { status: 'ACTIVE' },
              include: { plan: true },
              orderBy: { endDate: 'desc' },
              take: 10,
            },
          },
        });

    if (!member) {
      throw new CheckInError(
        params.method === CheckInMethod.QR
          ? 'Không tìm thấy hội viên với mã QR này.'
          : 'Không tìm thấy hồ sơ hội viên.',
        404,
        'NOT_FOUND'
      );
    }

    // Prioritize gym-floor plans (non-PT_PACK) for front-gate entry; PT_PACK is never deducted at gate
    const activeSub =
      member.memberships.find((m) => m.plan.type !== 'PT_PACK') ?? member.memberships[0];
    if (!activeSub) {
      throw new CheckInError(
        `Hội viên ${member.user.fullName} chưa có gói tập ACTIVE hoặc gói đã hết hạn.`,
        422,
        'MEMBERSHIP_INACTIVE'
      );
    }
    if (activeSub.endDate && activeSub.endDate.getTime() < Date.now()) {
      throw new CheckInError(
        `Gói ${activeSub.plan.name} của ${member.user.fullName} đã quá hạn sử dụng.`,
        422,
        'MEMBERSHIP_INACTIVE'
      );
    }
    if (activeSub.plan.branchId !== null && activeSub.branchId !== params.branchId) {
      throw new CheckInError('Gói tập không áp dụng cho chi nhánh này.', 403, 'BRANCH_NOT_ELIGIBLE');
    }

    const cooldownCutoff = new Date(Date.now() - COOLDOWN_MS);
    const recent = await prisma.checkIn.findFirst({
      where: { memberId: member.id, createdAt: { gte: cooldownCutoff } },
    });
    if (recent) {
      throw new CheckInError(
        `${member.user.fullName} vừa check-in trong vòng 30 phút trước đó.`,
        409,
        'DUPLICATE_CHECKIN'
      );
    }

    const isSessionPlan =
      activeSub.plan.type === 'SESSION_PACK' || activeSub.plan.type === 'DROP_IN';

    const result = await prisma.$transaction(async (tx) => {
      let sessionsLeftAfter = activeSub.sessionsLeft;
      if (isSessionPlan) {
        const updated = await tx.membership.updateMany({
          where: { id: activeSub.id, sessionsLeft: { gt: 0 } },
          data: { sessionsLeft: { decrement: 1 } },
        });
        if (updated.count === 0) {
          throw new CheckInError('Hội viên đã hết số buổi tập còn lại.', 422, 'NO_SESSIONS_LEFT');
        }
        sessionsLeftAfter = (activeSub.sessionsLeft ?? 1) - 1;
      }
      const created = await tx.checkIn.create({
        data: {
          memberId: member.id,
          branchId: params.branchId,
          membershipId: activeSub.id,
          method: params.method,
          checkedInById: params.actor.id,
          note: params.note ?? null,
        },
      });
      return { created, sessionsLeftAfter };
    });

    await auditService.log({
      actorId: params.actor.id,
      actorRole: params.actor.role,
      branchId: params.branchId,
      action:
        params.method === CheckInMethod.QR ? 'MEMBER_CHECKIN_QR' : 'MEMBER_CHECKIN_MANUAL',
      entityType: 'CHECKIN',
      entityId: result.created.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { memberId: member.id, method: params.method },
    });

    const daysLeft = activeSub.endDate
      ? Math.max(0, Math.ceil((activeSub.endDate.getTime() - Date.now()) / 86_400_000))
      : null;

    return {
      id: result.created.id,
      memberId: result.created.memberId,
      memberName: member.user.fullName,
      memberPhone: member.user.phone,
      memberAvatarUrl: member.user.avatarUrl ?? null,
      planName: activeSub.plan.name,
      daysLeft,
      branchId: result.created.branchId,
      method: params.method,
      checkedInById: result.created.checkedInById,
      sessionsLeftAfter: result.sessionsLeftAfter,
      note: result.created.note,
      createdAt: result.created.createdAt,
    };
  }

  private async executeOfflineCheckIn(
    profile: MemberEligibilityRecord | undefined,
    branchId: string,
    method: CheckInMethod,
    note: string | undefined,
    actor: AuthenticatedUser
  ): Promise<CheckInRecord> {
    if (!profile) {
      throw new CheckInError('Không tìm thấy hội viên hợp lệ.', 404, 'NOT_FOUND');
    }
    if (profile.status !== MembershipStatus.ACTIVE) {
      throw new CheckInError('Gói hội viên đã hết hạn hoặc bị tạm khóa.', 422, 'MEMBERSHIP_INACTIVE');
    }
    if (!profile.allBranches && profile.branchId !== branchId) {
      throw new CheckInError('Gói tập không áp dụng cho chi nhánh này.', 403, 'BRANCH_NOT_ELIGIBLE');
    }

    const now = Date.now();
    const recent = checkInStore.find(
      (c) => c.memberId === profile.memberId && now - c.createdAt.getTime() < COOLDOWN_MS
    );
    if (recent) {
      throw new CheckInError(
        'Hội viên vừa check-in trong vòng 30 phút trước đó.',
        409,
        'DUPLICATE_CHECKIN'
      );
    }

    if (profile.planType === PlanType.SESSION_PACK || profile.planType === PlanType.DROP_IN) {
      if ((profile.sessionsLeft ?? 0) <= 0) {
        throw new CheckInError('Hội viên đã hết số buổi tập còn lại.', 422, 'NO_SESSIONS_LEFT');
      }
      profile.sessionsLeft = (profile.sessionsLeft ?? 1) - 1;
    }

    const record: CheckInRecord = {
      id: `chk_${now}_${Math.random().toString(36).slice(2, 5)}`,
      memberId: profile.memberId,
      memberName: profile.fullName,
      memberPhone: profile.phone,
      planName: profile.planName,
      daysLeft: profile.daysLeft,
      branchId,
      method,
      checkedInById: actor.id,
      sessionsLeftAfter: profile.sessionsLeft,
      note: note ?? null,
      createdAt: new Date(now),
    };
    checkInStore.unshift(record);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId,
      action: method === CheckInMethod.QR ? 'MEMBER_CHECKIN_QR' : 'MEMBER_CHECKIN_MANUAL',
      entityType: 'CHECKIN',
      entityId: record.id,
      outcome: AuditOutcome.SUCCESS,
    });

    return record;
  }

  async qrCheckIn(
    input: { qrToken: string; branchId: string; note?: string },
    actor: AuthenticatedUser
  ): Promise<CheckInRecord> {
    const verified = verifyAndExtractQrToken(input.qrToken);
    if (!verified.ok) {
      throw new CheckInError(verified.message, verified.statusCode, verified.code);
    }

    if (await isDatabaseReachable()) {
      return this.executeDbCheckIn({
        whereMember: { qrToken: verified.baseQrToken },
        branchId: input.branchId,
        method: CheckInMethod.QR,
        note: input.note,
        actor,
      });
    }
    return this.executeOfflineCheckIn(
      memberEligibilityStore.get(verified.baseQrToken),
      input.branchId,
      CheckInMethod.QR,
      input.note,
      actor
    );
  }

  async manualCheckIn(
    input: { memberId: string; branchId: string; note?: string },
    actor: AuthenticatedUser
  ): Promise<CheckInRecord> {
    if (await isDatabaseReachable()) {
      return this.executeDbCheckIn({
        whereMember: { idOrUserId: input.memberId },
        branchId: input.branchId,
        method: CheckInMethod.MANUAL,
        note: input.note,
        actor,
      });
    }
    const found = Array.from(memberEligibilityStore.values()).find(
      (p) => p.memberId === input.memberId
    );
    return this.executeOfflineCheckIn(
      found,
      input.branchId,
      CheckInMethod.MANUAL,
      input.note,
      actor
    );
  }

  async list(branchId?: string | null): Promise<CheckInRecord[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.checkIn.findMany({
        where: branchId ? { branchId } : undefined,
        include: {
          member: { include: { user: { select: { fullName: true, phone: true, avatarUrl: true } } } },
          membership: { include: { plan: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return rows.map((r) => ({
        id: r.id,
        memberId: r.memberId,
        memberName: r.member.user.fullName,
        memberPhone: r.member.user.phone,
        memberAvatarUrl: r.member.user.avatarUrl ?? null,
        planName: r.membership.plan.name,
        branchId: r.branchId,
        method: r.method as CheckInMethod,
        checkedInById: r.checkedInById,
        sessionsLeftAfter: r.membership.sessionsLeft,
        note: r.note,
        createdAt: r.createdAt,
      }));
    }
    return branchId ? checkInStore.filter((c) => c.branchId === branchId) : checkInStore;
  }
}

export const checkInService = new CheckInService();
export const checkInRoutes: Router = Router();

checkInRoutes.use(authMiddleware);

checkInRoutes.get(
  '/',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.RECEPTIONIST),
  requireBranchScope({ optional: true }),
  async (req: Request, res: Response) => {
    const data = await checkInService.list(req.resolvedBranchId);
    res.status(200).json({ success: true, data });
  }
);

checkInRoutes.post(
  '/qr',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.RECEPTIONIST),
  requireBranchScope(),
  async (req: Request, res: Response) => {
    const parsed = QrCheckInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu check-in không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await checkInService.qrCheckIn(parsed.data, req.user!);
      res.status(201).json({ success: true, data });
    } catch (err) {
      if (err instanceof CheckInError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(400).json({ success: false, message: 'Check-in thất bại.', code: 'BAD_REQUEST' });
    }
  }
);

checkInRoutes.post(
  '/manual',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.RECEPTIONIST),
  requireBranchScope(),
  async (req: Request, res: Response) => {
    const parsed = ManualCheckInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Dữ liệu check-in thủ công không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
    try {
      const data = await checkInService.manualCheckIn(parsed.data, req.user!);
      res.status(201).json({ success: true, data });
    } catch (err) {
      if (err instanceof CheckInError) {
        res.status(err.statusCode).json({ success: false, message: err.message, code: err.code });
        return;
      }
      res.status(400).json({ success: false, message: 'Check-in thủ công thất bại.', code: 'BAD_REQUEST' });
    }
  }
);
