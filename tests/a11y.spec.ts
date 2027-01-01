import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PUBLIC_PRODUCT_PATH = '/products/fashwash';

async function assertNoSeriousOrCriticalA11yViolations(page: Page, routeLabel: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const seriousOrCritical = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );

  expect(
    seriousOrCritical,
    `Expected 0 serious/critical axe violations on ${routeLabel}, got:\n${JSON.stringify(
      seriousOrCritical.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => ({ target: n.target, failureSummary: n.failureSummary })),
      })),
      null,
      2,
    )}`,
  ).toEqual([]);
}

test.describe('Storefront accessibility audit (WCAG 2.1 AA)', () => {
  test('home page: skip link, landmarks, marquee pause, and zero serious/critical violations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?splash=0');

    // Skip link is the first focusable element
    await page.keyboard.press('Tab');
    const skipLink = page.locator('a[href="#main"]');
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeVisible();

    await skipLink.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();

    // Announcement marquee Pause/Play control
    const marqueeToggle = page.getByRole('button', { name: /announcement marquee/i });
    if (await marqueeToggle.count()) {
      await expect(marqueeToggle).toHaveAttribute('aria-pressed', 'false');
      await marqueeToggle.click();
      await expect(marqueeToggle).toHaveAttribute('aria-pressed', 'true');
    }

    await assertNoSeriousOrCriticalA11yViolations(page, '/ (desktop)');
  });

  test('mobile 320px layout: zero horizontal overflow and mobile drawer focus trap + Escape return focus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/?splash=0');

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasOverflow).toBe(false);

    const menuToggle = page.getByRole('button', { name: 'Open menu' });
    await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(menuToggle).toHaveAttribute('aria-controls', 'mobile-navigation-drawer');
    await menuToggle.click();

    const drawer = page.locator('#mobile-navigation-drawer');
    await expect(drawer).toBeVisible();
    await expect(page.locator('main#main')).toHaveAttribute('inert', '');

    // Focus moves into the drawer close button
    const closeDrawer = page.getByRole('button', { name: 'Close mobile menu' });
    await expect(closeDrawer).toBeFocused();

    // Pressing Escape closes the drawer and returns focus to menu toggle
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(menuToggle).toBeFocused();

    await assertNoSeriousOrCriticalA11yViolations(page, '/ (320px mobile)');
  });

  test('products listing page has zero serious/critical violations', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/products');
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: 'All Products' })).toBeVisible();
    await assertNoSeriousOrCriticalA11yViolations(page, '/products');
  });

  test('product detail page: radiogroup size selector, wishlist toggle, live announcements, and axe check', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(PUBLIC_PRODUCT_PATH);
    await expect(page.locator('main')).toHaveCount(1);

    // Radiogroup size selector
    const sizeGroup = page.getByRole('radiogroup', { name: 'Size' });
    await expect(sizeGroup).toBeVisible();
    const radios = sizeGroup.getByRole('radio');
    expect(await radios.count()).toBeGreaterThan(0);
    await expect(radios.first()).toHaveAttribute('aria-checked', 'true');

    // Wishlist toggle updates aria-pressed & announces
    const wishlistBtn = page.getByRole('button', { name: /wishlist/i }).first();
    await expect(wishlistBtn).toHaveAttribute('aria-pressed', 'false');
    await wishlistBtn.click();
    await expect(wishlistBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#a11y-live-announcer')).toContainText(/wishlist/i);

    // Add to cart updates cart accessible name & live announcer
    const addToCartBtn = page.getByRole('button', { name: /add to cart/i });
    await addToCartBtn.click();
    await expect(page.locator('#a11y-live-announcer')).toContainText(/added .* to cart/i);
    await expect(page.getByRole('link', { name: 'Shopping cart, 1 item' })).toBeVisible();

    await assertNoSeriousOrCriticalA11yViolations(page, PUBLIC_PRODUCT_PATH);
  });

  test('cart and checkout pages: quantity controls, labeled fields, and zero serious/critical violations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // Empty cart state check first
    await page.goto('/cart');
    await assertNoSeriousOrCriticalA11yViolations(page, '/cart (empty)');

    // Add item from product page then inspect populated cart
    await page.goto(PUBLIC_PRODUCT_PATH);
    await page.getByRole('button', { name: /add to cart/i }).click();
    await page.getByRole('link', { name: /shopping cart, 1 item/i }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Shopping Cart' })).toBeVisible();
    const increaseBtn = page.getByRole('button', { name: /increase quantity of/i }).first();
    await expect(increaseBtn).toBeVisible();
    await assertNoSeriousOrCriticalA11yViolations(page, '/cart (populated)');

    // Navigate to multi-step checkout and audit accessibility across Information -> Shipping -> Payment
    await page.getByRole('link', { name: /proceed to checkout/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: /1\. Contact & Delivery Information/i })).toBeVisible();
    await assertNoSeriousOrCriticalA11yViolations(page, '/checkout (information)');

    await page.locator('main#main').getByLabel(/^Email/i).fill('a11y-check@example.com');
    await page.getByLabel('First Name').fill('Ayesha');
    await page.getByLabel('Last Name').fill('Khan');
    await page.getByLabel('Phone (PK Mobile Number)').fill('03001234567');
    await page.getByLabel('Street Address / House #').fill('House 14, Block 5 Clifton');
    await page.getByRole('button', { name: 'Continue to Shipping' }).click();

    await expect(page.getByRole('heading', { level: 2, name: /2\. Shipping Method/i })).toBeVisible();
    await assertNoSeriousOrCriticalA11yViolations(page, '/checkout/shipping');

    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await expect(page.getByRole('heading', { level: 2, name: /3\. Payment Method/i })).toBeVisible();
    await expect(page.getByRole('radio', { name: /cash on delivery/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await assertNoSeriousOrCriticalA11yViolations(page, '/checkout/payment');
  });

  test('login page: form validation alert + aria-describedby and zero serious/critical violations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeVisible();

    await page.getByRole('button', { name: /sign in/i }).click();
    const alerts = page.locator('[role="alert"]');
    expect(await alerts.count()).toBeGreaterThanOrEqual(2);

    const emailInput = page.locator('main#main').getByLabel(/email address/i);
    await expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    await assertNoSeriousOrCriticalA11yViolations(page, '/login');
  });
});
