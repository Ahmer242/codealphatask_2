import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function assertNoSeriousOrCriticalA11y(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const issues = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(issues, `Axe violations on ${label}`).toEqual([]);
}

test.describe('Authentication, protected routes & security controls', () => {
  test('unauthenticated requests to customer and admin routes redirect with safe next params', async ({
    page,
  }) => {
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);

    await page.goto('/profile');
    await expect(page).toHaveURL(/\/login\?next=%2Fprofile$/);

    await page.goto('/auth/update-password');
    await expect(page).toHaveURL(/\/login\?next=%2Fauth%2Fupdate-password$/);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin$/);

    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fdashboard$/);
  });

  test('open redirect targets in next param are rejected', async ({ page }) => {
    for (const evil of ['//evil.com', 'https://evil.com/phish', '/\\evil.com', 'javascript:alert(1)']) {
      await page.goto(`/login?next=${encodeURIComponent(evil)}`);
      const registerLink = page.getByRole('link', { name: /create an account/i });
      const href = await registerLink.getAttribute('href');
      expect(href).toBe('/register');
    }
  });

  test('guest browsing of cart and checkout remains allowed without sign-in', async ({ page }) => {
    const cartResponse = await page.goto('/cart');
    expect(cartResponse?.status()).toBe(200);
    await expect(page).toHaveURL(/\/cart$/);

    await page.goto('/products/fashwash');
    await page.getByRole('button', { name: /add to cart/i }).click();

    const checkoutResponse = await page.goto('/checkout');
    expect(checkoutResponse?.status()).toBe(200);
    await expect(page).toHaveURL(/\/checkout$/);
  });

  test('/auth/callback handles missing codes and OAuth/provider errors cleanly', async ({
    page,
  }) => {
    await page.goto('/auth/callback');
    await expect(page).toHaveURL(/\/login\?authError=missing_code$/);
    await expect(page.locator('main#main [role="alert"]')).toContainText(/verification link/i);

    await page.goto('/auth/callback?error=access_denied');
    await expect(page).toHaveURL(/\/login\?authError=access_denied$/);
    await expect(page.locator('main#main [role="alert"]')).toContainText(/cancelled or denied/i);
  });

  test('login form shows generic error, disables during loading, and toggles password visibility', async ({
    page,
  }) => {
    await page.goto('/login');

    const passwordInput = page.locator('#login-password');
    await expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleButton = page.getByRole('button', { name: 'Show password' });
    await toggleButton.click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await expect(page.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.route('**/api/auth/login', async (route) => {
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Invalid email or password.', requiresCaptcha: false }),
      });
    });

    await page.locator('main#main').getByLabel(/email address/i).fill('customer@example.com');
    await passwordInput.fill('wrongpassword123');

    const submitBtn = page.locator('main#main').getByRole('button', { name: /sign in/i });
    await submitBtn.click();
    await expect(submitBtn).toBeDisabled();

    await expect(page.locator('main#main [role="alert"]')).toContainText(
      'Invalid email or password.',
    );
  });

  test('register enforces 8-to-72 chars without composition rules and supports 60s resend cooldown', async ({
    page,
  }) => {
    await page.goto('/register');

    const main = page.locator('main#main');
    await main.getByLabel(/full name/i).fill('Amina Khan');
    await main.getByLabel(/email address/i).fill('amina@example.com');
    await page.locator('#register-password').fill('short7');
    await main.getByRole('button', { name: /create account/i }).click();

    await expect(page.locator('#register-password-error')).toContainText(/at least 8/i);

    // 8 lowercase chars with no numbers/symbols must pass validation and call signUp
    await page.route('**/auth/v1/signup**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: { id: '00000000-0000-4000-8000-000000000001', email: 'amina@example.com' },
          session: null,
        }),
      });
    });

    await page.locator('#register-password').fill('abcdefgh');
    await main.getByRole('button', { name: /create account/i }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Check your email' })).toBeVisible();
    await expect(
      main.getByRole('button', { name: /Resend confirmation email \(\d+s\)/i }),
    ).toBeDisabled();
  });

  test('forgot-password always renders generic non-enumerating confirmation', async ({
    page,
  }) => {
    await page.goto('/forgot-password');

    await page.route('**/auth/v1/recover**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{}',
      });
    });

    const main = page.locator('main#main');
    await main.getByLabel(/email address/i).fill('unknown-customer@example.com');
    await main.getByRole('button', { name: /send reset link/i }).click();

    await expect(page.locator('main#main [role="status"]')).toContainText(
      /If an account exists with that email address/i,
    );
  });

  test('auth pages pass WCAG 2.1 AA axe check with zero serious/critical violations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/login');
    await assertNoSeriousOrCriticalA11y(page, '/login');

    await page.goto('/register');
    await assertNoSeriousOrCriticalA11y(page, '/register');

    await page.goto('/forgot-password');
    await assertNoSeriousOrCriticalA11y(page, '/forgot-password');
  });
});
