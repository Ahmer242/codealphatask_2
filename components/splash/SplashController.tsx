'use client';

import { Component, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import BottleSvg from '@/components/shared/BottleSvg';

interface SplashErrorBoundaryProps {
  onRecover: () => void;
  children: ReactNode;
}

interface SplashErrorBoundaryState {
  hasError: boolean;
}

class SplashErrorBoundary extends Component<SplashErrorBoundaryProps, SplashErrorBoundaryState> {
  state: SplashErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SplashErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onRecover();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

declare global {
  interface Window {
    __mvsPre?: {
      dom: number;
      fonts: number;
      imgs: number;
      hero: number;
      win: number;
      pct: number;
      start?: number;
    };
    __mvsHydrated?: boolean;
    __mivessoraHeroReady?: boolean;
  }
}

export const SPLASH_MILESTONE_WEIGHTS = {
  baseline: 10,
  dom: 15,
  images: 25,
  fonts: 25,
  hero: 15,
  load: 10,
} as const;

const MIN_HOLD_MS = 850;
const STALL_CAP_MS = 3000;
const HARD_CAP_MS = 4000;
const FULL_HOLD_MS = 150;
const FLIGHT_DURATION_MS = 960;
const BACKDROP_FADE_MS = 300;
const BACKDROP_FADE_DELAY_MS = 640;

interface SvgArtGeometry {
  centerX: number;
  centerY: number;
  pxPerUnit: number;
  angleDeg: number;
}

// Measure the true rendered bottle artwork inside <svg viewBox="0 0 260 520"> via getScreenCTM()
// on its inner <g> so SVG viewBox + preserveAspectRatio letterboxing (e.g. max-h-[70svh]) and CSS
// transforms (-rotate-3, translate) are reflected identically across all browsers.
function measureSvgArtwork(svg: SVGSVGElement): SvgArtGeometry | null {
  const artGroup = svg.querySelector('g');
  const ctm =
    artGroup && typeof artGroup.getScreenCTM === 'function'
      ? artGroup.getScreenCTM()
      : typeof svg.getScreenCTM === 'function'
        ? svg.getScreenCTM()
        : null;
  if (!ctm) {
    const r = svg.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    const aspectScale = Math.min(r.width / 260, r.height / 520);
    return {
      centerX: r.left + r.width / 2,
      centerY: r.top + r.height / 2,
      pxPerUnit: aspectScale,
      angleDeg: 0,
    };
  }

  const centerX = ctm.a * 130 + ctm.c * 260 + ctm.e;
  const centerY = ctm.b * 130 + ctm.d * 260 + ctm.f;
  const pxPerUnit = Math.hypot(ctm.a, ctm.b);
  if (!Number.isFinite(pxPerUnit) || pxPerUnit <= 0) return null;

  const angleDeg = (Math.atan2(ctm.b, ctm.a) * 180) / Math.PI;
  return { centerX, centerY, pxPerUnit, angleDeg };
}

function measureOsScrollbarWidth(): number {
  const outer = document.createElement('div');
  outer.style.cssText =
    'position:fixed;top:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden;pointer-events:none;';
  document.body.appendChild(outer);
  const width = Math.max(0, outer.offsetWidth - outer.clientWidth);
  outer.remove();
  return width;
}

function clearSplashDomAttrs(delayCleanMs = 0) {
  const html = document.documentElement;
  html.dataset.splashPhase = 'done';
  html.style.removeProperty('--splash-fill');
  html.style.removeProperty('--splash-wave-opacity');
  html.style.removeProperty('padding-right');

  const cleanup = () => {
    delete html.dataset.splash;
    delete html.dataset.splashPhase;
  };

  if (delayCleanMs > 0) {
    window.setTimeout(cleanup, delayCleanMs);
  } else {
    cleanup();
  }
}

function collectCriticalImages(): HTMLImageElement[] {
  const imgs = Array.from(document.images);
  const vh = window.innerHeight || 900;
  return imgs.filter((img) => {
    if (img.loading === 'lazy') return false;
    const rect = img.getBoundingClientRect();
    return rect.top < vh * 1.15;
  });
}

function settleCriticalImages(): Promise<void> {
  const critical = collectCriticalImages();
  if (critical.length === 0) return Promise.resolve();

  const waitOne = (img: HTMLImageElement) =>
    new Promise<void>((resolve) => {
      const done = () => resolve();
      if (img.complete) {
        if (typeof img.decode === 'function') {
          img.decode().then(done, done);
        } else {
          done();
        }
        return;
      }
      const finish = () => {
        if (typeof img.decode === 'function') {
          img.decode().then(done, done);
        } else {
          done();
        }
      };
      img.addEventListener('load', finish, { once: true });
      img.addEventListener('error', done, { once: true });
    });

  return Promise.all(critical.map(waitOne)).then(() => undefined);
}

interface SplashInnerProps {
  onFinish: () => void;
}

function SplashInner({ onFinish }: SplashInnerProps) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const bottleBoxRef = useRef<HTMLDivElement>(null);
  const liveRegionRef = useRef<HTMLDivElement>(null);
  const finishCalledRef = useRef(false);

  const finalizeSplash = useCallback(() => {
    if (finishCalledRef.current) return;
    finishCalledRef.current = true;

    clearSplashDomAttrs(760);
    window.dispatchEvent(new CustomEvent('mvs:splash-done'));
    onFinish();
  }, [onFinish]);

  useEffect(() => {
    window.__mvsHydrated = true;
    const html = document.documentElement;
    const splashMode = html.dataset.splash;

    if (splashMode !== 'on' && splashMode !== 'pending') {
      onFinish();
      return;
    }

    // Match the natural post-splash scrollbar gutter width only if the document will scroll
    // and the current platform reserves classic (non-overlay) scrollbar width.
    const sbWidth = measureOsScrollbarWidth();
    if (sbWidth > 0 && html.scrollHeight > window.innerHeight) {
      html.style.paddingRight = `${sbWidth}px`;
    }

    const toggledInert: HTMLElement[] = [];
    const layoutNodes = document.querySelectorAll<HTMLElement>('header, main, footer');
    layoutNodes.forEach((node) => {
      if (!node.inert) {
        node.inert = true;
        toggledInert.push(node);
      }
    });

    const releaseInert = () => {
      for (const node of toggledInert) {
        node.inert = false;
      }
    };

    const timeouts: number[] = [];
    const cleanups: Array<() => void> = [];
    let cancelled = false;
    let rafId = 0;
    let flightAnim: Animation | null = null;
    let backdropAnim: Animation | null = null;

    const addTimer = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timeouts.push(id);
      return id;
    };

    const box = bottleBoxRef.current;
    const svgEl = box?.querySelector<SVGSVGElement>('[data-splash-bottle-svg]') ?? null;
    const pctEl = box?.querySelector<SVGTextElement>('[data-splash-pct-text]') ?? null;

    // Reduced-motion path: static bottle at 100% for 800ms settle, then <= 250ms fade.
    if (splashMode === 'pending') {
      html.style.setProperty('--splash-fill', '1');
      html.style.setProperty('--splash-wave-opacity', '0');
      svgEl?.setAttribute('aria-valuenow', '100');
      if (liveRegionRef.current) {
        liveRegionRef.current.textContent = 'Loading complete';
      }

      addTimer(() => {
        if (cancelled) return;
        if (backdropRef.current) backdropRef.current.style.opacity = '0';
        if (box) {
          box.style.transition = 'opacity 220ms ease-out';
          box.style.opacity = '0';
        }
        addTimer(() => {
          if (cancelled) return;
          releaseInert();
          finalizeSplash();
        }, 230);
      }, 800);

      return () => {
        cancelled = true;
        for (const id of timeouts) window.clearTimeout(id);
        html.style.removeProperty('padding-right');
        releaseInert();
      };
    }

    // Standard animated splash path ('on'): 6 weighted milestones + spring smoothing + FLIP.
    const startTs = window.__mvsPre?.start ?? performance.now();
    const milestones = {
      baseline: true,
      dom: Boolean(window.__mvsPre?.dom) || document.readyState !== 'loading',
      images: false,
      fonts: Boolean(window.__mvsPre?.fonts),
      hero: Boolean(window.__mvsPre?.hero) || Boolean(window.__mivessoraHeroReady),
      load: Boolean(window.__mvsPre?.win) || document.readyState === 'complete',
    };

    const computeRawTarget = () => {
      let score = SPLASH_MILESTONE_WEIGHTS.baseline;
      if (milestones.dom) score += SPLASH_MILESTONE_WEIGHTS.dom;
      if (milestones.images) score += SPLASH_MILESTONE_WEIGHTS.images;
      if (milestones.fonts) score += SPLASH_MILESTONE_WEIGHTS.fonts;
      if (milestones.hero) score += SPLASH_MILESTONE_WEIGHTS.hero;
      if (milestones.load) score += SPLASH_MILESTONE_WEIGHTS.load;
      return score;
    };

    if (pctEl) {
      pctEl.textContent = `${computeRawTarget()}%`;
    }

    if (!milestones.dom) {
      const onDom = () => {
        milestones.dom = true;
      };
      document.addEventListener('DOMContentLoaded', onDom, { once: true });
      cleanups.push(() => document.removeEventListener('DOMContentLoaded', onDom));
      addTimer(() => {
        milestones.dom = true;
      }, STALL_CAP_MS);
    }

    settleCriticalImages().then(() => {
      milestones.images = true;
    });
    addTimer(() => {
      milestones.images = true;
    }, STALL_CAP_MS);

    if (!milestones.fonts) {
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(
          () => {
            milestones.fonts = true;
          },
          () => {
            milestones.fonts = true;
          },
        );
      } else {
        milestones.fonts = true;
      }
      addTimer(() => {
        milestones.fonts = true;
      }, STALL_CAP_MS);
    }

    if (!milestones.hero) {
      const onHeroReady = () => {
        milestones.hero = true;
      };
      window.addEventListener('mvs:hero-ready', onHeroReady, { once: true });
      cleanups.push(() => window.removeEventListener('mvs:hero-ready', onHeroReady));
      addTimer(() => {
        milestones.hero = true;
      }, STALL_CAP_MS);
    }

    if (!milestones.load) {
      const onLoad = () => {
        milestones.dom = true;
        milestones.load = true;
      };
      window.addEventListener('load', onLoad, { once: true });
      cleanups.push(() => window.removeEventListener('load', onLoad));
      addTimer(() => {
        milestones.load = true;
      }, STALL_CAP_MS);
    }

    let forcedFull = false;
    const hardCapRemaining = Math.max(
      0,
      Math.min(HARD_CAP_MS, HARD_CAP_MS - (performance.now() - startTs)),
    );
    addTimer(() => {
      forcedFull = true;
      milestones.dom = true;
      milestones.images = true;
      milestones.fonts = true;
      milestones.hero = true;
      milestones.load = true;
    }, hardCapRemaining);

    let position = computeRawTarget();
    let velocity = 0;
    let peakTarget = position;
    let lastFrameTs = performance.now();
    let lastAriaTs = 0;
    let lastAnnouncedBucket = -1;
    let holdingStarted = false;

    const announceProgress = (pct: number, now: number) => {
      if (svgEl && now - lastAriaTs >= 250) {
        lastAriaTs = now;
        svgEl.setAttribute('aria-valuenow', String(pct));
      }
      const bucket = pct >= 100 ? 100 : pct >= 75 ? 75 : pct >= 50 ? 50 : pct >= 25 ? 25 : 0;
      if (bucket !== lastAnnouncedBucket && liveRegionRef.current) {
        lastAnnouncedBucket = bucket;
        liveRegionRef.current.textContent =
          bucket === 100 ? 'Loading complete, 100 percent' : `Loading ${bucket} percent`;
      }
    };

    const startFlipFlight = () => {
      if (cancelled) return;
      const backdrop = backdropRef.current;
      const heroBottleSvg = document.querySelector<SVGSVGElement>('[data-hero-bottle]');

      if (!box || !heroBottleSvg || !svgEl) {
        releaseInert();
        finalizeSplash();
        return;
      }

      // Measure true rendered artwork center, uniform scale, and angle inside both viewBoxes
      const sGeom = measureSvgArtwork(svgEl);
      const hGeom = measureSvgArtwork(heroBottleSvg);
      const boxRect = box.getBoundingClientRect();

      if (!sGeom || !hGeom || boxRect.width <= 0) {
        releaseInert();
        finalizeSplash();
        return;
      }

      // Anchor transform-origin explicitly to Splash artwork center (130, 260) inside box
      const originX = sGeom.centerX - boxRect.left;
      const originY = sGeom.centerY - boxRect.top;
      box.style.transformOrigin = `${originX.toFixed(2)}px ${originY.toFixed(2)}px`;

      const dx = hGeom.centerX - sGeom.centerX;
      const dy = hGeom.centerY - sGeom.centerY;
      const scale = hGeom.pxPerUnit / sGeom.pxPerUnit;
      const targetAngleDeg = hGeom.angleDeg;

      html.dataset.splashPhase = 'travel';
      box.classList.add('mvs-splash-bottle-box--flying');

      let landedSafely = false;
      const finishWithCrossfade = () => {
        if (cancelled || landedSafely) return;
        landedSafely = true;
        // Keep Hero bottle revealed underneath while splash crossfades out smoothly
        html.dataset.splashPhase = 'crossfade';
        box.style.transition = 'opacity 180ms ease-out';
        box.style.opacity = '0';
        if (backdrop) {
          backdrop.style.opacity = '0';
        }
        releaseInert();
        addTimer(() => {
          finalizeSplash();
        }, 190);
      };

      const onResizeAbort = () => {
        flightAnim?.cancel();
        backdropAnim?.cancel();
        finishWithCrossfade();
      };
      window.addEventListener('resize', onResizeAbort, { once: true });
      cleanups.push(() => window.removeEventListener('resize', onResizeAbort));

      if (backdrop && typeof backdrop.animate === 'function') {
        backdropAnim = backdrop.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: BACKDROP_FADE_MS,
          delay: BACKDROP_FADE_DELAY_MS,
          easing: 'ease-out',
          fill: 'forwards',
        });
      }

      if (typeof box.animate !== 'function') {
        finishWithCrossfade();
        return;
      }

      const fromTransform = 'translate3d(0px, 0px, 0) rotate(0deg) scale(1)';
      const toTransform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${targetAngleDeg.toFixed(3)}deg) scale(${scale.toFixed(6)})`;

      flightAnim = box.animate([{ transform: fromTransform }, { transform: toTransform }], {
        duration: FLIGHT_DURATION_MS,
        easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
        fill: 'forwards',
      });

      flightAnim.onfinish = () => {
        if (cancelled || landedSafely) return;
        window.removeEventListener('resize', onResizeAbort);

        const sEnd = measureSvgArtwork(svgEl);
        const hEnd = measureSvgArtwork(heroBottleSvg);
        const driftX = sEnd && hEnd ? Math.abs(sEnd.centerX - hEnd.centerX) : 999;
        const driftY = sEnd && hEnd ? Math.abs(sEnd.centerY - hEnd.centerY) : 999;

        if (driftX > 1.5 || driftY > 1.5) {
          finishWithCrossfade();
          return;
        }

        landedSafely = true;
        box.classList.remove('mvs-splash-bottle-box--flying');
        releaseInert();
        // Setting data-splash-phase="done" atomically hides #mvs-splash and reveals Hero bottle in 1 frame
        finalizeSplash();
      };
    };

    const tick = (now: number) => {
      if (cancelled || holdingStarted) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTs) / 1000));
      lastFrameTs = now;

      const rawTarget = forcedFull ? 100 : computeRawTarget();
      const elapsed = now - startTs;

      const minGateCap = elapsed >= MIN_HOLD_MS ? 100 : Math.min(92, (elapsed / MIN_HOLD_MS) * 92 + 12);
      const effectiveTarget = Math.min(rawTarget, minGateCap);
      peakTarget = Math.max(peakTarget, effectiveTarget);

      if (forcedFull) {
        position = 100;
        peakTarget = 100;
        velocity = 0;
      } else {
        const stiffness = 28;
        const damping = 2 * Math.sqrt(stiffness);
        const accel = stiffness * (peakTarget - position) - damping * velocity;
        velocity += accel * dt;
        position = Math.min(100, Math.max(position, position + velocity * dt));
      }

      const isComplete = elapsed >= MIN_HOLD_MS && peakTarget >= 100 && position >= 99.65;
      const displayPct = isComplete ? 100 : Math.min(99, Math.round(position));
      const fillRatio = isComplete ? 1 : position / 100;

      html.style.setProperty('--splash-fill', fillRatio.toFixed(4));
      html.style.setProperty('--splash-wave-opacity', isComplete || position < 2 ? '0' : '0.9');

      if (pctEl) {
        pctEl.textContent = `${displayPct}%`;
      }
      announceProgress(displayPct, now);

      if (isComplete) {
        holdingStarted = true;
        svgEl?.setAttribute('aria-valuenow', '100');
        addTimer(startFlipFlight, FULL_HOLD_MS);
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      flightAnim?.cancel();
      backdropAnim?.cancel();
      for (const id of timeouts) window.clearTimeout(id);
      for (const fn of cleanups) fn();
      html.style.removeProperty('padding-right');
      releaseInert();
    };
  }, [finalizeSplash, onFinish]);

  return (
    <div id="mvs-splash" aria-label="MIVESSORA intro loader">
      <div ref={backdropRef} className="mvs-splash-backdrop" aria-hidden="true" />
      <div ref={liveRegionRef} className="mvs-sr-only" aria-live="polite" aria-atomic="true" />
      <div ref={bottleBoxRef} data-splash-bottle-box="" className="mvs-splash-bottle-box">
        <BottleSvg idPrefix="splash" mode="splash" className="block h-auto w-full drop-shadow-none" />
      </div>
    </div>
  );
}

export default function SplashController() {
  const [mounted, setMounted] = useState(true);

  const handleFinish = useCallback(() => {
    setMounted(false);
  }, []);

  const handleRecover = useCallback(() => {
    clearSplashDomAttrs(0);
    setMounted(false);
  }, []);

  if (!mounted) return null;

  return (
    <SplashErrorBoundary onRecover={handleRecover}>
      <SplashInner onFinish={handleFinish} />
    </SplashErrorBoundary>
  );
}
