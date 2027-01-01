import { describe, expect, it } from 'vitest';
import { validateEnv } from '@/lib/env';

const VALID_TEST_ENV = {
  NEXT_PUBLIC_SITE_URL: 'https://mivessora.com',
  NEXT_PUBLIC_SUPABASE_URL: 'https://example-project.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key_123456',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_service_role_test_key',
  CSP_MODE: 'enforce',
  SAFEPAY_ENV: 'sandbox',
};

describe('Zod environment validator', () => {
  it('accepts valid complete production/staging configuration', () => {
    const parsed = validateEnv(VALID_TEST_ENV, { includeServer: true });
    expect(parsed.publicEnv.NEXT_PUBLIC_SITE_URL).toBe('https://mivessora.com');
    expect(parsed.serverEnv?.CSP_MODE).toBe('enforce');
  });

  it('fails fast when required env variables are missing', () => {
    expect(() => validateEnv({}, { includeServer: true })).toThrowError(
      /NEXT_PUBLIC_SITE_URL is required/,
    );
    expect(() =>
      validateEnv(
        {
          NEXT_PUBLIC_SITE_URL: 'https://mivessora.com',
          NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_pub_123',
        },
        { includeServer: true },
      ),
    ).toThrowError(/SUPABASE_SERVICE_ROLE_KEY is required/);
  });

  it('rejects non-HTTPS NEXT_PUBLIC_SITE_URL and malformed GA4 measurement IDs', () => {
    expect(() =>
      validateEnv(
        {
          ...VALID_TEST_ENV,
          NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
        },
        { includeServer: true },
      ),
    ).toThrowError(/clean HTTPS origin/);

    expect(() =>
      validateEnv(
        {
          ...VALID_TEST_ENV,
          NEXT_PUBLIC_GA_MEASUREMENT_ID: 'UA-INVALID-1',
        },
        { includeServer: true },
      ),
    ).toThrowError(/G-XXXXXXXXXX/);
  });
});
