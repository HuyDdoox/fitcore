import { describe, expect, it } from 'vitest';
import { Role } from '@gympilot/shared';
import {
  clearSession,
  DEFAULT_CLOUD_API_URL,
  getCurrentUser,
  resolveApiBaseUrl,
  setSession,
} from '../api';
import { cn, formatVnd } from '../utils';
import { buildRecurringPtSlots } from '../pt-booking-slots';
import { computeNextSliceCount } from '../use-lazy-slice';
import { formatRelativeTimeVi, resolveNotificationMeta } from '../notification-meta';
import { computeBmiInfo, evaluatePasswordStrength } from '../personal-utils';
import { mapScopesToQueryKeys, resolveClientScopesFromUrl } from '../realtime-sync';

describe('web utils', () => {
  it('merges tailwind classes cleanly', () => {
    expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
  });

  it('formats VND currency without decimal digits', () => {
    const formatted = formatVnd(1490000);
    expect(formatted).toContain('1.490.000');
  });

  it('normalizes cloud API base URL with trailing /api suffix', () => {
    expect(resolveApiBaseUrl(undefined)).toBe(DEFAULT_CLOUD_API_URL);
    expect(resolveApiBaseUrl('  ')).toBe(DEFAULT_CLOUD_API_URL);
    expect(resolveApiBaseUrl('https://fitcore-api-oylw.onrender.com')).toBe(
      'https://fitcore-api-oylw.onrender.com/api'
    );
    expect(resolveApiBaseUrl('https://fitcore-api-oylw.onrender.com/api/')).toBe(
      'https://fitcore-api-oylw.onrender.com/api'
    );
  });

  it('stores and clears in-memory auth session state cleanly', () => {
    clearSession();
    expect(getCurrentUser()).toBeNull();

    setSession('test-access-token', {
      id: 'usr_test_1',
      email: 'member@gym.vn',
      fullName: 'Test Member',
      role: Role.MEMBER,
      branchIds: ['branch_q1'],
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(getCurrentUser()?.email).toBe('member@gym.vn');

    clearSession();
    expect(getCurrentUser()).toBeNull();
  });

  it('builds single, weekly, and monthly recurring PT 1:1 slots respecting trainer off-days', () => {
    // 2026-12-07 is a Monday (VN UTC+7)
    const nowBefore = new Date('2026-12-06T00:00:00+07:00').getTime();

    const single = buildRecurringPtSlots({
      mode: 'SINGLE',
      startDate: '2026-12-07',
      timeVal: '09:00',
      weekdays: [1, 3, 5],
      offDays: [0],
      nowMs: nowBefore,
    });
    expect(single).toHaveLength(1);
    expect(single[0]?.iso).toBe('2026-12-07T02:00:00.000Z');

    const weekly = buildRecurringPtSlots({
      mode: 'WEEKLY',
      startDate: '2026-12-07',
      timeVal: '09:00',
      weekdays: [1, 3, 5, 0], // Sunday (0) must be stripped by offDays
      offDays: [0],
      nowMs: nowBefore,
    });
    expect(weekly).toHaveLength(3);
    expect(weekly.map((s) => s.dateStr)).toEqual(['2026-12-07', '2026-12-09', '2026-12-11']);

    const monthly = buildRecurringPtSlots({
      mode: 'MONTHLY',
      startDate: '2026-12-07',
      timeVal: '09:00',
      weekdays: [1, 3, 5],
      offDays: [0],
      nowMs: nowBefore,
    });
    expect(monthly).toHaveLength(12);
    expect(monthly[0]?.dateStr).toBe('2026-12-07');
    expect(monthly[11]?.dateStr).toBe('2027-01-01');
  });

  it('computes progressive lazy slice bounds safely without exceeding total', () => {
    expect(computeNextSliceCount(6, 6, 31)).toBe(12);
    expect(computeNextSliceCount(30, 6, 31)).toBe(31);
    expect(computeNextSliceCount(10, 5, 0)).toBe(0);
  });

  it('classifies notification colors/routes and formats Vietnamese relative timestamps', () => {
    const now = new Date('2026-12-05T10:00:00+07:00').getTime();
    expect(formatRelativeTimeVi(new Date(now - 20_000), now)).toBe('Vừa xong');
    expect(formatRelativeTimeVi(new Date(now - 12 * 60_000), now)).toBe('12 phút trước');
    expect(formatRelativeTimeVi(new Date(now - 3 * 3_600_000), now)).toBe('3 giờ trước');

    expect(
      resolveNotificationMeta({ title: 'Thanh toán thành công hóa đơn INV-123' }, 'MEMBER')
    ).toMatchObject({ kind: 'PAYMENT', href: '/member/billing' });

    expect(
      resolveNotificationMeta({ title: 'Yêu cầu đặt lịch PT 1:1 mới' }, 'TRAINER')
    ).toMatchObject({ kind: 'PT', href: '/trainer/pt-bookings' });

    expect(
      resolveNotificationMeta({ title: 'Xác nhận đặt chỗ lớp Yoga Flow' }, 'MEMBER')
    ).toMatchObject({ kind: 'CLASS', href: '/member/classes' });
  });

  it('evaluates password strength levels and computes BMI category cleanly', () => {
    expect(evaluatePasswordStrength('').score).toBe(0);
    expect(evaluatePasswordStrength('12345').score).toBe(1);
    expect(evaluatePasswordStrength('abcdef12').score).toBe(2);
    expect(evaluatePasswordStrength('FitCore2026!').score).toBe(4);

    expect(computeBmiInfo(175, 68)?.label).toBe('Cân đối chuẩn');
    expect(computeBmiInfo(170, 50)?.label).toBe('Thiếu cân');
    expect(computeBmiInfo(0, 68)).toBeNull();
  });

  it('maps realtime invalidation scopes to TanStack query keys accurately', () => {
    const keys = mapScopesToQueryKeys(['classes', 'notifications', 'pt-bookings']);
    expect(keys).toContainEqual(['class-sessions']);
    expect(keys).toContainEqual(['class-my-bookings']);
    expect(keys).toContainEqual(['user-notifications']);
    expect(keys).toContainEqual(['trainer-pt-bookings']);

    expect(resolveClientScopesFromUrl('/reviews/rev_1')).toContain('reviews');
    expect(resolveClientScopesFromUrl('/banners/bnr_01')).toEqual(['home', 'banners']);
    expect(resolveClientScopesFromUrl('/checkins/qr')).toContain('checkins');
  });
});
