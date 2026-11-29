import { NotificationType } from '@gympilot/shared';
import { prisma } from '../prisma/client.js';
import { isDatabaseReachable } from '../modules/auth/auth.service.js';
import { notificationService } from '../modules/notifications/notification.routes.js';
import { integrationsService } from '../modules/integrations/integrations.service.js';

export async function runReminderJob(
  targetUserIds?: string[],
  referenceDate = new Date()
): Promise<{ sentCount: number; skippedDuplicates: number }> {
  const dayKey = referenceDate.toISOString().slice(0, 10);
  let sentCount = 0;
  let skippedDuplicates = 0;

  // Real Supabase sweep for memberships expiring within 5 days when no explicit test list is provided
  if (
    !targetUserIds &&
    process.env.NODE_ENV !== 'test' &&
    (await isDatabaseReachable())
  ) {
    const fiveDaysAhead = new Date(referenceDate.getTime() + 5 * 86_400_000);
    const expiring = await prisma.membership.findMany({
      where: {
        status: 'ACTIVE',
        endDate: {
          gte: referenceDate,
          lte: fiveDaysAhead,
        },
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

    for (const sub of expiring) {
      const dedupeKey = `EXPIRING_SOON:${sub.id}:${dayKey}`;
      const existing = await prisma.notification.findUnique({ where: { dedupeKey } });
      if (existing) {
        skippedDuplicates += 1;
        continue;
      }

      const daysLeft = sub.endDate
        ? Math.max(1, Math.ceil((sub.endDate.getTime() - referenceDate.getTime()) / 86_400_000))
        : 1;

      await prisma.notification
        .create({
          data: {
            userId: sub.member.user.id,
            type: 'MEMBERSHIP_EXPIRING',
            title: `Gói ${sub.plan.name} còn ${daysLeft} ngày`,
            content: `Gói tập của bạn sắp hết hạn trong ${daysLeft} ngày. Gia hạn ngay để không gián đoạn lịch tập.`,
            dedupeKey,
          },
        })
        .catch(() => {});

      await integrationsService.notifyMembershipReminder({
        email: sub.member.user.email,
        phone: sub.member.user.phone,
        fullName: sub.member.user.fullName,
        planName: sub.plan.name,
        daysLeft,
        eventKey: dedupeKey,
      });
      sentCount += 1;
    }

    return { sentCount, skippedDuplicates };
  }

  const users = targetUserIds ?? ['usr_mem_01'];
  for (const userId of users) {
    const res = notificationService.createWithDedupe({
      userId,
      type: NotificationType.MEMBERSHIP_EXPIRING,
      title: 'Nhắc nhở lịch tập & gia hạn gói FitCore',
      content: 'Kiểm tra lịch lớp hôm nay và các mã ưu đãi trong Ví Voucher của bạn.',
      dedupeKey: `DAILY_REMINDER:${userId}:${dayKey}`,
    });
    if (res.deduplicated) {
      skippedDuplicates += 1;
    } else {
      sentCount += 1;
    }
  }

  return { sentCount, skippedDuplicates };
}
