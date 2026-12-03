import { describe, expect, it } from 'vitest';
import { cn, formatVnd } from '../utils';

describe('web utils', () => {
  it('merges tailwind classes cleanly', () => {
    expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
  });

  it('formats VND currency without decimal digits', () => {
    const formatted = formatVnd(1490000);
    expect(formatted).toContain('1.490.000');
  });
});
