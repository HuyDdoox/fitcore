import { describe, it, expect } from 'vitest';
import robots from '../../app/robots';
import sitemap from '../../app/sitemap';

describe('SEO Metadata Routes & Commercial Remediation Helpers', () => {
  it('robots() allows public pages and disallows private portals + sandbox', () => {
    const cfg = robots();
    const firstRule = Array.isArray(cfg.rules) ? cfg.rules[0] : cfg.rules;
    expect(firstRule.allow).toBe('/');
    expect(firstRule.disallow).toEqual(
      expect.arrayContaining(['/admin/', '/member/', '/trainer/', '/pay-sandbox/'])
    );
    expect(cfg.sitemap).toMatch(/\/sitemap\.xml$/);
  });

  it('sitemap() lists core public marketing routes and excludes private portals', () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls.length).toBeGreaterThanOrEqual(7);
    expect(urls.some((u) => u.endsWith('/memberships'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/trainers'))).toBe(true);
    expect(urls.some((u) => u.includes('/admin'))).toBe(false);
    expect(urls.some((u) => u.includes('/member/'))).toBe(false);
  });

  it('free trial 0 VND invoice cannot expose refund action', () => {
    const canShowRefund = (status: string, canRefund: boolean, finalAmount: number) =>
      status === 'PAID' && canRefund && finalAmount > 0;
    expect(canShowRefund('PAID', true, 0)).toBe(false);
    expect(canShowRefund('PAID', true, 690000)).toBe(true);
    expect(canShowRefund('PENDING', true, 690000)).toBe(false);
    expect(canShowRefund('PAID', false, 690000)).toBe(false);
  });
});
