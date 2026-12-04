import { describe, expect, it } from 'vitest';
import { DEFAULT_CLOUD_API_URL, resolveApiBaseUrl } from '../api';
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
});
