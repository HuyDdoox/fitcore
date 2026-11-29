import { MembershipStatus, NotificationType, SubscriptionEventType } from '@gympilot/shared';
import { prisma } from '../prisma/client.js';
import { isDatabaseReachable } from '../modules/auth/auth.service.js';
import { membershipStore } from '../modules/payments/payment.service.js';
import { notificationService } from '../modules/notifications/notification.routes.js';
import { integrationsService } from '../modules/integrations/integrations.service.js';

export async function runExpireMembershipJob(
  referenceDate = new Date()
): Promise<{ expiredCount: number }> {
  let expiredCount = 0;
  const dayKey = referenceDate.toISOString().slice(0, 10);

  if (process.env.NODE_ENV !== 'test' && (await isDatabaseReachable())) {
    const expiredSubs = await prisma.membership.findMany({
      where: {
        status: 'ACTIVE',
        OR: [{ endDate: { lt: referenceDate } }, { sessionsLeft: { lte: 0 } }],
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

    for (const sub of expiredSubs) {
      await prisma.membership.update({
        where: { id: sub.id },
        data: {
          status: 'EXPIRED',
          events: { create: { type: 'EXPIRED', reason: 'AUTO_EXPIRE_JOB' } },
        },
      });
      expiredCount += 1;

      const dedupeKey = `EXPIRED:${sub.id}:${dayKey}`;
      await prisma.notification
        .upsert({
          where: { dedupeKey },
          update: {},
          create: {
            userId: sub.member.user.id,
            type: 'MEMBERSHIP_EXPIRING',
            title: `Gói ${sub.plan.name} đã hết hạn`,
            content: 'Gói tập FitCore của bạn đã hết hạn. Hãy gia hạn và áp dụng mã từ Ví Voucher!',
            dedupeKey,
          },
        })
        .catch(() => {});

      await integrationsService.notifyMembershipReminder({
        email: sub.member.user.email,
        phone: sub.member.user.phone,
        fullName: sub.member.user.fullName,
        planName: sub.plan.name,
        daysLeft: 0,
        eventKey: dedupeKey,
      });
    }

    return { expiredCount };
  }

  for (const sub of membershipStore.values()) {
    if (sub.status !== MembershipStatus.ACTIVE) continue;
    const isPastDue = sub.endDate !== null && sub.endDate < referenceDate;
    const isOutOfSessions = sub.sessionsLeft !== null && sub.sessionsLeft <= 0;

    if (isPastDue || isOutOfSessions) {
      sub.status = MembershipStatus.EXPIRED;
      sub.events.push({ type: SubscriptionEventType.EXPIRED, at: referenceDate });
      expiredCount += 1;

      notificationService.createWithDedupe({
        userId: sub.memberId,
        type: NotificationType.MEMBERSHIP_EXPIRING,
        title: 'Gói hội viên đã hết hạn',
        content: 'Gói tập FitCore của bạn đã hết hạn. Hãy gia hạn và áp dụng mã từ Ví Voucher!',
        dedupeKey: `EXPIRED:${sub.id}:${dayKey}`,
      });
    }
  }

  return { expiredCount };
}
