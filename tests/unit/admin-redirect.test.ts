import { describe, expect, it } from 'vitest';
import { sanitizeAdminNextPath } from '@/lib/auth-redirect';

describe('sanitizeAdminNextPath', () => {
  it('sends the admin root to the dashboard', () => {
    expect(sanitizeAdminNextPath('/admin')).toBe('/admin/dashboard');
    expect(sanitizeAdminNextPath('/admin/?source=login')).toBe('/admin/dashboard');
  });

  it('preserves admin deep links and rejects external destinations', () => {
    expect(sanitizeAdminNextPath('/admin/products')).toBe('/admin/products');
    expect(sanitizeAdminNextPath('https://example.com')).toBe('/admin/dashboard');
  });
});
