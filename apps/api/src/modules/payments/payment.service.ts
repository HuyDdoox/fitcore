import crypto from 'crypto';
import {
  AuditOutcome,
  MembershipStatus,
  PaymentMethod,
  PaymentStatus,
  Role,
  SubscriptionEventType,
} from '@gympilot/shared';
import { env } from '../../config/env.js';
import { prisma } from '../../prisma/client.js';
import { inMemoryUsers, isDatabaseReachable } from '../auth/auth.service.js';
import { auditService } from '../audit-logs/audit.service.js';
import { integrationsService } from '../integrations/integrations.service.js';
import { VoucherError, voucherService } from '../vouchers/voucher.service.js';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import type { CheckoutInput, PayosWebhookInput, SepayWebhookInput } from './payment.schema.js';

export interface PlanCatalogEntry {
  id: string;
  name: string;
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
  refundReason: string | null;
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

const PLAN_CATALOG = new Map<string, PlanCatalogEntry>([
  ['plan_basic', { id: 'plan_basic', name: '01 / BASIC', price: 599_000, durationDays: 30, totalSessions: null }],
  ['plan_premium', { id: 'plan_premium', name: '02 / PREMIUM', price: 999_000, durationDays: 30, totalSessions: null }],
  ['plan_vip', { id: 'plan_vip', name: '03 / VIP ELITE', price: 1_499_000, durationDays: 30, totalSessions: null }],
  ['plan_12s', { id: 'plan_12s', name: 'Gói 12 Buổi', price: 1_800_000, durationDays: 90, totalSessions: 12 }],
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
            method: input.method,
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
        actor.role !== Role.MEMBER &&
        input.method === PaymentMethod.CASH &&
        input.autoConfirmCash
      ) {
        const confirmed = await this.confirmPayment(result.payment.id, actor);
        return { ...confirmed, autoConfirmed: true };
      }

      return { ...result, idempotent: false };
    }

    // In-memory fallback (for offline unit tests)
    const existingPaymentId = paymentByIdempotencyKey.get(input.idempotencyKey);
    if (existingPaymentId) {
      const existingPayment = paymentStore.get(existingPaymentId);
      if (existingPayment) {
        return {
          payment: existingPayment,
          membership: membershipStore.get(existingPayment.membershipId) ?? null,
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
      method: input.method,
      status: PaymentStatus.PENDING,
      idempotencyKey: input.idempotencyKey,
      appliedMemberVoucherId: input.memberVoucherId ?? null,
      createdById: actor.id,
      confirmedById: null,
      paidAt: null,
      refundReason: null,
      createdAt: now,
    };

    membershipStore.set(membershipId, membership);
    paymentStore.set(paymentId, payment);
    paymentByIdempotencyKey.set(input.idempotencyKey, paymentId);

    if (
      actor.role !== Role.MEMBER &&
      input.method === PaymentMethod.CASH &&
      input.autoConfirmCash
    ) {
      const confirmed = await this.confirmPayment(paymentId, actor);
      return { ...confirmed, autoConfirmed: true };
    }

    return { payment, membership, idempotent: false };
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
      const endDate = plan.durationDays
        ? new Date(paidAt.getTime() + plan.durationDays * 86_400_000)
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
            startDate: paidAt,
            endDate,
            sessionsLeft: plan.totalSessions,
            events: {
              create: { type: 'ACTIVATED', actorId: actor.id },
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

    membership.status = MembershipStatus.ACTIVE;
    membership.startDate = paidAt;
    membership.endDate = plan.durationDays
      ? new Date(paidAt.getTime() + plan.durationDays * 86_400_000)
      : null;
    membership.sessionsLeft = plan.totalSessions;
    membership.events.push({ type: SubscriptionEventType.ACTIVATED, at: paidAt });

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
      email: offlineMemberUser?.email ?? 'member@gym.vn',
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

  async refundPayment(paymentId: string, reason: string, actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new PaymentError('Không tìm thấy giao dịch.', 404, 'NOT_FOUND');
      if (payment.status !== 'PAID') {
        throw new PaymentError('Chỉ có thể hoàn tiền cho giao dịch đã thanh toán (PAID).', 409, 'CONFLICT');
      }
      const [updatedPayment] = await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'REFUNDED', note: reason },
        }),
        prisma.refund.create({
          data: {
            paymentId: payment.id,
            amount: payment.finalAmount,
            reason,
            status: 'COMPLETED',
            processedById: actor.id,
            processedAt: new Date(),
          },
        }),
      ]);
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        branchId: payment.branchId,
        action: 'PAYMENT_REFUNDED',
        entityType: 'REFUND',
        entityId: payment.id,
        outcome: AuditOutcome.SUCCESS,
        afterJson: { amount: payment.finalAmount, reason },
      });
      return updatedPayment;
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy giao dịch.', 404, 'NOT_FOUND');
    }
    if (payment.status !== PaymentStatus.PAID) {
      throw new PaymentError('Chỉ có thể hoàn tiền cho giao dịch đã thanh toán (PAID).', 409, 'CONFLICT');
    }

    payment.status = PaymentStatus.REFUNDED;
    payment.refundReason = reason;

    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      branchId: payment.branchId,
      action: 'PAYMENT_REFUNDED',
      entityType: 'REFUND',
      entityId: payment.id,
      outcome: AuditOutcome.SUCCESS,
      afterJson: { amount: payment.finalAmount, reason },
    });

    return payment;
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
      const sub = await prisma.membership.findUnique({ where: { id: subId } });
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
      const updated = await prisma.membership.update({
        where: { id: sub.id },
        data: {
          status: 'ACTIVE',
          events: { create: { type: 'UNFROZEN', reason, actorId: actor.id } },
        },
      });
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

    sub.status = MembershipStatus.ACTIVE;
    sub.events.push({ type: SubscriptionEventType.UNFROZEN, reason, at: new Date() });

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
      const payment = await prisma.payment.findUnique({
        where: { id: paymentId },
        include: { member: { select: { userId: true } } },
      });
      if (!payment) {
        throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
      }
      if (actor.role === Role.MEMBER && payment.member.userId !== actor.id) {
        throw new PaymentError('Bạn không có quyền xem giao dịch của người khác.', 403, 'FORBIDDEN');
      }
      return {
        id: payment.id,
        invoiceCode: payment.invoiceCode,
        status: payment.status,
        finalAmount: payment.finalAmount,
        paidAt: payment.paidAt,
      };
    }

    const payment = paymentStore.get(paymentId);
    if (!payment) {
      throw new PaymentError('Không tìm thấy giao dịch thanh toán.', 404, 'NOT_FOUND');
    }
    if (actor.role === Role.MEMBER && payment.memberId !== actor.id) {
      throw new PaymentError('Bạn không có quyền xem giao dịch của người khác.', 403, 'FORBIDDEN');
    }
    return {
      id: payment.id,
      invoiceCode: payment.invoiceCode,
      status: payment.status,
      finalAmount: payment.finalAmount,
      paidAt: payment.paidAt,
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

    const matched = await this.resolvePaymentByTransferText(description);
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

    return {
      checkoutUrl: json.data.checkoutUrl,
      qrCode: json.data.qrCode ?? null,
      orderCode,
    };
  }

  async listPayments(actor: AuthenticatedUser) {
    if (await isDatabaseReachable()) {
      const paymentInclude = {
        membership: { include: { plan: true } },
        member: { include: { user: { select: { fullName: true, email: true, phone: true } } } },
      };
      if (actor.role === Role.MEMBER) {
        const member = await prisma.member.findUnique({ where: { userId: actor.id }, select: { id: true } });
        if (!member) return [];
        return prisma.payment.findMany({
          where: { memberId: member.id },
          include: paymentInclude,
          orderBy: { createdAt: 'desc' },
        });
      }
      if (actor.role === Role.SUPER_ADMIN) {
        return prisma.payment.findMany({
          include: paymentInclude,
          orderBy: { createdAt: 'desc' },
        });
      }
      return prisma.payment.findMany({
        where: { branchId: { in: actor.branchIds } },
        include: paymentInclude,
        orderBy: { createdAt: 'desc' },
      });
    }

    return Array.from(paymentStore.values()).filter((p) => {
      if (actor.role === Role.MEMBER) return p.memberId === actor.id;
      if (actor.role === Role.SUPER_ADMIN) return true;
      return actor.branchIds.includes(p.branchId);
    });
  }
}

export const paymentService = new PaymentService();
export { VoucherError };
