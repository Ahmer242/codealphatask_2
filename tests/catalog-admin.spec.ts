import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PUBLIC_PRODUCT_PATH = '/products/fashwash';

test.describe('P13 Catalog, Product Detail Page & App-Metadata Admin Gate', () => {
  test('product page renders zoom gallery, Pakistan city delivery estimator, accordions, share button, and passes axe', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(PUBLIC_PRODUCT_PATH);

    // Gallery zoom opens modal and Escape closes + returns focus
    const zoomBtn = page.getByRole('button', { name: /zoom image for/i });
    await expect(zoomBtn).toBeVisible();
    await zoomBtn.click();

    const dialog = page.getByRole('dialog', { name: /enlarged gallery view/i });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(zoomBtn).toBeFocused();

    // Share button visible
    await expect(page.getByRole('button', { name: /share /i })).toBeVisible();

    // Delivery estimate selector updates by Pakistan city
    const citySelect = page.getByLabel(/delivery estimate \(pakistan\)/i);
    await expect(citySelect).toBeVisible();
    await citySelect.selectOption('Karachi');
    await expect(page.locator('main#main')).toContainText('2–3 business days');

    // Accordions work
    const ingredientsSummary = page.locator('summary', { hasText: 'Ingredients' });
    await ingredientsSummary.click();
    await expect(page.locator('details', { hasText: 'Ingredients' })).toHaveAttribute('open', '');

    // Zero serious/critical axe violations
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const seriousOrCritical = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(seriousOrCritical).toEqual([]);
  });

  test('mobile sticky Add-to-Cart bar appears when scrolled past primary CTA and stays accessible', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(PUBLIC_PRODUCT_PATH);

    const stickyBar = page.getByLabel('Quick purchase bar');
    await expect(stickyBar).toBeHidden();

    // Scroll down past the main CTA
    await page.evaluate(() => window.scrollTo(0, 1200));
    await expect(stickyBar).toBeVisible();
    await expect(stickyBar.getByRole('button', { name: /add to cart/i })).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const seriousOrCritical = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(seriousOrCritical).toEqual([]);
  });

  test('admin routes and APIs strictly reject unauthenticated callers', async ({
    page,
    request,
  }) => {
    await page.goto('/admin/reviews');
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Freviews$/);

    await page.goto('/admin/audit-log');
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Faudit-log$/);

    await page.goto('/admin/login?error=forbidden');
    await expect(page.locator('[role="alert"]').first()).toContainText(/app_metadata/i);

    for (const check of [
      await request.get('/api/products?admin=true'),
      await request.get('/api/orders'),
      await request.get('/api/admin/stats'),
      await request.post('/api/products', { data: { name: 'Unauthorized' } }),
    ]) {
      expect(check.status()).toBe(401);
    }
  });
});
