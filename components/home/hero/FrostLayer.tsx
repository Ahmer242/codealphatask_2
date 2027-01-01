'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FrostEngine, FrostStatsSnapshot } from '@/lib/hero/frost-engine';
import { resolveHeroAnimationTier } from '@/lib/hero/animation-tier';
import { REST_DWELL_MS } from '@/lib/hero/constants';

declare global {
  interface Window {
    __mivessoraHeroFrost?: {
      getStats: () => FrostStatsSnapshot | null;
      sampleFrostAlpha: (cssX: number, cssY: number) => number | null;
    };
    __mivessoraHeroReady?: boolean;
  }
}

function subscribeHighContrast(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const m1 = window.matchMedia('(prefers-contrast: more)');
  const m2 = window.matchMedia('(forced-colors: active)');
  m1.addEventListener('change', cb);
  m2.addEventListener('change', cb);
  return () => {
    m1.removeEventListener('change', cb);
    m2.removeEventListener('change', cb);
  };
}

function getHighContrastSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(prefers-contrast: more)').matches ||
    window.matchMedia('(forced-colors: active)').matches
  );
}

function getHighContrastServerSnapshot(): boolean {
  return false;
}

export default function FrostLayer() {
  const frostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<FrostEngine | null>(null);

  const highContrastDisabled = useSyncExternalStore(
    subscribeHighContrast,
    getHighContrastSnapshot,
    getHighContrastServerSnapshot,
  );
  const [canvasReady, setCanvasReady] = useState(false);
  const [staticMode, setStaticMode] = useState(false);
  const [hintMode, setHintMode] = useState<'none' | 'desktop' | 'touch'>('none');
  const [hintDismissed, setHintDismissed] = useState(false);
  const [keyboardFocused, setKeyboardFocused] = useState(false);

  useEffect(() => {
    if (highContrastDisabled) return;

    const frostCanvas = frostCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    const heroRoot = frostCanvas?.closest<HTMLElement>('[data-hero-root]');
    if (!frostCanvas || !overlayCanvas || !heroRoot) return;

    const markHeroReady = () => {
      window.__mivessoraHeroReady = true;
      window.dispatchEvent(new CustomEvent('mvs:hero-ready'));
    };
    markHeroReady();

    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarsePointerMq = window.matchMedia('(pointer: coarse)');
    const reducedData = window.matchMedia('(prefers-reduced-data: reduce)').matches;
    const browserNavigator = window.navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    const animationTier = resolveHeroAnimationTier({
      hardwareConcurrency: browserNavigator.hardwareConcurrency,
      deviceMemory: browserNavigator.deviceMemory,
      saveData: browserNavigator.connection?.saveData ?? false,
      reducedData,
      reducedMotion: motionMq.matches,
    });
    heroRoot.dataset.animationTier = animationTier;
    if (animationTier === 'static') {
      const staticModeRaf = window.requestAnimationFrame(() => setStaticMode(true));
      return () => window.cancelAnimationFrame(staticModeRaf);
    }

    let sweepTimer: number | null = null;
    let dwellTimer: number | null = null;
    let focusRaf = 0;
    let splashDoneHandler: (() => void) | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let intersectionObserver: IntersectionObserver | null = null;
    let disposed = false;
    let engineRequested = false;

    let pointerActive = false;
    let pointerDownAt = 0;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastMoveMs = 0;
    let pendingTouchRipple: { x: number; y: number } | null = null;

    const mountEngine = () => {
      if (disposed || engineRequested) return;
      engineRequested = true;

      void import('@/lib/hero/frost-engine')
        .then(({ FrostEngine, resolveFrostPaletteFromElement }) => {
          if (disposed) return;

          const rect = heroRoot.getBoundingClientRect();
          const engine = new FrostEngine({
            frostCanvas,
            overlayCanvas,
            palette: resolveFrostPaletteFromElement(heroRoot),
            reducedMotion: motionMq.matches,
            isMobile: rect.width < 768,
            tier: animationTier,
            onAutoSweepComplete: () => {
              if (!motionMq.matches) {
                setHintMode(coarsePointerMq.matches ? 'touch' : 'desktop');
              }
            },
            onTierChange: (tier) => {
              heroRoot.dataset.animationTier = tier;
            },
          });
          engineRef.current = engine;
          engine.resize(rect.width, rect.height, window.devicePixelRatio || 1);
          setCanvasReady(true);
          const touchRipple = pendingTouchRipple;
          pendingTouchRipple = null;
          if (touchRipple && !motionMq.matches) {
            engine.triggerRipple(touchRipple.x, touchRipple.y);
          }

          window.__mivessoraHeroFrost = {
            getStats: () => engineRef.current?.getStats() ?? null,
            sampleFrostAlpha: (cssX: number, cssY: number) => {
              const canvas = frostCanvasRef.current;
              const ctx = canvas?.getContext('2d');
              const cw = heroRoot.clientWidth;
              const ch = heroRoot.clientHeight;
              if (!canvas || !ctx || cw <= 0 || ch <= 0) return null;
              const dpr = canvas.width / cw;
              const px = Math.min(canvas.width - 1, Math.max(0, Math.round(cssX * dpr)));
              const py = Math.min(canvas.height - 1, Math.max(0, Math.round(cssY * dpr)));
              return ctx.getImageData(px, py, 1, 1).data[3];
            },
          };

          const scheduleSweep = () => {
            if (motionMq.matches) return;
            sweepTimer = window.setTimeout(() => {
              engineRef.current?.startAutoSweep();
            }, 500);
          };

          const splashState = document.documentElement.dataset.splash;
          const splashPhase = document.documentElement.dataset.splashPhase;
          const splashActive =
            (splashState === 'on' || splashState === 'pending') && splashPhase !== 'done';

          if (splashActive) {
            splashDoneHandler = () => {
              splashDoneHandler = null;
              if (!motionMq.matches) {
                engineRef.current?.startAutoSweep();
              }
            };
            window.addEventListener('mvs:splash-done', splashDoneHandler, { once: true });
          } else {
            scheduleSweep();
          }

          resizeObserver = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const { width, height } = entry.contentRect;
            engineRef.current?.resize(width, height, window.devicePixelRatio || 1);
          });
          resizeObserver.observe(heroRoot);

          intersectionObserver = new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (entry) {
                engineRef.current?.setViewportVisibility(entry.isIntersecting);
              }
            },
            { threshold: 0.05 },
          );
          intersectionObserver.observe(heroRoot);
        })
        .catch((error: unknown) => {
          if (disposed) return;
          console.error('[FrostLayer] Failed to load the hero animation engine.', error);
        });
    };

    const scheduleDwellRipple = (cssX: number, cssY: number) => {
      if (dwellTimer !== null) {
        window.clearTimeout(dwellTimer);
      }
      if (motionMq.matches || highContrastDisabled) return;
      dwellTimer = window.setTimeout(() => {
        engineRef.current?.triggerRipple(cssX, cssY);
      }, REST_DWELL_MS);
    };

    const dismissHint = () => {
      setHintDismissed(true);
    };

    const toLocalCoords = (event: PointerEvent) => {
      const rect = heroRoot.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!engineRef.current) {
        const { x, y } = toLocalCoords(event);
        pointerActive = true;
        pointerDownAt = performance.now();
        pointerDownX = x;
        pointerDownY = y;
        lastX = x;
        lastY = y;
        lastMoveMs = pointerDownAt;
        if (event.pointerType === 'touch') {
          pendingTouchRipple = { x, y };
        }
        mountEngine();
        return;
      }
      const { x, y } = toLocalCoords(event);
      pointerActive = true;
      pointerDownAt = performance.now();
      pointerDownX = x;
      pointerDownY = y;
      lastX = x;
      lastY = y;
      lastMoveMs = pointerDownAt;
      dismissHint();

      if (event.pointerType === 'touch') {
        engineRef.current.triggerRipple(x, y);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!engineRef.current) {
        if (event.pointerType === 'touch' && !pointerActive) return;
        mountEngine();
        const { x, y } = toLocalCoords(event);
        lastX = x;
        lastY = y;
        lastMoveMs = performance.now();
        return;
      }
      // Ignore hover moves over touch without active press, wipe freely on desktop mouse/pen hover
      if (event.pointerType === 'touch' && !pointerActive) return;

      const { x, y } = toLocalCoords(event);
      const now = performance.now();
      if (!lastMoveMs) {
        lastX = x;
        lastY = y;
        lastMoveMs = now;
      }
      engineRef.current.wipeSegment(lastX, lastY, x, y, now - lastMoveMs, true);
      lastX = x;
      lastY = y;
      lastMoveMs = now;
      dismissHint();
      scheduleDwellRipple(x, y);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!engineRef.current) {
        pointerActive = false;
        return;
      }
      const { x, y } = toLocalCoords(event);
      const elapsed = performance.now() - pointerDownAt;
      const moved = Math.hypot(x - pointerDownX, y - pointerDownY);
      if (elapsed < 280 && moved < 12) {
        engineRef.current.triggerRipple(x, y);
      }
      pointerActive = false;
    };

    const onPointerLeave = () => {
      pointerActive = false;
      lastMoveMs = 0;
      if (dwellTimer !== null) {
        window.clearTimeout(dwellTimer);
        dwellTimer = null;
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.matches(':focus-visible') || target.tagName === 'A' || target.tagName === 'BUTTON')) {
        mountEngine();
        setKeyboardFocused(true);
      }
    };

    const onFocusOut = () => {
      focusRaf = window.requestAnimationFrame(() => {
        if (!heroRoot.contains(document.activeElement)) {
          setKeyboardFocused(false);
        }
      });
    };

    const onVisibilityChange = () => {
      engineRef.current?.handleVisibilityChange(document.hidden);
    };

    const onMotionChange = () => {
      engineRef.current?.setReducedMotion(motionMq.matches);
    };

    heroRoot.addEventListener('pointerdown', onPointerDown, { passive: true });
    heroRoot.addEventListener('pointermove', onPointerMove, { passive: true });
    heroRoot.addEventListener('pointerup', onPointerUp, { passive: true });
    heroRoot.addEventListener('pointerleave', onPointerLeave, { passive: true });
    heroRoot.addEventListener('focusin', onFocusIn);
    heroRoot.addEventListener('focusout', onFocusOut);
    heroRoot.addEventListener('keydown', mountEngine);
    document.addEventListener('visibilitychange', onVisibilityChange);
    motionMq.addEventListener('change', onMotionChange);

    return () => {
      disposed = true;
      if (sweepTimer !== null) window.clearTimeout(sweepTimer);
      if (dwellTimer !== null) window.clearTimeout(dwellTimer);
      if (focusRaf !== 0) window.cancelAnimationFrame(focusRaf);
      if (splashDoneHandler !== null) {
        window.removeEventListener('mvs:splash-done', splashDoneHandler);
        splashDoneHandler = null;
      }
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      engineRef.current?.destroy();
      engineRef.current = null;
      delete window.__mivessoraHeroFrost;
      delete heroRoot.dataset.animationTier;

      heroRoot.removeEventListener('pointerdown', onPointerDown);
      heroRoot.removeEventListener('pointermove', onPointerMove);
      heroRoot.removeEventListener('pointerup', onPointerUp);
      heroRoot.removeEventListener('pointerleave', onPointerLeave);
      heroRoot.removeEventListener('focusin', onFocusIn);
      heroRoot.removeEventListener('focusout', onFocusOut);
      heroRoot.removeEventListener('keydown', mountEngine);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      motionMq.removeEventListener('change', onMotionChange);
    };
  }, [highContrastDisabled]);

  if (highContrastDisabled) {
    return null;
  }

  return (
    <>
      {/* Pre-hydration CSS frost haze that cross-fades cleanly with canvas without flash */}
      <div
        aria-hidden="true"
        data-hero-css-haze
        className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-300 ${
          canvasReady ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          background:
            'radial-gradient(ellipse 38% 52% at 73% 50%, color-mix(in srgb, var(--glacier-blue) 42%, transparent), color-mix(in srgb, color-mix(in srgb, var(--silver) 62%, var(--heading) 38%) 72%, transparent) 72%)',
        }}
      />

      {/* Interactive condensation layer */}
      {!staticMode ? (
        <canvas
          ref={frostCanvasRef}
          aria-hidden="true"
          data-hero-frost-canvas
          className={`pointer-events-none absolute inset-0 z-20 h-full w-full transition-opacity duration-300 ${
            keyboardFocused ? 'opacity-35' : 'opacity-100'
          }`}
        />
      ) : null}

      {!staticMode ? (
        <canvas
          ref={overlayCanvasRef}
          aria-hidden="true"
          data-hero-overlay-canvas
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        />
      ) : null}

      {/* Subtle instructional hint positioned clear of navbar & eyebrow copy across mobile/desktop */}
      {hintMode !== 'none' ? (
        <p
          data-hero-hint
          className={`pointer-events-none absolute bottom-4 inset-x-4 text-center z-30 text-xs font-medium tracking-wide text-[var(--heading)] transition-opacity duration-500 motion-reduce:hidden md:inset-x-auto md:bottom-auto md:top-[122px] md:right-8 md:text-right ${
            hintDismissed ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {hintMode === 'touch'
            ? 'Drag across the glass'
            : 'Move your cursor across the glass'}
        </p>
      ) : null}
    </>
  );
}
