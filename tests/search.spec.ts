import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Storefront Search (P10)', () => {
  test('API returns FashWash for "face wash", "fashwash", and "fash wsh", validates 80-char max, and keeps warm p95 under 150ms', async ({
    request,
  }) => {
    const queries = ['face wash', 'fashwash', 'fash wsh'];

    // Warm-up pass
    for (const q of queries) {
      const res = await request.get(`/api/search?q=${encodeURIComponent(q)}&limit=5`);
      expect(res.status()).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.items.length).toBeGreaterThan(0);
      expect(json.data.items[0].name).toBe('FashWash');
    }

    // Measure 15 warm requests (5 per query) and assert p95 < 150ms
    const durationsMs: number[] = [];
    for (let round = 0; round < 5; round++) {
      for (const q of queries) {
        const start = performance.now();
        const res = await request.get(`/api/search?q=${encodeURIComponent(q)}&limit=5`);
        const elapsed = performance.now() - start;
        expect(res.status()).toBe(200);
        durationsMs.push(elapsed);
      }
    }

    durationsMs.sort((a, b) => a - b);
    const p50 = durationsMs[Math.floor(durationsMs.length * 0.5)];
    const p95Index = Math.min(
      durationsMs.length - 1,
      Math.ceil(durationsMs.length * 0.95) - 1,
    );
    const p95 = durationsMs[p95Index];
    console.log(`search warm latency: p50=${p50.toFixed(1)}ms, p95=${p95.toFixed(1)}ms`);
    expect(p95).toBeLessThan(150);

    // Zod validation rejects > 80 chars
    const tooLong = 'a'.repeat(81);
    const badRes = await request.get(`/api/search?q=${tooLong}`);
    expect(badRes.status()).toBe(400);
  });

  test('header combobox supports ARIA attributes, debounced top-5 suggestions with image & price, ArrowDown, Escape, and Enter navigation', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?splash=0');

    const combobox = page.locator('header').getByRole('combobox', { name: 'Search beauty products' }).first();
    await expect(combobox).toHaveAttribute('aria-autocomplete', 'list');
    await expect(combobox).toHaveAttribute('aria-expanded', 'false');

    await combobox.fill('fash wsh');
    await expect(combobox).toHaveAttribute('aria-expanded', 'true');

    const listboxId = await combobox.getAttribute('aria-controls');
    expect(listboxId).toBeTruthy();

    const listbox = page.locator(`#${listboxId}`);
    const options = listbox.getByRole('option');
    await expect(options.first()).toBeVisible({ timeout: 5000 });
    await expect(options.first()).toContainText('FashWash');
    await expect(options.first()).toContainText('Rs.');
    await expect(options.first().locator('img')).toBeVisible();

    // ArrowDown updates aria-activedescendant & aria-selected
    await combobox.press('ArrowDown');
    const activeId = await combobox.getAttribute('aria-activedescendant');
    expect(activeId).toBe(`${listboxId?.replace('-listbox', '')}-option-0`);
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');

    // Escape closes listbox cleanly while preserving focus
    await combobox.press('Escape');
    await expect(combobox).toHaveAttribute('aria-expanded', 'false');
    await expect(combobox).toBeFocused();

    // Re-open with ArrowDown and press Enter to navigate to FashWash
    await combobox.press('ArrowDown');
    await combobox.press('Enter');
    await expect(page).toHaveURL(/\/products\/fashwash$/);
  });

  test('/search?q= renders URL-synced, shareable, noindexed results and empty suggestions', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/search?q=face%20wash');

    const robotsMeta = page.locator('meta[name="robots"]');
    await expect(robotsMeta).toHaveAttribute('content', /noindex/i);
    await expect(page.getByRole('heading', { level: 1, name: /Search: "face wash"/i })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'FashWash' })).toBeVisible();

    // Shareable reload check
    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: 'FashWash' })).toBeVisible();

    const axePopulated = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      axePopulated.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);

    // Zero-result empty state with suggestions
    await page.goto('/search?q=unknownskincarexyz');
    await expect(
      page.getByRole('heading', { level: 2, name: /No results found for "unknownskincarexyz"/i }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Clear search' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Available Products' })).toBeVisible();

    const axeEmpty = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      axeEmpty.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  });
});
