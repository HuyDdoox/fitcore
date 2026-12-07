import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import type { CreatePlanDto, UpdatePlanDto } from './plans.schema.js';
import { AuditOutcome, MembershipStatus, Role, type PlanType } from '@gympilot/shared';
import type { AuthenticatedUser } from '../../middlewares/auth.middleware.js';
import { AppError } from '../../middlewares/error.middleware.js';
import { auditService } from '../audit-logs/audit.service.js';
import { membershipStore } from '../payments/payment.service.js';
import { normalizeSoftDeleteReason } from '../../utils/user-notice.js';

export interface PlanRecord {
  id: string;
  gymId: string;
  branchId?: string | null;
  name: string;
  type: PlanType;
  price: number;
  durationDays: number | null;
  totalSessions: number | null;
  description: string | null;
  isActive: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

const initialSeedPlans: PlanRecord[] = [
  {
    id: 'seed-plan-01',
    gymId: 'gym-boutique-01',
    name: 'Gói Tiêu Chuẩn (Silver)',
    type: 'MONTHLY',
    price: 650000,
    durationDays: 30,
    totalSessions: null,
    description: 'Tập luyện toàn diện không giới hạn các khung giờ tiêu chuẩn.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-02',
    gymId: 'gym-boutique-01',
    name: 'Gói Hội viên Vàng (Gold)',
    type: 'QUARTERLY',
    price: 1200000,
    durationDays: 90,
    totalSessions: null,
    description: 'Tự do tham gia các lớp Yoga Flow, Gym và tủ đồ cá nhân.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-03',
    gymId: 'gym-boutique-01',
    name: 'Gói Kim Cương (Diamond VIP)',
    type: 'QUARTERLY',
    price: 2800000,
    durationDays: 180,
    totalSessions: null,
    description: 'Đặc quyền phòng xông hơi khô/ướt Sauna, HLV định hướng và đặt chỗ ưu tiên.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-04',
    gymId: 'gym-boutique-01',
    name: 'Gói 20 Buổi Pilates Reformer',
    type: 'SESSION_PACK',
    price: 1600000,
    durationDays: 90,
    totalSessions: 20,
    description: 'Tập luyện chuyên sâu trên máy Reformer cùng HLV.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-05',
    gymId: 'gym-boutique-01',
    name: 'Gói Tập Tuần Trải Nghiệm (Weekly Pass)',
    type: 'MONTHLY',
    price: 350000,
    durationDays: 7,
    totalSessions: null,
    description: 'Thời hạn 7 ngày, quyền lợi tập luyện toàn diện và tham gia 02 lớp học nhóm.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-06',
    gymId: 'gym-boutique-01',
    name: 'Gói Toàn Diện 1 Năm (Annual All-Access)',
    type: 'QUARTERLY',
    price: 8500000,
    durationDays: 365,
    totalSessions: null,
    description: 'Thời hạn 365 ngày (tiết kiệm 25%), tặng 03 buổi PT 1:1, bảo lưu gói 60 ngày.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-07',
    gymId: 'gym-boutique-01',
    name: 'Vé Tập Từng Buổi (Single Drop-in)',
    type: 'DROP_IN',
    price: 120000,
    durationDays: 1,
    totalSessions: 1,
    description: 'Vé tập 01 lượt trong ngày, áp dụng cho toàn bộ khu vực Gym & Cardio.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-pt-day',
    gymId: 'gym-boutique-01',
    name: 'PT 1:1 Theo Ngày (1 Buổi Lẻ)',
    type: 'PT_PACK',
    price: 500000,
    durationDays: 7,
    totalSessions: 1,
    description: 'Trải nghiệm 01 buổi tập kèm riêng 1:1 cùng HLV cá nhân FitCore — chỉnh form chuyên sâu, hiệu lực 7 ngày.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-pt-week',
    gymId: 'gym-boutique-01',
    name: 'PT 1:1 Theo Tuần (3 Buổi)',
    type: 'PT_PACK',
    price: 1390000,
    durationDays: 14,
    totalSessions: 3,
    description: 'Lộ trình 03 buổi PT 1:1 trong tuần (tiết kiệm hơn mua lẻ) — linh hoạt chọn thứ & khung giờ cố định, hiệu lực 14 ngày.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'seed-plan-pt-month',
    gymId: 'gym-boutique-01',
    name: 'PT 1:1 Master Coaching (12 Buổi)',
    type: 'PT_PACK',
    price: 5400000,
    durationDays: 90,
    totalSessions: 12,
    description: 'Gói tập kèm riêng 1:1 theo tháng cùng HLV cá nhân FitCore — tự động trừ buổi khi hoàn thành.',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const inMemoryPlansList: PlanRecord[] = [...initialSeedPlans];

export class PlansService {
  async getPlans(options?: { type?: string; isActive?: boolean }) {
    if (await isDatabaseReachable()) {
      const where: Record<string, unknown> = { deletedAt: null };
      if (options?.isActive !== undefined) {
        where.isActive = options.isActive;
      }
      if (options?.type) {
        where.type = options.type;
      }

      const plans = await prisma.plan.findMany({
        where,
        orderBy: { price: 'asc' },
      });
      return plans;
    } else {
      let filtered = inMemoryPlansList.filter((p) => !p.deletedAt);
      if (options?.isActive !== undefined) {
        filtered = filtered.filter((p) => p.isActive === options.isActive);
      }
      if (options?.type && options.type !== 'ALL') {
        filtered = filtered.filter((p) => p.type === options.type);
      }
      return filtered.sort((a, b) => a.price - b.price);
    }
  }

  async getPlanById(id: string) {
    if (await isDatabaseReachable()) {
      const plan = await prisma.plan.findFirst({
        where: { id, deletedAt: null },
      });
      if (!plan) {
        throw new AppError('Không tìm thấy thông tin gói tập.', 404, 'NOT_FOUND');
      }
      return plan;
    } else {
      const plan = inMemoryPlansList.find((p) => p.id === id && !p.deletedAt);
      if (!plan) {
        throw new AppError('Không tìm thấy thông tin gói tập.', 404, 'NOT_FOUND');
      }
      return plan;
    }
  }

  async createPlan(data: CreatePlanDto, actor?: AuthenticatedUser) {
    const isSuperAdmin = !actor || actor.role === Role.SUPER_ADMIN;
    const resolvedBranchId: string | null = isSuperAdmin
      ? data.branchId === undefined
        ? null
        : data.branchId
      : (actor.branchIds[0] ?? null);

    if (await isDatabaseReachable()) {
      const newPlan = await prisma.plan.create({
        data: {
          branchId: resolvedBranchId,
          name: data.name.trim(),
          type: data.type,
          price: data.price,
          durationDays: data.durationDays ?? null,
          totalSessions: data.totalSessions ?? null,
          description: data.description?.trim() ?? null,
          isActive: data.isActive ?? true,
        },
      });
      return newPlan;
    } else {
      const newPlan: PlanRecord = {
        id: `plan_${Date.now()}`,
        gymId: 'gym-boutique-01',
        branchId: resolvedBranchId,
        name: data.name.trim(),
        type: data.type as PlanType,
        price: data.price,
        durationDays: data.durationDays ?? null,
        totalSessions: data.totalSessions ?? null,
        description: data.description?.trim() ?? null,
        isActive: data.isActive ?? true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      inMemoryPlansList.push(newPlan);
      return newPlan;
    }
  }

  async updatePlan(id: string, data: UpdatePlanDto, actor?: AuthenticatedUser) {
    const isSuperAdmin = !actor || actor.role === Role.SUPER_ADMIN;
    if (await isDatabaseReachable()) {
      const plan = await prisma.plan.findUnique({ where: { id } });
      if (!plan) {
        throw new Error('Không tìm thấy gói tập cần cập nhật.');
      }
      if (!isSuperAdmin && (plan.branchId === null || !actor.branchIds.includes(plan.branchId))) {
        throw new Error('Quản lý chi nhánh chỉ được chỉnh sửa gói tập nội bộ của chi nhánh mình.');
      }

      const updated = await prisma.plan.update({
        where: { id },
        data: {
          ...(isSuperAdmin && data.branchId !== undefined ? { branchId: data.branchId } : {}),
          name: data.name ? data.name.trim() : undefined,
          type: data.type,
          price: data.price,
          durationDays: data.durationDays !== undefined ? data.durationDays : undefined,
          totalSessions: data.totalSessions !== undefined ? data.totalSessions : undefined,
          description: data.description !== undefined ? data.description?.trim() ?? null : undefined,
          isActive: data.isActive !== undefined ? data.isActive : undefined,
        },
      });
      return updated;
    } else {
      const index = inMemoryPlansList.findIndex((p) => p.id === id);
      if (index === -1) {
        throw new Error('Không tìm thấy gói tập cần cập nhật.');
      }

      const current = inMemoryPlansList[index];
      const updated: PlanRecord = {
        ...current,
        ...(isSuperAdmin && data.branchId !== undefined ? { branchId: data.branchId } : {}),
        name: data.name ? data.name.trim() : current.name,
        type: (data.type as PlanType) || current.type,
        price: data.price !== undefined ? data.price : current.price,
        durationDays: data.durationDays !== undefined ? data.durationDays : current.durationDays,
        totalSessions: data.totalSessions !== undefined ? data.totalSessions : current.totalSessions,
        description: data.description !== undefined ? data.description : current.description,
        isActive: data.isActive !== undefined ? data.isActive : current.isActive,
        updatedAt: new Date().toISOString(),
      };

      inMemoryPlansList[index] = updated;
      return updated;
    }
  }

  async deletePlan(id: string, opts?: { reason?: unknown; actor?: AuthenticatedUser }) {
    const reason = normalizeSoftDeleteReason(
      opts?.reason,
      'Ngưng kinh doanh & lưu trữ mềm gói tập theo quyết định quản trị'
    );

    if (await isDatabaseReachable()) {
      const plan = await prisma.plan.findFirst({
        where: { id, deletedAt: null },
      });
      if (!plan) {
        throw new AppError('Không tìm thấy gói tập cần xóa mềm.', 404, 'NOT_FOUND');
      }

      const activeCount = await prisma.membership.count({
        where: {
          planId: id,
          status: { in: ['ACTIVE', 'FROZEN', 'PENDING_PAYMENT'] },
        },
      });
      if (activeCount > 0) {
        throw new AppError(
          `Không thể xóa mềm gói tập "${plan.name}" vì đang có ${activeCount} hội viên còn hiệu lực hoặc đơn chờ thanh toán. Vui lòng chuyển sang Tạm ngưng bán mới hoặc chờ các gói hết hạn.`,
          409,
          'PLAN_IN_USE'
        );
      }

      // 0% Hard Delete — strictly soft-delete via deletedAt + isActive=false
      await prisma.plan.update({
        where: { id },
        data: { isActive: false, deletedAt: new Date() },
      });

      await auditService.log({
        actorId: opts?.actor?.id,
        actorRole: opts?.actor?.role,
        branchId: plan.branchId,
        action: 'PLAN_SOFT_DELETED',
        entityType: 'PLAN',
        entityId: plan.id,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { name: plan.name, price: plan.price, isActive: plan.isActive },
        afterJson: { isActive: false, deletedAt: new Date().toISOString(), reason },
      });

      return {
        message: 'Đã xóa mềm và lưu trữ gói tập thành công (bảo toàn toàn bộ lịch sử hóa đơn).',
      };
    } else {
      const index = inMemoryPlansList.findIndex((p) => p.id === id && !p.deletedAt);
      if (index === -1) {
        throw new AppError('Không tìm thấy gói tập cần xóa mềm.', 404, 'NOT_FOUND');
      }

      const targetPlan = inMemoryPlansList[index];
      const activeCount = Array.from(membershipStore.values()).filter(
        (m) =>
          m.planId === id &&
          (m.status === MembershipStatus.ACTIVE ||
            m.status === MembershipStatus.FROZEN ||
            m.status === MembershipStatus.PENDING_PAYMENT)
      ).length;

      if (activeCount > 0) {
        throw new AppError(
          `Không thể xóa mềm gói tập "${targetPlan.name}" vì đang có ${activeCount} hội viên còn hiệu lực hoặc đơn chờ thanh toán. Vui lòng chuyển sang Tạm ngưng bán mới hoặc chờ các gói hết hạn.`,
          409,
          'PLAN_IN_USE'
        );
      }

      targetPlan.isActive = false;
      targetPlan.deletedAt = new Date().toISOString();
      targetPlan.updatedAt = new Date().toISOString();

      await auditService.log({
        actorId: opts?.actor?.id,
        actorRole: opts?.actor?.role,
        branchId: targetPlan.branchId ?? null,
        action: 'PLAN_SOFT_DELETED',
        entityType: 'PLAN',
        entityId: targetPlan.id,
        outcome: AuditOutcome.SUCCESS,
        beforeJson: { name: targetPlan.name, price: targetPlan.price, isActive: true },
        afterJson: { isActive: false, deletedAt: targetPlan.deletedAt, reason },
      });

      return { message: 'Đã xóa mềm và lưu trữ gói tập thành công.' };
    }
  }
}

export const plansService = new PlansService();
