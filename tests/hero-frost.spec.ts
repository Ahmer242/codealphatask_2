import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';

const SCREENSHOT_DIR = path.join(
  'C:\\Users\\ahmer\\.gemini\\antigravity\\brain\\db326922-d5d9-443c-8e53-f65bc4111408\\scratch',
);

async function initializeFrostEngineOnDemand(page: Page) {
  await page.waitForFunction(() =>
    document.querySelector('[data-hero-root]')?.hasAttribute('data-animation-tier'),
  );
  await page.locator('[data-hero-root]').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        pointerType: 'mouse',
        clientX: rect.left + 10,
        clientY: rect.top + 10,
      }),
    );
  });
  await page.waitForFunction(() => Boolean(window.__mivessoraHeroFrost?.getStats()));
}

test.describe('MIVESSORA Frosted-Glass Hero Reveal', () => {
  test('desktop render: no old raster image, SVG bottle under 6KB, pixel wipe clears & re-fogs, zero errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const cspViolations: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.addInitScript(() => {
      (window as unknown as { __cspViolations?: string[] }).__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
          `${e.violatedDirective}:${e.blockedURI}`,
        );
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?splash=0');
    await page.waitForFunction(() =>
      document.querySelector('[data-hero-root]')?.hasAttribute('data-animation-tier'),
    );
    expect(await page.evaluate(() => Boolean(window.__mivessoraHeroFrost?.getStats()))).toBe(false);

    // 1. Old hero raster images removed and single H1 visible immediately
    await expect(page.locator('img[src*="MIVESSORA-hero"]')).toHaveCount(0);
    const h1 = page.locator('h1');
    await expect(h1).toHaveCount(1);
    await expect(h1).toContainText('Clear the haze.');
    await expect(h1).toHaveCSS('opacity', '1');

    // Links + editorial details
    await expect(page.getByRole('link', { name: 'Shop Now' })).toHaveAttribute('href', '/products');
    const secondaryLink = page.getByRole('link', { name: 'Meet FashWash' });
    await expect(secondaryLink).toHaveAttribute('href', /^\/products\/.+/);
    await expect(page.getByText('Pure · Gentle · Radiant')).toBeVisible();
    await expect(
      page.getByText(
        'Thoughtful everyday skincare, made to leave your skin feeling calm, clean, and balanced.',
      ),
    ).toBeVisible();
    await expect(page.getByText('No. 01 — Face Wash')).toHaveCount(0);

    // Hand-built translucent SVG bottle under 6KB
    const bottle = page.getByRole('img', { name: 'MIVESSORA face wash bottle' });
    await expect(bottle).toBeVisible();
    const bottleSizeBytes = await bottle.evaluate((el) => new Blob([el.outerHTML]).size);
    expect(bottleSizeBytes).toBeLessThan(6144);

    // Canvases are aria-hidden
    const frostCanvas = page.locator('[data-hero-frost-canvas]');
    await expect(frostCanvas).toHaveAttribute('aria-hidden', 'true');

    // Load the interactive engine only after the visitor interacts with the hero.
    await initializeFrostEngineOnDemand(page);
    await page.waitForTimeout(1450);

    const hint = page.locator('[data-hero-hint]');
    if (await hint.count()) {
      await expect(hint).toHaveText('Move your cursor across the glass');
    }

    // 2. Canvas pixel test: sample fogged left/upper-center coordinate -> wipe across -> verify cleared -> wait ~7.5s -> verify re-fogged
    const heroBox = await page.locator('[data-hero-root]').boundingBox();
    expect(heroBox).toBeTruthy();
    const testX = Math.round((heroBox?.width ?? 1280) * 0.42);
    const testY = Math.round((heroBox?.height ?? 680) * 0.35);

    const alphaBefore = await page.evaluate(
      ({ x, y }) => window.__mivessoraHeroFrost?.sampleFrostAlpha(x, y) ?? null,
      { x: testX, y: testY },
    );
    expect(alphaBefore).not.toBeNull();
    expect(alphaBefore!).toBeGreaterThan(100);

    // Perform smooth diagonal cursor wipe passing through (testX, testY)
    const startClientX = heroBox!.x + testX - 90;
    const startClientY = heroBox!.y + testY + 45;
    const endClientX = heroBox!.x + testX + 90;
    const endClientY = heroBox!.y + testY - 45;
    await page.mouse.move(startClientX, startClientY);
    await page.mouse.move(heroBox!.x + testX, heroBox!.y + testY, { steps: 10 });
    await page.mouse.move(endClientX, endClientY, { steps: 10 });
    await page.waitForTimeout(80);

    const alphaAfterWipe = await page.evaluate(
      ({ x, y }) => window.__mivessoraHeroFrost?.sampleFrostAlpha(x, y) ?? null,
      { x: testX, y: testY },
    );
    expect(alphaAfterWipe).not.toBeNull();
    expect(alphaAfterWipe!).toBeLessThan(alphaBefore! - 40);

    // Hint fades after first real user interaction
    if (await hint.count()) {
      await expect(hint).toHaveCSS('opacity', '0');
    }

    // Verify frame scripting budget p95 < 8ms
    const statsAfterWipe = await page.evaluate(
      () => window.__mivessoraHeroFrost?.getStats() ?? null,
    );
    expect(statsAfterWipe?.p95FrameMs ?? 0).toBeLessThan(8);
    expect(statsAfterWipe?.activeDroplets ?? 0).toBeGreaterThanOrEqual(1);
    expect(statsAfterWipe?.activeDroplets ?? 0).toBeLessThanOrEqual(24);

    // Wait for running droplets & re-fogging (~7-10s total) and verify pixels converge back cleanly and rAF stops
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const s = window.__mivessoraHeroFrost?.getStats();
            return s ? { hasActiveClear: s.hasActiveClear, isRunning: s.isRunning } : null;
          }),
        { timeout: 13_000, intervals: [300] },
      )
      .toEqual({ hasActiveClear: false, isRunning: false });

    const alphaRefogged = await page.evaluate(
      ({ x, y }) => window.__mivessoraHeroFrost?.sampleFrostAlpha(x, y) ?? null,
      { x: testX, y: testY },
    );
    expect(alphaRefogged!).toBeGreaterThan(alphaAfterWipe! + 40);

    // 3. Keyboard focus fades frost overlay slightly for maximum legibility
    await page.getByRole('link', { name: 'Shop Now' }).focus();
    await expect(frostCanvas).toHaveCSS('opacity', '0.35');

    // 4. WCAG 2.1 AA Axe check on hero homepage
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    const capturedCsp = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    expect([...cspViolations, ...capturedCsp]).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('touch emulation: touch-action pan-y preserves scroll and drag wipes + tap creates ripple', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    try {
      await page.goto('/?splash=0');
      const hero = page.locator('[data-hero-root]');
      await expect(hero).toHaveCSS('touch-action', 'pan-y');

      await hero.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const clientX = rect.left + rect.width / 2;
        const clientY = rect.top + rect.height / 2;
        element.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerType: 'touch',
            clientX,
            clientY,
          }),
        );
        element.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerType: 'touch',
            clientX,
            clientY,
          }),
        );
      });
      await page.waitForFunction(() => Boolean(window.__mivessoraHeroFrost?.getStats()));
      await expect
        .poll(() =>
          page.evaluate(() => window.__mivessoraHeroFrost?.getStats()?.activeRipples ?? 0),
        )
        .toBeGreaterThan(0);
      await page.waitForTimeout(1400);

      const box = await hero.boundingBox();
      expect(box).toBeTruthy();
      const targetX = Math.round(box!.width * 0.5);
      const targetY = Math.round(box!.height * 0.65);

      const beforeAlpha = await page.evaluate(
        ({ x, y }) => window.__mivessoraHeroFrost?.sampleFrostAlpha(x, y) ?? null,
        { x: targetX, y: targetY },
      );

      // Dispatch touch pointer tap + drag cleanly
      await page.evaluate(
        ({ absX, absY }) => {
          const el = document.querySelector('[data-hero-root]')!;
          el.dispatchEvent(
            new PointerEvent('pointerdown', {
              bubbles: true,
              pointerType: 'touch',
              clientX: absX - 45,
              clientY: absY,
            }),
          );
          for (let step = 1; step <= 6; step += 1) {
            el.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                pointerType: 'touch',
                clientX: absX - 45 + step * 15,
                clientY: absY,
              }),
            );
          }
          el.dispatchEvent(
            new PointerEvent('pointerup', {
              bubbles: true,
              pointerType: 'touch',
              clientX: absX + 45,
              clientY: absY,
            }),
          );
        },
        { absX: box!.x + targetX, absY: box!.y + targetY },
      );

      await expect
        .poll(
          async () =>
            page.evaluate(
              ({ x, y }) => window.__mivessoraHeroFrost?.sampleFrostAlpha(x, y) ?? 255,
              { x: targetX, y: targetY },
            ),
          { timeout: 3000, intervals: [50] },
        )
        .toBeLessThan(beforeAlpha!);
      const stats = await page.evaluate(() => window.__mivessoraHeroFrost?.getStats() ?? null);
      expect((stats?.activeRipples ?? 0) >= 1 || (stats?.frameCount ?? 0) > 0).toBe(true);
    } finally {
      await context.close();
    }
  });

  test('reduced motion: static haze is shown without initializing canvas animation', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    try {
      await page.goto('/?splash=0');
      await expect(page.locator('[data-hero-root]')).toHaveAttribute('data-animation-tier', 'static');
      await expect(page.locator('[data-hero-css-haze]')).toBeVisible();
      await expect(page.locator('[data-hero-frost-canvas], [data-hero-overlay-canvas]')).toHaveCount(0);
      const engineStats = await page.evaluate(() => window.__mivessoraHeroFrost?.getStats() ?? null);
      expect(engineStats).toBeNull();
    } finally {
      await context.close();
    }
  });

  test('captures visual verification screenshots at 390, 768, 1280, and 1920 widths', async ({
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
    for (const vp of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/?splash=0');
      await initializeFrostEngineOnDemand(page);
      await page.waitForTimeout(1450);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow).toBe(false);
      await page.locator('[data-hero-root]').screenshot({
        path: path.join(SCREENSHOT_DIR, `hero-${vp.width}.png`),
      });
      if (vp.width === 1280) {
        // Swipe gently to trigger fresh edge droplets and crop 3x zoom around live drops
        await page.mouse.move(720, 480);
        await page.mouse.move(940, 340, { steps: 14 });
        await page.waitForTimeout(100);
        const dropCluster = await page.evaluate(() => {
          const c = document.querySelector<HTMLCanvasElement>('[data-hero-overlay-canvas]');
          if (!c) return { cx: 920, cy: 360 };
          const ctx = c.getContext('2d');
          if (!ctx) return { cx: 920, cy: 360 };
          const d = ctx.getImageData(0, 0, c.width, c.height).data;
          for (let y = 140; y < c.height - 80; y += 2) {
            for (let x = 680; x < c.width - 80; x += 2) {
              if (d[(y * c.width + x) * 4 + 3] > 60) {
                return {
                  cx: Math.max(90, Math.min(c.width - 90, x)),
                  cy: Math.max(90, Math.min(c.height - 90, y)),
                };
              }
            }
          }
          return { cx: 920, cy: 360 };
        });
        const fullBuf = await page.locator('[data-hero-root]').screenshot();
        await sharp(fullBuf)
          .extract({
            left: Math.max(0, dropCluster.cx - 90),
            top: Math.max(0, dropCluster.cy - 90),
            width: 180,
            height: 180,
          })
          .resize(540, 540, { kernel: 'nearest' })
          .png()
          .toFile(path.join(SCREENSHOT_DIR, 'after-droplets-3x.png'));
      }
    }
  });

  test('wordmark fits symmetrically inside viewport at 320, 390, 768, 1280, 1920, and 2560 widths', async ({
    page,
  }) => {
    for (const width of [320, 390, 768, 1280, 1920, 2560]) {
      const height = width <= 390 ? 844 : width === 768 ? 1024 : 900;
      await page.setViewportSize({ width, height });
      await page.goto('/?splash=0');
      await initializeFrostEngineOnDemand(page);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow).toBe(false);

      const activeSelector =
        width < 640 ? '[data-hero-wordmark="stacked"]' : '[data-hero-wordmark="wide"]';
      const svg = page.locator(activeSelector);
      await expect(svg).toBeVisible();

      const heroBox = await page.locator('[data-hero-root]').boundingBox();
      const box = await svg.boundingBox();
      expect(heroBox).toBeTruthy();
      expect(box).toBeTruthy();

      const minGutter = width < 768 ? 22 : 44;
      const leftGutter = box!.x;
      const rightGutter = width - (box!.x + box!.width);
      expect(leftGutter).toBeGreaterThanOrEqual(minGutter);
      expect(rightGutter).toBeGreaterThanOrEqual(minGutter);
      expect(Math.abs(leftGutter - rightGutter)).toBeLessThanOrEqual(4);
      expect(box!.height).toBeLessThanOrEqual(heroBox!.height * 0.4);
    }
  });

  test('fog achieves measurable CIE L* delta (>=18 outside bottle, >=10 on bottle) and WCAG >=4.5:1 text contrast', async ({
    page,
  }) => {
    const srgbToLin = (v: number) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    const rgbToLum = (r: number, g: number, b: number) =>
      0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
    const lumToLstar = (y: number) => (y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y);
    const wcagContrast = (lumA: number, lumB: number) =>
      (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);

    const readPixelL = (raw: Buffer, imgW: number, x: number, y: number) => {
      const idx = (y * imgW + x) * 4;
      const lum = rgbToLum(raw[idx], raw[idx + 1], raw[idx + 2]);
      return { r: raw[idx], g: raw[idx + 1], b: raw[idx + 2], lum, lStar: lumToLstar(lum) };
    };

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?splash=0');
    await initializeFrostEngineOnDemand(page);

    // Sample unwiped baseline right after mount (before 500ms auto-sweep triggers)
    const beforePng = await page.locator('[data-hero-root]').screenshot();
    const { data: beforeRaw, info } = await sharp(beforePng)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const cornerFog = readPixelL(beforeRaw, info.width, 40, 760);
    const outsideFog = readPixelL(beforeRaw, info.width, 540, 260);
    const bottleFog = readPixelL(beforeRaw, info.width, 945, 420);
    const textBgHeader = readPixelL(beforeRaw, info.width, 130, 200);
    const textBgBody = readPixelL(beforeRaw, info.width, 130, 460);

    // Wipe cleanly across outside spot (540, 260) and bottle spot (945, 420)
    await page.waitForTimeout(1450);
    await page.mouse.move(480, 260);
    await page.mouse.move(600, 260, { steps: 10 });
    await page.mouse.move(890, 420);
    await page.mouse.move(1000, 420, { steps: 10 });
    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            Math.max(
              window.__mivessoraHeroFrost?.sampleFrostAlpha(540, 260) ?? 255,
              window.__mivessoraHeroFrost?.sampleFrostAlpha(945, 420) ?? 255,
            ),
          ),
        { timeout: 3000, intervals: [50] },
      )
      .toBeLessThan(80);

    const afterPng = await page.locator('[data-hero-root]').screenshot();
    const { data: afterRaw } = await sharp(afterPng)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const outsideClear = readPixelL(afterRaw, info.width, 540, 260);
    const bottleClear = readPixelL(afterRaw, info.width, 945, 420);

    const dLOutside = outsideClear.lStar - outsideFog.lStar;
    const dLBottle = bottleClear.lStar - bottleFog.lStar;

    const headingLum = rgbToLum(22, 59, 102); // --heading #163B66
    const ratioHeadlineBg = wcagContrast(headingLum, textBgHeader.lum);
    const ratioBodyBg = wcagContrast(headingLum, textBgBody.lum);

    console.log(
      `Hero metrics: cornerL*=${cornerFog.lStar.toFixed(1)}, outsideFogL*=${outsideFog.lStar.toFixed(
        1,
      )}, outsideClearL*=${outsideClear.lStar.toFixed(1)}, dL_outside=${dLOutside.toFixed(
        1,
      )}, bottleFogL*=${bottleFog.lStar.toFixed(1)}, bottleClearL*=${bottleClear.lStar.toFixed(
        1,
      )}, dL_bottle=${dLBottle.toFixed(1)}, contrastHeadline=${ratioHeadlineBg.toFixed(
        2,
      )}, contrastBody=${ratioBodyBg.toFixed(2)}`,
    );

    expect(cornerFog.lStar).toBeGreaterThanOrEqual(66);
    expect(cornerFog.lStar).toBeLessThanOrEqual(77);
    expect(dLOutside).toBeGreaterThanOrEqual(18);
    expect(dLBottle).toBeGreaterThanOrEqual(10);
    expect(ratioHeadlineBg).toBeGreaterThanOrEqual(4.5);
    expect(ratioBodyBg).toBeGreaterThanOrEqual(4.5);
  });
});
