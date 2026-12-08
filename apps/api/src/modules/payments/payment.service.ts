import crypto from 'crypto';
import {
  AuditOutcome,
  MembershipStatus,
  NotificationType,
  PaymentMethod,
  PaymentStatus,
  PlanType,
  Role,
  SubscriptionEventType,
} from '@gympilot/shared';
import { env } from '../../config/env.js';
import { prisma } from '../../prisma/client.js';
import { inMemoryUsers, isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { integrationsService } from '../integrations/integrations.service.js';
import { VoucherError, voucherService } from '../vouchers/voucher.service.js';
import {
  dispatchThreePartUserNotice,
  resolveSupportContact,
} from '../../utils/user-notice.js';
import { notificationService } from '../notifications/notification.routes.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CheckoutInput, PayosWebhookInput, SepayWebhookInput } from './payment.schema.js';

export interface PlanCatalogEntry {
  id: string;
  name: string;
  type: PlanType;
  price: number;
  durationDays: number | null;
  totalSessions: number | null;
}

export interface MembershipRecord {
  id: string;
  memberId: string;
  planId: string;
  branchId: string;
  priceSnapshot: number;
  startDate: Date;
  endDate: Date | null;
  sessionsLeft: number | null;
  status: MembershipStatus;
  events: Array<{ type: SubscriptionEventType; reason?: string; at: Date }>;
}

export interface PaymentRecord {
  id: string;
  invoiceCode: string;
  membershipId: string;
  branchId: string;
  memberId: string;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  idempotencyKey: string;
  appliedMemberVoucherId: string | null;
  createdById: string;
  confirmedById: string | null;
  paidAt: Date | null;
  providerRef?: string | null;
  note?: string | null;
  refundReason: string | null;
  refundAmount?: number | null;
  createdAt: Date;
}

export class PaymentError extends Error {
  constructor(
    public override message: string,
    public statusCode: number,
    public code: string
  ) {
    super(message);
  }
}

export const PLAN_CATALOG = new Map<string, PlanCatalogEntry>([
  ['plan_trial', { id: 'plan_trial', name: 'Vé Tập Thử & Lớp Học Thử 0₫ (3 Ngày)', type: PlanType.DROP_IN, price: 0, durationDays: 3, totalSessions: 1 }],
  ['plan_day', { id: 'plan_day', name: 'Vé Tập Theo Ngày (Day Pass)', type: PlanType.DROP_IN, price: 150_000, durationDays: 1, totalSessions: 1 }],
  ['plan_weekly', { id: 'plan_weekly', name: 'Gói Tập Theo Tuần (7 Ngày)', type: PlanType.WEEKLY, price: 490_000, durationDays: 7, totalSessions: null }],
  ['plan_basic', { id: 'plan_basic', name: '01 / BASIC', type: PlanType.MONTHLY, price: 599_000, durationDays: 30, totalSessions: null }],
  ['plan_premium', { id: 'plan_premium', name: '02 / PREMIUM', type: PlanType.MONTHLY, price: 999_000, durationDays: 30, totalSessions: null }],
  ['plan_vip', { id: 'plan_vip', name: '03 / VIP ELITE', type: PlanType.MONTHLY, price: 1_499_000, durationDays: 30, totalSessions: null }],
  ['plan_yearly', { id: 'plan_yearly', name: 'Diamond Theo Năm (365 Ngày)', type: PlanType.YEARLY, price: 12_900_000, durationDays: 365, totalSessions: null }],
  ['plan_12s', { id: 'plan_12s', name: 'Gói 12 Buổi', type: PlanType.SESSION_PACK, price: 1_800_000, durationDays: 90, totalSessions: 12 }],
  ['plan_pt_day', { id: 'plan_pt_day', name: 'PT 1:1 Theo Ngày (1 Buổi Lẻ)', type: PlanType.PT_PACK, price: 500_000, durationDays: 7, totalSessions: 1 }],
  ['plan_pt_week', { id: 'plan_pt_week', name: 'PT 1:1 Theo Tuần (3 Buổi)', type: PlanType.PT_PACK, price: 1_390_000, durationDays: 14, totalSessions: 3 }],
  ['plan_pt12', { id: 'plan_pt12', name: 'PT 1:1 Master Coaching (12 Buổi)', type: PlanType.PT_PACK, price: 5_400_000, durationDays: 90, totalSessions: 12 }],
]);

export const membershipStore = new Map<string, MembershipRecord>();
export const paymentStore = new Map<string, PaymentRecord>();
const paymentByIdempotencyKey = new Map<string, string>();

async function resolveBranchId(branchIdOrCode: string): Promise<string> {
  const byId = await prisma.branch.findFirst({
    where: { OR: [{ id: branchIdOrCode }, { code: branchIdOrCode }] },
    select: { id: true },
  });
  if (byId) return byId.id;
  const fallback = await prisma.branch.findFirst({ select: { id: true } });
  if (!fallback) throw new PaymentError('Không tìm thấy chi nhánh.', 404, 'NOT_FOUND');
  return fallback.id;
}

async function resolveOrCreateMemberId(userId: string, branchId: string): Promise<string> {
  const existing = await prisma.member.findFirst({
    where: { OR: [{ userId }, { id: userId }] },
    select: { id: true },
  });
  if (existing) return existing.id;
  const created = await prisma.member.create({
    data: { userId, homeBranchId: branchId },
    select: { id: true },
  });
  return created.id;
}

export class PaymentService {
  createSandboxToken(paymentId: string): string {
    const encodedId = Buffer.from(paymentId, 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', env.JWT_SECRET)
      .update(`fitcore-sandbox-v1:${paymentId}`)
      .digest('base64url')
      .slice(0, 22);
    return `${encodedId}.${sig}`;
  }

  verifySandboxToken(token: string): string | null {
    const parts = token.trim().split('.');
    if (parts.length !== 2) return null;
    const [encodedId, incomingSig] = parts;
    if (!encodedId || !incomingSig || incomingSig.length !== 22) return null;
    let paymentId = '';
    try {
      paymentId = Buffer.from(encodedId, 'base64url').toString('utf8');
    } catch {
      return null;
    }
    if (!paymentId) return null;
    const expectedSig = crypto
      .createHmac('sha256', env.JWT_SECRET)
      .update(`fitcore-sandbox-v1:${paymentId}`)
      .digest('base64url')
      .slice(0, 22);
    const a = Buffer.from(expectedSig, 'utf8');
    const b = Buffer.from(incomingSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return paymentId;
  }

  async checkout(actor: AuthenticatedUser, input: CheckoutInput) {
    if (actor.role === Role.MEMBER && input.memberId && input.memberId !== actor.id) {
      throw new PaymentError('Hội viên không thể tạo hóa đơn thay cho tài khoản khác.', 403, 'FORBIDDEN');
    }

    if (await isDatabaseReachable()) {
      const existing = await prisma.payment.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { membership: true },
      });
      if (existing) {
        return {
          payment: existing,
          membership: existing.membership,
          sandboxToken: existing.status === 'PENDING' ? this.createSandboxToken(existing.id) : null,
          idempotent: true,
        };
      }

      const plan = await prisma.plan.findUnique({ where: { id: input.planId } });
      if (!plan || !plan.isActive) {
        throw new PaymentError('Gói hội viên không tồn tại hoặc đã ngừng phát hành.', 404, 'NOT_FOUND');
      }

      const branchId = await resolveBranchId(input.branchId);
      let memberId: string;
      if (actor.role !== Role.MEMBER && input.memberId) {
        const targetMember = await prisma.member.findFirst({
          where: { OR: [{ id: input.memberId }, { userId: input.memberId }] },
          select: { id: true },
        });
        if (!targetMember) {
          throw new PaymentError('Không tìm thấy hồ sơ hội viên để tạo đơn.', 404, 'MEMBER_NOT_FOUND');
        }
        memberId = targetMember.id;
      } else {
        memberId = await resolveOrCreateMemberId(actor.id, branchId);
      }

      const subtotalAmount = plan.price;
      if (plan.price === 0) {
        const existingTrial = await prisma.membership.findFirst({
          where: { memberId, priceSnapshot: 0, status: { not: 'CANCELLED' } },
          select: { id: true },
        });
        if (existingTrial) {
          throw new PaymentError(
            'Mỗi tài khoản chỉ được nhận Vé Tập Thử & Lớp Học Thử 0₫ một lần duy nhất.',
            409,
            'TRIAL_ALREADY_CLAIMED'
          );
        }
      }
      let discountAmount = 0;

      if (input.memberVoucherId) {
        const preview = await voucherService.preview(actor, {
          memberVoucherId: input.memberVoucherId,
          planId: plan.id,
          subtotalAmount,
        });
        discountAmount = preview.discountAmount;
      }

      const finalAmount = subtotalAmount - discountAmount;
      if (actor.role === Role.MEMBER && input.method === PaymentMethod.CASH && finalAmount > 0) {
        throw new PaymentError(
          'Thanh toán tiền mặt chỉ áp dụng trực tiếp tại Quầy Lễ tân phòng tập. Vui lòng thanh toán trực tuyến qua mã QR.',
          422,
          'CASH_COUNTER_ONLY'
        );
      }
      const effectiveMethod =
        actor.role === Role.MEMBER && input.method === PaymentMethod.CASH && finalAmount <= 0
          ? PaymentMethod.BANK_TRANSFER
          : input.method;
      const now = new Date();
      const invoiceCode = `INV-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`;

      const result = await prisma.$transaction(async (tx) => {
        const membership = await tx.membership.create({
          data: {
            memberId,
            planId: plan.id,
            branchId,
            priceSnapshot: plan.price,
            startDate: now,
            endDate: null,
            sessionsLeft: null,
            status: 'PENDING_PAYMENT',
            events: {
              create: {
                type: 'CREATED',
                actorId: actor.id,
              },
            },
          },
        });

        const payment = await tx.payment.create({
          data: {
            invoiceCode,
            membershipId: membership.id,
            branchId,
            memberId,
            subtotalAmount,
            discountAmount,
            finalAmount,
            method: effectiveMethod,
            status: 'PENDING',
            idempotencyKey: input.idempotencyKey,
            appliedMemberVoucherId: input.memberVoucherId ?? null,
            createdById: actor.id,
            note: input.note ?? null,
          },
        });

        return { payment, membership };
      });

      if (
        finalAmount <= 0 ||
        (actor.role !== Role.MEMBER &&
          effectiveMethod === PaymentMethod.CASH &&
          input.autoConfirmCash)
      ) {
        const confirmActor =
          finalAmount <= 0
            ? { ...actor, role: Role.SUPER_ADMIN, branchIds: [branchId] }
            : actor;
        const confirmed = await this.confirmPayment(result.payment.id, confirmActor);
        return { ...confirmed, sandboxToken: null, autoConfirmed: true };
      }

      const settings = await integrationsService.getRawSettings();
      let payos: { checkoutUrl: string; qrCode: string | null; orderCode: number } | null = null;
      if (
        settings.activeGateway === 'PAYOS' &&
        settings.payosClientId &&
        settings.payosApiKey &&
        settings.payosChecksumKey
      ) {
        try {
          payos = await this.createPayosPaymentLink(result.payment.id, actor);
        } catch {
          payos = null;
        }
      }

      return {
        ...result,
        sandboxToken: this.createSandboxToken(result.payment.id),
        payos,
        idempotent: false,
      };
    }

    // In-memory fallback (for offline unit tests)
    const existingPaymentId = paymentByIdempotencyKey.get(input.idempotencyKey);
    if (existingPaymentId) {
      const existingPayment = paymentStore.get(existingPaymentId);
      if (existingPayment) {
        return {
          payment: existingPayment,
          membership: membershipStore.get(existingPayment.membershipId) ?? null,
          sandboxToken:
            existingPayment.status === PaymentStatus.PENDING
              ? this.createSandboxToken(existingPayment.id)
              : null,
          idempotent: true,
        };
      }
    }

    const plan = PLAN_CATALOG.get(input.planId);
    if (!plan) {
      throw new PaymentError('Gói hội viên không tồn tại hoặc đã ngừng phát hành.', 404, 'NOT_FOUND');
    }

    const targetMemberId = actor.role !== Role.MEMBER && input.memberId ? input.memberId : actor.id;
    const subtotalAmount = plan.price;
    if (plan.price === 0) {
      const hasTrial = Array.from(membershipStore.values()).some(
        (m) =>
          m.memberId === targetMemberId &&
          m.priceSnapshot === 0 &&
          m.status !== MembershipStatus.CANCELLED
      );
      if (hasTrial) {
        throw new PaymentError(
          'Mỗi tài khoản chỉ được nhận Vé Tập Thử & Lớp Học Thử 0₫ một lần duy nhất.',
          409,
          'TRIAL_ALREADY_CLAIMED'
        );
      }
    }
    let discountAmount = 0;

    if (input.memberVoucherId) {
      const preview = await voucherService.preview(actor, {
        memberVoucherId: input.memberVoucherId,
        planId: plan.id,
        subtotalAmount,
      });
      discountAmount = preview.discountAmount;
    }

    const finalAmount = subtotalAmount - discountAmount;
    if (actor.role === Role.MEMBER && input.method === PaymentMethod.CASH && finalAmount > 0) {
      throw new PaymentError(
        'Thanh toán tiền mặt chỉ áp dụng trực tiếp tại Quầy Lễ tân phòng tập. Vui lòng thanh toán trực tuyến qua mã QR.',
        422,
        'CASH_COUNTER_ONLY'
      );
    }
    const effectiveMethod =
      actor.role === Role.MEMBER && input.method === PaymentMethod.CASH && finalAmount <= 0
        ? PaymentMethod.BANK_TRANSFER
        : input.method;
    const now = new Date();
    const membershipId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const membership: MembershipRecord = {
      id: membershipId,
      memberId: targetMemberId,
      planId: plan.id,
      branchId: input.branchId,
      priceSnapshot: plan.price,
      startDate: now,
      endDate: null,
      sessionsLeft: null,
      status: MembershipStatus.PENDING_PAYMENT,
      events: [{ type: SubscriptionEventType.CREATED, at: now }],
    };

    const payment: PaymentRecord = {
      id: paymentId,
      invoiceCode: `INV-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
      membershipId,
      branchId: input.branchId,
      memberId: targetMemberId,
      subtotalAmount,
      discountAmount,
      finalAmount,
      method: effectiveMethod,
      status: PaymentStatus.PENDING,
      idempotencyKey: input.idempotencyKey,
      appliedMemberVoucherId: input.memberVoucherId ?? null,
      createdById: actor.id,
      confirmedById: null,
      paidAt: null,
      providerRef: null,
      refundReason: null,
      createdAt: now,
    };

    membershipStore.set(membershipId, membership);
    paymentStore.set(paymentId, payment);
    paymentByIdempotencyKey.set(input.idempotencyKey, paymentId);

    if (
      finalAmount <= 0 ||
      (actor.role !== Role.MEMBER &&
        effectiveMethod === PaymentMethod.CASH &&
        input.autoConfirmCash)
    ) {
      const confirmActor =
        finalAmount <= 0
          ? { ...actor, role: Role.SUPER_ADMIN, branchIds: [input.branchId] }
          : actor;
      const confirmed = await this.confirmPayment(paymentId, confirmActor);
      return { ...confirmed, sandboxToken: null, autoConfirmed: true };
    }

    return {
      payment,
      membership,
      sandboxToken: this.createSandboxToken(payment.id),
      payos: null,
      idempotent: false,
    };
  }

  // Atomic & Idempotent Payment Confirmation (WF-003)
  async confirmPayment(paymentId: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        include: {
          membership: { include: { plan: true } },
          member: {
            include: {
              user: { select: { id: true, fullName: true, email: true, phone: true } },
            },
          },
        },
      });
      if (!payment) {
        throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
      }
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(payment.branchId)) {
        throw new PaymentError('Bạn không có quyền xác nhận giao dịch của chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
      }
      if (payment.status === 'PAID') {
        return { payment, membership: payment.membership, idempotent: true };
      }
      if (payment.status !== 'PENDING') {
        throw new PaymentError(`Không thể xác nhận giao dịch đang ở trạng thái ${payment.status}.`, 409, 'CONFLICT');
      }

      let redemption = null;
      if (payment.appliedMemberVoucherId) {
        redemption = await voucherService.redeemAtomically({
          memberVoucherId: payment.appliedMemberVoucherId,
          paymentId: payment.id,
          memberId: payment.memberId,
          planId: payment.membership.planId,
          subtotalAmount: payment.subtotalAmount,
        });
      }

      const paidAt = new Date();
      const plan = payment.membership.plan;

      // Stacked Early Renewal: if member already has an ACTIVE gym membership in this branch,
      // stack the new plan on top of the existing endDate instead of overwriting remaining days.
      let effectiveStartDate = paidAt;
      let eventType: 'ACTIVATED' | 'RENEWED' = 'ACTIVATED';
      if (plan.durationDays && plan.type !== 'PT_PACK') {
        const existingActive = await prisma.membership.findFirst({
          where: {
            memberId: payment.memberId,
            branchId: payment.branchId,
            id: { not: payment.membershipId },
            status: 'ACTIVE',
            endDate: { gt: paidAt },
            plan: { type: { not: 'PT_PACK' } },
          },
          orderBy: { endDate: 'desc' },
          select: { endDate: true },
        });
        if (existingActive?.endDate) {
          effectiveStartDate = existingActive.endDate;
          eventType = 'RENEWED';
        }
      }

      const endDate = plan.durationDays
        ? new Date(effectiveStartDate.getTime() + plan.durationDays * 86_400_000)
        : null;

      const [updatedPayment, updatedMembership] = await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'PAID', confirmedById: actor.id, paidAt },
        }),
        prisma.membership.update({
          where: { id: payment.membershipId },
          data: {
            status: 'ACTIVE',
            startDate: effectiveStartDate,
            endDate,
            sessionsLeft: plan.totalSessions,
            events: {
              create: { type: eventType, actorId: actor.id },
            },
          },
        }),
      ]);

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: payment.branchId,
        action: 'PAYMENT_CONFIRMED',
        entityType: 'PAYMENT',
        entityId: payment.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: {
          invoiceCode: payment.invoiceCode,
          finalAmount: payment.finalAmount,
          voucherRedeemed: redemption?.memberVoucherId ?? null,
        },
      });

      await prisma.notification
        .upsert({
          where: { dedupeKey: `receipt-${payment.id}` },
          update: {},
          create: {
            userId: payment.member.user.id,
            type: 'PAYMENT_RECEIPT',
            title: `Thanh toán thành công hóa đơn ${payment.invoiceCode}`,
            content: `Gói ${plan.name} đã được kích hoạt (${payment.finalAmount.toLocaleString('vi-VN')}₫). Chúc bạn tập luyện hiệu quả tại FitCore!`,
            dedupeKey: `receipt-${payment.id}`,
          },
        })
        .catch(() => {});

      void integrationsService.notifyPaymentReceipt({
        email: payment.member.user.email,
        phone: payment.member.user.phone,
        fullName: payment.member.user.fullName,
        invoiceCode: payment.invoiceCode,
        planName: plan.name,
        finalAmount: payment.finalAmount,
        endDate,
      });

      return { payment: updatedPayment, membership: updatedMembership, redemption, idempotent: false };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
    }

    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(payment.branchId)) {
      throw new PaymentError('Bạn không có quyền xác nhận giao dịch của chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
    }

    if (payment.status === PaymentStatus.PAID) {
      return {
        payment,
        membership: membershipStore.get(payment.membershipId) ?? null,
        idempotent: true,
      };
    }

    if (payment.status !== PaymentStatus.PENDING) {
      throw new PaymentError(
        `Không thể xác nhận giao dịch đang ở trạng thái ${payment.status}.`,
        409,
        'CONFLICT'
      );
    }

    const membership = membershipStore.get(payment.membershipId);
    const plan = membership ? PLAN_CATALOG.get(membership.planId) : undefined;
    if (!membership || !plan) {
      throw new PaymentError('Không tìm thấy thông tin gói tập liên kết.', 404, 'NOT_FOUND');
    }

    let redemption = null;
    if (payment.appliedMemberVoucherId) {
      redemption = await voucherService.redeemAtomically({
        memberVoucherId: payment.appliedMemberVoucherId,
        paymentId: payment.id,
        memberId: payment.memberId,
        planId: membership.planId,
        subtotalAmount: payment.subtotalAmount,
      });
    }

    const paidAt = new Date();
    payment.status = PaymentStatus.PAID;
    payment.confirmedById = actor.id;
    payment.paidAt = paidAt;

    let effectiveStartDate = paidAt;
    let eventType: SubscriptionEventType = SubscriptionEventType.ACTIVATED;
    if (plan.durationDays && plan.type !== PlanType.PT_PACK) {
      let latestEnd: Date | null = null;
      for (const existing of membershipStore.values()) {
        if (
          existing.id !== membership.id &&
          existing.memberId === membership.memberId &&
          existing.branchId === membership.branchId &&
          existing.status === MembershipStatus.ACTIVE &&
          existing.endDate &&
          existing.endDate.getTime() > paidAt.getTime() &&
          PLAN_CATALOG.get(existing.planId)?.type !== PlanType.PT_PACK
        ) {
          if (!latestEnd || existing.endDate.getTime() > latestEnd.getTime()) {
            latestEnd = existing.endDate;
          }
        }
      }
      if (latestEnd) {
        effectiveStartDate = latestEnd;
        eventType = SubscriptionEventType.RENEWED;
      }
    }

    membership.status = MembershipStatus.ACTIVE;
    membership.startDate = effectiveStartDate;
    membership.endDate = plan.durationDays
      ? new Date(effectiveStartDate.getTime() + plan.durationDays * 86_400_000)
      : null;
    membership.sessionsLeft = plan.totalSessions;
    membership.events.push({ type: eventType, at: paidAt });

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: payment.branchId,
      action: 'PAYMENT_CONFIRMED',
      entityType: 'PAYMENT',
      entityId: payment.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: {
        invoiceCode: payment.invoiceCode,
        finalAmount: payment.finalAmount,
        voucherRedeemed: redemption?.memberVoucherId ?? null,
      },
    });

    const offlineMemberUser = Array.from(inMemoryUsers.values()).find(
      (u) => u.id === payment.memberId
    );
    await integrationsService.notifyPaymentReceipt({
      email: offlineMemberUser?.email ?? 'member@gmail.com',
      phone: offlineMemberUser?.phone ?? '0901000006',
      fullName: offlineMemberUser?.fullName ?? 'Hội viên FitCore',
      invoiceCode: payment.invoiceCode,
      planName: plan.name,
      finalAmount: payment.finalAmount,
      endDate: membership.endDate,
    });

    return { payment, membership, redemption, idempotent: false };
  }

  async failPayment(paymentId: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new PaymentError('Không tìm thấy giao dịch.', 404, 'NOT_FOUND');
      if (payment.status !== 'PENDING') {
        throw new PaymentError('Chỉ có thể đánh dấu thất bại cho giao dịch PENDING.', 409, 'CONFLICT');
      }
      const [updatedPayment, updatedMembership] = await prisma.$transaction([
        prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } }),
        prisma.membership.update({
          where: { id: payment.membershipId },
          data: {
            status: 'CANCELLED',
            events: { create: { type: 'CANCELLED', reason: 'PAYMENT_FAILED', actorId: actor.id } },
          },
        }),
      ]);
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: payment.branchId,
        action: 'PAYMENT_FAILED',
        entityType: 'PAYMENT',
        entityId: payment.id,
        outcome: AuditOutcome.FAILED,
      });
      return { payment: updatedPayment, membership: updatedMembership };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy giao dịch.', 404, 'NOT_FOUND');
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new PaymentError('Chỉ có thể đánh dấu thất bại cho giao dịch PENDING.', 409, 'CONFLICT');
    }

    payment.status = PaymentStatus.FAILED;
    const membership = membershipStore.get(payment.membershipId);
    if (membership) {
      membership.status = MembershipStatus.CANCELLED;
      membership.events.push({
        type: SubscriptionEventType.CANCELLED,
        reason: 'PAYMENT_FAILED',
        at: new Date(),
      });
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: payment.branchId,
      action: 'PAYMENT_FAILED',
      entityType: 'PAYMENT',
      entityId: payment.id,
      outcome: AuditOutcome.FAILED,
    });

    return { payment, membership };
  }

  async refundPayment(
    paymentId: string,
    input: string | { reason: string; amount?: number; revokeMembership?: boolean },
    actor: AuthenticatedUser
  ) {
    const reason = typeof input === 'string' ? input : input.reason;
    const requestedAmount = typeof input === 'string' ? undefined : input.amount;
    const requestedRevoke = typeof input === 'string' ? undefined : input.revokeMembership;

    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new PaymentError('Không tìm thấy giao dịch.', 404, 'NOT_FOUND');
      if (payment.status !== 'PAID') {
        throw new PaymentError('Chỉ có thể hoàn tiền cho giao dịch đã thanh toán (PAID).', 409, 'CONFLICT');
      }
      const refundAmount = requestedAmount ?? payment.finalAmount;
      if (refundAmount <= 0 || refundAmount > payment.finalAmount) {
        throw new PaymentError(
          `Số tiền hoàn (${refundAmount.toLocaleString('vi-VN')}₫) không được vượt quá thực thu hóa đơn (${payment.finalAmount.toLocaleString('vi-VN')}₫).`,
          422,
          'INVALID_REFUND_AMOUNT'
        );
      }
      const shouldRevoke = requestedRevoke ?? refundAmount >= payment.finalAmount;

      const updatedPayment = await prisma.$transaction(async (tx) => {
        const upPay = await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'REFUNDED', note: reason },
        });
        await tx.refund.create({
          data: {
            paymentId: payment.id,
            amount: refundAmount,
            reason,
            status: 'COMPLETED',
            processedById: actor.id,
            processedAt: new Date(),
          },
        });
        if (shouldRevoke) {
          const cancelled = await tx.membership.updateMany({
            where: { id: payment.membershipId, status: { in: ['ACTIVE', 'FROZEN'] } },
            data: { status: 'CANCELLED' },
          });
          if (cancelled.count > 0) {
            await tx.subscriptionEvent.create({
              data: {
                membershipId: payment.membershipId,
                type: 'CANCELLED',
                reason: `Thu hồi gói do hoàn tiền: ${reason}`,
                actorId: actor.id,
              },
            });
          }
        }
        return upPay;
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: payment.branchId,
        action: 'PAYMENT_REFUNDED',
        entityType: 'REFUND',
        entityId: payment.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: {
          amount: refundAmount,
          isPartial: refundAmount < payment.finalAmount,
          membershipRevoked: shouldRevoke,
          reason,
        },
      });
      return { ...updatedPayment, refundAmount, membershipRevoked: shouldRevoke };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy giao dịch.', 404, 'NOT_FOUND');
    }
    if (payment.status !== PaymentStatus.PAID) {
      throw new PaymentError('Chỉ có thể hoàn tiền cho giao dịch đã thanh toán (PAID).', 409, 'CONFLICT');
    }

    const refundAmount = requestedAmount ?? payment.finalAmount;
    if (refundAmount <= 0 || refundAmount > payment.finalAmount) {
      throw new PaymentError(
        `Số tiền hoàn (${refundAmount.toLocaleString('vi-VN')}₫) không được vượt quá thực thu hóa đơn (${payment.finalAmount.toLocaleString('vi-VN')}₫).`,
        422,
        'INVALID_REFUND_AMOUNT'
      );
    }
    const shouldRevoke = requestedRevoke ?? refundAmount >= payment.finalAmount;

    payment.status = PaymentStatus.REFUNDED;
    payment.refundReason = reason;
    payment.refundAmount = refundAmount;

    if (shouldRevoke) {
      const sub = membershipStore.get(payment.membershipId);
      if (sub && (sub.status === MembershipStatus.ACTIVE || sub.status === MembershipStatus.FROZEN)) {
        sub.status = MembershipStatus.CANCELLED;
        sub.events.push({
          type: SubscriptionEventType.CANCELLED,
          reason: `Thu hồi gói do hoàn tiền: ${reason}`,
          at: new Date(),
        });
      }
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: payment.branchId,
      action: 'PAYMENT_REFUNDED',
      entityType: 'REFUND',
      entityId: payment.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: {
        amount: refundAmount,
        isPartial: refundAmount < payment.finalAmount,
        membershipRevoked: shouldRevoke,
        reason,
      },
    });

    return { ...payment, refundAmount, membershipRevoked: shouldRevoke };
  }

  async freezeSubscription(subId: string, reason: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const sub = await prisma.membership.findUnique({ where: { id: subId } });
      if (!sub) throw new PaymentError('Không tìm thấy gói hội viên.', 404, 'NOT_FOUND');
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(sub.branchId)) {
        throw new PaymentError('Không có quyền thao tác gói tập của chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
      }
      if (sub.status !== 'ACTIVE') {
        throw new PaymentError('Chỉ có thể đóng băng gói đang ACTIVE.', 409, 'CONFLICT');
      }
      const updated = await prisma.membership.update({
        where: { id: sub.id },
        data: {
          status: 'FROZEN',
          events: { create: { type: 'FROZEN', reason, actorId: actor.id } },
        },
        include: {
          plan: { select: { name: true } },
          member: {
            include: {
              user: { select: { id: true, fullName: true, email: true, phone: true } },
            },
          },
        },
      });
      const contact = await resolveSupportContact(sub.branchId, 'MEMBER');
      dispatchThreePartUserNotice({
        userId: updated.member.user.id,
        email: updated.member.user.email,
        phone: updated.member.user.phone,
        fullName: updated.member.user.fullName,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: `Gói tập ${updated.plan.name} đã được tạm đóng băng`,
        summary: `Gói hội viên "${updated.plan.name}" của bạn đã được chuyển sang trạng thái Tạm đóng băng (FROZEN).`,
        reason,
        contact,
        resolution:
          'Số ngày đóng băng sẽ được cộng bù tự động khi mở lại. Bạn có thể tự mở gói bất kỳ lúc nào tại mục Hồ sơ (/member/profile) hoặc liên hệ Quầy Lễ tân chi nhánh.',
        dedupeKey: `sub_freeze_${sub.id}_${Date.now()}`,
      });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: sub.branchId,
        action: 'SUBSCRIPTION_FROZEN',
        entityType: 'MEMBERSHIP',
        entityId: sub.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { reason },
      });
      return updated;
    }

    const sub = membershipStore.get(subId);
    if (!sub) {
      throw new PaymentError('Không tìm thấy gói hội viên.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(sub.branchId)) {
      throw new PaymentError('Không có quyền thao tác gói tập của chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
    }
    if (sub.status !== MembershipStatus.ACTIVE) {
      throw new PaymentError('Chỉ có thể đóng băng gói đang ACTIVE.', 409, 'CONFLICT');
    }

    sub.status = MembershipStatus.FROZEN;
    sub.events.push({ type: SubscriptionEventType.FROZEN, reason, at: new Date() });

    const offlineFreezeContact = await resolveSupportContact(sub.branchId, 'MEMBER');
    dispatchThreePartUserNotice({
      userId: sub.memberId,
      type: NotificationType.MEMBERSHIP_EXPIRING,
      title: 'Gói hội viên của bạn đã được tạm đóng băng',
      summary: 'Gói hội viên của bạn đã được chuyển sang trạng thái Tạm đóng băng (FROZEN).',
      reason,
      contact: offlineFreezeContact,
      resolution:
        'Số ngày đóng băng sẽ được cộng bù tự động khi mở lại. Bạn có thể tự mở gói tại mục Hồ sơ (/member/profile) hoặc liên hệ Quầy Lễ tân chi nhánh.',
      dedupeKey: `sub_freeze_${sub.id}_${Date.now()}`,
    });

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: sub.branchId,
      action: 'SUBSCRIPTION_FROZEN',
      entityType: 'MEMBERSHIP',
      entityId: sub.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { reason },
    });

    return sub;
  }

  async unfreezeSubscription(subId: string, reason: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const sub = await prisma.membership.findUnique({
        where: { id: subId },
        include: {
          events: {
            where: { type: 'FROZEN' },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      });
      if (!sub) throw new PaymentError('Không tìm thấy gói hội viên.', 404, 'NOT_FOUND');
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(sub.branchId)) {
        throw new PaymentError(
          'Không có quyền thao tác gói tập của chi nhánh khác.',
          403,
          'FORBIDDEN_BRANCH_SCOPE'
        );
      }
      if (sub.status !== 'FROZEN') {
        throw new PaymentError('Chỉ có thể mở lại gói đang ở trạng thái FROZEN.', 409, 'CONFLICT');
      }
      const now = new Date();
      const frozenAt = sub.events[0]?.createdAt ?? sub.updatedAt;
      const frozenMs = Math.max(0, now.getTime() - frozenAt.getTime());
      const compensatedEndDate = sub.endDate
        ? new Date(sub.endDate.getTime() + frozenMs)
        : null;

      const updated = await prisma.membership.update({
        where: { id: sub.id },
        data: {
          status: 'ACTIVE',
          endDate: compensatedEndDate,
          events: { create: { type: 'UNFROZEN', reason, actorId: actor.id } },
        },
        include: {
          plan: { select: { name: true } },
          member: { include: { user: { select: { id: true, fullName: true } } } },
        },
      });
      notificationService.createWithDedupe({
        userId: updated.member.user.id,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: `Gói tập ${updated.plan.name} đã được mở lại`,
        content: `Gói hội viên của bạn đã kích hoạt lại (ACTIVE) và cộng bù ${Math.round(frozenMs / 86_400_000)} ngày đóng băng. Ghi chú: ${reason}`,
        dedupeKey: `sub_unfreeze_${sub.id}_${Date.now()}`,
      });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: sub.branchId,
        action: 'SUBSCRIPTION_UNFROZEN',
        entityType: 'MEMBERSHIP',
        entityId: sub.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: {
          reason,
          compensatedDays: Math.round(frozenMs / 86_400_000),
          previousEndDate: sub.endDate?.toISOString() ?? null,
          newEndDate: compensatedEndDate?.toISOString() ?? null,
        },
      });
      return updated;
    }

    const sub = membershipStore.get(subId);
    if (!sub) {
      throw new PaymentError('Không tìm thấy gói hội viên.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(sub.branchId)) {
      throw new PaymentError(
        'Không có quyền thao tác gói tập của chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }
    if (sub.status !== MembershipStatus.FROZEN) {
      throw new PaymentError('Chỉ có thể mở lại gói đang ở trạng thái FROZEN.', 409, 'CONFLICT');
    }

    const now = new Date();
    const lastFrozen = [...sub.events]
      .reverse()
      .find((ev) => ev.type === SubscriptionEventType.FROZEN);
    const frozenMs = lastFrozen ? Math.max(0, now.getTime() - lastFrozen.at.getTime()) : 0;
    if (sub.endDate && frozenMs > 0) {
      sub.endDate = new Date(sub.endDate.getTime() + frozenMs);
    }

    sub.status = MembershipStatus.ACTIVE;
    sub.events.push({ type: SubscriptionEventType.UNFROZEN, reason, at: now });

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: sub.branchId,
      action: 'SUBSCRIPTION_UNFROZEN',
      entityType: 'MEMBERSHIP',
      entityId: sub.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { reason },
    });

    return sub;
  }

  async cancelSubscription(subId: string, reason: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const sub = await prisma.membership.findUnique({ where: { id: subId } });
      if (!sub) throw new PaymentError('Không tìm thấy gói hội viên.', 404, 'NOT_FOUND');
      if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(sub.branchId)) {
        throw new PaymentError(
          'Không có quyền thao tác gói tập của chi nhánh khác.',
          403,
          'FORBIDDEN_BRANCH_SCOPE'
        );
      }
      if (sub.status !== 'ACTIVE' && sub.status !== 'FROZEN') {
        throw new PaymentError('Chỉ có thể hủy gói đang ACTIVE hoặc FROZEN.', 409, 'CONFLICT');
      }
      const updated = await prisma.membership.update({
        where: { id: sub.id },
        data: {
          status: 'CANCELLED',
          events: { create: { type: 'CANCELLED', reason, actorId: actor.id } },
        },
        include: {
          plan: { select: { name: true } },
          member: {
            include: {
              user: { select: { id: true, fullName: true, email: true, phone: true } },
            },
          },
        },
      });
      const contact = await resolveSupportContact(sub.branchId, 'MEMBER');
      dispatchThreePartUserNotice({
        userId: updated.member.user.id,
        email: updated.member.user.email,
        phone: updated.member.user.phone,
        fullName: updated.member.user.fullName,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: `Gói tập ${updated.plan.name} đã bị hủy kích hoạt`,
        summary: `Gói hội viên "${updated.plan.name}" của bạn đã được Ban Quản lý chuyển sang trạng thái Đã hủy (CANCELLED).`,
        reason,
        contact,
        resolution:
          'Vui lòng mang mã hóa đơn hoặc Email đăng ký tới Quầy Lễ tân chi nhánh hoặc gọi Hotline Quản lý để được đối soát hoàn tiền hoặc hỗ trợ đăng ký mở lại gói.',
        dedupeKey: `sub_cancel_${sub.id}_${Date.now()}`,
      });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: sub.branchId,
        action: 'SUBSCRIPTION_CANCELLED',
        entityType: 'MEMBERSHIP',
        entityId: sub.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { reason },
      });
      return updated;
    }

    const sub = membershipStore.get(subId);
    if (!sub) {
      throw new PaymentError('Không tìm thấy gói hội viên.', 404, 'NOT_FOUND');
    }
    if (actor.role !== Role.SUPER_ADMIN && !actor.branchIds.includes(sub.branchId)) {
      throw new PaymentError(
        'Không có quyền thao tác gói tập của chi nhánh khác.',
        403,
        'FORBIDDEN_BRANCH_SCOPE'
      );
    }
    if (sub.status !== MembershipStatus.ACTIVE && sub.status !== MembershipStatus.FROZEN) {
      throw new PaymentError('Chỉ có thể hủy gói đang ACTIVE hoặc FROZEN.', 409, 'CONFLICT');
    }

    sub.status = MembershipStatus.CANCELLED;
    sub.events.push({ type: SubscriptionEventType.CANCELLED, reason, at: new Date() });

    const offlineCancelContact = await resolveSupportContact(sub.branchId, 'MEMBER');
    dispatchThreePartUserNotice({
      userId: sub.memberId,
      type: NotificationType.MEMBERSHIP_EXPIRING,
      title: 'Gói hội viên của bạn đã bị hủy kích hoạt',
      summary: 'Gói hội viên của bạn đã được Ban Quản lý chuyển sang trạng thái Đã hủy (CANCELLED).',
      reason,
      contact: offlineCancelContact,
      resolution:
        'Vui lòng mang mã hóa đơn hoặc Email đăng ký tới Quầy Lễ tân chi nhánh hoặc gọi Hotline Quản lý để đối soát hoàn tiền hoặc hỗ trợ đăng ký mở lại gói.',
      dedupeKey: `sub_cancel_${sub.id}_${Date.now()}`,
    });

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: sub.branchId,
      action: 'SUBSCRIPTION_CANCELLED',
      entityType: 'MEMBERSHIP',
      entityId: sub.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { reason },
    });

    return sub;
  }

  async getStatus(paymentId: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      let payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        include: { member: { select: { userId: true } } },
      });
      if (!payment) {
        throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
      }
      if (actor.role === Role.MEMBER && payment.member.userId !== actor.id) {
        throw new PaymentError('Bạn không có quyền xem giao dịch của người khác.', 403, 'FORBIDDEN');
      }

      // Active PayOS gateway fallback check when payment has an orderCode & webhook hasn't arrived yet
      if (payment.status === 'PENDING' && payment.providerRef?.startsWith('PAYOS_ORDER:')) {
        const orderCode = payment.providerRef.replace('PAYOS_ORDER:', '').trim();
        const settings = await integrationsService.getRawSettings();
        if (orderCode && settings.payosClientId && settings.payosApiKey) {
          try {
            const resp = await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${orderCode}`, {
              headers: {
                'x-client-id': settings.payosClientId,
                'x-api-key': settings.payosApiKey,
              },
              signal: AbortSignal.timeout(4000),
            });
            const json = (await resp.json().catch(() => ({}))) as {
              code?: string;
              data?: { status?: string; amountPaid?: number; amount?: number };
            };
            const paidAmt = Number(json.data?.amountPaid ?? json.data?.amount ?? 0);
            if (resp.ok && json.code === '00' && json.data?.status === 'PAID' && paidAmt >= payment.finalAmount) {
              await this.processWebhook({
                invoiceCode: payment.invoiceCode,
                amount: paidAmt,
                providerRef: `PAYOS-${orderCode}`,
              });
              const refreshed = await prisma.payment.findUnique({
                where: { id: paymentId },
                include: { member: { select: { userId: true } } },
              });
              if (refreshed) payment = refreshed;
            }
          } catch {
            // Keep current status on transient gateway timeout
          }
        }
      }

      // Auto-expire PENDING QR payments past 15-minute TTL
      const expiresAtDate = new Date(payment.createdAt.getTime() + PENDING_PAYMENT_TTL_MS);
      if (payment.status === 'PENDING' && Date.now() > expiresAtDate.getTime()) {
        await prisma.$transaction([
          prisma.payment.update({
            where: { id: payment.id },
            data: { status: 'CANCELLED', note: 'QR_TTL_EXPIRED_15M: Tự động hủy sau 15 phút chưa thanh toán.' },
          }),
          prisma.membership.updateMany({
            where: { id: payment.membershipId, status: 'PENDING_PAYMENT' },
            data: { status: 'CANCELLED' },
          }),
        ]);
        const expiredRefreshed = await prisma.payment.findUnique({
          where: { id: paymentId },
          include: { member: { select: { userId: true } } },
        });
        if (expiredRefreshed) payment = expiredRefreshed;
      }

      return {
        id: payment.id,
        invoiceCode: payment.invoiceCode,
        status: payment.status,
        finalAmount: payment.finalAmount,
        paidAt: payment.paidAt,
        providerRef: payment.providerRef,
        createdAt: payment.createdAt,
        expiresAt: payment.status === 'PENDING' ? expiresAtDate.toISOString() : null,
        sandboxToken: payment.status === 'PENDING' ? this.createSandboxToken(payment.id) : null,
      };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
    }
    if (actor.role === Role.MEMBER && payment.memberId !== actor.id) {
      throw new PaymentError('Bạn không có quyền xem giao dịch của người khác.', 403, 'FORBIDDEN');
    }
    const memExpiresAt = new Date(payment.createdAt.getTime() + PENDING_PAYMENT_TTL_MS);
    if (payment.status === PaymentStatus.PENDING && Date.now() > memExpiresAt.getTime()) {
      payment.status = PaymentStatus.CANCELLED;
      payment.note = 'QR_TTL_EXPIRED_15M: Tự động hủy sau 15 phút chưa thanh toán.';
      const sub = membershipStore.get(payment.membershipId);
      if (sub && sub.status === MembershipStatus.PENDING_PAYMENT) {
        sub.status = MembershipStatus.CANCELLED;
      }
    }
    return {
      id: payment.id,
      invoiceCode: payment.invoiceCode,
      status: payment.status,
      finalAmount: payment.finalAmount,
      paidAt: payment.paidAt,
      providerRef: payment.providerRef ?? null,
      createdAt: payment.createdAt,
      expiresAt: payment.status === PaymentStatus.PENDING ? memExpiresAt.toISOString() : null,
      sandboxToken: payment.status === PaymentStatus.PENDING ? this.createSandboxToken(payment.id) : null,
    };
  }

  async cancelPendingPayment(paymentId: string, actor: AuthenticatedUser, reason?: string) {
    const cancelNote =
      reason?.trim() ||
      (actor.role === Role.MEMBER
        ? 'Hội viên chủ động hủy đơn chờ thanh toán.'
        : 'Nhân viên hủy đơn chờ thanh toán.');

    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        include: { member: { select: { userId: true } } },
      });
      if (!payment) {
        throw new PaymentError('Không tìm thấy hóa đơn thanh toán.', 404, 'NOT_FOUND');
      }
      if (actor.role === Role.MEMBER && payment.member.userId !== actor.id) {
        throw new PaymentError('Bạn không có quyền hủy hóa đơn của hội viên khác.', 403, 'FORBIDDEN');
      }
      if (
        actor.role !== Role.MEMBER &&
        actor.role !== Role.SUPER_ADMIN &&
        actor.role !== Role.ACCOUNTANT &&
        !actor.branchIds.includes(payment.branchId)
      ) {
        throw new PaymentError('Không có quyền hủy hóa đơn thuộc chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
      }
      if (payment.status !== 'PENDING') {
        throw new PaymentError(
          'Chỉ có thể hủy hóa đơn đang ở trạng thái chờ thanh toán (PENDING).',
          409,
          'CONFLICT'
        );
      }

      const [updatedPayment] = await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'CANCELLED', note: cancelNote },
        }),
        prisma.membership.updateMany({
          where: { id: payment.membershipId, status: 'PENDING_PAYMENT' },
          data: { status: 'CANCELLED' },
        }),
        prisma.subscriptionEvent.create({
          data: {
            membershipId: payment.membershipId,
            type: 'CANCELLED',
            reason: cancelNote,
            actorId: actor.id,
          },
        }),
      ]);

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: payment.branchId,
        action: 'PAYMENT_CANCELLED',
        entityType: 'PAYMENT',
        entityId: payment.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { invoiceCode: payment.invoiceCode, reason: cancelNote },
      });

      return {
        id: updatedPayment.id,
        invoiceCode: updatedPayment.invoiceCode,
        status: updatedPayment.status,
        note: updatedPayment.note,
      };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy hóa đơn thanh toán.', 404, 'NOT_FOUND');
    }
    if (actor.role === Role.MEMBER && payment.memberId !== actor.id) {
      throw new PaymentError('Bạn không có quyền hủy hóa đơn của hội viên khác.', 403, 'FORBIDDEN');
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new PaymentError(
        'Chỉ có thể hủy hóa đơn đang ở trạng thái chờ thanh toán (PENDING).',
        409,
        'CONFLICT'
      );
    }

    payment.status = PaymentStatus.CANCELLED;
    payment.note = cancelNote;
    const sub = membershipStore.get(payment.membershipId);
    if (sub && sub.status === MembershipStatus.PENDING_PAYMENT) {
      sub.status = MembershipStatus.CANCELLED;
      sub.events.push({ type: SubscriptionEventType.CANCELLED, reason: cancelNote, at: new Date() });
    }

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: payment.branchId,
      action: 'PAYMENT_CANCELLED',
      entityType: 'PAYMENT',
      entityId: payment.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { invoiceCode: payment.invoiceCode, reason: cancelNote },
    });

    return {
      id: payment.id,
      invoiceCode: payment.invoiceCode,
      status: payment.status,
      note: payment.note,
    };
  }

  async getSandboxSession(token: string) {
    const paymentId = this.verifySandboxToken(token);
    if (!paymentId) {
      throw new PaymentError(
        'Mã QR thanh toán ảo không hợp lệ hoặc đã bị thay đổi.',
        401,
        'INVALID_SANDBOX_TOKEN'
      );
    }

    const settings = await integrationsService.getRawSettings();

    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        include: {
          branch: { select: { name: true, code: true } },
          member: { include: { user: { select: { fullName: true, email: true } } } },
          membership: { include: { plan: { select: { name: true, durationDays: true, totalSessions: true } } } },
        },
      });
      if (!payment) {
        throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
      }
      const expiresAt = new Date(payment.createdAt.getTime() + PENDING_PAYMENT_TTL_MS);
      let currentStatus = payment.status;
      if (currentStatus === 'PENDING' && Date.now() > expiresAt.getTime()) {
        await prisma.$transaction([
          prisma.payment.update({
            where: { id: payment.id },
            data: { status: 'CANCELLED', note: 'QR_TTL_EXPIRED_15M: Hết hạn sau 15 phút.' },
          }),
          prisma.membership.updateMany({
            where: { id: payment.membershipId, status: 'PENDING_PAYMENT' },
            data: { status: 'CANCELLED' },
          }),
        ]);
        currentStatus = 'CANCELLED';
      }
      return {
        paymentId: payment.id,
        invoiceCode: payment.invoiceCode,
        status: currentStatus,
        subtotalAmount: payment.subtotalAmount,
        discountAmount: payment.discountAmount,
        finalAmount: payment.finalAmount,
        paidAt: payment.paidAt,
        providerRef: payment.providerRef,
        createdAt: payment.createdAt,
        expiresAt: currentStatus === 'PENDING' ? expiresAt.toISOString() : null,
        planName: payment.membership.plan.name,
        branchName: payment.branch.name,
        sandboxEnabled: process.env.NODE_ENV === 'test' || settings.activeGateway === 'SANDBOX',
        receiver: {
          bankName: `FitPay Virtual Bank (${settings.bankShortName || 'MBBank'} Sandbox)`,
          accountNo: settings.accountNo || '9901000888',
          accountName: settings.accountName || 'FITCORE STUDIO',
        },
        sender: {
          accountNo: '8868 9999 6868',
          holderName: payment.member.user.fullName.toUpperCase(),
          virtualBalance: 50_000_000,
        },
      };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
    }
    const sub = membershipStore.get(payment.membershipId);
    const plan = sub ? PLAN_CATALOG.get(sub.planId) : null;
    const memberUser = Array.from(inMemoryUsers.values()).find((u) => u.id === payment.memberId);

    return {
      paymentId: payment.id,
      invoiceCode: payment.invoiceCode,
      status: payment.status,
      subtotalAmount: payment.subtotalAmount,
      discountAmount: payment.discountAmount,
      finalAmount: payment.finalAmount,
      paidAt: payment.paidAt,
      providerRef: payment.providerRef ?? null,
      createdAt: payment.createdAt,
      planName: plan?.name ?? 'Gói hội viên FitCore',
      branchName: 'FitCore Signature — Quận 1',
      sandboxEnabled: process.env.NODE_ENV === 'test' || settings.activeGateway === 'SANDBOX',
      receiver: {
        bankName: `FitPay Virtual Bank (${settings.bankShortName || 'MBBank'} Sandbox)`,
        accountNo: settings.accountNo || '9901000888',
        accountName: settings.accountName || 'FITCORE STUDIO',
      },
      sender: {
        accountNo: '8868 9999 6868',
        holderName: (memberUser?.fullName ?? 'HỘI VIÊN FITCORE').toUpperCase(),
        virtualBalance: 50_000_000,
      },
    };
  }

  async authorizeSandboxPayment(token: string, action: 'APPROVE' | 'CANCEL') {
    const paymentId = this.verifySandboxToken(token);
    if (!paymentId) {
      throw new PaymentError(
        'Mã QR thanh toán ảo không hợp lệ hoặc đã bị thay đổi.',
        401,
        'INVALID_SANDBOX_TOKEN'
      );
    }

    const settings = await integrationsService.getRawSettings();
    if (process.env.NODE_ENV !== 'test' && settings.activeGateway !== 'SANDBOX') {
      throw new PaymentError(
        'Cổng thanh toán ảo Sandbox hiện đang tắt. Hệ thống đang chạy chế độ thu tiền thật.',
        403,
        'SANDBOX_DISABLED'
      );
    }

    let invoiceCode = '';
    let status = '';
    let finalAmount = 0;
    let branchId = 'branch_q1';
    let createdById = 'usr_sa_01';
    let existingProviderRef: string | null = null;
    let createdAt = new Date();
    let membershipId = '';

    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
      if (!payment) {
        throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
      }
      invoiceCode = payment.invoiceCode;
      status = payment.status;
      finalAmount = payment.finalAmount;
      branchId = payment.branchId;
      createdById = payment.createdById;
      existingProviderRef = payment.providerRef;
      createdAt = payment.createdAt;
      membershipId = payment.membershipId;
    } else {
      const payment = paymentStore.get(paymentId);
      if (!payment) {
        throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
      }
      invoiceCode = payment.invoiceCode;
      status = payment.status;
      finalAmount = payment.finalAmount;
      branchId = payment.branchId;
      createdById = payment.createdById;
      existingProviderRef = payment.providerRef ?? null;
      createdAt = payment.createdAt;
      membershipId = payment.membershipId;
    }

    if (
      (status === 'PENDING' || status === PaymentStatus.PENDING) &&
      Date.now() > createdAt.getTime() + PENDING_PAYMENT_TTL_MS
    ) {
      if (await isDatabaseReachable()) {
        await prisma.$transaction([
          prisma.payment.update({
            where: { id: paymentId },
            data: { status: 'CANCELLED', note: 'QR_TTL_EXPIRED_15M: Mã QR đã hết hạn sau 15 phút.' },
          }),
          prisma.membership.updateMany({
            where: { id: membershipId, status: 'PENDING_PAYMENT' },
            data: { status: 'CANCELLED' },
          }),
        ]);
      } else {
        const p = paymentStore.get(paymentId);
        if (p) {
          p.status = PaymentStatus.CANCELLED;
          p.note = 'QR_TTL_EXPIRED_15M: Mã QR đã hết hạn sau 15 phút.';
        }
        const sub = membershipStore.get(membershipId);
        if (sub && sub.status === MembershipStatus.PENDING_PAYMENT) {
          sub.status = MembershipStatus.CANCELLED;
        }
      }
      throw new PaymentError(
        'Mã QR thanh toán đã hết hiệu lực sau 15 phút. Vui lòng tạo đơn thanh toán mới.',
        410,
        'QR_EXPIRED'
      );
    }

    if (status === 'PAID' || status === PaymentStatus.PAID) {
      if (action === 'APPROVE') {
        return {
          status: 'PAID',
          invoiceCode,
          finalAmount,
          providerRef: existingProviderRef ?? 'VTBANK-PAID',
          membershipStatus: 'ACTIVE',
          idempotent: true,
        };
      }
      throw new PaymentError('Hóa đơn này đã thanh toán thành công trước đó.', 409, 'ALREADY_PAID');
    }

    if (status !== 'PENDING' && status !== PaymentStatus.PENDING) {
      throw new PaymentError(
        'Giao dịch này đã bị hủy hoặc không còn ở trạng thái chờ thanh toán.',
        409,
        'INVALID_PAYMENT_STATE'
      );
    }

    if (action === 'APPROVE') {
      const providerRef = `VTBANK-${Date.now().toString().slice(-8)}`;
      const confirmed = await this.processWebhook({
        invoiceCode,
        amount: finalAmount,
        providerRef,
      });
      return {
        status: 'PAID',
        invoiceCode,
        finalAmount,
        providerRef,
        membershipStatus: 'ACTIVE',
        idempotent: Boolean(confirmed.idempotent),
      };
    }

    const systemActor: AuthenticatedUser = {
      id: createdById,
      email: 'sandbox@fitcore.vn',
      fullName: 'FitPay Virtual Bank',
      role: Role.SUPER_ADMIN,
      branchIds: [branchId],
    };
    await this.failPayment(paymentId, systemActor);
    return {
      status: 'FAILED',
      invoiceCode,
      finalAmount,
      providerRef: null,
      membershipStatus: 'CANCELLED',
    };
  }

  // Customer clicks "Tôi đã quét mã QR chuyển khoản" -> strictly stays PENDING until Gym Staff confirms real money!
  async reportQrScanned(paymentId: string, actor: AuthenticatedUser) {
    const tag = '[KHÁCH ĐÃ QUÉT QR] Khách báo đã chuyển khoản VietQR — Chờ nhân viên Gym đối soát & duyệt tiền thật.';
    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        include: { member: { select: { userId: true } } },
      });
      if (!payment) {
        throw new PaymentError('Không tìm thấy hóa đơn thanh toán.', 404, 'NOT_FOUND');
      }
      if (actor.role === Role.MEMBER && payment.member.userId !== actor.id) {
        throw new PaymentError('Bạn không thể thao tác trên hóa đơn của người khác.', 403, 'FORBIDDEN');
      }
      if (payment.status !== 'PENDING') {
        throw new PaymentError('Hóa đơn này đã được xử lý trước đó.', 409, 'CONFLICT');
      }

      const updated = await prisma.payment.update({
        where: { id: payment.id },
        data: { note: tag },
      });

      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: payment.branchId,
        action: 'PAYMENT_QR_SCANNED_REPORTED',
        entityType: 'PAYMENT',
        entityId: payment.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { invoiceCode: payment.invoiceCode, status: 'PENDING' },
      });

      return {
        id: updated.id,
        invoiceCode: updated.invoiceCode,
        status: updated.status,
        qrReported: true,
        note: updated.note,
      };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy hóa đơn thanh toán.', 404, 'NOT_FOUND');
    }
    if (actor.role === Role.MEMBER && payment.memberId !== actor.id) {
      throw new PaymentError('Bạn không thể thao tác trên hóa đơn của người khác.', 403, 'FORBIDDEN');
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new PaymentError('Hóa đơn này đã được xử lý trước đó.', 409, 'CONFLICT');
    }
    payment.note = tag;
    return {
      id: payment.id,
      invoiceCode: payment.invoiceCode,
      status: payment.status,
      qrReported: true,
      note: payment.note,
    };
  }

  // Full 360-degree Invoice Detail (for Member own invoice & Staff/Accountant reconciliation + Bill Print)
  async getDetail(paymentId: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        include: {
          branch: { select: { id: true, code: true, name: true, address: true, phone: true } },
          member: {
            select: {
              id: true,
              userId: true,
              qrToken: true,
              user: { select: { fullName: true, email: true, phone: true } },
            },
          },
          membership: {
            include: {
              plan: { select: { id: true, name: true, type: true, durationDays: true, totalSessions: true } },
            },
          },
          appliedMemberVoucher: {
            include: {
              voucher: {
                select: {
                  code: true,
                  discountType: true,
                  discountValue: true,
                  promotion: { select: { name: true } },
                },
              },
            },
          },
          createdBy: { select: { fullName: true, role: true } },
          confirmedBy: { select: { fullName: true, role: true } },
          refunds: {
            include: { processedBy: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      if (!payment) {
        throw new PaymentError('Không tìm thấy hóa đơn thanh toán.', 404, 'NOT_FOUND');
      }
      if (actor.role === Role.MEMBER && payment.member.userId !== actor.id) {
        throw new PaymentError('Bạn không có quyền xem chi tiết hóa đơn của người khác.', 403, 'FORBIDDEN');
      }
      if (
        (actor.role === Role.RECEPTIONIST || actor.role === Role.BRANCH_MANAGER) &&
        !actor.branchIds.includes(payment.branchId)
      ) {
        throw new PaymentError('Không có quyền xem hóa đơn thuộc chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
      }

      return {
        id: payment.id,
        invoiceCode: payment.invoiceCode,
        status: payment.status,
        method: payment.method,
        subtotalAmount: payment.subtotalAmount,
        discountAmount: payment.discountAmount,
        finalAmount: payment.finalAmount,
        providerRef: payment.providerRef,
        note: payment.note,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
        branch: payment.branch,
        member: {
          id: payment.member.id,
          fullName: payment.member.user.fullName,
          email: payment.member.user.email,
          phone: payment.member.user.phone,
          qrToken: payment.member.qrToken,
        },
        membership: {
          id: payment.membership.id,
          planName: payment.membership.plan.name,
          planType: payment.membership.plan.type,
          durationDays: payment.membership.plan.durationDays,
          totalSessions: payment.membership.plan.totalSessions,
          sessionsLeft: payment.membership.sessionsLeft,
          startDate: payment.membership.startDate,
          endDate: payment.membership.endDate,
          status: payment.membership.status,
        },
        voucher: payment.appliedMemberVoucher
          ? {
              code: payment.appliedMemberVoucher.voucher.code,
              campaignName: payment.appliedMemberVoucher.voucher.promotion.name,
              discountType: payment.appliedMemberVoucher.voucher.discountType,
              discountValue: payment.appliedMemberVoucher.voucher.discountValue,
            }
          : null,
        createdByName: payment.createdBy.fullName,
        confirmedByName: payment.confirmedBy?.fullName ?? null,
        refunds: payment.refunds.map((rf) => ({
          id: rf.id,
          amount: rf.amount,
          reason: rf.reason,
          status: rf.status,
          processedByName: rf.processedBy.fullName,
          processedAt: rf.processedAt ?? rf.createdAt,
        })),
      };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy hóa đơn thanh toán.', 404, 'NOT_FOUND');
    }
    if (actor.role === Role.MEMBER && payment.memberId !== actor.id) {
      throw new PaymentError('Bạn không có quyền xem chi tiết hóa đơn của người khác.', 403, 'FORBIDDEN');
    }
    if (
      (actor.role === Role.RECEPTIONIST || actor.role === Role.BRANCH_MANAGER) &&
      !actor.branchIds.includes(payment.branchId)
    ) {
      throw new PaymentError('Không có quyền xem hóa đơn thuộc chi nhánh khác.', 403, 'FORBIDDEN_BRANCH_SCOPE');
    }

    const sub = membershipStore.get(payment.membershipId);
    const plan = sub ? PLAN_CATALOG.get(sub.planId) : undefined;
    return {
      id: payment.id,
      invoiceCode: payment.invoiceCode,
      status: payment.status,
      method: payment.method,
      subtotalAmount: payment.subtotalAmount,
      discountAmount: payment.discountAmount,
      finalAmount: payment.finalAmount,
      providerRef: null,
      note: payment.note ?? payment.refundReason ?? null,
      paidAt: payment.paidAt,
      createdAt: payment.createdAt,
      branch: {
        id: payment.branchId,
        code: 'Q1-MAIN',
        name: 'Gym Signature — Quận 1',
        address: '128 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM',
        phone: '028-3822-0001',
      },
      member: {
        id: payment.memberId,
        fullName: actor.fullName,
        email: actor.email,
        phone: null,
        qrToken: 'QR-Q1-MEMBER-001',
      },
      membership: {
        id: sub?.id ?? payment.membershipId,
        planName: plan?.name ?? 'Gói hội viên FitCore',
        planType: plan?.type ?? 'MONTHLY',
        durationDays: plan?.durationDays ?? 30,
        totalSessions: plan?.totalSessions ?? null,
        sessionsLeft: sub?.sessionsLeft ?? null,
        startDate: sub?.startDate ?? payment.createdAt,
        endDate: sub?.endDate ?? null,
        status: sub?.status ?? 'PENDING_PAYMENT',
      },
      voucher: payment.appliedMemberVoucherId
        ? {
            code: 'VOUCHER',
            campaignName: 'Ưu đãi FitCore',
            discountType: 'FIXED',
            discountValue: payment.discountAmount,
          }
        : null,
      createdByName: actor.fullName,
      confirmedByName: payment.confirmedById ? 'Nhân viên FitCore' : null,
      refunds:
        payment.status === PaymentStatus.REFUNDED
          ? [
              {
                id: `rf_${payment.id}`,
                amount: payment.refundAmount ?? payment.finalAmount,
                reason: payment.refundReason ?? 'Hoàn tiền theo yêu cầu',
                status: 'COMPLETED',
                processedByName: 'Kế toán FitCore',
                processedAt: payment.createdAt,
              },
            ]
          : [],
    };
  }

  // Bank Webhook (SePay / PayOS compatible, idempotent & amount-checked)
  async processWebhook(input: { invoiceCode: string; amount: number; providerRef: string }) {
    const systemActor: AuthenticatedUser = {
      id: 'usr_sa_01',
      email: 'webhook@fitcore.vn',
      fullName: 'Bank Webhook',
      role: Role.SUPER_ADMIN,
      branchIds: [],
    };

    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({
        where: { invoiceCode: input.invoiceCode },
      });
      if (!payment) {
        throw new PaymentError(`Không tìm thấy hóa đơn ${input.invoiceCode}.`, 404, 'NOT_FOUND');
      }
      if (payment.status === 'PAID') {
        return { payment, idempotent: true };
      }
      if (input.amount < payment.finalAmount) {
        throw new PaymentError(
          `Số tiền chuyển khoản (${input.amount.toLocaleString('vi-VN')}₫) nhỏ hơn số tiền cần thanh toán (${payment.finalAmount.toLocaleString('vi-VN')}₫).`,
          422,
          'INSUFFICIENT_AMOUNT'
        );
      }

      const adminUser = await prisma.user.findFirst({
        where: { role: 'SUPER_ADMIN', isActive: true },
        select: { id: true, email: true },
      });
      const actor: AuthenticatedUser = {
        id: adminUser?.id ?? payment.createdById,
        email: adminUser?.email ?? 'webhook@fitcore.vn',
        fullName: 'Bank Webhook',
        role: Role.SUPER_ADMIN,
        branchIds: [payment.branchId],
      };

      const confirmed = await this.confirmPayment(payment.id, actor);
      await prisma.payment
        .update({
          where: { id: payment.id },
          data: { providerRef: input.providerRef },
        })
        .catch(() => {});
      return confirmed;
    }

    const payment = Array.from(paymentStore.values()).find(
      (p) => p.invoiceCode === input.invoiceCode
    );
    if (!payment) {
      throw new PaymentError(`Không tìm thấy hóa đơn ${input.invoiceCode}.`, 404, 'NOT_FOUND');
    }
    if (payment.status === PaymentStatus.PAID) {
      return { payment, idempotent: true };
    }
    if (input.amount < payment.finalAmount) {
      throw new PaymentError('Số tiền chuyển khoản chưa đủ để xác nhận hóa đơn.', 422, 'INSUFFICIENT_AMOUNT');
    }
    payment.providerRef = input.providerRef;
    return this.confirmPayment(payment.id, systemActor);
  }

  private normalizeCode(raw: string): string {
    return raw.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  }

  private extractInvoiceCandidates(text: string): string[] {
    const matches = text.match(/INV[-_]?[A-Z0-9]{4,16}/gi) ?? [];
    const normalizedSet = new Set<string>();
    for (const m of matches) {
      normalizedSet.add(this.normalizeCode(m));
    }
    const whole = this.normalizeCode(text);
    if (whole.length >= 6) normalizedSet.add(whole);
    return Array.from(normalizedSet);
  }

  private async resolvePaymentByTransferText(rawText: string): Promise<{
    mode: 'DB' | 'MEMORY';
    paymentId: string;
    invoiceCode: string;
    status: string;
    finalAmount: number;
    branchId: string;
    createdById: string;
  } | null> {
    const candidates = this.extractInvoiceCandidates(rawText);
    const wholeNormalized = this.normalizeCode(rawText);
    if (candidates.length === 0 && wholeNormalized.length < 6) return null;

    if (await isDatabaseReachable()) {
      const recent = await prisma.payment.findMany({
        where: { status: { in: ['PENDING', 'PAID'] } },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: {
          id: true,
          invoiceCode: true,
          status: true,
          finalAmount: true,
          branchId: true,
          createdById: true,
        },
      });

      const found = recent.find((p) => {
        const normInv = this.normalizeCode(p.invoiceCode);
        return candidates.includes(normInv) || wholeNormalized.includes(normInv);
      });
      if (!found) return null;
      return { mode: 'DB', paymentId: found.id, ...found };
    }

    const foundMem = Array.from(paymentStore.values()).find((p) => {
      const normInv = this.normalizeCode(p.invoiceCode);
      return candidates.includes(normInv) || wholeNormalized.includes(normInv);
    });
    if (!foundMem) return null;
    return {
      mode: 'MEMORY',
      paymentId: foundMem.id,
      invoiceCode: foundMem.invoiceCode,
      status: foundMem.status,
      finalAmount: foundMem.finalAmount,
      branchId: foundMem.branchId,
      createdById: foundMem.createdById,
    };
  }

  // Official SePay Webhook (https://my.sepay.vn -> Authorization: Apikey <key>)
  async processSepayWebhook(payload: SepayWebhookInput) {
    if (payload.transferType === 'out') {
      return { ignored: true, reason: 'OUTGOING_TRANSFER' };
    }

    const rawText = [payload.code ?? '', payload.content ?? '', payload.description ?? '']
      .filter(Boolean)
      .join(' ');
    const matched = await this.resolvePaymentByTransferText(rawText);

    if (!matched) {
      await auditService.log({
        action: 'SEPAY_UNMATCHED_TRANSFER',
        entityType: 'PAYMENT',
        outcome: AuditOutcome.SUCCESS,
        afterJson: {
          gateway: payload.gateway ?? 'SEPAY',
          amount: payload.transferAmount,
          content: payload.content.slice(0, 160),
          referenceCode: payload.referenceCode ?? null,
        },
      });
      return {
        matched: false,
        ignored: true,
        message: 'Không tìm thấy mã hóa đơn FitCore khớp trong nội dung chuyển khoản.',
      };
    }

    if (matched.status === 'PAID' || matched.status === PaymentStatus.PAID) {
      return { matched: true, idempotent: true, invoiceCode: matched.invoiceCode };
    }

    if (payload.transferAmount < matched.finalAmount) {
      await auditService.log({
        branchId: matched.branchId,
        action: 'SEPAY_UNDERPAYMENT',
        entityType: 'PAYMENT',
        entityId: matched.paymentId,
        outcome: AuditOutcome.FAILED,
        afterJson: {
          expected: matched.finalAmount,
          received: payload.transferAmount,
          referenceCode: payload.referenceCode ?? null,
        },
      });
      throw new PaymentError(
        `Số tiền SePay nhận được (${payload.transferAmount.toLocaleString('vi-VN')}₫) nhỏ hơn số tiền hóa đơn (${matched.finalAmount.toLocaleString('vi-VN')}₫).`,
        422,
        'INSUFFICIENT_AMOUNT'
      );
    }

    const providerRef = `SEPAY-${payload.referenceCode || payload.id || Date.now()}`;
    const confirmed = await this.processWebhook({
      invoiceCode: matched.invoiceCode,
      amount: payload.transferAmount,
      providerRef,
    });

    return { matched: true, provider: 'SEPAY', providerRef, ...confirmed };
  }

  verifyPayosSignature(
    dataObj: Record<string, unknown>,
    signature: string,
    checksumKey: string
  ): boolean {
    if (!checksumKey || !signature) return false;
    const sortedKeys = Object.keys(dataObj).sort();
    const canonical = sortedKeys
      .map((k) => {
        const v = dataObj[k];
        if (v === null || v === undefined || v === 'null' || v === 'undefined') return `${k}=`;
        if (typeof v === 'object') return `${k}=${JSON.stringify(v)}`;
        return `${k}=${String(v)}`;
      })
      .join('&');

    const expected = crypto.createHmac('sha256', checksumKey).update(canonical).digest('hex');
    if (expected.length !== signature.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(signature, 'utf8'));
  }

  // Official PayOS Webhook with HMAC-SHA256 verification
  async processPayosWebhook(payload: PayosWebhookInput) {
    const settings = await integrationsService.getRawSettings();
    const checksumKey =
      settings.payosChecksumKey || process.env.PAYOS_CHECKSUM_KEY || 'fitcore-dev-payos-checksum';

    if (!this.verifyPayosSignature(payload.data, payload.signature, checksumKey)) {
      throw new PaymentError(
        'Chữ ký HMAC-SHA256 PayOS không hợp lệ.',
        401,
        'INVALID_PAYOS_SIGNATURE'
      );
    }

    if (payload.code !== '00') {
      return { ignored: true, reason: `PAYOS_CODE_${payload.code}` };
    }

    const description = typeof payload.data.description === 'string' ? payload.data.description : '';
    const amount = Number(payload.data.amount ?? 0);
    const reference =
      typeof payload.data.reference === 'string'
        ? payload.data.reference
        : String(payload.data.orderCode ?? Date.now());

    const orderCodeRaw = payload.data.orderCode;
    let matched: {
      mode: 'DB' | 'MEMORY';
      paymentId: string;
      invoiceCode: string;
      status: string;
      finalAmount: number;
      branchId: string;
      createdById: string;
    } | null = null;

    if (orderCodeRaw !== undefined && orderCodeRaw !== null && (await isDatabaseReachable())) {
      const byOrder = await prisma.payment.findFirst({
        where: { providerRef: `PAYOS_ORDER:${String(orderCodeRaw)}` },
        select: {
          id: true,
          invoiceCode: true,
          status: true,
          finalAmount: true,
          branchId: true,
          createdById: true,
        },
      });
      if (byOrder) {
        matched = { mode: 'DB', paymentId: byOrder.id, ...byOrder };
      }
    }

    if (!matched) {
      matched = await this.resolvePaymentByTransferText(description);
    }
    if (!matched) {
      return { matched: false, ignored: true, message: 'Không khớp hóa đơn FitCore.' };
    }

    const confirmed = await this.processWebhook({
      invoiceCode: matched.invoiceCode,
      amount,
      providerRef: `PAYOS-${reference}`,
    });

    return { matched: true, provider: 'PAYOS', ...confirmed };
  }

  async createPayosPaymentLink(paymentId: string, actor: AuthenticatedUser) {
    const st = await this.getStatus(paymentId, actor);
    const settings = await integrationsService.getRawSettings();
    if (!settings.payosClientId || !settings.payosApiKey || !settings.payosChecksumKey) {
      throw new PaymentError(
        'Chưa cấu hình PayOS Client ID / API Key / Checksum Key trong trang /admin/integrations.',
        400,
        'PAYOS_NOT_CONFIGURED'
      );
    }

    const orderCode = Number(String(Date.now()).slice(-9));
    const description = this.normalizeCode(st.invoiceCode).slice(0, 25);
    const returnUrl = `${env.CLIENT_URL}/checkout?paid=${encodeURIComponent(st.invoiceCode)}`;
    const cancelUrl = `${env.CLIENT_URL}/checkout`;
    const signInput = `amount=${st.finalAmount}&cancelUrl=${cancelUrl}&description=${description}&orderCode=${orderCode}&returnUrl=${returnUrl}`;
    const signature = crypto
      .createHmac('sha256', settings.payosChecksumKey)
      .update(signInput)
      .digest('hex');

    const resp = await fetch('https://api-merchant.payos.vn/v2/payment-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': settings.payosClientId,
        'x-api-key': settings.payosApiKey,
      },
      body: JSON.stringify({
        orderCode,
        amount: st.finalAmount,
        description,
        cancelUrl,
        returnUrl,
        signature,
      }),
    });

    const json = (await resp.json().catch(() => ({}))) as {
      code?: string;
      desc?: string;
      data?: { checkoutUrl?: string; qrCode?: string };
    };
    if (!resp.ok || json.code !== '00' || !json.data?.checkoutUrl) {
      throw new PaymentError(
        json.desc || 'PayOS từ chối tạo liên kết thanh toán. Vui lòng kiểm tra lại API Key.',
        502,
        'PAYOS_GATEWAY_ERROR'
      );
    }

    if (await isDatabaseReachable()) {
      await prisma.payment
        .update({
          where: { id: paymentId },
          data: { providerRef: `PAYOS_ORDER:${orderCode}` },
        })
        .catch(() => {});
    }

    return {
      checkoutUrl: json.data.checkoutUrl,
      qrCode: json.data.qrCode ?? null,
      orderCode,
    };
  }

  async listPayments(actor: AuthenticatedUser, branchId?: string) {
    const reqBranch = branchId && branchId !== 'ALL' ? branchId.trim() : undefined;

    if (await isDatabaseReachable()) {
      const paymentInclude = {
        membership: { include: { plan: true } },
        member: { include: { user: { select: { fullName: true, email: true, phone: true } } } },
        refunds: { select: { id: true, amount: true, reason: true } },
      };
      const withTokens = <T extends { id: string; status: string; createdAt: Date }>(rows: T[]) =>
        rows.map((row) => ({
          ...row,
          expiresAt:
            row.status === 'PENDING'
              ? new Date(row.createdAt.getTime() + PENDING_PAYMENT_TTL_MS).toISOString()
              : null,
          sandboxToken: row.status === 'PENDING' ? this.createSandboxToken(row.id) : null,
        }));

      if (actor.role === Role.MEMBER) {
        const member = await prisma.member.findUnique({ where: { userId: actor.id }, select: { id: true } });
        if (!member) return [];
        const rows = await prisma.payment.findMany({
          where: { memberId: member.id },
          include: paymentInclude,
          orderBy: { createdAt: 'desc' },
        });
        return withTokens(rows);
      }
      if (actor.role === Role.SUPER_ADMIN || actor.role === Role.ACCOUNTANT) {
        const rows = await prisma.payment.findMany({
          where: reqBranch ? { branchId: reqBranch } : undefined,
          include: paymentInclude,
          orderBy: { createdAt: 'desc' },
        });
        return withTokens(rows);
      }
      if (reqBranch && !actor.branchIds.includes(reqBranch)) {
        return [];
      }
      const rows = await prisma.payment.findMany({
        where: { branchId: reqBranch ? reqBranch : { in: actor.branchIds } },
        include: paymentInclude,
        orderBy: { createdAt: 'desc' },
      });
      return withTokens(rows);
    }

    return Array.from(paymentStore.values())
      .filter((p) => {
        if (actor.role === Role.MEMBER) return p.memberId === actor.id;
        if (actor.role === Role.SUPER_ADMIN || actor.role === Role.ACCOUNTANT) {
          return !reqBranch || p.branchId === reqBranch;
        }
        if (reqBranch && !actor.branchIds.includes(reqBranch)) return false;
        return reqBranch ? p.branchId === reqBranch : actor.branchIds.includes(p.branchId);
      })
      .map((p) => ({
        ...p,
        expiresAt:
          p.status === PaymentStatus.PENDING
            ? new Date(p.createdAt.getTime() + PENDING_PAYMENT_TTL_MS).toISOString()
            : null,
        sandboxToken: p.status === PaymentStatus.PENDING ? this.createSandboxToken(p.id) : null,
      }));
  }
}

export const PENDING_PAYMENT_TTL_MS = 15 * 60 * 1000;
export const paymentService = new PaymentService();
export { VoucherError };
