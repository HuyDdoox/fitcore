import { z } from 'zod';
import { Router, type Request, type Response } from 'express';
import { PaymentMethod, PaymentStatus, Role } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { roleMiddleware } from '../../middlewares/role.middleware.js';
import { requireBranchScope } from '../../middlewares/branch.middleware.js';
import { paymentStore, membershipStore } from '../payments/payment.service.js';
import { checkInStore } from '../checkins/checkin.routes.js';
import { voucherStore } from '../vouchers/voucher.service.js';

const FinanceFilterSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  method: z
    .enum([PaymentMethod.CASH, PaymentMethod.BANK_TRANSFER, PaymentMethod.MOMO, PaymentMethod.VNPAY, 'ALL'])
    .optional(),
});

function parseDateBounds(from?: string, to?: string): { gte?: Date; lte?: Date } | undefined {
  const bounds: { gte?: Date; lte?: Date } = {};
  if (from && from.trim()) {
    const d = new Date(`${from.trim()}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) bounds.gte = d;
  }
  if (to && to.trim()) {
    const d = new Date(`${to.trim()}T23:59:59.999Z`);
    if (!Number.isNaN(d.getTime())) bounds.lte = d;
  }
  return bounds.gte || bounds.lte ? bounds : undefined;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatDayKey(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

export const reportRoutes: Router = Router();

reportRoutes.use(authMiddleware);

reportRoutes.get(
  '/overview',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.ACCOUNTANT),
  requireBranchScope({ optional: true }),
  async (req: Request, res: Response) => {
    const branchId = req.resolvedBranchId;

    if (await isDatabaseReachable()) {
      const branchWhere = branchId ? { branchId } : {};

      const [paidAgg, activeSubscriptions, totalCheckIns, vouchersRedeemed, activeMemberships, recentPayments] =
        await Promise.all([
          prisma.payment.aggregate({
            where: { ...branchWhere, status: 'PAID' },
            _sum: { finalAmount: true },
            _count: { id: true },
          }),
          prisma.membership.count({
            where: { ...branchWhere, status: 'ACTIVE' },
          }),
          prisma.checkIn.count({
            where: branchWhere,
          }),
          prisma.voucherRedemption.count(),
          prisma.membership.findMany({
            where: { ...branchWhere, status: 'ACTIVE' },
            include: { plan: { select: { name: true } } },
          }),
          prisma.payment.findMany({
            where: branchWhere,
            include: {
              member: { include: { user: { select: { fullName: true } } } },
              membership: { include: { plan: { select: { name: true } } } },
            },
            orderBy: { createdAt: 'desc' },
            take: 8,
          }),
        ]);

      const planCounts = new Map<string, number>();
      for (const m of activeMemberships) {
        planCounts.set(m.plan.name, (planCounts.get(m.plan.name) ?? 0) + 1);
      }
      const totalSubs = activeMemberships.length || 1;
      const planDistribution = Array.from(planCounts.entries()).map(([name, count]) => ({
        name,
        percent: Math.round((count / totalSubs) * 100),
      }));

      res.status(200).json({
        success: true,
        data: {
          branchScope: branchId ?? 'ALL',
          kpis: {
            totalRevenue: paidAgg._sum.finalAmount ?? 0,
            paidTransactions: paidAgg._count.id,
            activeSubscriptions,
            totalCheckIns,
            vouchersRedeemed,
          },
          planDistribution:
            planDistribution.length > 0
              ? planDistribution
              : [{ name: 'Signature Monthly', percent: 100 }],
          recentPayments: recentPayments.map((p) => ({
            id: p.id,
            invoiceCode: p.invoiceCode,
            memberName: p.member.user.fullName,
            planName: p.membership.plan.name,
            finalAmount: p.finalAmount,
            method: p.method,
            status: p.status,
            createdAt: p.createdAt,
          })),
        },
      });
      return;
    }

    const payments = Array.from(paymentStore.values()).filter(
      (p) => (!branchId || p.branchId === branchId) && p.status === PaymentStatus.PAID
    );
    const totalRevenue = payments.reduce((sum, p) => sum + p.finalAmount, 0);

    const activeSubscriptions = Array.from(membershipStore.values()).filter(
      (m) => (!branchId || m.branchId === branchId) && m.status === 'ACTIVE'
    ).length;

    const checkIns = checkInStore.filter((c) => !branchId || c.branchId === branchId).length;

    const vouchersRedeemed = Array.from(voucherStore.values())
      .filter((v) => !branchId || !v.branchId || v.branchId === branchId)
      .reduce((sum, v) => sum + v.usedCount, 0);

    res.status(200).json({
      success: true,
      data: {
        branchScope: branchId ?? 'ALL',
        kpis: {
          totalRevenue,
          paidTransactions: payments.length,
          activeSubscriptions,
          totalCheckIns: checkIns,
          vouchersRedeemed,
        },
        planDistribution: [
          { name: 'BASIC', percent: 28 },
          { name: 'PREMIUM', percent: 54 },
          { name: 'VIP ELITE', percent: 18 },
        ],
      },
    });
  }
);

reportRoutes.get(
  '/finance',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.ACCOUNTANT),
  requireBranchScope({ optional: true }),
  async (req: Request, res: Response) => {
    const parsed = FinanceFilterSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Bộ lọc báo cáo tài chính không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const branchId = req.resolvedBranchId;
    const dateBounds = parseDateBounds(parsed.data.from, parsed.data.to);
    const methodFilter =
      parsed.data.method && parsed.data.method !== 'ALL' ? parsed.data.method : undefined;

    if (await isDatabaseReachable()) {
      const paymentWhere = {
        ...(branchId ? { branchId } : {}),
        ...(dateBounds ? { createdAt: dateBounds } : {}),
        ...(methodFilter ? { method: methodFilter } : {}),
      };

      const [payments, refundRows] = await Promise.all([
        prisma.payment.findMany({
          where: paymentWhere,
          include: {
            member: { include: { user: { select: { fullName: true } } } },
            membership: { include: { plan: { select: { name: true } } } },
          },
          orderBy: { createdAt: 'desc' },
          take: 500,
        }),
        prisma.refund.findMany({
          where: {
            payment: {
              ...(branchId ? { branchId } : {}),
              ...(methodFilter ? { method: methodFilter } : {}),
            },
            ...(dateBounds ? { createdAt: dateBounds } : {}),
          },
          include: {
            payment: {
              include: {
                member: { include: { user: { select: { fullName: true } } } },
              },
            },
            processedBy: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
      ]);

      let grossRevenue = 0;
      let totalDiscount = 0;
      let pendingAmount = 0;
      let paidCount = 0;
      const methodMap = new Map<string, { method: string; count: number; totalAmount: number }>();
      const dailyMap = new Map<string, { sortKey: string; date: string; paid: number; refunded: number }>();

      for (const p of payments) {
        if (p.status === 'PAID' || p.status === 'REFUNDED') {
          grossRevenue += p.finalAmount;
          totalDiscount += p.discountAmount;
          if (p.status === 'PAID') paidCount += 1;

          const mEntry = methodMap.get(p.method) ?? { method: p.method, count: 0, totalAmount: 0 };
          mEntry.count += 1;
          mEntry.totalAmount += p.finalAmount;
          methodMap.set(p.method, mEntry);

          const sortKey = p.createdAt.toISOString().slice(0, 10);
          const dayEntry = dailyMap.get(sortKey) ?? {
            sortKey,
            date: formatDayKey(p.createdAt),
            paid: 0,
            refunded: 0,
          };
          dayEntry.paid += p.finalAmount;
          dailyMap.set(sortKey, dayEntry);
        } else if (p.status === 'PENDING') {
          pendingAmount += p.finalAmount;
        }
      }

      let totalRefunded = 0;
      for (const r of refundRows) {
        if (r.status === 'COMPLETED') {
          totalRefunded += r.amount;
          const dt = r.processedAt ?? r.createdAt;
          const sortKey = dt.toISOString().slice(0, 10);
          const dayEntry = dailyMap.get(sortKey) ?? {
            sortKey,
            date: formatDayKey(dt),
            paid: 0,
            refunded: 0,
          };
          dayEntry.refunded += r.amount;
          dailyMap.set(sortKey, dayEntry);
        }
      }

      const dailySeries = Array.from(dailyMap.values())
        .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
        .slice(-14)
        .map(({ date, paid, refunded }) => ({ date, paid, refunded }));

      res.status(200).json({
        success: true,
        data: {
          branchScope: branchId ?? 'ALL',
          kpis: {
            grossRevenue,
            totalDiscount,
            totalRefunded,
            netRevenue: Math.max(0, grossRevenue - totalRefunded),
            pendingAmount,
            paidCount,
            refundCount: refundRows.length,
          },
          byMethod: Array.from(methodMap.values()),
          dailySeries,
          refunds: refundRows.map((r) => ({
            id: r.id,
            paymentId: r.paymentId,
            invoiceCode: r.payment.invoiceCode,
            memberName: r.payment.member.user.fullName,
            amount: r.amount,
            reason: r.reason,
            status: r.status,
            processedByName: r.processedBy.fullName,
            processedAt: r.processedAt ?? r.createdAt,
          })),
        },
      });
      return;
    }

    // Offline unit test fallback
    const all = Array.from(paymentStore.values()).filter((p) => {
      if (branchId && p.branchId !== branchId) return false;
      if (methodFilter && p.method !== methodFilter) return false;
      if (dateBounds?.gte && p.createdAt < dateBounds.gte) return false;
      if (dateBounds?.lte && p.createdAt > dateBounds.lte) return false;
      return true;
    });

    const paidOrRef = all.filter(
      (p) => p.status === PaymentStatus.PAID || p.status === PaymentStatus.REFUNDED
    );
    const refunded = all.filter((p) => p.status === PaymentStatus.REFUNDED);
    const pending = all.filter((p) => p.status === PaymentStatus.PENDING);

    const grossRevenue = paidOrRef.reduce((s, p) => s + p.finalAmount, 0);
    const totalDiscount = paidOrRef.reduce((s, p) => s + p.discountAmount, 0);
    const totalRefunded = refunded.reduce((s, p) => s + p.finalAmount, 0);
    const pendingAmount = pending.reduce((s, p) => s + p.finalAmount, 0);

    const byMethodMap = new Map<string, { method: string; count: number; totalAmount: number }>();
    for (const p of paidOrRef) {
      const cur = byMethodMap.get(p.method) ?? { method: p.method, count: 0, totalAmount: 0 };
      cur.count += 1;
      cur.totalAmount += p.finalAmount;
      byMethodMap.set(p.method, cur);
    }

    res.status(200).json({
      success: true,
      data: {
        branchScope: branchId ?? 'ALL',
        kpis: {
          grossRevenue,
          totalDiscount,
          totalRefunded,
          netRevenue: Math.max(0, grossRevenue - totalRefunded),
          pendingAmount,
          paidCount: all.filter((p) => p.status === PaymentStatus.PAID).length,
          refundCount: refunded.length,
        },
        byMethod: Array.from(byMethodMap.values()),
        dailySeries: [
          {
            date: formatDayKey(new Date()),
            paid: grossRevenue,
            refunded: totalRefunded,
          },
        ],
        refunds: refunded.map((p) => ({
          id: `ref_${p.id}`,
          paymentId: p.id,
          invoiceCode: p.invoiceCode,
          memberName: p.memberId,
          amount: p.finalAmount,
          reason: p.refundReason ?? 'Hoàn tiền',
          status: 'COMPLETED',
          processedByName: 'Accountant',
          processedAt: p.createdAt,
        })),
      },
    });
  }
);

reportRoutes.get(
  '/export-csv',
  roleMiddleware(Role.SUPER_ADMIN, Role.BRANCH_MANAGER, Role.ACCOUNTANT),
  requireBranchScope({ optional: true }),
  async (req: Request, res: Response) => {
    const parsed = FinanceFilterSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Bộ lọc xuất CSV không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const branchId = req.resolvedBranchId;
    const dateBounds = parseDateBounds(parsed.data.from, parsed.data.to);
    const methodFilter =
      parsed.data.method && parsed.data.method !== 'ALL' ? parsed.data.method : undefined;

    const header = [
      'Mã hóa đơn',
      'Ngày tạo',
      'Hội viên',
      'Email',
      'Gói tập',
      'Tạm tính (VND)',
      'Giảm Voucher (VND)',
      'Thực thu (VND)',
      'Phương thức',
      'Trạng thái',
      'Ghi chú',
    ].join(',');

    const lines: string[] = [header];

    if (await isDatabaseReachable()) {
      const rows = await prisma.payment.findMany({
        where: {
          ...(branchId ? { branchId } : {}),
          ...(dateBounds ? { createdAt: dateBounds } : {}),
          ...(methodFilter ? { method: methodFilter } : {}),
        },
        include: {
          member: { include: { user: { select: { fullName: true, email: true } } } },
          membership: { include: { plan: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      });

      for (const r of rows) {
        lines.push(
          [
            escapeCsvCell(r.invoiceCode),
            escapeCsvCell(r.createdAt.toISOString()),
            escapeCsvCell(r.member.user.fullName),
            escapeCsvCell(r.member.user.email),
            escapeCsvCell(r.membership.plan.name),
            escapeCsvCell(r.subtotalAmount),
            escapeCsvCell(r.discountAmount),
            escapeCsvCell(r.finalAmount),
            escapeCsvCell(r.method),
            escapeCsvCell(r.status),
            escapeCsvCell(r.note ?? ''),
          ].join(',')
        );
      }
    } else {
      const rows = Array.from(paymentStore.values()).filter((p) => {
        if (branchId && p.branchId !== branchId) return false;
        if (methodFilter && p.method !== methodFilter) return false;
        return true;
      });
      for (const r of rows) {
        lines.push(
          [
            escapeCsvCell(r.invoiceCode),
            escapeCsvCell(r.createdAt.toISOString()),
            escapeCsvCell(r.memberId),
            escapeCsvCell(''),
            escapeCsvCell(r.membershipId),
            escapeCsvCell(r.subtotalAmount),
            escapeCsvCell(r.discountAmount),
            escapeCsvCell(r.finalAmount),
            escapeCsvCell(r.method),
            escapeCsvCell(r.status),
            escapeCsvCell(r.refundReason ?? ''),
          ].join(',')
        );
      }
    }

    const BOM = '\uFEFF';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="fitcore-finance-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    res.status(200).send(BOM + lines.join('\n'));
  }
);
