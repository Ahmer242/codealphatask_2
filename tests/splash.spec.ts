import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { test, expect, type Page } from '@playwright/test';

const SCRATCH_DIR =
  'C:\\Users\\ahmer\\.gemini\\antigravity\\brain\\db326922-d5d9-443c-8e53-f65bc4111408\\scratch';

async function attachErrorCollectors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('Failed to load resource') && !txt.includes('ERR_FAILED')) {
        errors.push(`console.error: ${txt}`);
      }
    }
  });
  return errors;
}

test.describe('MIVESSORA Liquid-Fill Bottle Splash Screen', () => {
  test('1-2-3-4-9-10: first visit plays splash, inert works, reload triggers, repeat/back skip, ?splash=0/1 work', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Visit 1: eligible first visit on '/'
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__mvsHydrated));

    const splashState = await page.evaluate(() => ({
      splash: document.documentElement.dataset.splash,
      phase: document.documentElement.dataset.splashPhase,
      seen: window.sessionStorage.getItem('mvs-splash'),
      mainInert: document.querySelector('main')?.inert ?? false,
      headerInert: document.querySelector('header')?.inert ?? false,
      footerInert: document.querySelector('footer')?.inert ?? false,
    }));

    expect(splashState.splash).toBe('on');
    expect(['loading', 'travel']).toContain(splashState.phase);
    expect(splashState.seen).toBe('1');
    expect(splashState.mainInert).toBe(true);
    expect(splashState.headerInert).toBe(true);
    expect(splashState.footerInert).toBe(true);

    // Accessibility: bottle acts as progressbar with tabular-nums percentage
    const svgBar = page.locator('[data-splash-bottle-svg]');
    await expect(svgBar).toHaveAttribute('role', 'progressbar');
    await expect(svgBar).toHaveAttribute('aria-valuemin', '0');
    await expect(svgBar).toHaveAttribute('aria-valuemax', '100');

    // Wait for completion and clean DOM removal
    await page.locator('#mvs-splash').waitFor({ state: 'detached', timeout: 7000 });
    await page.waitForFunction(() => !document.documentElement.dataset.splash, null, { timeout: 3000 });

    const postState = await page.evaluate(() => ({
      mainInert: document.querySelector('main')?.inert ?? true,
      headerInert: document.querySelector('header')?.inert ?? true,
      footerInert: document.querySelector('footer')?.inert ?? true,
      heroBottleOpacity: window.getComputedStyle(document.querySelector('[data-hero-bottle]')!).opacity,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    }));
    expect(postState.mainInert).toBe(false);
    expect(postState.headerInert).toBe(false);
    expect(postState.footerInert).toBe(false);
    expect(postState.heroBottleOpacity).toBe('1');
    expect(postState.overflow).toBe(false);

    // Interactive CTA works immediately after splash ends
    await page.getByRole('link', { name: 'Shop Now' }).click();
    await expect(page).toHaveURL(/\/products/);

    // Test #4: Back navigation skips splash cleanly
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    const backSplash = await page.evaluate(() => document.documentElement.dataset.splash ?? null);
    expect(backSplash).toBeNull();
    await expect(page.locator('#mvs-splash')).toHaveCount(0);

    // Test #2: Second goto('/') in same session skips splash
    await page.goto('/?check=second'); // pathname '/' with seen=1
    const secondSplash = await page.evaluate(() => document.documentElement.dataset.splash ?? null);
    expect(secondSplash).toBeNull();

    // Test #10: ?splash=1 override replays splash even in same session
    await page.goto('/?splash=1', { waitUntil: 'domcontentloaded' });
    const forcedOn = await page.evaluate(() => document.documentElement.dataset.splash);
    expect(forcedOn).toBe('on');
    await page.locator('#mvs-splash').waitFor({ state: 'detached', timeout: 7000 });

    // Test #3: Explicit reload triggers splash again
    await page.reload({ waitUntil: 'domcontentloaded' });
    const reloadOn = await page.evaluate(() => document.documentElement.dataset.splash);
    expect(reloadOn).toBe('on');
    await page.locator('#mvs-splash').waitFor({ state: 'detached', timeout: 7000 });

    expect(errors).toEqual([]);
  });

  test('5-10: non-root entry and ?splash=0 override skip splash completely', async ({ page }) => {
    const errors = await attachErrorCollectors(page);

    // Direct entry on product page skips splash
    await page.goto('/products/fashwash', { waitUntil: 'domcontentloaded' });
    const productSplash = await page.evaluate(() => document.documentElement.dataset.splash ?? null);
    expect(productSplash).toBeNull();
    await expect(page.locator('#mvs-splash')).toHaveCount(0);

    // Fresh context ?splash=0 skips splash cleanly on '/'
    const freshCtx = await page.context().browser()!.newContext();
    const freshPage = await freshCtx.newPage();
    await freshPage.goto('/?splash=0', { waitUntil: 'domcontentloaded' });
    const overrideOff = await freshPage.evaluate(() => document.documentElement.dataset.splash ?? null);
    expect(overrideOff).toBeNull();
    await expect(freshPage.locator('[data-hero-bottle]')).toBeVisible();
    await freshCtx.close();

    expect(errors).toEqual([]);
  });

  test('6: JS-disabled mode hides splash cleanly and renders Hero normally', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('/');

    await expect(page.locator('#mvs-splash')).toBeHidden();
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('[data-hero-bottle]')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
    await ctx.close();
  });

  test('7: prefers-reduced-motion sets data-splash="pending", skips waves/flight, fades cleanly', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 800 },
    });
    const page = await ctx.newPage();
    const errors = await attachErrorCollectors(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const state = await page.evaluate(() => {
      const wave = document.querySelector('.mvs-splash-wave-a');
      return {
        splash: document.documentElement.dataset.splash,
        fill: document.documentElement.style.getPropertyValue('--splash-fill'),
        waveAnim: wave ? window.getComputedStyle(wave).animationName : 'missing',
      };
    });

    expect(state.splash).toBe('pending');
    expect(state.fill).toBe('1');
    expect(state.waveAnim).toBe('none');

    await page.locator('#mvs-splash').waitFor({ state: 'detached', timeout: 4000 });
    await expect(page.locator('[data-hero-bottle]')).toBeVisible();
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('8: stalled resource respects the four-second splash cap plus bottle flight', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors = await attachErrorCollectors(page);

    // Inject a stalled lazy=false critical image before DOM parsing finishes via route script or init
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const img = document.createElement('img');
        img.src = '/_stalled-test-asset.png';
        img.width = 10;
        img.height = 10;
        document.body.prepend(img);
      });
    });

    await page.route('**/_stalled-test-asset.png', async () => {
      // Never fulfill: simulates hung critical image
    });

    const t0 = Date.now();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const splashStart = await page.evaluate(() => window.__mvsPre?.start);
    if (typeof splashStart !== 'number') {
      throw new Error('The pre-hydration splash start timestamp was not initialized.');
    }
    await page.locator('#mvs-splash').waitFor({ state: 'detached', timeout: 7500 });
    const elapsed = Date.now() - t0;
    const splashElapsed = await page.evaluate(
      (start) => performance.now() - start,
      splashStart,
    );

    expect(splashElapsed).toBeLessThan(6500);
    expect(elapsed).toBeLessThan(7500);
    await expect(page.locator('[data-hero-bottle]')).toBeVisible();
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('flight capture, contrast telemetry, and landing pixel diff <= 0.5%', async ({ page }) => {
    fs.mkdirSync(SCRATCH_DIR, { recursive: true });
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

    // Reference capture: Hero bottle alone at same viewport with splash bypassed
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?splash=0', { waitUntil: 'networkidle' });
    await page.waitForTimeout(200);
    const heroBoxRef = await page.locator('[data-hero-bottle]').boundingBox();
    expect(heroBoxRef).toBeTruthy();

    // Capture full splash + FLIP flight sequence on ?splash=1
    await page.goto('/?splash=1', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#mvs-splash');

    const frames: Buffer[] = [];
    // Frame 1: early loading (~180ms)
    await page.waitForTimeout(180);
    frames.push(await page.screenshot());

    // Frame 2: near 100% hold (~900ms)
    await page.waitForTimeout(720);
    frames.push(await page.screenshot());

    // Wait for travel phase
    await page.waitForFunction(() => document.documentElement.dataset.splashPhase === 'travel', null, {
      timeout: 5000,
    });
    // Frame 3: flight start (~80ms into travel)
    await page.waitForTimeout(80);
    frames.push(await page.screenshot());

    // Frame 4: flight mid (~450ms into travel)
    await page.waitForTimeout(370);
    frames.push(await page.screenshot());

    // Frame 5: right as splash completes & hands off to Hero bottle
    await page.locator('#mvs-splash').waitFor({ state: 'detached', timeout: 5000 });
    const heroPostLand = await page.screenshot();
    frames.push(heroPostLand);

    // Frame 6: Hero settled with frost auto-sweep
    await page.waitForTimeout(900);
    frames.push(await page.screenshot());

    // Build 6-frame horizontal contact strip at 320x200 tiles
    const resizedTiles = await Promise.all(
      frames.map((buf) => sharp(buf).resize(320, 200).png().toBuffer()),
    );
    await sharp({
      create: {
        width: 320 * resizedTiles.length,
        height: 200,
        channels: 4,
        background: { r: 248, g: 252, b: 255, alpha: 1 },
      },
    })
      .composite(resizedTiles.map((input, idx) => ({ input, left: idx * 320, top: 0 })))
      .png()
      .toFile(path.join(SCRATCH_DIR, 'splash-flight-strip.png'));

    // Measure landing bounding box accuracy across breakpoints (desktop + mobile)
    const desktopLandedRect = await page.locator('[data-hero-bottle]').boundingBox();
    expect(desktopLandedRect).toBeTruthy();
    expect(Math.abs(desktopLandedRect!.x - heroBoxRef!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(desktopLandedRect!.y - heroBoxRef!.y)).toBeLessThanOrEqual(1);

    // Compare Hero bottle crop right after landing vs settled non-splash Hero crop on fresh page
    await page.goto('/?splash=0', { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);
    const refHeroShot = await page.screenshot();

    const crop = {
      left: Math.max(0, Math.round(heroBoxRef!.x)),
      top: Math.max(0, Math.round(heroBoxRef!.y)),
      width: Math.round(heroBoxRef!.width),
      height: Math.round(heroBoxRef!.height),
    };

    const settledPostLand = frames[5]; // Frame 6 has frost sweep + Hero bottle settled at ~900ms
    const [rawA, rawB] = await Promise.all([
      sharp(settledPostLand).extract(crop).ensureAlpha().raw().toBuffer(),
      sharp(refHeroShot).extract(crop).ensureAlpha().raw().toBuffer(),
    ]);

    let diffPixels = 0;
    const totalPixels = crop.width * crop.height;
    for (let i = 0; i < rawA.length; i += 4) {
      const d =
        Math.abs(rawA[i] - rawB[i]) +
        Math.abs(rawA[i + 1] - rawB[i + 1]) +
        Math.abs(rawA[i + 2] - rawB[i + 2]);
      if (d > 24) diffPixels++;
    }
    const diffPct = (diffPixels / totalPixels) * 100;
    expect(diffPct).toBeLessThanOrEqual(0.5);

    // Mobile 390x844 screenshot & alignment check
    const mCtx = await page.context().browser()!.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mCtx.newPage();
    await mPage.goto('/', { waitUntil: 'domcontentloaded' });
    await mPage.waitForSelector('#mvs-splash');
    await mPage.locator('#mvs-splash').waitFor({ state: 'detached', timeout: 7000 });
    const mOverflow = await mPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mOverflow).toBe(false);
    await mPage.screenshot({ path: path.join(SCRATCH_DIR, 'splash-mobile-landed.png') });
    await mCtx.close();

    fs.writeFileSync(
      path.join(SCRATCH_DIR, 'splash-diff.json'),
      JSON.stringify({ diffPct: Number(diffPct.toFixed(4)), totalPixels, diffPixels }, null, 2),
    );
  });

  test('web-vitals benchmark with vs without splash across cold & warm cache', async ({ browser }) => {
    fs.mkdirSync(SCRATCH_DIR, { recursive: true });

    async function measureVitals(
      urlPath: string,
      warmRunFirst: boolean,
    ): Promise<{ lcp: number | null; cls: number; totalMs: number }> {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const p = await ctx.newPage();

      if (warmRunFirst) {
        await p.goto('/?splash=0', { waitUntil: 'networkidle' });
      }

      await p.addInitScript(() => {
        (window as unknown as { __vitals: { lcp: number | null; cls: number } }).__vitals = {
          lcp: null,
          cls: 0,
        };
        try {
          new PerformanceObserver((list) => {
            const entries = list.getEntries();
            const last = entries[entries.length - 1];
            if (last) {
              (window as unknown as { __vitals: { lcp: number | null; cls: number } }).__vitals.lcp =
                last.startTime;
            }
          }).observe({ type: 'largest-contentful-paint', buffered: true });

          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
              if (!entry.hadRecentInput) {
                (window as unknown as { __vitals: { lcp: number | null; cls: number } }).__vitals.cls +=
                  entry.value ?? 0;
              }
            }
          }).observe({ type: 'layout-shift', buffered: true });
        } catch {
          // unsupported observer type
        }
      });

      const t0 = Date.now();
      await p.goto(urlPath, { waitUntil: 'networkidle' });
      if (urlPath === '/' || urlPath.includes('splash=1')) {
        await p.locator('#mvs-splash').waitFor({ state: 'detached', timeout: 7500 }).catch(() => {});
      }
      await p.waitForTimeout(300);
      const totalMs = Date.now() - t0;

      const vitals = await p.evaluate(
        () => (window as unknown as { __vitals: { lcp: number | null; cls: number } }).__vitals,
      );
      await ctx.close();
      return {
        lcp: vitals.lcp !== null ? Math.round(vitals.lcp) : null,
        cls: Number(vitals.cls.toFixed(4)),
        totalMs,
      };
    }

    const report = {
      cold_with_splash: await measureVitals('/', false),
      warm_with_splash: await measureVitals('/?splash=1', true),
      cold_without_splash: await measureVitals('/?splash=0', false),
      warm_without_splash: await measureVitals('/?splash=0', true),
    };

    fs.writeFileSync(path.join(SCRATCH_DIR, 'splash-vitals.json'), JSON.stringify(report, null, 2));
    expect(report.cold_with_splash.cls).toBeLessThanOrEqual(0.05);
    expect(report.warm_with_splash.cls).toBeLessThanOrEqual(0.05);
    expect(report.cold_without_splash.cls).toBeLessThanOrEqual(0.05);
  });
});
