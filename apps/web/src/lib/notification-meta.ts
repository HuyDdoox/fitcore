export type NotificationVisualKind = 'PAYMENT' | 'PT' | 'CLASS' | 'PROMO';

export interface NotificationVisualMeta {
  kind: NotificationVisualKind;
  accentBg: string;
  badgeText: string;
  badgeCls: string;
  href: string;
}

export function formatRelativeTimeVi(
  isoOrDate?: string | Date | null,
  nowMs = Date.now()
): string {
  if (!isoOrDate) return 'Vừa xong';
  const target = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(target.getTime())) return 'Vừa xong';

  const diffSec = Math.floor((nowMs - target.getTime()) / 1000);
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return target.toLocaleDateString('vi-VN');
}

export function resolveNotificationMeta(
  item: { type?: string; title: string; content?: string },
  role?: string
): NotificationVisualMeta {
  const haystack = `${item.type ?? ''} ${item.title} ${item.content ?? ''}`.toLowerCase();
  const isStaff =
    role === 'SUPER_ADMIN' ||
    role === 'BRANCH_MANAGER' ||
    role === 'ACCOUNTANT' ||
    role === 'RECEPTIONIST';

  if (
    haystack.includes('payment') ||
    haystack.includes('thanh toán') ||
    haystack.includes('hóa đơn') ||
    haystack.includes('inv-') ||
    haystack.includes('hoàn tiền')
  ) {
    return {
      kind: 'PAYMENT',
      accentBg: 'bg-[#166534] text-white',
      badgeText: 'THANH TOÁN',
      badgeCls: 'bg-[#166534]/12 text-[#166534]',
      href: isStaff ? '/admin/payments' : '/member/billing',
    };
  }

  if (
    haystack.includes('pt ') ||
    haystack.includes('pt 1:1') ||
    haystack.includes('hlv') ||
    haystack.includes('huấn luyện')
  ) {
    return {
      kind: 'PT',
      accentBg: 'bg-[#FF5500] text-[#0A0A0A]',
      badgeText: 'PT 1:1',
      badgeCls: 'bg-[#FF5500]/15 text-[#B53800]',
      href: role === 'TRAINER' ? '/trainer/pt-bookings' : '/member/trainers',
    };
  }

  if (
    haystack.includes('lớp') ||
    haystack.includes('booking') ||
    haystack.includes('hàng chờ') ||
    haystack.includes('ca dạy')
  ) {
    return {
      kind: 'CLASS',
      accentBg: 'bg-[#2563EB] text-white',
      badgeText: 'LỚP STUDIO',
      badgeCls: 'bg-[#2563EB]/12 text-[#1D4ED8]',
      href: role === 'TRAINER' ? '/trainer/classes' : '/member/classes',
    };
  }

  return {
    kind: 'PROMO',
    accentBg: 'bg-[#B45309] text-white',
    badgeText: 'ƯU ĐÃI & NHẮC LỊCH',
    badgeCls: 'bg-[#D97706]/15 text-[#92400E]',
    href: isStaff ? '/admin' : role === 'TRAINER' ? '/trainer' : '/member/vouchers',
  };
}
