import { test, expect } from '@playwright/test';

test.describe('Security headers, nonce CSP, CORS lockdown, and reporting (P11)', () => {
  test('security headers match policy and poweredByHeader is disabled', async ({ request }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    const headers = res.headers();

    expect(headers['x-powered-by']).toBeUndefined();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['cross-origin-resource-policy']).toBe('same-site');
    expect(headers['strict-transport-security']).toContain('max-age=63072000');
    expect(headers['strict-transport-security']).toContain('includeSubDomains');
    expect(headers['reporting-endpoints']).toContain('/api/csp-report');

    const csp = headers['content-security-policy'] || headers['content-security-policy-report-only'];
    expect(csp).toBeTruthy();
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('report-uri /api/csp-report');
    expect(csp).not.toContain("'unsafe-eval'");
    if (headers['content-security-policy-report-only']) {
      expect(csp).not.toContain('upgrade-insecure-requests');
    }
  });

  test('each page request gets a fresh unique nonce and HTML scripts carry that nonce', async ({
    page,
  }) => {
    const violations: Array<{ directive: string; blockedURI: string }> = [];
    await page.addInitScript(() => {
      (window as unknown as { __cspViolations?: Array<{ directive: string; blockedURI: string }> }).__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        (window as unknown as { __cspViolations: Array<{ directive: string; blockedURI: string }> }).__cspViolations.push({
          directive: e.violatedDirective,
          blockedURI: e.blockedURI,
        });
      });
    });

    const firstRes = await page.goto('/');
    expect(firstRes?.status()).toBe(200);
    const firstCsp =
      firstRes?.headers()['content-security-policy'] ||
      firstRes?.headers()['content-security-policy-report-only'] ||
      '';
    const firstNonceMatch = firstCsp.match(/'nonce-([^']+)'/);
    expect(firstNonceMatch?.[1]).toBeTruthy();
    const firstNonce = firstNonceMatch![1];

    // Confirm script tags on the page carry the request's nonce (browsers scrub the
    // content attribute to "" against CSS selectors while keeping the .nonce IDL property)
    const scriptNonces = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script[nonce]')).map(
        (el) => (el as HTMLScriptElement).nonce || el.getAttribute('nonce'),
      ),
    );
    expect(scriptNonces.length).toBeGreaterThan(0);
    expect(scriptNonces.every((n) => n === firstNonce)).toBe(true);

    // Navigate interactive flows: product detail, search combobox, add to cart, cart page
    await page.goto('/products/fashwash');
    await expect(page.getByRole('radio', { name: '100ml' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: /add to cart/i }).click();
    await page.getByRole('link', { name: /shopping cart, 1 item/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Shopping Cart' })).toBeVisible();

    const captured = await page.evaluate(
      () => (window as unknown as { __cspViolations?: Array<{ directive: string; blockedURI: string }> }).__cspViolations ?? [],
    );
    expect([...violations, ...captured]).toEqual([]);

    // Confirm second request yields a distinct nonce
    const secondRes = await page.goto('/products');
    const secondCsp =
      secondRes?.headers()['content-security-policy'] ||
      secondRes?.headers()['content-security-policy-report-only'] ||
      '';
    const secondNonceMatch = secondCsp.match(/'nonce-([^']+)'/);
    expect(secondNonceMatch?.[1]).toBeTruthy();
    expect(secondNonceMatch![1]).not.toBe(firstNonce);
  });

  test('CORS is locked down on API routes and CSP report endpoint accepts valid reports', async ({
    request,
  }) => {
    const preflightEvil = await request.fetch('/api/products', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    });
    expect(preflightEvil.status()).toBe(403);
    expect(preflightEvil.headers()['access-control-allow-origin']).toBeUndefined();

    const crossOriginGet = await request.get('/api/products', {
      headers: { Origin: 'https://evil.example' },
    });
    expect(crossOriginGet.status()).toBe(403);
    expect(crossOriginGet.headers()['access-control-allow-origin']).toBeUndefined();

    const sameOriginGet = await request.get('/api/products');
    expect(sameOriginGet.status()).toBe(200);
    expect(sameOriginGet.headers()['vary']).toContain('Origin');

    const reportOk = await request.post('/api/csp-report', {
      data: {
        'csp-report': {
          'document-uri': 'https://mivessora.com/',
          'violated-directive': 'script-src',
          'blocked-uri': 'https://untrusted.example/x.js',
        },
      },
    });
    expect(reportOk.status()).toBe(204);

    const reportInvalid = await request.post('/api/csp-report', {
      data: 'not-json',
    });
    expect(reportInvalid.status()).toBe(400);
  });
});
