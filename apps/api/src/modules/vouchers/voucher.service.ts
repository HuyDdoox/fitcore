import {
  AuditOutcome,
  DiscountType,
  MemberVoucherStatus,
  NotificationType,
  VoucherAudience,
} from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { paymentStore } from '../payments/payment.service.js';
import {
  dispatchThreePartUserNotice,
  normalizeSoftDeleteReason,
  resolveSupportContact,
} from '../../utils/user-notice.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CreateVoucherInput, IssueVoucherInput, PreviewVoucherInput } from './voucher.schema.js';

export interface VoucherRecord {
  id: string;
  promotionId: string;
  campaignName: string;
  branchId: string | null;
  code: string;
  audience?: VoucherAudience;
  description?: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  eligiblePlanIds: string[];
  maxUses: number;
  usedCount: number;
  validFrom: Date;
  validTo: Date;
  isActive: boolean;
}

export interface MemberVoucherRecord {
  id: string;
  voucherId: string;
  memberId: string;
  status: MemberVoucherStatus;
  assignedAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface VoucherRedemptionRecord {
  id: string;
  memberVoucherId: string;
  voucherId: string;
  paymentId: string;
  memberId: string;
  discountApplied: number;
  redeemedAt: Date;
}

export class VoucherError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

const now = Date.now();
const day = 86_400_000;

export const voucherStore = new Map<string, VoucherRecord>([
  [
    'vch_gym20',
    {
      id: 'vch_gym20',
      promotionId: 'promo_2026',
      campaignName: 'Ưu đãi gia hạn gói Premium',
      branchId: null,
      code: 'GYM20',
      discountType: DiscountType.PERCENT,
      discountValue: 20,
      maxDiscountAmount: 2_500_000,
      minOrderAmount: 500_000,
      eligiblePlanIds: ['plan_premium', 'plan_vip'],
      maxUses: 500,
      usedCount: 420,
      validFrom: new Date(now - 30 * day),
      validTo: new Date(now + 180 * day),
      isActive: true,
    },
  ],
  [
    'vch_renew100',
    {
      id: 'vch_renew100',
      promotionId: 'promo_2026',
      campaignName: 'Giảm giá gia hạn hội viên cũ',
      branchId: null,
      code: 'RENEW100',
      discountType: DiscountType.FIXED,
      discountValue: 100_000,
      maxDiscountAmount: null,
      minOrderAmount: 500_000,
      eligiblePlanIds: [],
      maxUses: 300,
      usedCount: 185,
      validFrom: new Date(now - 30 * day),
      validTo: new Date(now + 180 * day),
      isActive: true,
    },
  ],
  [
    'vch_expired',
    {
      id: 'vch_expired',
      promotionId: 'promo_old',
      campaignName: 'Khuyến mãi đã hết hạn',
      branchId: null,
      code: 'EXPIRED50',
      discountType: DiscountType.FIXED,
      discountValue: 50_000,
      maxDiscountAmount: null,
      minOrderAmount: 0,
      eligiblePlanIds: [],
      maxUses: 100,
      usedCount: 10,
      validFrom: new Date(now - 90 * day),
      validTo: new Date(now - 1 * day),
      isActive: true,
    },
  ],
  [
    'vch_last_one',
    {
      id: 'vch_last_one',
      promotionId: 'promo_flash',
      campaignName: 'Flash Sale chỉ còn 1 suất cuối',
      branchId: null,
      code: 'FLASH1',
      discountType: DiscountType.FIXED,
      discountValue: 200_000,
      maxDiscountAmount: null,
      minOrderAmount: 500_000,
      eligiblePlanIds: [],
      maxUses: 1,
      usedCount: 0,
      validFrom: new Date(now - 1 * day),
      validTo: new Date(now + 30 * day),
      isActive: true,
    },
  ],
  [
    'vch_vip_member',
    {
      id: 'vch_vip_member',
      promotionId: 'promo_member_vip',
      campaignName: 'Đặc quyền Hội viên Gia hạn sớm',
      branchId: null,
      code: 'VIPRENEW300K',
      audience: VoucherAudience.MEMBER_ONLY,
      description: 'Ưu đãi đặc quyền dành riêng cho Hội viên đã kích hoạt thẻ tập FitCore.',
      discountType: DiscountType.FIXED,
      discountValue: 300_000,
      maxDiscountAmount: null,
      minOrderAmount: 1_000_000,
      eligiblePlanIds: [],
      maxUses: 200,
      usedCount: 0,
      validFrom: new Date(now - 1 * day),
      validTo: new Date(now + 180 * day),
      isActive: true,
    },
  ],
]);

const OFFLINE_ACTIVE_MEMBERS = new Set(['usr_mem_01', 'usr_sa_01']);

export const memberVoucherStore = new Map<string, MemberVoucherRecord>([
  [
    'mv_mem1_gym20',
    {
      id: 'mv_mem1_gym20',
      voucherId: 'vch_gym20',
      memberId: 'usr_mem_01',
      status: MemberVoucherStatus.AVAILABLE,
      assignedAt: new Date(now - 2 * day),
      expiresAt: new Date(now + 180 * day),
      usedAt: null,
    },
  ],
  [
    'mv_mem1_renew100',
    {
      id: 'mv_mem1_renew100',
      voucherId: 'vch_renew100',
      memberId: 'usr_mem_01',
      status: MemberVoucherStatus.AVAILABLE,
      assignedAt: new Date(now - 2 * day),
      expiresAt: new Date(now + 180 * day),
      usedAt: null,
    },
  ],
  [
    'mv_mem1_expired',
    {
      id: 'mv_mem1_expired',
      voucherId: 'vch_expired',
      memberId: 'usr_mem_01',
      status: MemberVoucherStatus.AVAILABLE,
      assignedAt: new Date(now - 60 * day),
      expiresAt: new Date(now - 1 * day),
      usedAt: null,
    },
  ],
  [
    'mv_mem1_flash1',
    {
      id: 'mv_mem1_flash1',
      voucherId: 'vch_last_one',
      memberId: 'usr_mem_01',
      status: MemberVoucherStatus.AVAILABLE,
      assignedAt: new Date(now - 1 * day),
      expiresAt: new Date(now + 30 * day),
      usedAt: null,
    },
  ],
  [
    'mv_mem2_flash1',
    {
      id: 'mv_mem2_flash1',
      voucherId: 'vch_last_one',
      memberId: 'usr_sa_01',
      status: MemberVoucherStatus.AVAILABLE,
      assignedAt: new Date(now - 1 * day),
      expiresAt: new Date(now + 30 * day),
      usedAt: null,
    },
  ],
]);

export const redemptionStore = new Map<string, VoucherRedemptionRecord>();

function computeDiscount(
  voucher: { discountType: DiscountType; discountValue: number; maxDiscountAmount: number | null },
  subtotal: number
): number {
  let raw =
    voucher.discountType === DiscountType.PERCENT
      ? Math.floor((subtotal * voucher.discountValue) / 100)
      : voucher.discountValue;
  if (voucher.maxDiscountAmount !== null && raw > voucher.maxDiscountAmount) {
    raw = voucher.maxDiscountAmount;
  }
  return Math.min(raw, subtotal);
}

export async function resolveMemberByUserOrId(userOrMemberId: string) {
  return prisma.member.findFirst({
    where: { OR: [{ userId: userOrMemberId }, { id: userOrMemberId }] },
    select: { id: true, userId: true, homeBranchId: true },
  });
}

export class VoucherService {
  async getWallet(userOrMemberId: string) {
    const current = new Date();
    if (await isDatabaseReachable()) {
      const member = await resolveMemberByUserOrId(userOrMemberId);
      if (!member) return [];
      const rows = await prisma.memberVoucher.findMany({
        where: { memberId: member.id },
        include: {
          voucher: { include: { promotion: true } },
        },
        orderBy: { assignedAt: 'desc' },
      });
      return rows.map((mv) => {
        const effectiveStatus =
          mv.status === 'AVAILABLE' && mv.expiresAt < current
            ? MemberVoucherStatus.EXPIRED
            : (mv.status as MemberVoucherStatus);
        return {
          id: mv.id,
          voucherId: mv.voucherId,
          memberId: mv.memberId,
          status: effectiveStatus,
          assignedAt: mv.assignedAt,
          expiresAt: mv.expiresAt,
          usedAt: mv.usedAt,
          voucher: {
            id: mv.voucher.id,
            promotionId: mv.voucher.promotionId,
            campaignName: mv.voucher.promotion.name,
            branchId: mv.voucher.promotion.branchId,
            code: mv.voucher.code,
            audience: mv.voucher.audience as VoucherAudience,
            description: mv.voucher.description,
            discountType: mv.voucher.discountType as DiscountType,
            discountValue: mv.voucher.discountValue,
            maxDiscountAmount: mv.voucher.maxDiscountAmount,
            minOrderAmount: mv.voucher.minOrderAmount,
            eligiblePlanIds: mv.voucher.eligiblePlanIds,
            maxUses: mv.voucher.maxUses,
            usedCount: mv.voucher.usedCount,
            validFrom: mv.voucher.validFrom,
            validTo: mv.voucher.validTo,
            isActive: mv.voucher.isActive,
          },
        };
      });
    }

    return Array.from(memberVoucherStore.values())
      .filter((mv) => mv.memberId === userOrMemberId)
      .map((mv) => {
        const v = voucherStore.get(mv.voucherId);
        const effectiveStatus =
          mv.status === MemberVoucherStatus.AVAILABLE && mv.expiresAt < current
            ? MemberVoucherStatus.EXPIRED
            : mv.status;
        return {
          ...mv,
          status: effectiveStatus,
          voucher: v ?? null,
        };
      });
  }

  private isAutomatedAuditVoucher(code: string, campaignName?: string | null): boolean {
    return (
      /^(AUD|E2E)\d+$/i.test(code.trim()) ||
      /^Chiến dịch Audit\b/i.test((campaignName ?? '').trim())
    );
  }

  async listPublic() {
    const current = new Date();
    if (await isDatabaseReachable()) {
      const rows = await prisma.voucher.findMany({
        where: {
          isActive: true,
          validFrom: { lte: current },
          validTo: { gte: current },
          promotion: { isActive: true, deletedAt: null },
        },
        include: { promotion: true },
        orderBy: [{ audience: 'asc' }, { createdAt: 'desc' }],
      });
      return rows
        .filter(
          (v) =>
            v.usedCount < v.maxUses &&
            !this.isAutomatedAuditVoucher(v.code, v.promotion.name)
        )
        .map((v) => ({
          id: v.id,
          code: v.code,
          campaignName: v.promotion.name,
          audience: v.audience as VoucherAudience,
          description: v.description ?? v.promotion.description ?? null,
          discountType: v.discountType as DiscountType,
          discountValue: v.discountValue,
          maxDiscountAmount: v.maxDiscountAmount,
          minOrderAmount: v.minOrderAmount,
          eligiblePlanIds: v.eligiblePlanIds,
          maxUses: v.maxUses,
          usedCount: v.usedCount,
          remainingUses: Math.max(0, v.maxUses - v.usedCount),
          validTo: v.validTo,
        }));
    }

    return Array.from(voucherStore.values())
      .filter(
        (v) =>
          v.isActive &&
          current >= v.validFrom &&
          current <= v.validTo &&
          v.usedCount < v.maxUses &&
          !this.isAutomatedAuditVoucher(v.code, v.campaignName)
      )
      .map((v) => ({
        id: v.id,
        code: v.code,
        campaignName: v.campaignName,
        audience: v.audience ?? VoucherAudience.PUBLIC,
        description: v.description ?? null,
        discountType: v.discountType,
        discountValue: v.discountValue,
        maxDiscountAmount: v.maxDiscountAmount,
        minOrderAmount: v.minOrderAmount,
        eligiblePlanIds: v.eligiblePlanIds,
        maxUses: v.maxUses,
        usedCount: v.usedCount,
        remainingUses: Math.max(0, v.maxUses - v.usedCount),
        validTo: v.validTo,
      }));
  }

  async listAllAdmin(): Promise<VoucherRecord[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.voucher.findMany({
        include: { promotion: true },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map((v) => ({
        id: v.id,
        promotionId: v.promotionId,
        campaignName: v.promotion.name,
        branchId: v.promotion.branchId,
        code: v.code,
        audience: v.audience as VoucherAudience,
        description: v.description,
        discountType: v.discountType as DiscountType,
        discountValue: v.discountValue,
        maxDiscountAmount: v.maxDiscountAmount,
        minOrderAmount: v.minOrderAmount,
        eligiblePlanIds: v.eligiblePlanIds,
        maxUses: v.maxUses,
        usedCount: v.usedCount,
        validFrom: v.validFrom,
        validTo: v.validTo,
        isActive: v.isActive,
      }));
    }
    return Array.from(voucherStore.values());
  }

  // Strictly READ-ONLY: validates eligibility and computes discount without marking USED
  async preview(actor: AuthenticatedUser, input: PreviewVoucherInput) {
    if (await isDatabaseReachable()) {
      const mv = await prisma.memberVoucher.findUnique({
        where: { id: input.memberVoucherId },
        include: { voucher: true, member: true },
      });
      if (!mv) {
        throw new VoucherError('Không tìm thấy voucher trong ví.', 404, 'NOT_FOUND');
      }
      if (actor.role === 'MEMBER' && mv.member.userId !== actor.id) {
        throw new VoucherError(
          'Bạn không thể sử dụng voucher thuộc về hội viên khác.',
          403,
          'FORBIDDEN'
        );
      }
      const voucher = mv.voucher;
      if (!voucher.isActive) {
        throw new VoucherError('Voucher không tồn tại hoặc đã bị vô hiệu hóa.', 422, 'VOUCHER_INELIGIBLE');
      }
      const current = new Date();
      if (mv.status !== 'AVAILABLE') {
        throw new VoucherError('Voucher đã được sử dụng hoặc không còn khả dụng.', 409, 'VOUCHER_ALREADY_USED');
      }
      if (current > mv.expiresAt || current > voucher.validTo || current < voucher.validFrom) {
        throw new VoucherError('Voucher đã hết hạn hoặc chưa đến thời gian áp dụng.', 422, 'VOUCHER_INELIGIBLE');
      }
      if (voucher.usedCount >= voucher.maxUses) {
        throw new VoucherError('Voucher đã hết lượt sử dụng trên toàn hệ thống.', 409, 'VOUCHER_EXHAUSTED');
      }
      if (voucher.eligiblePlanIds.length > 0 && !voucher.eligiblePlanIds.includes(input.planId)) {
        throw new VoucherError('Voucher này không áp dụng cho gói hội viên đã chọn.', 422, 'VOUCHER_INELIGIBLE');
      }
      if (input.subtotalAmount < voucher.minOrderAmount) {
        throw new VoucherError(
          `Đơn hàng tối thiểu ${voucher.minOrderAmount.toLocaleString('vi-VN')}₫ để áp dụng voucher này.`,
          422,
          'VOUCHER_INELIGIBLE'
        );
      }

      const discountAmount = computeDiscount(
        {
          discountType: voucher.discountType as DiscountType,
          discountValue: voucher.discountValue,
          maxDiscountAmount: voucher.maxDiscountAmount,
        },
        input.subtotalAmount
      );
      return {
        memberVoucherId: mv.id,
        voucherCode: voucher.code,
        subtotalAmount: input.subtotalAmount,
        discountAmount,
        finalAmount: input.subtotalAmount - discountAmount,
        voucherStatus: mv.status as MemberVoucherStatus,
      };
    }

    const mv = memberVoucherStore.get(input.memberVoucherId);
    if (!mv) {
      throw new VoucherError('Không tìm thấy voucher trong ví.', 404, 'NOT_FOUND');
    }

    if (actor.role === 'MEMBER' && mv.memberId !== actor.id) {
      throw new VoucherError(
        'Bạn không thể sử dụng voucher thuộc về hội viên khác.',
        403,
        'FORBIDDEN'
      );
    }

    const voucher = voucherStore.get(mv.voucherId);
    if (!voucher || !voucher.isActive) {
      throw new VoucherError('Voucher không tồn tại hoặc đã bị vô hiệu hóa.', 422, 'VOUCHER_INELIGIBLE');
    }

    const current = new Date();
    if (mv.status !== MemberVoucherStatus.AVAILABLE) {
      throw new VoucherError('Voucher đã được sử dụng hoặc không còn khả dụng.', 409, 'VOUCHER_ALREADY_USED');
    }

    if (current > mv.expiresAt || current > voucher.validTo || current < voucher.validFrom) {
      throw new VoucherError('Voucher đã hết hạn hoặc chưa đến thời gian áp dụng.', 422, 'VOUCHER_INELIGIBLE');
    }

    if (voucher.usedCount >= voucher.maxUses) {
      throw new VoucherError('Voucher đã hết lượt sử dụng trên toàn hệ thống.', 409, 'VOUCHER_EXHAUSTED');
    }

    if (
      voucher.eligiblePlanIds.length > 0 &&
      !voucher.eligiblePlanIds.includes(input.planId)
    ) {
      throw new VoucherError('Voucher này không áp dụng cho gói hội viên đã chọn.', 422, 'VOUCHER_INELIGIBLE');
    }

    if (input.subtotalAmount < voucher.minOrderAmount) {
      throw new VoucherError(
        `Đơn hàng tối thiểu ${voucher.minOrderAmount.toLocaleString('vi-VN')}₫ để áp dụng voucher này.`,
        422,
        'VOUCHER_INELIGIBLE'
      );
    }

    const discountAmount = computeDiscount(voucher, input.subtotalAmount);
    return {
      memberVoucherId: mv.id,
      voucherCode: voucher.code,
      subtotalAmount: input.subtotalAmount,
      discountAmount,
      finalAmount: input.subtotalAmount - discountAmount,
      voucherStatus: mv.status,
    };
  }

  // Atomic consumption: ONLY invoked by Payment Confirmation TX when Payment -> PAID
  async redeemAtomically(params: {
    memberVoucherId: string;
    paymentId: string;
    memberId: string;
    planId: string;
    subtotalAmount: number;
  }): Promise<VoucherRedemptionRecord> {
    if (await isDatabaseReachable()) {
      const existingByPay = await prisma.voucherRedemption.findUnique({
        where: { paymentId: params.paymentId },
      });
      if (existingByPay) {
        return existingByPay;
      }

      const mv = await prisma.memberVoucher.findUnique({
        where: { id: params.memberVoucherId },
        include: { voucher: true },
      });
      if (!mv || mv.memberId !== params.memberId) {
        throw new VoucherError('Voucher không hợp lệ cho hội viên này.', 403, 'FORBIDDEN');
      }
      if (mv.status !== 'AVAILABLE') {
        throw new VoucherError('Voucher đã được sử dụng hoặc bị thu hồi.', 409, 'VOUCHER_ALREADY_USED');
      }
      const voucher = mv.voucher;
      if (!voucher.isActive) {
        throw new VoucherError('Voucher không còn hiệu lực.', 422, 'VOUCHER_INELIGIBLE');
      }
      const current = new Date();
      if (current > mv.expiresAt || current > voucher.validTo) {
        throw new VoucherError('Voucher đã hết hạn sử dụng.', 422, 'VOUCHER_INELIGIBLE');
      }
      if (voucher.eligiblePlanIds.length > 0 && !voucher.eligiblePlanIds.includes(params.planId)) {
        throw new VoucherError('Voucher không áp dụng cho gói tập này.', 422, 'VOUCHER_INELIGIBLE');
      }
      if (voucher.usedCount >= voucher.maxUses) {
        throw new VoucherError('Voucher đã hết lượt sử dụng.', 409, 'VOUCHER_EXHAUSTED');
      }

      const discountApplied = computeDiscount(
        {
          discountType: voucher.discountType as DiscountType,
          discountValue: voucher.discountValue,
          maxDiscountAmount: voucher.maxDiscountAmount,
        },
        params.subtotalAmount
      );

      return prisma.$transaction(async (tx) => {
        const updatedCount = await tx.voucher.updateMany({
          where: { id: voucher.id, usedCount: { lt: voucher.maxUses } },
          data: { usedCount: { increment: 1 } },
        });
        if (updatedCount.count === 0) {
          throw new VoucherError('Voucher đã hết lượt sử dụng.', 409, 'VOUCHER_EXHAUSTED');
        }
        const mvUpdated = await tx.memberVoucher.updateMany({
          where: { id: mv.id, status: 'AVAILABLE' },
          data: { status: 'USED', usedAt: current },
        });
        if (mvUpdated.count === 0) {
          throw new VoucherError('Voucher này đã được sử dụng trước đó.', 409, 'VOUCHER_ALREADY_USED');
        }
        return tx.voucherRedemption.create({
          data: {
            memberVoucherId: mv.id,
            voucherId: voucher.id,
            paymentId: params.paymentId,
            memberId: params.memberId,
            discountApplied,
            redeemedAt: current,
          },
        });
      });
    }

    for (const r of redemptionStore.values()) {
      if (r.paymentId === params.paymentId) {
        return r;
      }
      if (r.memberVoucherId === params.memberVoucherId) {
        throw new VoucherError('Voucher này đã được sử dụng trước đó.', 409, 'VOUCHER_ALREADY_USED');
      }
    }

    const mv = memberVoucherStore.get(params.memberVoucherId);
    if (!mv || mv.memberId !== params.memberId) {
      throw new VoucherError('Voucher không hợp lệ cho hội viên này.', 403, 'FORBIDDEN');
    }

    if (mv.status !== MemberVoucherStatus.AVAILABLE) {
      throw new VoucherError('Voucher đã được sử dụng hoặc bị thu hồi.', 409, 'VOUCHER_ALREADY_USED');
    }

    const voucher = voucherStore.get(mv.voucherId);
    if (!voucher || !voucher.isActive) {
      throw new VoucherError('Voucher không còn hiệu lực.', 422, 'VOUCHER_INELIGIBLE');
    }

    const current = new Date();
    if (current > mv.expiresAt || current > voucher.validTo) {
      throw new VoucherError('Voucher đã hết hạn sử dụng.', 422, 'VOUCHER_INELIGIBLE');
    }

    if (
      voucher.eligiblePlanIds.length > 0 &&
      !voucher.eligiblePlanIds.includes(params.planId)
    ) {
      throw new VoucherError('Voucher không áp dụng cho gói tập này.', 422, 'VOUCHER_INELIGIBLE');
    }

    if (voucher.usedCount >= voucher.maxUses) {
      throw new VoucherError('Voucher đã hết lượt sử dụng.', 409, 'VOUCHER_EXHAUSTED');
    }

    const discountApplied = computeDiscount(voucher, params.subtotalAmount);
    voucher.usedCount += 1;
    mv.status = MemberVoucherStatus.USED;
    mv.usedAt = current;

    const record: VoucherRedemptionRecord = {
      id: `red_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      memberVoucherId: mv.id,
      voucherId: voucher.id,
      paymentId: params.paymentId,
      memberId: params.memberId,
      discountApplied,
      redeemedAt: current,
    };
    redemptionStore.set(record.id, record);
    return record;
  }

  async createVoucher(input: CreateVoucherInput, actor: AuthenticatedUser): Promise<VoucherRecord> {
    const validFrom = new Date(input.validFrom);
    const validTo = new Date(input.validTo);
    if (validFrom >= validTo) {
      throw new VoucherError('Ngày kết thúc phải sau ngày bắt đầu.', 400, 'VALIDATION_ERROR');
    }
    if (input.discountType === DiscountType.PERCENT && input.discountValue > 100) {
      throw new VoucherError('Phần trăm giảm giá không được vượt quá 100%.', 400, 'VALIDATION_ERROR');
    }

    if (await isDatabaseReachable()) {
      const exists = await prisma.voucher.findUnique({ where: { code: input.code } });
      if (exists) {
        throw new VoucherError(`Mã voucher "${input.code}" đã tồn tại.`, 409, 'CONFLICT');
      }

      const promo = await prisma.promotion.create({
        data: {
          branchId: input.branchId ?? null,
          name: input.campaignName,
          startsAt: validFrom,
          endsAt: validTo,
          isActive: true,
        },
      });

      const created = await prisma.voucher.create({
        data: {
          promotionId: promo.id,
          code: input.code,
          audience: input.audience,
          description: input.description ?? null,
          discountType: input.discountType,
          discountValue: input.discountValue,
          maxDiscountAmount: input.maxDiscountAmount ?? null,
          minOrderAmount: input.minOrderAmount,
          eligiblePlanIds: input.eligiblePlanIds,
          maxUses: input.maxUses,
          usedCount: 0,
          validFrom,
          validTo,
          isActive: true,
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: promo.branchId,
        action: 'VOUCHER_CREATED',
        entityType: 'VOUCHER',
        entityId: created.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { code: created.code, audience: created.audience, maxUses: created.maxUses },
      });

      return {
        id: created.id,
        promotionId: created.promotionId,
        campaignName: promo.name,
        branchId: promo.branchId,
        code: created.code,
        audience: created.audience as VoucherAudience,
        description: created.description,
        discountType: created.discountType as DiscountType,
        discountValue: created.discountValue,
        maxDiscountAmount: created.maxDiscountAmount,
        minOrderAmount: created.minOrderAmount,
        eligiblePlanIds: created.eligiblePlanIds,
        maxUses: created.maxUses,
        usedCount: created.usedCount,
        validFrom: created.validFrom,
        validTo: created.validTo,
        isActive: created.isActive,
      };
    }

    for (const v of voucherStore.values()) {
      if (v.code === input.code) {
        throw new VoucherError(`Mã voucher "${input.code}" đã tồn tại.`, 409, 'CONFLICT');
      }
    }

    const created: VoucherRecord = {
      id: `vch_${Date.now()}`,
      promotionId: `promo_${Date.now()}`,
      campaignName: input.campaignName,
      branchId: input.branchId ?? null,
      code: input.code,
      audience: input.audience as VoucherAudience,
      description: input.description ?? null,
      discountType: input.discountType,
      discountValue: input.discountValue,
      maxDiscountAmount: input.maxDiscountAmount ?? null,
      minOrderAmount: input.minOrderAmount,
      eligiblePlanIds: input.eligiblePlanIds,
      maxUses: input.maxUses,
      usedCount: 0,
      validFrom,
      validTo,
      isActive: true,
    };
    voucherStore.set(created.id, created);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: created.branchId,
      action: 'VOUCHER_CREATED',
      entityType: 'VOUCHER',
      entityId: created.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { code: created.code, maxUses: created.maxUses },
    });

    return created;
  }

  async issueToMember(input: IssueVoucherInput, actor: AuthenticatedUser): Promise<MemberVoucherRecord> {
    if (await isDatabaseReachable()) {
      const voucher = await prisma.voucher.findUnique({
        where: { id: input.voucherId },
        include: { promotion: true },
      });
      if (!voucher || !voucher.isActive) {
        throw new VoucherError('Không tìm thấy voucher đang hoạt động.', 404, 'NOT_FOUND');
      }
      const member = await resolveMemberByUserOrId(input.memberId);
      if (!member) {
        throw new VoucherError('Không tìm thấy hồ sơ hội viên.', 404, 'NOT_FOUND');
      }

      const mv = await prisma.memberVoucher.create({
        data: {
          voucherId: voucher.id,
          memberId: member.id,
          status: 'AVAILABLE',
          expiresAt: voucher.validTo,
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: voucher.promotion.branchId,
        action: 'VOUCHER_ISSUED',
        entityType: 'VOUCHER',
        entityId: mv.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { voucherCode: voucher.code, memberId: member.id },
      });

      return {
        id: mv.id,
        voucherId: mv.voucherId,
        memberId: mv.memberId,
        status: mv.status as MemberVoucherStatus,
        assignedAt: mv.assignedAt,
        expiresAt: mv.expiresAt,
        usedAt: mv.usedAt,
      };
    }

    const voucher = voucherStore.get(input.voucherId);
    if (!voucher || !voucher.isActive) {
      throw new VoucherError('Không tìm thấy voucher đang hoạt động.', 404, 'NOT_FOUND');
    }

    const mv: MemberVoucherRecord = {
      id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      voucherId: voucher.id,
      memberId: input.memberId,
      status: MemberVoucherStatus.AVAILABLE,
      assignedAt: new Date(),
      expiresAt: voucher.validTo,
      usedAt: null,
    };
    memberVoucherStore.set(mv.id, mv);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: voucher.branchId,
      action: 'VOUCHER_ISSUED',
      entityType: 'VOUCHER',
      entityId: mv.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { voucherCode: voucher.code, memberId: input.memberId },
    });

    return mv;
  }

  async claimByCode(codeRaw: string, actor: AuthenticatedUser) {
    const code = codeRaw.trim().toUpperCase();
    const current = new Date();

    if (await isDatabaseReachable()) {
      const voucher = await prisma.voucher.findUnique({
        where: { code },
        include: { promotion: true },
      });
      if (!voucher) {
        throw new VoucherError(`Không tìm thấy mã ưu đãi "${code}".`, 404, 'VOUCHER_NOT_FOUND');
      }
      if (!voucher.isActive || !voucher.promotion.isActive) {
        throw new VoucherError('Mã ưu đãi này hiện đã ngừng hoạt động.', 422, 'VOUCHER_INACTIVE');
      }
      if (current < voucher.validFrom || current > voucher.validTo) {
        throw new VoucherError('Mã ưu đãi chưa đến hạn hoặc đã hết hạn sử dụng.', 422, 'VOUCHER_EXPIRED');
      }
      if (voucher.usedCount >= voucher.maxUses) {
        throw new VoucherError('Mã ưu đãi đã hết lượt sử dụng trên toàn hệ thống.', 409, 'VOUCHER_EXHAUSTED');
      }

      const member = await resolveMemberByUserOrId(actor.id);
      if (!member) {
        throw new VoucherError('Tài khoản của bạn chưa có hồ sơ hội viên.', 404, 'MEMBER_NOT_FOUND');
      }

      if (voucher.audience === 'MEMBER_ONLY') {
        const activeOrPast = await prisma.membership.count({
          where: { memberId: member.id, status: { in: ['ACTIVE', 'FROZEN', 'EXPIRED'] } },
        });
        if (activeOrPast === 0) {
          throw new VoucherError(
            'Ưu đãi đặc quyền này chỉ dành riêng cho Hội viên đã có thẻ tập tại FitCore.',
            403,
            'MEMBER_EXCLUSIVE_VOUCHER'
          );
        }
      }

      const ownedCount = await prisma.memberVoucher.count({
        where: { voucherId: voucher.id, memberId: member.id },
      });
      if (ownedCount >= voucher.perMemberLimit) {
        throw new VoucherError('Bạn đã lưu mã ưu đãi này vào ví trước đó.', 409, 'VOUCHER_ALREADY_CLAIMED');
      }

      const mv = await prisma.memberVoucher.create({
        data: {
          voucherId: voucher.id,
          memberId: member.id,
          status: 'AVAILABLE',
          expiresAt: voucher.validTo,
        },
        include: {
          voucher: { include: { promotion: true } },
        },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: member.homeBranchId,
        action: 'VOUCHER_CLAIMED',
        entityType: 'VOUCHER',
        entityId: mv.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { voucherCode: voucher.code, memberId: member.id },
      });

      return {
        id: mv.id,
        voucherId: mv.voucherId,
        memberId: mv.memberId,
        status: mv.status as MemberVoucherStatus,
        assignedAt: mv.assignedAt,
        expiresAt: mv.expiresAt,
        usedAt: mv.usedAt,
        voucher: {
          id: mv.voucher.id,
          promotionId: mv.voucher.promotionId,
          campaignName: mv.voucher.promotion.name,
          branchId: mv.voucher.promotion.branchId,
          code: mv.voucher.code,
          discountType: mv.voucher.discountType as DiscountType,
          discountValue: mv.voucher.discountValue,
          maxDiscountAmount: mv.voucher.maxDiscountAmount,
          minOrderAmount: mv.voucher.minOrderAmount,
          eligiblePlanIds: mv.voucher.eligiblePlanIds,
          maxUses: mv.voucher.maxUses,
          usedCount: mv.voucher.usedCount,
          validFrom: mv.voucher.validFrom,
          validTo: mv.voucher.validTo,
          isActive: mv.voucher.isActive,
        },
      };
    }

    const voucher = Array.from(voucherStore.values()).find(
      (v) => v.code.toUpperCase() === code
    );
    if (!voucher) {
      throw new VoucherError(`Không tìm thấy mã ưu đãi "${code}".`, 404, 'VOUCHER_NOT_FOUND');
    }
    if (!voucher.isActive) {
      throw new VoucherError('Mã ưu đãi này hiện đã ngừng hoạt động.', 422, 'VOUCHER_INACTIVE');
    }
    if (current < voucher.validFrom || current > voucher.validTo) {
      throw new VoucherError('Mã ưu đãi chưa đến hạn hoặc đã hết hạn sử dụng.', 422, 'VOUCHER_EXPIRED');
    }
    if (voucher.usedCount >= voucher.maxUses) {
      throw new VoucherError('Mã ưu đãi đã hết lượt sử dụng trên toàn hệ thống.', 409, 'VOUCHER_EXHAUSTED');
    }
    if (voucher.audience === VoucherAudience.MEMBER_ONLY && !OFFLINE_ACTIVE_MEMBERS.has(actor.id)) {
      throw new VoucherError(
        'Ưu đãi đặc quyền này chỉ dành riêng cho Hội viên đã có thẻ tập tại FitCore.',
        403,
        'MEMBER_EXCLUSIVE_VOUCHER'
      );
    }

    const ownedCount = Array.from(memberVoucherStore.values()).filter(
      (mv) => mv.voucherId === voucher.id && mv.memberId === actor.id
    ).length;
    if (ownedCount >= 1) {
      throw new VoucherError('Bạn đã lưu mã ưu đãi này vào ví trước đó.', 409, 'VOUCHER_ALREADY_CLAIMED');
    }

    const mv: MemberVoucherRecord = {
      id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      voucherId: voucher.id,
      memberId: actor.id,
      status: MemberVoucherStatus.AVAILABLE,
      assignedAt: current,
      expiresAt: voucher.validTo,
      usedAt: null,
    };
    memberVoucherStore.set(mv.id, mv);

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: voucher.branchId,
      action: 'VOUCHER_CLAIMED',
      entityType: 'VOUCHER',
      entityId: mv.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { voucherCode: voucher.code, memberId: actor.id },
    });

    return {
      ...mv,
      voucher,
    };
  }

  async softDeactivateVoucher(
    voucherId: string,
    actor: AuthenticatedUser,
    rawReason?: unknown
  ): Promise<{ id: string; code: string; isActive: boolean; revokedWalletCount: number; message: string }> {
    const reason = normalizeSoftDeleteReason(
      rawReason,
      'Kết thúc sớm chương trình ưu đãi & thu hồi mã voucher'
    );
    const resolution =
      'Bạn có thể săn các mã ưu đãi khác đang mở tại mục Ví Voucher (/member/vouchers) hoặc liên hệ Quầy Lễ tân / Hotline CSKH để được hỗ trợ cấp mã ưu đãi thay thế.';

    if (await isDatabaseReachable()) {
      const voucher = await prisma.voucher.findUnique({
        where: { id: voucherId },
        include: { promotion: { select: { branchId: true } } },
      });
      if (!voucher) {
        throw new VoucherError('Không tìm thấy mã voucher.', 404, 'NOT_FOUND');
      }
      if (!voucher.isActive) {
        throw new VoucherError('Mã voucher này đã ngưng hoạt động trước đó.', 409, 'ALREADY_INACTIVE');
      }

      const pendingUsingCount = await prisma.payment.count({
        where: {
          status: 'PENDING',
          appliedMemberVoucher: { voucherId: voucher.id },
        },
      });
      if (pendingUsingCount > 0) {
        throw new VoucherError(
          `Không thể thu hồi mã "${voucher.code}" vì đang có ${pendingUsingCount} đơn thanh toán chờ xác nhận (PENDING) áp dụng mã này. Vui lòng chờ đơn hoàn tất hoặc hủy trước.`,
          409,
          'VOUCHER_IN_PENDING_CHECKOUT'
        );
      }

      const affectedWallets = await prisma.$transaction(async (tx) => {
        await tx.voucher.update({
          where: { id: voucher.id },
          data: { isActive: false },
        });

        const availableWallets = await tx.memberVoucher.findMany({
          where: { voucherId: voucher.id, status: 'AVAILABLE' },
          include: {
            member: {
              include: {
                user: { select: { id: true, fullName: true, email: true, phone: true } },
              },
            },
          },
        });

        if (availableWallets.length > 0) {
          await tx.memberVoucher.updateMany({
            where: { id: { in: availableWallets.map((w) => w.id) } },
            data: { status: 'REVOKED' },
          });
        }

        return availableWallets;
      });

      const contact = await resolveSupportContact(voucher.promotion.branchId, 'MEMBER');
      for (const w of affectedWallets) {
        dispatchThreePartUserNotice({
          userId: w.member.user.id,
          email: w.member.user.email,
          phone: w.member.user.phone,
          fullName: w.member.user.fullName,
          type: NotificationType.PAYMENT_REMINDER,
          title: `Mã ưu đãi ${voucher.code} đã ngưng áp dụng`,
          summary: `Mã voucher ${voucher.code} trong ví ưu đãi của bạn đã được Ban Quản lý FitCore thu hồi.`,
          reason,
          contact,
          resolution,
          dedupeKey: `voucher_revoke_${voucher.id}_${w.member.user.id}`,
        });
      }

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: voucher.promotion.branchId,
        action: 'VOUCHER_SOFT_DEACTIVATED',
        entityType: 'VOUCHER',
        entityId: voucher.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: {
          code: voucher.code,
          isActive: false,
          revokedWalletCount: affectedWallets.length,
          reason,
        },
      });

      return {
        id: voucher.id,
        code: voucher.code,
        isActive: false,
        revokedWalletCount: affectedWallets.length,
        message: `Đã thu hồi mã "${voucher.code}" và gửi thông báo tới ${affectedWallets.length} hội viên đang giữ mã.`,
      };
    }

    const voucher = voucherStore.get(voucherId);
    if (!voucher) {
      throw new VoucherError('Không tìm thấy mã voucher.', 404, 'NOT_FOUND');
    }
    if (!voucher.isActive) {
      throw new VoucherError('Mã voucher này đã ngưng hoạt động trước đó.', 409, 'ALREADY_INACTIVE');
    }

    const walletIdsOfVoucher = new Set(
      Array.from(memberVoucherStore.values())
        .filter((mv) => mv.voucherId === voucher.id)
        .map((mv) => mv.id)
    );
    const pendingUsingCount = Array.from(paymentStore.values()).filter(
      (p) =>
        p.status === 'PENDING' &&
        p.appliedMemberVoucherId &&
        walletIdsOfVoucher.has(p.appliedMemberVoucherId)
    ).length;
    if (pendingUsingCount > 0) {
      throw new VoucherError(
        `Không thể thu hồi mã "${voucher.code}" vì đang có ${pendingUsingCount} đơn thanh toán chờ xác nhận (PENDING) áp dụng mã này.`,
        409,
        'VOUCHER_IN_PENDING_CHECKOUT'
      );
    }

    voucher.isActive = false;
    const contact = await resolveSupportContact(voucher.branchId, 'MEMBER');
    let revokedWalletCount = 0;

    for (const mv of memberVoucherStore.values()) {
      if (mv.voucherId === voucher.id && mv.status === MemberVoucherStatus.AVAILABLE) {
        mv.status = MemberVoucherStatus.REVOKED;
        revokedWalletCount += 1;
        dispatchThreePartUserNotice({
          userId: mv.memberId,
          type: NotificationType.PAYMENT_REMINDER,
          title: `Mã ưu đãi ${voucher.code} đã ngưng áp dụng`,
          summary: `Mã voucher ${voucher.code} trong ví ưu đãi của bạn đã được Ban Quản lý FitCore thu hồi.`,
          reason,
          contact,
          resolution,
          dedupeKey: `voucher_revoke_${voucher.id}_${mv.memberId}`,
        });
      }
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: voucher.branchId,
      action: 'VOUCHER_SOFT_DEACTIVATED',
      entityType: 'VOUCHER',
      entityId: voucher.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { code: voucher.code, isActive: false, revokedWalletCount, reason },
    });

    return {
      id: voucher.id,
      code: voucher.code,
      isActive: false,
      revokedWalletCount,
      message: `Đã thu hồi mã "${voucher.code}" và gửi thông báo tới ${revokedWalletCount} hội viên đang giữ mã.`,
    };
  }
}

export const voucherService = new VoucherService();
