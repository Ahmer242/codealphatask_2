import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { SPLASH_INIT_SCRIPT } from '@/components/splash/splash-script';
import { SPLASH_MILESTONE_WEIGHTS } from '@/components/splash/SplashController';

describe('Splash architecture budgets and milestone weights', () => {
  it('inline head script is strictly below 1.5KB (1536 bytes)', () => {
    const bytes = Buffer.byteLength(SPLASH_INIT_SCRIPT, 'utf8');
    expect(bytes).toBeGreaterThan(200);
    expect(bytes).toBeLessThan(1536);
  });

  it('splash script does not contain closing </script tag injection risk', () => {
    expect(SPLASH_INIT_SCRIPT.toLowerCase()).not.toContain('</script');
  });

  it('milestone weights sum cleanly to 100', () => {
    const total = Object.values(SPLASH_MILESTONE_WEIGHTS).reduce((acc, n) => acc + n, 0);
    expect(total).toBe(100);
  });

  it('total gzipped static splash payload (script + css + shared svg source) stays lean', () => {
    const root = process.cwd();
    const css = fs.readFileSync(path.join(root, 'components/splash/splash.css'), 'utf8');
    const svgSource = fs.readFileSync(path.join(root, 'components/shared/BottleSvg.tsx'), 'utf8');
    const gzBytes = zlib.gzipSync(
      Buffer.from(`${SPLASH_INIT_SCRIPT}\n${css}\n${svgSource}`, 'utf8'),
    ).byteLength;

    // Prompt requirement: total splash (HTML + CSS + inline script + bottle artwork) < 6KB gzipped
    expect(gzBytes).toBeLessThan(6144);
  });
});
