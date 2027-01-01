import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';

const SCREENSHOT_DIR = path.join(
  'C:\\Users\\ahmer\\.gemini\\antigravity\\brain\\db326922-d5d9-443c-8e53-f65bc4111408\\scratch',
);

test.describe('Scroll-Shrinking Capsule Navigation Header', () => {
  test('desktop top <-> scrolled capsule states, symmetry, zero squeeze/overlap, and search overlay', async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'mivessora-consent-v1',
        JSON.stringify({
          version: 1,
          analytics: 'rejected',
          updatedAt: '2026-12-08T12:00:00.000Z',
        }),
      );
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?splash=0');

    const capsule = page.locator('[data-header-capsule]');
    const header = page.locator('header');
    const hero = page.locator('[data-hero-root]');
    await expect(capsule).toHaveAttribute('data-scrolled', 'false');
    await expect(header).toHaveCSS('position', 'fixed');

    // Verify Hero starts cleanly at Y = 0 and fills the full first viewport (~100svh) behind the overlay navbar
    const heroTopMetrics = await hero.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const h1 = el.querySelector('h1')!.getBoundingClientRect();
      return { top: r.top, height: r.height, h1Top: h1.top, h1Bottom: h1.bottom };
    });
    const headerBoxTop = await header.boundingBox();
    expect(heroTopMetrics.top).toBe(0);
    expect(heroTopMetrics.height).toBeGreaterThanOrEqual(799);
    expect(heroTopMetrics.h1Top).toBeGreaterThanOrEqual(headerBoxTop!.y + headerBoxTop!.height);
    expect(heroTopMetrics.h1Bottom).toBeLessThanOrEqual(800);

    // Verify State A (top full width, Crystal White background, 0px radius)
    const topMetrics = await capsule.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return {
        x: r.left,
        rightGap: window.innerWidth - r.right,
        width: r.width,
        bg: s.backgroundColor,
        radius: s.borderTopLeftRadius,
      };
    });

    expect(topMetrics.x).toBe(0);
    expect(topMetrics.rightGap).toBe(0);
    expect(topMetrics.width).toBe(1280);
    expect(topMetrics.bg).toBe('rgb(248, 252, 255)');
    expect(topMetrics.radius).toBe('0px');

    // Verify nav order + non-wrapping + Ice Blue search input
    const navLinks = capsule.locator('nav[aria-label="Main navigation"] a');
    await expect(navLinks).toHaveCount(4);
    expect(await navLinks.allInnerTexts()).toEqual(['Home', 'All Products', 'Contact', 'Bundles']);

    const searchInput = capsule.getByRole('combobox', { name: 'Search beauty products' });
    await expect(searchInput).toHaveAttribute('placeholder', 'Search products...');
    await expect(searchInput).toHaveCSS('background-color', 'rgb(228, 245, 251)');

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'navbar-1280-top.png') });

    // Scroll down past threshold into State B (Floating Centered Capsule)
    await page.evaluate(() => window.scrollTo(0, 320));
    await expect(capsule).toHaveAttribute('data-scrolled', 'true');
    await page.waitForTimeout(520);

    const scrolledMetrics = await capsule.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      const navItems = Array.from(el.querySelectorAll('nav[aria-label="Main navigation"] a')).map(
        (a) => {
          const ar = a.getBoundingClientRect();
          return { text: a.textContent, left: ar.left, right: ar.right, height: ar.height };
        },
      );
      const searchBox = el
        .querySelector('[role="combobox"]')!
        .getBoundingClientRect();
      const logoBox = el.querySelector('a[aria-label="MIVESSORA home"]')!.getBoundingClientRect();
      return {
        leftGap: r.left,
        rightGap: window.innerWidth - r.right,
        top: r.top,
        width: r.width,
        radius: s.borderTopLeftRadius,
        shadow: s.boxShadow,
        navItems,
        searchWidth: searchBox.width,
        searchLeft: searchBox.left,
        logoRight: logoBox.right,
      };
    });

    // Symmetric horizontal squeeze (~95% on 1280px = 1216px, balanced gaps)
    expect(scrolledMetrics.width).toBeGreaterThan(1180);
    expect(scrolledMetrics.width).toBeLessThan(1245);
    expect(Math.abs(scrolledMetrics.leftGap - scrolledMetrics.rightGap)).toBeLessThanOrEqual(2);
    expect(scrolledMetrics.top).toBeGreaterThanOrEqual(8);
    expect(scrolledMetrics.top).toBeLessThanOrEqual(16);
    expect(Number.parseFloat(scrolledMetrics.radius)).toBeGreaterThanOrEqual(36);
    expect(scrolledMetrics.shadow).not.toBe('none');

    // No wrapping or colliding elements inside capsule
    for (let i = 0; i < scrolledMetrics.navItems.length; i += 1) {
      expect(scrolledMetrics.navItems[i].height).toBeLessThanOrEqual(52);
      if (i > 0) {
        expect(scrolledMetrics.navItems[i].left).toBeGreaterThanOrEqual(
          scrolledMetrics.navItems[i - 1].right - 1,
        );
      }
    }
    expect(scrolledMetrics.navItems[0].left).toBeGreaterThan(scrolledMetrics.logoRight);
    expect(scrolledMetrics.searchLeft).toBeGreaterThan(
      scrolledMetrics.navItems[scrolledMetrics.navItems.length - 1].right,
    );
    expect(scrolledMetrics.searchWidth).toBeGreaterThanOrEqual(168);

    // Search autocomplete dropdown opens cleanly without capsule clipping while scrolled
    await searchInput.fill('fash');
    const listbox = capsule.locator('[role="listbox"]');
    await expect(listbox).toBeVisible();
    const listboxBox = await listbox.boundingBox();
    const capsuleBox = await capsule.boundingBox();
    expect(listboxBox!.y).toBeGreaterThan(capsuleBox!.y + capsuleBox!.height - 2);
    await searchInput.press('Escape');
    await expect(listbox).toBeHidden();

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'navbar-1280-scrolled.png') });

    // Scroll back to top and confirm smooth restoration to full width
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(capsule).toHaveAttribute('data-scrolled', 'false');
    await page.waitForTimeout(520);

    const restoredWidth = await capsule.evaluate((el) => el.getBoundingClientRect().width);
    expect(restoredWidth).toBe(1280);

    // Accessibility check while scrolled
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect(capsule).toHaveAttribute('data-scrolled', 'true');
    const axe = await new AxeBuilder({ page })
      .include('[data-header-capsule]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test('ultrawide 1920px caps capsule max-width <= 1480px cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?splash=0');
    await page.evaluate(() => window.scrollTo(0, 320));
    const capsule = page.locator('[data-header-capsule]');
    await expect(capsule).toHaveAttribute('data-scrolled', 'true');
    await page.waitForTimeout(500);
    const metrics = await capsule.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, left: r.left, rightGap: window.innerWidth - r.right };
    });
    expect(metrics.width).toBeLessThanOrEqual(1482);
    expect(Math.abs(metrics.left - metrics.rightGap)).toBeLessThanOrEqual(2);
  });

  test('tablet (768px) and mobile (320px, 390px) preserve compact capsule, zero overflow, and drawer links', async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'mivessora-consent-v1',
        JSON.stringify({
          version: 1,
          analytics: 'rejected',
          updatedAt: '2026-12-08T12:00:00.000Z',
        }),
      );
    });

    for (const width of [768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/?splash=0');
      await page.evaluate(() => window.scrollTo(0, 260));
      const capsule = page.locator('[data-header-capsule]');
      await expect(capsule).toHaveAttribute('data-scrolled', 'true');
      await page.waitForTimeout(500);

      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(hasOverflow).toBe(false);

      if (width === 768 || width === 390) {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `navbar-${width}-scrolled.png`) });
      }
    }

    // Drawer opens cleanly while scrolled on mobile 390px and lists Home, All Products, Contact, Bundles
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open menu' }).click();
    const drawer = page.locator('#mobile-navigation-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'All Products' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Contact' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'Bundles' })).toBeVisible();
    await page.getByRole('button', { name: 'Close mobile menu' }).click();
    await expect(drawer).toBeHidden();

    // Mobile Hero starts at Y = 0 beneath fixed navbar with clear heading clearance
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('header')).toHaveCSS('position', 'fixed');
    const mobileHeroY = await page.locator('[data-hero-root]').evaluate((el) => el.getBoundingClientRect().top);
    const mobileHeaderBottom = await page.locator('header').evaluate((el) => el.getBoundingClientRect().bottom);
    const mobileH1Top = await page.locator('h1').evaluate((el) => el.getBoundingClientRect().top);
    expect(mobileHeroY).toBe(0);
    expect(mobileH1Top).toBeGreaterThanOrEqual(mobileHeaderBottom);

    // Internal page (/products) keeps sticky non-overlay positioning so listings sit cleanly below header
    await page.goto('/products');
    await expect(page.locator('header')).toHaveCSS('position', 'sticky');
    const productsH1Top = await page.locator('main h1').first().evaluate((el) => el.getBoundingClientRect().top);
    const productsHeaderBottom = await page.locator('header').evaluate((el) => el.getBoundingClientRect().bottom);
    expect(productsH1Top).toBeGreaterThanOrEqual(productsHeaderBottom);
  });
});
