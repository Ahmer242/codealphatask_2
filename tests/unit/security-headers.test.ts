import { describe, expect, it } from 'vitest';
import { buildCspHeader } from '@/lib/security-headers';

describe('Content Security Policy mode', () => {
  const options = {
    nonce: 'test-nonce',
    isDev: false,
    isHttps: true,
  };

  it('only includes upgrade-insecure-requests in enforce mode', () => {
    expect(buildCspHeader({ ...options, mode: 'report-only' })).not.toContain(
      'upgrade-insecure-requests',
    );
    expect(buildCspHeader({ ...options, mode: 'enforce' })).toContain(
      'upgrade-insecure-requests',
    );
  });
});
