import { test, expect } from '@playwright/test';

const PRODUCT_PATH = '/products/fashwash';

test.describe('P19 Observability, health check, and consent-gated analytics', () => {
  test('/api/health returns 200 ok with database check and no-store cache headers', async ({
    request,
  }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toContain('no-store');

    const json = (await res.json()) as {
      status: string;
      service: string;
      checks: {
        database: { ok: boolean; latencyMs: number };
        config: { siteUrlConfigured: boolean; supabaseUrlConfigured: boolean };
        telemetry: {
          sentryConfigured: boolean;
          vercelTelemetryEnabled: boolean;
          analyticsProvider: string;
        };
      };
    };

    expect(json.status).toBe('ok');
    expect(json.service).toBe('mivessora-web');
    expect(json.checks.database.ok).toBe(true);
    expect(json.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(json.checks.config.siteUrlConfigured).toBe(true);
    expect(json.checks.config.supabaseUrlConfigured).toBe(true);
  });

  test('/api/admin/observability-test requires verified admin auth', async ({ request }) => {
    const res = await request.post('/api/admin/observability-test', {
      data: { target: 'sentry', label: 'unauth-check' },
    });
    expect(res.status()).toBe(401);
  });

  test('consent gate blocks events when rejected and tracks typed zero-PII funnel after accept', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { __cspViolations?: string[] }).__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
          `${event.violatedDirective}:${event.blockedURI}`,
        );
      });
    });

    // 1. Fresh visit shows consent banner and keeps third-party analytics inactive
    await page.goto('/?splash=0');
    const banner = page.getByRole('region', { name: 'Cookie and analytics preferences' });
    await expect(banner).toBeVisible();
    await expect(page.locator('#mivessora-ga4-src')).toHaveCount(0);
    await expect(page.locator('#mivessora-plausible-src')).toHaveCount(0);
    await expect(page.locator('script[src*="va.vercel-scripts.com"]')).toHaveCount(0);
    await expect(page.locator('script[src*="vitals.vercel-insights.com"]')).toHaveCount(0);

    // 2. Rejecting analytics keeps funnel events disabled
    await page.getByRole('button', { name: 'Necessary only' }).click();
    await expect(banner).toBeHidden();

    await page.goto(PRODUCT_PATH);
    await page.getByRole('button', { name: /add to cart/i }).first().click();

    const rejectedEvents = await page.evaluate(
      () =>
        (window as unknown as { __mivessoraAnalyticsEvents?: unknown[] })
          .__mivessoraAnalyticsEvents ?? [],
    );
    expect(rejectedEvents).toEqual([]);

    // 3. User can re-open Cookie Preferences in Footer and accept analytics
    await page.getByRole('button', { name: 'Cookie Preferences' }).click();
    await expect(banner).toBeVisible();
    await page.getByRole('button', { name: 'Accept analytics' }).click();
    await expect(banner).toBeHidden();

    const consentRaw = await page.evaluate(() => window.localStorage.getItem('mivessora-consent-v1'));
    expect(consentRaw).toContain('"analytics":"accepted"');

    // 4. Consented funnel emits typed view_item, add_to_cart, and begin_checkout with zero PII
    await page.goto(PRODUCT_PATH);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForFunction(
      () =>
        ((window as unknown as { __mivessoraAnalyticsEvents?: Array<{ event: string }> })
          .__mivessoraAnalyticsEvents ?? []
        ).some((e) => e.event === 'view_item'),
    );

    await page.getByRole('button', { name: /add to cart/i }).first().click();
    await page.waitForFunction(
      () =>
        ((window as unknown as { __mivessoraAnalyticsEvents?: Array<{ event: string }> })
          .__mivessoraAnalyticsEvents ?? []
        ).some((e) => e.event === 'add_to_cart'),
    );

    const productEvents = await page.evaluate(() =>
      JSON.stringify(
        (window as unknown as { __mivessoraAnalyticsEvents?: unknown[] })
          .__mivessoraAnalyticsEvents ?? [],
      ),
    );
    expect(productEvents).toContain('"event":"view_item"');
    expect(productEvents).toContain('"event":"add_to_cart"');

    await page.goto('/checkout/information');
    await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();

    await page.waitForFunction(
      () =>
        ((window as unknown as { __mivessoraAnalyticsEvents?: Array<{ event: string }> })
          .__mivessoraAnalyticsEvents ?? []
        ).some((e) => e.event === 'begin_checkout'),
    );

    const checkoutEvents = await page.evaluate(() =>
      JSON.stringify(
        (window as unknown as { __mivessoraAnalyticsEvents?: unknown[] })
          .__mivessoraAnalyticsEvents ?? [],
      ),
    );

    const serializedEvents = `${productEvents}\n${checkoutEvents}`;
    expect(serializedEvents).toContain('"event":"view_item"');
    expect(serializedEvents).toContain('"event":"add_to_cart"');
    expect(serializedEvents).toContain('"event":"begin_checkout"');
    expect(serializedEvents).toContain('"currency":"PKR"');
    // Zero PII check (no email or phone patterns)
    expect(serializedEvents).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    expect(serializedEvents).not.toMatch(/\b(?:\+?92|0)?3\d{9}\b/);

    const cspViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect(cspViolations).toEqual([]);
  });
});
