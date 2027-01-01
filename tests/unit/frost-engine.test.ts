import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CLEAR_DECAY_MS,
  MAX_DROPLETS,
  MAX_RIPPLES,
  computeBrushRadius,
  computeWobbleOffset,
  createDropletPool,
  createRipplePool,
  getTeardropHalfWidthAtNormalizedY,
  parseCssColorToRgb,
  rasterizeTeardropSpriteSample,
  stepDecayAlphaBuffer,
} from '@/lib/hero/frost-engine';
import { resolveHeroAnimationTier } from '@/lib/hero/animation-tier';

describe('MIVESSORA frosted-glass engine helpers', () => {
  it('selects animation tiers from device capability and user data/motion preferences', () => {
    expect(resolveHeroAnimationTier({
      hardwareConcurrency: 8,
      saveData: false,
      reducedData: false,
      reducedMotion: false,
    })).toBe('full');
    expect(resolveHeroAnimationTier({
      hardwareConcurrency: 4,
      saveData: false,
      reducedData: false,
      reducedMotion: false,
    })).toBe('lite');

    for (const constrained of [
      { hardwareConcurrency: 2 },
      { deviceMemory: 2 },
      { saveData: true },
      { reducedData: true },
      { reducedMotion: true },
    ]) {
      expect(resolveHeroAnimationTier({
        ...constrained,
        saveData: constrained.saveData ?? false,
        reducedData: constrained.reducedData ?? false,
        reducedMotion: constrained.reducedMotion ?? false,
      })).toBe('static');
    }
  });

  it('parses CSS rgb/rgba/hex token values into normalized RGB tuples', () => {
    const fallback = { r: 255, g: 255, b: 255 };
    expect(parseCssColorToRgb('#E4F5FB', fallback)).toEqual({ r: 228, g: 245, b: 251 });
    expect(parseCssColorToRgb('rgb(36, 87, 230)', fallback)).toEqual({ r: 36, g: 87, b: 230 });
    expect(parseCssColorToRgb('rgba(0, 199, 230, 0.3)', fallback)).toEqual({ r: 0, g: 199, b: 230 });
    expect(parseCssColorToRgb('', fallback)).toEqual(fallback);
  });

  it('scales brush radius smoothly with pointer speed and widens on mobile', () => {
    const slowDesktop = computeBrushRadius(0, false);
    const fastDesktop = computeBrushRadius(2.0, false);
    const slowMobile = computeBrushRadius(0, true);
    const fastMobile = computeBrushRadius(2.0, true);

    expect(fastDesktop).toBeGreaterThan(slowDesktop);
    expect(slowMobile).toBeGreaterThan(slowDesktop);
    expect(fastMobile).toBeGreaterThan(fastDesktop);
  });

  it('varies organic wobble across distance without staying constant', () => {
    const w1 = computeWobbleOffset(0);
    const w2 = computeWobbleOffset(25);
    const w3 = computeWobbleOffset(55);
    expect(new Set([w1.toFixed(3), w2.toFixed(3), w3.toFixed(3)]).size).toBe(3);
  });

  it('decays 8-bit clear-map alpha cleanly to exact zero with zero rounding ghosts', () => {
    // Include tiny residual alphas (1, 2, 3, 4) that naive multiplicative fades leave stuck forever
    const data = new Uint8ClampedArray([
      255, 255, 255, 255,
      255, 255, 255, 4,
      255, 255, 255, 2,
      255, 255, 255, 1,
    ]);

    let hasRemaining = true;
    let ticks = 0;
    const dtPerTick = 100;
    const stepPerTick = Math.max(1, Math.round((dtPerTick * 255) / DEFAULT_CLEAR_DECAY_MS));

    while (hasRemaining && ticks < 200) {
      hasRemaining = stepDecayAlphaBuffer(data, stepPerTick);
      ticks += 1;
    }

    expect(hasRemaining).toBe(false);
    expect(data[3]).toBe(0);
    expect(data[7]).toBe(0);
    expect(data[11]).toBe(0);
    expect(data[15]).toBe(0);
  });

  it('pre-allocates fixed droplet (22) and ripple (3) pools cleanly', () => {
    const droplets = createDropletPool();
    const ripples = createRipplePool();
    expect(droplets).toHaveLength(MAX_DROPLETS);
    expect(ripples).toHaveLength(MAX_RIPPLES);
    expect(droplets.every((d) => d.active === false)).toBe(true);
    expect(ripples.every((r) => r.active === false)).toBe(true);
  });

  it('teardrop droplet sprite has opaque center pixel and pointed tip (width@20% <= 40% width@80%)', () => {
    const { width, height, data } = rasterizeTeardropSpriteSample(24);
    const cx = Math.floor(width / 2);
    const cy = Math.floor(height / 2);
    const centerAlpha = data[(cy * width + cx) * 4 + 3];
    expect(centerAlpha).toBeGreaterThanOrEqual(200);

    const measureRowOpaqueWidth = (yRow: number): number => {
      let minX = width;
      let maxX = -1;
      for (let x = 0; x < width; x += 1) {
        if (data[(yRow * width + x) * 4 + 3] > 32) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
      return maxX >= minX ? maxX - minX + 1 : 0;
    };

    const row20 = Math.round(height * 0.2);
    const row80 = Math.round(height * 0.8);
    const w20 = measureRowOpaqueWidth(row20);
    const w80 = measureRowOpaqueWidth(row80);

    expect(w20).toBeGreaterThan(0);
    expect(w80).toBeGreaterThan(w20);
    expect(w20 / w80).toBeLessThanOrEqual(0.4);
    expect(getTeardropHalfWidthAtNormalizedY(-0.6)).toBeLessThanOrEqual(
      getTeardropHalfWidthAtNormalizedY(0.55) * 0.4,
    );
  });
});
