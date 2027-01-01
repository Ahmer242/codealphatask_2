import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Loading, error, 404, and empty states (P9)', () => {
  test('branded 404 renders search, popular products, HTTP 404 status, and passes axe', async ({
    page,
  }) => {
    const response = await page.goto('/this-page-does-not-exist-404');
    expect(response?.status()).toBe(404);

    await expect(
      page.getByRole('heading', { level: 1, name: /couldn't find that page/i }),
    ).toBeVisible();
    await expect(page.locator('#not-found-search')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Popular Products' })).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test('unknown product slug renders branded notFound page with noindex', async ({ page }) => {
    const response = await page.goto('/products/unknown-slug-p9-check');
    expect([200, 404]).toContain(response?.status());
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    await expect(
      page.getByRole('heading', { level: 1, name: /couldn't find that page/i }),
    ).toBeVisible();
  });

  test('empty search results show suggestions and working Clear filters link', async ({
    page,
  }) => {
    await page.goto('/products?q=xyznonexistent987');
    await expect(
      page.getByRole('heading', { level: 2, name: /No search results for "xyznonexistent987"/i }),
    ).toBeVisible();

    const clearLink = page.getByRole('link', { name: 'Clear filters' });
    await expect(clearLink).toBeVisible();
    await clearLink.click();
    await expect(page).toHaveURL(/\/products$/);
  });

  test('product detail streams Customer Reviews and Related Products sections cleanly', async ({
    page,
  }) => {
    await page.goto('/products/fashwash');
    await expect(page.getByRole('heading', { level: 2, name: 'Customer Reviews' })).toBeVisible();
    await expect(page.getByText('No customer reviews yet.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Related Products' })).toBeVisible();
  });

  test('empty wishlist renders clear empty state and passes axe', async ({ page }) => {
    await page.goto('/wishlist');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your wishlist is empty' }),
    ).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test('network failure on /api/products shows retry action on populated cart and recovers on retry', async ({
    page,
  }) => {
    await page.goto('/products/fashwash');
    await page.getByRole('button', { name: /add to cart/i }).click();

    let shouldFail = true;
    await page.route('**/api/products', async (route) => {
      if (shouldFail) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, error: 'Simulated failure' }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/cart');
    const retryBanner = page.getByRole('alert').filter({ hasText: /Unable to refresh product details/i });
    await expect(retryBanner).toBeVisible();

    shouldFail = false;
    await retryBanner.getByRole('button', { name: 'Retry' }).click();
    await expect(retryBanner).toBeHidden();
  });
});
