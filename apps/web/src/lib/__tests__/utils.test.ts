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
});
