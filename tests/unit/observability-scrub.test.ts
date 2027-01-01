import { describe, expect, it } from 'vitest';
import type { ErrorEvent } from '@sentry/nextjs';
import { redactPiiString, scrubSentryEvent } from '@/lib/observability-scrub';

describe('Sentry event scrubbing', () => {
  it('removes request query strings and bodies while preserving a sanitized route', () => {
    const event: ErrorEvent = {
      type: undefined,
      request: {
        url: 'https://mivessora.com/auth/callback?access_token=secret#session',
        query_string: 'access_token=secret',
        data: { password: 'secret', access_token: 'secret' },
        headers: {
          Referer: 'https://mivessora.com/login?token=secret',
          'User-Agent': 'test browser',
        },
      },
      transaction: 'GET /auth/callback?code_verifier=secret',
      user: { email: 'customer@example.com' },
      extra: { accessToken: 'secret' },
    };

    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed?.request?.url).toBe('https://mivessora.com/auth/callback');
    expect(scrubbed?.request?.query_string).toBeUndefined();
    expect(scrubbed?.request?.data).toBeUndefined();
    expect(scrubbed?.request?.headers?.Referer).toBe('https://mivessora.com/login');
    expect(scrubbed?.request?.headers?.['User-Agent']).toBe('test browser');
    expect(scrubbed?.transaction).toBe('GET /auth/callback');
    expect(scrubbed?.user).toBeUndefined();
    expect(scrubbed?.extra?.accessToken).toBe('[REDACTED]');
    expect(JSON.stringify(scrubbed)).not.toContain('secret');
  });

  it('redacts credential-like query values embedded in error messages', () => {
    expect(redactPiiString('/auth/callback?token=secret&email=a@example.com')).toBe(
      '/auth/callback?token=[REDACTED]&email=[REDACTED_EMAIL]',
    );
  });
});
