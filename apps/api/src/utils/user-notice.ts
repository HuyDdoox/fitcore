import { NotificationType, Role } from '@gympilot/shared';
import { prisma } from '../prisma/client.js';
import { isDatabaseReachable } from '../modules/auth/auth.service.js';
import { notificationService } from '../modules/notifications/notification.routes.js';
import { integrationsService } from '../modules/integrations/integrations.service.js';
import { AppError } from '../middlewares/error.middleware.js';

export interface SupportContactInfo {
  branchName: string;
  contactPerson: string;
  contactPhone: string;
  contactEmail: string;
}

export interface AccountLockDetails extends SupportContactInfo {
  reason: string;
  lockedAt: string;
  resolution: string;
}

const DEFAULT_BRANCH_NAME = 'Chi nhánh FitCore Quận 1 — Nguyễn Huệ';
const DEFAULT_SUPPORT_PHONE = '028 3822 8899 / 1900 636 888';
const DEFAULT_SUPPORT_EMAIL = 'support@fitcore.vn';

// In-memory lock registry (used in test/offline mode and as instant cache before DB audit fallback)
export const accountLockRegistry = new Map<string, AccountLockDetails>();

export function normalizeSoftDeleteReason(
  rawReason: unknown,
  fallbackReason: string
): string {
  if (rawReason === undefined || rawReason === null) {
    return fallbackReason;
  }
  const trimmed = String(rawReason).trim();
  if (!trimmed) {
    return fallbackReason;
  }
  if (trimmed.length < 5) {
    throw new AppError(
      'Vui lòng nhập lý do / nguyên nhân tối thiểu 5 ký tự để lưu vết kiểm toán.',
      422,
      'REASON_TOO_SHORT'
    );
  }
  return trimmed.slice(0, 300);
}

export async function resolveSupportContact(
  branchId?: string | null,
  audience: 'MEMBER' | 'STAFF' = 'MEMBER'
): Promise<SupportContactInfo> {
  let branchName = DEFAULT_BRANCH_NAME;
  let contactPhone = DEFAULT_SUPPORT_PHONE;

  if (await isDatabaseReachable()) {
    try {
      const branch =
        (branchId
          ? await prisma.branch.findFirst({
              where: {
                OR: [{ id: branchId }, { code: branchId }],
                deletedAt: null,
              },
              select: { name: true, phone: true },
            })
          : null) ??
        (await prisma.branch.findFirst({
          where: { status: 'ACTIVE', deletedAt: null },
          orderBy: { createdAt: 'asc' },
          select: { name: true, phone: true },
        }));

      if (branch) {
        branchName = branch.name;
        if (branch.phone && branch.phone.trim()) {
          contactPhone = branch.phone.trim();
        }
      }
    } catch {
      // Fallback to default FitCore support info
    }
  } else if (branchId === 'Q7-PMH' || branchId === 'branch_q7') {
    branchName = 'FitCore Quận 7 — Phú Mỹ Hưng';
    contactPhone = '028 5412 6688';
  }

  const contactPerson =
    audience === 'STAFF'
      ? `Ban Giám đốc Hệ thống & Quản lý ${branchName}`
      : `Ban Quản lý & Quầy Lễ tân ${branchName}`;

  return {
    branchName,
    contactPerson,
    contactPhone,
    contactEmail: DEFAULT_SUPPORT_EMAIL,
  };
}

export function formatThreePartNotice(params: {
  summary?: string;
  reason: string;
  contact: SupportContactInfo;
  resolution: string;
}): string {
  const lines: string[] = [];
  if (params.summary && params.summary.trim()) {
    lines.push(params.summary.trim());
  }
  lines.push(`• Nguyên nhân: ${params.reason.trim()}`);
  lines.push(
    `• Liên hệ hỗ trợ: ${params.contact.contactPerson} — Hotline: ${params.contact.contactPhone} — Email: ${params.contact.contactEmail}`
  );
  lines.push(`• Hướng giải quyết: ${params.resolution.trim()}`);
  return lines.join('\n');
}

export function dispatchThreePartUserNotice(params: {
  userId: string;
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
  type: NotificationType;
  title: string;
  summary?: string;
  reason: string;
  contact: SupportContactInfo;
  resolution: string;
  dedupeKey?: string;
}): string {
  const content = formatThreePartNotice({
    summary: params.summary,
    reason: params.reason,
    contact: params.contact,
    resolution: params.resolution,
  });

  notificationService.createWithDedupe({
    userId: params.userId,
    type: params.type,
    title: params.title,
    content,
    dedupeKey: params.dedupeKey ?? `notice_${params.userId}_${Date.now()}`,
  });

  if (params.email || params.phone) {
    void integrationsService
      .notifyScheduleUpdate({
        email: params.email ?? '',
        phone: params.phone ?? null,
        fullName: params.fullName ?? 'Quý khách',
        title: params.title,
        message: content,
        eventKey: params.dedupeKey ?? `notice_${params.userId}_${Date.now()}`,
      })
      .catch(() => {
        // Non-blocking outbox delivery
      });
  }

  return content;
}

export function recordAccountLock(
  userId: string,
  email: string | null | undefined,
  details: AccountLockDetails
): void {
  accountLockRegistry.set(userId, details);
  if (email) {
    accountLockRegistry.set(email.toLowerCase().trim(), details);
  }
}

export function clearAccountLock(userId: string, email?: string | null): void {
  accountLockRegistry.delete(userId);
  if (email) {
    accountLockRegistry.delete(email.toLowerCase().trim());
  }
}

export async function getAccountLockDetails(
  userId: string,
  email: string,
  branchId?: string | null,
  role?: Role
): Promise<AccountLockDetails> {
  const normalizedEmail = email.toLowerCase().trim();
  const cached =
    accountLockRegistry.get(userId) ?? accountLockRegistry.get(normalizedEmail);
  if (cached) {
    return cached;
  }

  const audience = role === Role.MEMBER ? 'MEMBER' : 'STAFF';
  const contact = await resolveSupportContact(branchId, audience);

  let reason =
    audience === 'STAFF'
      ? 'Tài khoản nhân sự đang tạm khóa theo quyết định của Ban Quản lý.'
      : 'Tài khoản hội viên đang tạm khóa hoặc ngưng kích hoạt theo quyết định quản trị.';
  let resolution =
    audience === 'STAFF'
      ? 'Vui lòng liên hệ trực tiếp Quản lý Chi nhánh hoặc Ban Giám đốc FitCore để đối chiếu bàn giao công việc và mở khóa lại tài khoản.'
      : 'Mang theo Email/SĐT đăng ký tới trực tiếp Quầy Lễ tân chi nhánh hoặc gọi Hotline Quản lý để đối chiếu nguyên nhân và mở khóa lại tài khoản.';
  let lockedAt = new Date().toISOString();

  if (await isDatabaseReachable()) {
    try {
      const latestAudit = await prisma.auditLog.findFirst({
        where: {
          entityId: userId,
          action: {
            in: ['MEMBER_SOFT_DELETED', 'STAFF_LOCKED', 'STAFF_UPDATED'],
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (latestAudit) {
        lockedAt = latestAudit.createdAt.toISOString();
        const after = latestAudit.afterJson as Record<string, unknown> | null;
        if (after && typeof after.reason === 'string' && after.reason.trim()) {
          reason = after.reason.trim();
        }
        if (after && typeof after.resolution === 'string' && after.resolution.trim()) {
          resolution = after.resolution.trim();
        }
      }
    } catch {
      // Fallback to default message with real branch contact
    }
  }

  return {
    ...contact,
    reason,
    lockedAt,
    resolution,
  };
}
