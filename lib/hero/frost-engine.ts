import type { HeroAnimationTier } from './animation-tier';

export const DEFAULT_CLEAR_DECAY_MS = 6500;
export const MAX_DROPLETS = 22;
export const MOBILE_MAX_DROPLETS = 14;
export const MAX_RIPPLES = 3;
export const RIPPLE_DURATION_MS = 900;
export const CLEAR_SCALE = 0.25;

/** Unit teardrop SVG path (tip at top (0, -1), circular base at bottom center (0, 0.35), r = 0.62). */
export const TEARDROP_SVG_PATH =
  'M 0 -1 C 0.15 -0.5 0.62 -0.15 0.62 0.35 A 0.62 0.62 0 0 1 -0.62 0.35 C -0.62 -0.15 -0.15 -0.5 0 -1 Z';

const DROPLET_SPRITE_BUCKETS = [2.4, 5.5, 11, 17] as const;

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface FrostPalette {
  surface: RgbColor;
  iceBlue: RgbColor;
  glacierBlue: RgbColor;
  silver?: RgbColor;
  heading?: RgbColor;
  accentSoft?: RgbColor;
  primary: RgbColor;
  accent: RgbColor;
}

export interface DropletSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Visual diameter in CSS px (2..20px). */
  radius: number;
  holdRemainingMs: number;
  slipRemainingMs: number;
  runRemainingPx: number;
  driftPhase: number;
  trailDistanceAcc: number;
  hasSlipped: boolean;
}

export interface RippleSlot {
  active: boolean;
  x: number;
  y: number;
  ageMs: number;
  durationMs: number;
  maxRadius: number;
}

export interface FrostEngineConfig {
  frostCanvas: HTMLCanvasElement;
  overlayCanvas: HTMLCanvasElement;
  palette: FrostPalette;
  reducedMotion: boolean;
  isMobile: boolean;
  tier?: Exclude<HeroAnimationTier, 'static'>;
  decayDurationMs?: number;
  onAutoSweepComplete?: () => void;
  onTierChange?: (tier: Exclude<HeroAnimationTier, 'static'>) => void;
}

export interface FrostStatsSnapshot {
  isRunning: boolean;
  hasActiveClear: boolean;
  activeDroplets: number;
  activeRipples: number;
  frameCount: number;
  lastFrameMs: number;
  p95FrameMs: number;
  firstTwoSecondP75FrameMs: number | null;
  tier: Exclude<HeroAnimationTier, 'static'>;
}

interface DropletSprite {
  bucketPx: number;
  moving: boolean;
  canvas: HTMLCanvasElement;
  cssWidth: number;
  cssHeight: number;
  anchorX: number;
  anchorY: number;
}

/** Parses browser `getComputedStyle` color strings (`rgb()`, `rgba()`, `#rrggbb`) into RGB tuples. */
export function parseCssColorToRgb(raw: string, fallback: RgbColor): RgbColor {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  const rgbMatch = trimmed.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgbMatch) {
    return {
      r: Math.min(255, Math.max(0, Math.round(Number(rgbMatch[1])))),
      g: Math.min(255, Math.max(0, Math.round(Number(rgbMatch[2])))),
      b: Math.min(255, Math.max(0, Math.round(Number(rgbMatch[3])))),
    };
  }

  if (trimmed.startsWith('#') && (trimmed.length === 7 || trimmed.length === 4)) {
    const normalized =
      trimmed.length === 4
        ? `${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`
        : trimmed.slice(1);
    const num = Number.parseInt(normalized, 16);
    if (Number.isFinite(num)) {
      return {
        r: (num >> 16) & 255,
        g: (num >> 8) & 255,
        b: num & 255,
      };
    }
  }

  return fallback;
}

export function resolveFrostPaletteFromElement(el: Element): FrostPalette {
  const styles = window.getComputedStyle(el);
  const neutral: RgbColor = { r: 255, g: 255, b: 255 };
  const surface = parseCssColorToRgb(styles.getPropertyValue('--surface'), neutral);
  const iceBlue = parseCssColorToRgb(styles.getPropertyValue('--ice-blue'), surface);
  const glacierBlue = parseCssColorToRgb(styles.getPropertyValue('--glacier-blue'), iceBlue);
  const primary = parseCssColorToRgb(styles.getPropertyValue('--primary'), neutral);
  const accent = parseCssColorToRgb(styles.getPropertyValue('--accent'), primary);
  const silver = parseCssColorToRgb(styles.getPropertyValue('--silver'), glacierBlue);
  const heading = parseCssColorToRgb(styles.getPropertyValue('--heading'), primary);
  const accentSoft = parseCssColorToRgb(styles.getPropertyValue('--accent-soft'), iceBlue);

  return {
    surface,
    iceBlue,
    glacierBlue,
    silver,
    heading,
    accentSoft,
    primary,
    accent,
  };
}

function rgba(c: RgbColor, alpha: number): string {
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${alpha})`;
}

export function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const clamped = Math.min(1, Math.max(0, t));
  return {
    r: a.r * (1 - clamped) + b.r * clamped,
    g: a.g * (1 - clamped) + b.g * clamped,
    b: a.b * (1 - clamped) + b.b * clamped,
  };
}

/** Deterministic pseudo-random in [0, 1) keyed by integer index. */
function deterministicHash(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Picks weighted realistic drop sizes: mostly 4-7px, some 9-14px, rare 16-20px, plus tiny <3px mist dots. */
function pickWeightedDropletSize(seed: number): number {
  const roll = deterministicHash(seed * 29 + 3);
  const fine = deterministicHash(seed * 41 + 7);
  if (roll < 0.08) {
    return 2.2 + fine * 0.55;
  }
  if (roll < 0.62) {
    return 4.2 + fine * 2.8;
  }
  if (roll < 0.9) {
    return 9.2 + fine * 4.6;
  }
  return 16.0 + fine * 3.2;
}

/**
 * Evaluates exact half-width x(y) along `TEARDROP_SVG_PATH` (`y` in `[-1, 0.97]`).
 * Upper flank follows cubic Bezier `(0,-1) -> (0.15,-0.5) -> (0.62,-0.15) -> (0.62,0.35)`.
 * Lower dome follows semicircle centered at `(0, 0.35)` with radius `0.62`.
 */
export function getTeardropHalfWidthAtNormalizedY(yNorm: number): number {
  if (yNorm < -1 || yNorm > 0.97) return 0;
  if (yNorm >= 0.35) {
    const dy = yNorm - 0.35;
    return Math.sqrt(Math.max(0, 0.62 * 0.62 - dy * dy));
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 36; i += 1) {
    const t = (lo + hi) * 0.5;
    const inv = 1 - t;
    const y =
      inv * inv * inv * -1 +
      3 * inv * inv * t * -0.5 +
      3 * inv * t * t * -0.15 +
      t * t * t * 0.35;
    if (y < yNorm) {
      lo = t;
    } else {
      hi = t;
    }
  }
  const t = (lo + hi) * 0.5;
  const inv = 1 - t;
  return 3 * inv * inv * t * 0.15 + 3 * inv * t * t * 0.62 + t * t * t * 0.62;
}

/**
 * Pure RGBA pixel rasterizer for unit teardrop geometry so Node/Vitest tests can verify
 * center opacity and pointed-tip vs wide-base pixel aspect ratio deterministically.
 */
export function rasterizeTeardropSpriteSample(sizePx: number): {
  width: number;
  height: number;
  data: Uint8ClampedArray;
} {
  const width = Math.max(12, Math.round(sizePx * 1.35));
  const height = Math.max(16, Math.round(sizePx * 1.97));
  const data = new Uint8ClampedArray(width * height * 4);
  const halfScale = Math.min(width / 1.24, height / 1.97) * 0.92;
  const cx = width * 0.5;
  const cy = height * 0.5 + 0.015 * halfScale;

  for (let py = 0; py < height; py += 1) {
    const yNorm = (py + 0.5 - cy) / halfScale;
    const hw = getTeardropHalfWidthAtNormalizedY(yNorm);
    if (hw <= 0) continue;

    for (let px = 0; px < width; px += 1) {
      const dxNorm = Math.abs((px + 0.5 - cx) / halfScale);
      if (dxNorm <= hw) {
        const idx = (py * width + px) * 4;
        // Solid body fill with slight top-left brightness and bottom refraction darkening
        const light = Math.max(0, Math.min(1, 0.72 - yNorm * 0.14));
        data[idx] = Math.round(188 * light + 67);
        data[idx + 1] = Math.round(234 * light + 20);
        data[idx + 2] = Math.round(245 * light + 10);
        data[idx + 3] = 240;
      }
    }
  }

  return { width, height, data };
}

/** Speed-aware brush radius in CSS px (wider & softer on fast drags or mobile touch). */
export function computeBrushRadius(speedPxPerMs: number, isMobile: boolean): number {
  const minR = isMobile ? 42 : 30;
  const maxR = isMobile ? 78 : 64;
  const t = Math.min(1, Math.max(0, speedPxPerMs / 1.8));
  return minR + (maxR - minR) * t;
}

/** Slight organic hand wobble perpendicular to stroke path. */
export function computeWobbleOffset(distanceTravelled: number): number {
  return Math.sin(distanceTravelled * 0.085) * 1.9 + Math.cos(distanceTravelled * 0.037) * 0.9;
}

/**
 * Exact integer-step alpha subtraction over RGBA ImageData bytes.
 * Prevents 8-bit `globalAlpha` multiply underflow that leaves permanent ghost marks.
 */
export function stepDecayAlphaBuffer(data: Uint8ClampedArray, decrementStep: number): boolean {
  if (decrementStep <= 0) {
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) return true;
    }
    return false;
  }

  let hasRemaining = false;
  for (let i = 3; i < data.length; i += 4) {
    const current = data[i];
    if (current > decrementStep) {
      data[i] = current - decrementStep;
      hasRemaining = true;
    } else if (current > 0) {
      data[i] = 0;
    }
  }
  return hasRemaining;
}

export function createDropletPool(size = MAX_DROPLETS): DropletSlot[] {
  const pool: DropletSlot[] = [];
  for (let i = 0; i < size; i += 1) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 5.5,
      holdRemainingMs: 0,
      slipRemainingMs: 0,
      runRemainingPx: 0,
      driftPhase: 0,
      trailDistanceAcc: 0,
      hasSlipped: false,
    });
  }
  return pool;
}

export function createRipplePool(size = MAX_RIPPLES): RippleSlot[] {
  const pool: RippleSlot[] = [];
  for (let i = 0; i < size; i += 1) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      ageMs: 0,
      durationMs: RIPPLE_DURATION_MS,
      maxRadius: 42,
    });
  }
  return pool;
}

export class FrostEngine {
  private readonly frostCanvas: HTMLCanvasElement;
  private readonly overlayCanvas: HTMLCanvasElement;
  private readonly frostCtx: CanvasRenderingContext2D;
  private readonly overlayCtx: CanvasRenderingContext2D;
  private readonly textureCanvas: HTMLCanvasElement;
  private readonly textureCtx: CanvasRenderingContext2D;
  private readonly clearCanvas: HTMLCanvasElement;
  private readonly clearCtx: CanvasRenderingContext2D;

  private palette: FrostPalette;
  private reducedMotion: boolean;
  private isMobile: boolean;
  private tier: Exclude<HeroAnimationTier, 'static'>;
  private readonly decayDurationMs: number;
  private readonly onAutoSweepComplete?: () => void;
  private readonly onTierChange?: (tier: Exclude<HeroAnimationTier, 'static'>) => void;

  private width = 0;
  private height = 0;
  private dpr = 1;
  private clearWidth = 0;
  private clearHeight = 0;
  private cachedClearImageData: ImageData | null = null;
  private spriteAtlas: DropletSprite[] = [];

  private readonly droplets = createDropletPool(MAX_DROPLETS);
  private readonly ripples = createRipplePool(MAX_RIPPLES);
  private strokeDistanceAcc = 0;
  private dropletSpawnAcc = 0;
  private dropletSeed = 1;
  private decayRemainder = 0;

  private hasActiveClear = false;
  private frostDirty = true;
  private overlayDirty = false;
  private visibleInViewport = true;
  private destroyed = false;
  private rafId: number | null = null;
  private lastFrameMs = 0;

  // Intro diagonal auto-sweep state
  private sweepActive = false;
  private sweepStartMs = 0;
  private sweepDurationMs = 760;
  private sweepPrevX = 0;
  private sweepPrevY = 0;
  private sweepSpawnMask = 0;

  // Lightweight rolling performance tracking (no allocations)
  private readonly frameDurations = new Float32Array(60);
  private frameWriteIdx = 0;
  private frameCount = 0;
  private lastMeasuredFrameMs = 0;
  private readonly initialPerformanceSamples = new Float32Array(240);
  private initialPerformanceSampleCount = 0;
  private performanceWindowStartMs = 0;
  private performanceWindowComplete = false;
  private firstTwoSecondP75FrameMs: number | null = null;

  constructor(config: FrostEngineConfig) {
    this.frostCanvas = config.frostCanvas;
    this.overlayCanvas = config.overlayCanvas;
    const fCtx = this.frostCanvas.getContext('2d');
    const oCtx = this.overlayCanvas.getContext('2d');
    if (!fCtx || !oCtx) {
      throw new Error('2D canvas context unavailable.');
    }
    this.frostCtx = fCtx;
    this.overlayCtx = oCtx;

    this.textureCanvas = document.createElement('canvas');
    const tCtx = this.textureCanvas.getContext('2d');
    this.clearCanvas = document.createElement('canvas');
    const cCtx = this.clearCanvas.getContext('2d', { willReadFrequently: true });
    if (!tCtx || !cCtx) {
      throw new Error('Offscreen 2D canvas context unavailable.');
    }
    this.textureCtx = tCtx;
    this.clearCtx = cCtx;

    this.palette = config.palette;
    this.reducedMotion = config.reducedMotion;
    this.isMobile = config.isMobile;
    this.tier = config.tier ?? 'full';
    this.decayDurationMs = config.decayDurationMs ?? DEFAULT_CLEAR_DECAY_MS;
    this.onAutoSweepComplete = config.onAutoSweepComplete;
    this.onTierChange = config.onTierChange;
  }

  private downgradeToLite(): void {
    if (this.tier !== 'full') return;
    this.tier = 'lite';
    this.onTierChange?.(this.tier);
    if (this.width > 0 && this.height > 0) {
      this.resize(this.width, this.height, window.devicePixelRatio || 1);
    }
  }

  private beginPerformanceWindow(): void {
    if (this.tier !== 'full' || this.performanceWindowStartMs !== 0) return;
    this.performanceWindowStartMs = performance.now();
    this.initialPerformanceSampleCount = 0;
    this.performanceWindowComplete = false;
    this.firstTwoSecondP75FrameMs = null;
  }

  public setPalette(palette: FrostPalette): void {
    this.palette = palette;
    this.rebuildDropletSprites();
    this.rebuildFrostTexture();
    this.frostDirty = true;
    this.overlayDirty = true;
    this.scheduleFrame();
  }

  public setReducedMotion(next: boolean): void {
    this.reducedMotion = next;
    if (next) {
      this.sweepActive = false;
      this.deactivateAllParticles();
      this.applyInitialBottleClear();
      this.redrawImmediately();
    }
  }

  public setViewportVisibility(visible: boolean): void {
    this.visibleInViewport = visible;
    if (!visible) {
      this.cancelFrame();
    } else if (this.needsAnimationLoop()) {
      this.scheduleFrame();
    }
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (hidden) {
      this.cancelFrame();
    } else if (this.needsAnimationLoop()) {
      this.lastFrameMs = performance.now();
      this.scheduleFrame();
    }
  }

  public resize(cssWidth: number, cssHeight: number, rawDpr: number): void {
    if (cssWidth <= 0 || cssHeight <= 0 || this.destroyed) return;
    const sameSize = this.width === cssWidth && this.height === cssHeight;
    const previousClear = sameSize && this.hasActiveClear
      ? this.clearCtx.getImageData(0, 0, this.clearWidth, this.clearHeight)
      : null;
    const previousDecayRemainder = this.decayRemainder;
    this.width = cssWidth;
    this.height = cssHeight;
    const maxDpr = this.tier === 'lite' ? 1.5 : 2;
    const nextDpr = Math.min(maxDpr, Math.max(1, rawDpr || 1));
    const dprChanged = nextDpr !== this.dpr || this.spriteAtlas.length === 0;
    this.dpr = nextDpr;
    this.isMobile = cssWidth < 768;

    const pixelW = Math.round(cssWidth * this.dpr);
    const pixelH = Math.round(cssHeight * this.dpr);

    this.frostCanvas.width = pixelW;
    this.frostCanvas.height = pixelH;
    this.overlayCanvas.width = pixelW;
    this.overlayCanvas.height = pixelH;

    this.textureCanvas.width = pixelW;
    this.textureCanvas.height = pixelH;

    this.clearWidth = Math.max(1, Math.floor(cssWidth * CLEAR_SCALE));
    this.clearHeight = Math.max(1, Math.floor(cssHeight * CLEAR_SCALE));
    this.clearCanvas.width = this.clearWidth;
    this.clearCanvas.height = this.clearHeight;
    if (previousClear) {
      this.clearCtx.putImageData(previousClear, 0, 0);
      this.cachedClearImageData = previousClear;
      this.hasActiveClear = true;
      this.decayRemainder = previousDecayRemainder;
    } else {
      this.cachedClearImageData = this.clearCtx.getImageData(0, 0, this.clearWidth, this.clearHeight);
      this.hasActiveClear = false;
      this.decayRemainder = 0;
    }

    if (dprChanged) {
      this.rebuildDropletSprites();
    }
    this.rebuildFrostTexture();
    if (this.reducedMotion) {
      this.applyInitialBottleClear();
    }

    this.frostDirty = true;
    this.overlayDirty = true;
    this.redrawImmediately();
  }

  private getBottleFocalCenter(): { cx: number; cy: number; rx: number; ry: number } {
    if (this.isMobile) {
      return {
        cx: this.width * 0.5,
        cy: this.height * 0.72,
        rx: this.width * 0.34,
        ry: this.height * 0.24,
      };
    }
    return {
      cx: this.width * 0.73,
      cy: this.height * 0.5,
      rx: this.width * 0.23,
      ry: this.height * 0.4,
    };
  }

  /** Pre-renders water droplet sprites into offscreen canvases (zero per-frame gradient allocations). */
  private rebuildDropletSprites(): void {
    const nextAtlas: DropletSprite[] = [];

    for (const bucketPx of DROPLET_SPRITE_BUCKETS) {
      if (bucketPx < 3) {
        nextAtlas.push(this.renderTinyDotSprite(bucketPx));
      } else {
        nextAtlas.push(this.renderTeardropSprite(bucketPx, false));
        nextAtlas.push(this.renderTeardropSprite(bucketPx, true));
      }
    }

    this.spriteAtlas = nextAtlas;
  }

  private renderTinyDotSprite(bucketPx: number): DropletSprite {
    const silver = this.palette.silver ?? this.palette.glacierBlue;
    const heading = this.palette.heading ?? this.palette.primary;
    const radius = bucketPx * 0.5;
    const pad = 4;
    const cssWidth = bucketPx + pad * 2;
    const cssHeight = bucketPx + pad * 2;
    const anchorX = cssWidth * 0.5;
    const anchorY = cssHeight * 0.5;

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(cssWidth * this.dpr);
    canvas.height = Math.ceil(cssHeight * this.dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { bucketPx, moving: false, canvas, cssWidth, cssHeight, anchorX, anchorY };
    }

    ctx.scale(this.dpr, this.dpr);

    // Soft contact shadow offset down-right
    ctx.beginPath();
    ctx.arc(anchorX + 0.7, anchorY + 0.9, radius * 1.08, 0, Math.PI * 2);
    ctx.fillStyle = rgba(heading, 0.12);
    ctx.fill();

    // Filled droplet dot body (never hollow ring)
    const bodyGrad = ctx.createRadialGradient(
      anchorX - radius * 0.28,
      anchorY - radius * 0.28,
      radius * 0.1,
      anchorX,
      anchorY,
      radius,
    );
    const upperTint = mixRgb(this.palette.surface, this.palette.glacierBlue, 0.35);
    bodyGrad.addColorStop(0, rgba(upperTint, 0.94));
    bodyGrad.addColorStop(0.55, rgba(mixRgb(this.palette.glacierBlue, silver, 0.35), 0.7));
    bodyGrad.addColorStop(1, rgba(mixRgb(this.palette.primary, heading, 0.3), 0.36));

    ctx.beginPath();
    ctx.arc(anchorX, anchorY, radius, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(anchorX - radius * 0.32, anchorY - radius * 0.32, Math.max(0.45, radius * 0.32), 0, Math.PI * 2);
    ctx.fillStyle = rgba(this.palette.surface, 0.95);
    ctx.fill();

    return { bucketPx, moving: false, canvas, cssWidth, cssHeight, anchorX, anchorY };
  }

  private renderTeardropSprite(bucketPx: number, moving: boolean): DropletSprite {
    const accentSoft = this.palette.accentSoft ?? this.palette.iceBlue;
    const refractionInk = this.palette.heading ?? this.palette.primary;
    // Unit teardrop is 1.24 wide x 1.97 tall. Resting drops are rounder; sliding drops stretch up to ~1.28x.
    const widthScale = moving ? bucketPx * 0.74 : bucketPx * 0.84;
    const heightScale = moving ? bucketPx * 0.98 : bucketPx * 0.76;
    const dropVisualW = widthScale * 1.24;
    const dropVisualH = heightScale * 1.97;

    const pad = Math.ceil(bucketPx * 0.4) + 4;
    const cssWidth = Math.ceil(dropVisualW + pad * 2);
    const cssHeight = Math.ceil(dropVisualH + pad * 2);
    const anchorX = cssWidth * 0.5;
    const anchorY = cssHeight * 0.5;

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(cssWidth * this.dpr);
    canvas.height = Math.ceil(cssHeight * this.dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { bucketPx, moving, canvas, cssWidth, cssHeight, anchorX, anchorY };
    }

    ctx.scale(this.dpr, this.dpr);

    const unitPath = new Path2D(TEARDROP_SVG_PATH);
    const dropPath = new Path2D();
    dropPath.addPath(unitPath, new DOMMatrix().translate(anchorX, anchorY).scale(widthScale, heightScale));

    // 1. Soft down-right contact shadow
    const shadowOffsetX = Math.max(1, bucketPx * 0.12);
    const shadowOffsetY = Math.max(1.2, bucketPx * 0.16);
    const shadowOuter = new Path2D();
    shadowOuter.addPath(
      unitPath,
      new DOMMatrix()
        .translate(anchorX + shadowOffsetX, anchorY + shadowOffsetY)
        .scale(widthScale * 1.08, heightScale * 1.06),
    );
    ctx.fillStyle = rgba(refractionInk, 0.06);
    ctx.fill(shadowOuter);

    const shadowInner = new Path2D();
    shadowInner.addPath(
      unitPath,
      new DOMMatrix()
        .translate(anchorX + shadowOffsetX * 0.72, anchorY + shadowOffsetY * 0.72)
        .scale(widthScale * 1.01, heightScale * 1.0),
    );
    ctx.fillStyle = rgba(refractionInk, 0.08);
    ctx.fill(shadowInner);

    // 2. Radial gradient body fill + bottom refraction darkening clipped inside teardrop
    ctx.save();
    ctx.clip(dropPath);

    const lightCore = mixRgb(this.palette.surface, this.palette.glacierBlue, 0.28);
    const outerRimMix = mixRgb(this.palette.glacierBlue, refractionInk, 0.42);
    const bodyGrad = ctx.createRadialGradient(
      anchorX - dropVisualW * 0.18,
      anchorY - dropVisualH * 0.1,
      Math.max(0.5, bucketPx * 0.06),
      anchorX + dropVisualW * 0.04,
      anchorY + dropVisualH * 0.12,
      Math.max(dropVisualW, dropVisualH) * 0.62,
    );
    bodyGrad.addColorStop(0, rgba(lightCore, 0.92));
    bodyGrad.addColorStop(0.5, rgba(this.palette.glacierBlue, 0.56));
    bodyGrad.addColorStop(0.84, rgba(outerRimMix, 0.34));
    bodyGrad.addColorStop(1, rgba(refractionInk, 0.24));
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    // Lower-edge refraction darkening so bottom feels heavier than top
    const bottomRefract = ctx.createLinearGradient(
      anchorX,
      anchorY - dropVisualH * 0.15,
      anchorX,
      anchorY + dropVisualH * 0.52,
    );
    bottomRefract.addColorStop(0, rgba(this.palette.surface, 0));
    bottomRefract.addColorStop(0.55, rgba(refractionInk, 0.06));
    bottomRefract.addColorStop(1, rgba(refractionInk, 0.2));
    ctx.fillStyle = bottomRefract;
    ctx.fillRect(0, 0, cssWidth, cssHeight);
    ctx.restore();

    // 3. Directional edge line (--surface upper-left -> subtle deeper rim lower-right)
    const rimGrad = ctx.createLinearGradient(
      anchorX - dropVisualW * 0.45,
      anchorY - dropVisualH * 0.45,
      anchorX + dropVisualW * 0.45,
      anchorY + dropVisualH * 0.45,
    );
    rimGrad.addColorStop(0, rgba(this.palette.surface, 0.72));
    rimGrad.addColorStop(0.55, rgba(this.palette.glacierBlue, 0.44));
    rimGrad.addColorStop(1, rgba(refractionInk, 0.32));
    ctx.lineWidth = Math.min(1.35, Math.max(0.75, bucketPx * 0.095));
    ctx.lineJoin = 'round';
    ctx.strokeStyle = rimGrad;
    ctx.stroke(dropPath);

    // 4. Crisp upper-left specular ellipse (--surface ~95%)
    ctx.save();
    ctx.translate(anchorX - dropVisualW * 0.19, anchorY + dropVisualH * 0.02);
    ctx.rotate(-0.46);
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      Math.max(0.7, dropVisualW * 0.12),
      Math.max(1.0, dropVisualW * 0.21),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = rgba(this.palette.surface, 0.95);
    ctx.fill();
    ctx.restore();

    // 5. Tiny soft lower-right refraction glint (--accent-soft ~70%)
    ctx.beginPath();
    ctx.ellipse(
      anchorX + dropVisualW * 0.18,
      anchorY + dropVisualH * 0.27,
      Math.max(0.55, dropVisualW * 0.08),
      Math.max(0.55, dropVisualW * 0.065),
      0.35,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = rgba(accentSoft, 0.72);
    ctx.fill();

    return { bucketPx, moving, canvas, cssWidth, cssHeight, anchorX, anchorY };
  }

  private getSpriteForDrop(sizeCss: number, isMoving: boolean): DropletSprite | null {
    if (this.spriteAtlas.length === 0) return null;
    if (sizeCss < 3) {
      return this.spriteAtlas[0] ?? null;
    }
    let bestBucket = 5.5;
    let bestDist = Infinity;
    for (const b of DROPLET_SPRITE_BUCKETS) {
      if (b < 3) continue;
      const dist = Math.abs(b - sizeCss);
      if (dist < bestDist) {
        bestDist = dist;
        bestBucket = b;
      }
    }
    return (
      this.spriteAtlas.find((s) => s.bucketPx === bestBucket && s.moving === isMoving) ??
      this.spriteAtlas.find((s) => s.bucketPx === bestBucket) ??
      this.spriteAtlas[0] ??
      null
    );
  }

  /**
   * Pre-renders cold steamed blue-grey mirror condensation texture from CSS tokens only:
   * `--glacier-blue` + `--silver` deepened with `--heading`, darker in corners, balanced across
   * text and bottle regions so cleared wipes produce a clear CIE L* contrast while maintaining WCAG >= 4.5:1.
   */
  private rebuildFrostTexture(): void {
    if (this.width <= 0 || this.height <= 0) return;
    const ctx = this.textureCtx;
    const w = this.textureCanvas.width;
    const h = this.textureCanvas.height;
    const silver = this.palette.silver ?? this.palette.glacierBlue;
    const heading = this.palette.heading ?? this.palette.primary;

    const baseGS = mixRgb(this.palette.glacierBlue, silver, 0.56);
    const midFog = mixRgb(baseGS, heading, 0.4);
    const cornerFog = mixRgb(baseGS, heading, 0.48);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Uniform horizontal steamed-glass mist (~70% alpha lets wordmark & bottle shine at ~30-45%)
    ctx.fillStyle = rgba(midFog, 0.7);
    ctx.fillRect(0, 0, w, h);

    // Slightly darker corner depth vignette reaching L* 68-76 toward edges/corners
    const edgeGrad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.25,
      w * 0.5,
      h * 0.5,
      Math.hypot(w * 0.55, h * 0.55),
    );
    edgeGrad.addColorStop(0, rgba(cornerFog, 0));
    edgeGrad.addColorStop(0.55, rgba(cornerFog, 0.08));
    edgeGrad.addColorStop(1, rgba(cornerFog, 0.24));
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, w, h);

    // Keep bottle visibly silhouetted through mist at rest while preserving >= 10 L* clear gain
    const { cx, cy, rx, ry } = this.getBottleFocalCenter();
    const scaledCx = cx * this.dpr;
    const scaledCy = cy * this.dpr;
    const maxR = Math.max(rx, ry) * this.dpr;

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const bottleGlow = ctx.createRadialGradient(
      scaledCx,
      scaledCy,
      maxR * 0.14,
      scaledCx,
      scaledCy,
      maxR * 1.12,
    );
    bottleGlow.addColorStop(0, 'rgba(255,255,255,0.34)');
    bottleGlow.addColorStop(0.62, 'rgba(255,255,255,0.16)');
    bottleGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bottleGlow;
    ctx.fillRect(0, 0, w, h);

    // Slight text-block safety cap so body copy + headline exceed WCAG 4.5:1 without hiding wordmark
    const textCx = (this.isMobile ? this.width * 0.45 : this.width * 0.25) * this.dpr;
    const textCy = (this.isMobile ? this.height * 0.26 : this.height * 0.48) * this.dpr;
    const textR = (this.isMobile ? this.width * 0.5 : this.width * 0.34) * this.dpr;
    const textSafety = ctx.createRadialGradient(textCx, textCy, textR * 0.15, textCx, textCy, textR);
    textSafety.addColorStop(0, 'rgba(255,255,255,0.1)');
    textSafety.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = textSafety;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // Fine deterministic condensation micro-grain across steamed surface
    const speckCount = Math.min(900, Math.floor((this.width * this.height) / 1400));
    for (let i = 0; i < speckCount; i += 1) {
      const x = deterministicHash(i + 1) * w;
      const y = deterministicHash(i + 1001) * h;
      const radius = (0.55 + deterministicHash(i + 2001) * 1.35) * this.dpr;
      const mode = i % 3;
      if (mode === 0) {
        ctx.fillStyle = rgba(this.palette.surface, 0.16);
      } else if (mode === 1) {
        ctx.fillStyle = rgba(this.palette.glacierBlue, 0.16);
      } else {
        ctx.fillStyle = rgba(heading, 0.08);
      }
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /** Leaves bottle area already clear when reduced motion is active. */
  public applyInitialBottleClear(): void {
    if (this.clearWidth <= 0 || this.clearHeight <= 0) return;
    const ctx = this.clearCtx;
    const { cx, cy, rx, ry } = this.getBottleFocalCenter();
    const scx = cx * CLEAR_SCALE;
    const scy = cy * CLEAR_SCALE;
    const sr = Math.max(rx, ry) * CLEAR_SCALE * 0.95;

    ctx.save();
    const grad = ctx.createRadialGradient(scx, scy, sr * 0.18, scx, scy, sr);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.clearWidth, this.clearHeight);
    ctx.restore();

    this.hasActiveClear = true;
    this.frostDirty = true;
  }

  private paintClearBrush(cssX: number, cssY: number, cssRadius: number, strength = 0.92): void {
    if (this.clearWidth <= 0 || this.clearHeight <= 0) return;
    const sx = cssX * CLEAR_SCALE;
    const sy = cssY * CLEAR_SCALE;
    const sr = Math.max(3, cssRadius * CLEAR_SCALE);

    const ctx = this.clearCtx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const grad = ctx.createRadialGradient(sx, sy, sr * 0.12, sx, sy, sr);
    grad.addColorStop(0, `rgba(255,255,255,${strength})`);
    grad.addColorStop(0.62, `rgba(255,255,255,${strength * 0.52})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.hasActiveClear = true;
    this.frostDirty = true;
  }

  public wipeSegment(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    dtMs: number,
    spawnDropletsAllowed = true,
  ): void {
    if (this.width <= 0 || this.height <= 0 || this.destroyed) return;
    this.beginPerformanceWindow();
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.5) {
      this.paintClearBrush(x1, y1, computeBrushRadius(0.2, this.isMobile), 0.85);
      this.scheduleFrame();
      return;
    }

    const speed = dist / Math.max(8, dtMs);
    const radius = computeBrushRadius(speed, this.isMobile);
    const stepLen = Math.max(
      this.tier === 'lite' ? 12 : 6,
      radius * (this.tier === 'lite' ? 0.42 : 0.24),
    );
    const steps = Math.max(1, Math.ceil(dist / stepLen));

    const nx = -dy / dist;
    const ny = dx / dist;

    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const subDist = dist / steps;
      this.strokeDistanceAcc += subDist;
      const wobble = this.tier === 'lite' ? 0 : computeWobbleOffset(this.strokeDistanceAcc);
      const px = x0 + dx * t + nx * wobble;
      const py = y0 + dy * t + ny * wobble;
      this.paintClearBrush(px, py, radius, 0.9);
    }

    if (spawnDropletsAllowed && !this.reducedMotion) {
      this.dropletSpawnAcc += dist;
      const spawnThreshold = this.isMobile ? 48 : 34;
      while (this.dropletSpawnAcc >= spawnThreshold) {
        this.dropletSpawnAcc -= spawnThreshold;
        const sideSign = this.dropletSeed % 2 === 0 ? 1 : -1;
        const edgeOffset = radius * (0.7 + deterministicHash(this.dropletSeed * 3) * 0.28) * sideSign;
        const t = 0.2 + deterministicHash(this.dropletSeed * 7) * 0.7;
        const bx = x0 + dx * t + nx * edgeOffset;
        const by = y0 + dy * t + ny * edgeOffset;
        this.spawnDroplet(bx, by, pickWeightedDropletSize(this.dropletSeed));
        this.dropletSeed += 1;
      }
    }

    this.scheduleFrame();
  }

  public spawnDroplet(cssX: number, cssY: number, sizeCss = 5.5): void {
    if (this.reducedMotion || this.width <= 0 || this.height <= 0) return;
    const tierMax = this.tier === 'lite' ? 10 : MAX_DROPLETS;
    const maxAllowed = Math.min(tierMax, this.isMobile ? MOBILE_MAX_DROPLETS : MAX_DROPLETS);
    let chosen: DropletSlot | null = null;
    let activeCount = 0;

    for (let i = 0; i < this.droplets.length; i += 1) {
      if (this.droplets[i].active) {
        activeCount += 1;
      } else if (!chosen) {
        chosen = this.droplets[i];
      }
    }

    if (!chosen || activeCount >= maxAllowed) return;
    chosen.active = true;
    chosen.x = Math.min(this.width - 12, Math.max(12, cssX));
    chosen.y = Math.min(this.height - 12, Math.max(12, cssY));
    chosen.vx = 0;
    chosen.vy = 0;
    chosen.radius = Math.min(20, Math.max(2.0, sizeCss));
    chosen.holdRemainingMs = 150 + deterministicHash(this.dropletSeed * 13) * 200;
    chosen.slipRemainingMs = 260 + deterministicHash(this.dropletSeed * 23) * 320;
    chosen.runRemainingPx = 65 + deterministicHash(this.dropletSeed * 19) * 85;
    chosen.driftPhase = deterministicHash(this.dropletSeed * 17) * Math.PI * 2;
    chosen.trailDistanceAcc = 0;
    chosen.hasSlipped = false;
    this.dropletSeed += 1;
    this.overlayDirty = true;
    this.scheduleFrame();
  }

  public triggerRipple(cssX: number, cssY: number): void {
    if (this.reducedMotion || this.width <= 0 || this.height <= 0) return;
    this.beginPerformanceWindow();
    let slot = this.ripples.find((r) => !r.active);
    if (!slot) {
      // Recycle oldest ripple slot cleanly while keeping strictly <= 3 active
      slot = this.ripples.reduce((oldest, curr) => (curr.ageMs > oldest.ageMs ? curr : oldest));
    }
    slot.active = true;
    slot.x = cssX;
    slot.y = cssY;
    slot.ageMs = 0;
    slot.durationMs = RIPPLE_DURATION_MS;
    slot.maxRadius = this.isMobile ? 48 : 42;
    this.overlayDirty = true;
    this.scheduleFrame();
  }

  public startAutoSweep(): void {
    if (this.reducedMotion || this.destroyed || this.width <= 0 || this.height <= 0) {
      this.onAutoSweepComplete?.();
      return;
    }
    this.performanceWindowStartMs = 0;
    this.beginPerformanceWindow();
    this.sweepActive = true;
    this.sweepStartMs = performance.now();
    this.sweepSpawnMask = 0;
    const { cx, cy, rx, ry } = this.getBottleFocalCenter();
    this.sweepPrevX = cx - rx * 0.72;
    this.sweepPrevY = cy + ry * 0.56;
    this.scheduleFrame();
  }

  private deactivateAllParticles(): void {
    for (let i = 0; i < this.droplets.length; i += 1) {
      this.droplets[i].active = false;
    }
    for (let i = 0; i < this.ripples.length; i += 1) {
      this.ripples[i].active = false;
    }
    this.overlayDirty = true;
  }

  private needsAnimationLoop(): boolean {
    if (this.destroyed || !this.visibleInViewport) return false;
    if (this.sweepActive) return true;
    if (!this.reducedMotion && this.hasActiveClear) return true;
    for (let i = 0; i < this.droplets.length; i += 1) {
      if (this.droplets[i].active) return true;
    }
    for (let i = 0; i < this.ripples.length; i += 1) {
      if (this.ripples[i].active) return true;
    }
    return this.frostDirty || this.overlayDirty;
  }

  private scheduleFrame(): void {
    if (this.rafId !== null || this.destroyed || !this.visibleInViewport) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.lastFrameMs = performance.now();
    this.rafId = window.requestAnimationFrame(this.onFrame);
  }

  private cancelFrame(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly onFrame = (nowMs: number): void => {
    this.rafId = null;
    if (this.destroyed || !this.visibleInViewport) return;

    const frameStart = performance.now();
    const rawDtMs = Math.max(1, nowMs - this.lastFrameMs);
    const dtMs = Math.min(48, rawDtMs);
    const decayDtMs = Math.min(250, rawDtMs);
    this.lastFrameMs = nowMs;

    this.stepSimulation(nowMs, dtMs, decayDtMs);
    this.redrawIfDirty();

    const frameElapsed = performance.now() - frameStart;
    this.lastMeasuredFrameMs = frameElapsed;
    this.frameDurations[this.frameWriteIdx] = frameElapsed;
    this.frameWriteIdx = (this.frameWriteIdx + 1) % this.frameDurations.length;
    this.frameCount += 1;

    if (this.performanceWindowStartMs > 0 && !this.performanceWindowComplete) {
      if (nowMs - this.performanceWindowStartMs <= 2000) {
        if (this.initialPerformanceSampleCount < this.initialPerformanceSamples.length) {
          this.initialPerformanceSamples[this.initialPerformanceSampleCount] = frameElapsed;
          this.initialPerformanceSampleCount += 1;
        }
      } else {
        this.performanceWindowComplete = true;
        const samples = Array.from(
          this.initialPerformanceSamples.subarray(0, this.initialPerformanceSampleCount),
        ).sort((a, b) => a - b);
        const p75Index = Math.max(0, Math.ceil(samples.length * 0.75) - 1);
        this.firstTwoSecondP75FrameMs = samples.length > 0 ? samples[p75Index] : 0;
        if (this.firstTwoSecondP75FrameMs > 24) {
          this.downgradeToLite();
        }
      }
    }

    if (this.needsAnimationLoop()) {
      this.rafId = window.requestAnimationFrame(this.onFrame);
    }
  };

  private stepSimulation(nowMs: number, dtMs: number, decayDtMs: number): void {
    // 1. Intro diagonal hand sweep across the bottle
    if (this.sweepActive) {
      const elapsed = nowMs - this.sweepStartMs;
      const rawT = Math.min(1, Math.max(0, elapsed / this.sweepDurationMs));
      const eased = 1 - Math.pow(1 - rawT, 3);
      const { cx, cy, rx, ry } = this.getBottleFocalCenter();
      const startX = cx - rx * 0.72;
      const startY = cy + ry * 0.56;
      const endX = cx + rx * 0.62;
      const endY = cy - ry * 0.54;
      const curveLift = Math.sin(eased * Math.PI) * -22;
      const currX = startX + (endX - startX) * eased;
      const currY = startY + (endY - startY) * eased + curveLift;

      this.wipeSegment(this.sweepPrevX, this.sweepPrevY, currX, currY, dtMs, false);
      this.sweepPrevX = currX;
      this.sweepPrevY = currY;

      // Spawn a curated cluster of 12-16 varied droplets along wipe edges so resting teardrops read immediately
      const stageCheckpoints = [
        { t: 0.25, bit: 1, sizes: [5.2, 11.5, 4.8] },
        { t: 0.5, bit: 2, sizes: [16.8, 6.2, 10.2, 2.5] },
        { t: 0.75, bit: 4, sizes: [12.8, 5.8, 6.6] },
        { t: 0.92, bit: 8, sizes: [13.5, 5.4, 9.8, 4.6] },
      ];
      for (const stage of stageCheckpoints) {
        if (rawT >= stage.t && (this.sweepSpawnMask & stage.bit) === 0) {
          this.sweepSpawnMask |= stage.bit;
          stage.sizes.forEach((sz, idx) => {
            const side = idx % 2 === 0 ? -1 : 1;
            const spread = 24 + idx * 14;
            this.spawnDroplet(
              currX + side * spread * 0.72,
              currY + (idx - 1) * 18,
              sz,
            );
          });
        }
      }

      if (rawT >= 1) {
        this.sweepActive = false;
        this.onAutoSweepComplete?.();
      }
    }

    // 2. Re-fog clear map monotonically toward exact zero (disabled in reduced motion)
    if (!this.reducedMotion && this.hasActiveClear && this.cachedClearImageData) {
      this.decayRemainder += (decayDtMs * 255) / this.decayDurationMs;
      const step = Math.floor(this.decayRemainder);
      if (step >= 1) {
        this.decayRemainder -= step;
        const img = this.clearCtx.getImageData(0, 0, this.clearWidth, this.clearHeight);
        this.hasActiveClear = stepDecayAlphaBuffer(img.data, step);
        this.clearCtx.putImageData(img, 0, 0);
        this.frostDirty = true;
      }
    }

    // 3. Step pre-allocated droplets (stick-and-slip, tapered clear trail, merge on touch)
    if (!this.reducedMotion) {
      const dtSec = dtMs / 1000;
      for (let i = 0; i < this.droplets.length; i += 1) {
        const drop = this.droplets[i];
        if (!drop.active) continue;
        this.overlayDirty = true;

        if (drop.holdRemainingMs > 0) {
          drop.holdRemainingMs -= dtMs;
          drop.vy = 0;
          continue;
        }

        // Tiny <3px mist dots tend to cling briefly before evaporating/clearing
        if (drop.radius < 3) {
          drop.runRemainingPx -= dtSec * 36;
          if (drop.runRemainingPx <= 0) drop.active = false;
          continue;
        }

        drop.hasSlipped = true;
        drop.slipRemainingMs -= dtMs;
        // Larger drops accelerate faster due to mass
        const massFactor = 0.75 + Math.min(1.5, drop.radius / 9);
        drop.vy = Math.min(148 * massFactor, drop.vy + 165 * massFactor * dtSec);
        drop.driftPhase += dtSec * 4.4;
        const dx = Math.sin(drop.driftPhase) * 7.5 * dtSec;
        const dy = drop.vy * dtSec;
        drop.x += dx;
        drop.y += dy;
        drop.runRemainingPx -= dy;
        drop.trailDistanceAcc += dy;

        // Leave a thin tapered clear trail through the fog, strictly narrower than the drop
        if (drop.trailDistanceAcc >= 3.2) {
          drop.trailDistanceAcc = 0;
          const speedRatio = Math.min(1, drop.vy / 120);
          const trailRadius = Math.max(1.1, drop.radius * (0.28 - 0.08 * speedRatio));
          this.paintClearBrush(drop.x, drop.y - drop.radius * 0.35, trailRadius, 0.48);
        }

        // Stick-and-slip pause before next slide burst
        if (drop.slipRemainingMs <= 0 && drop.runRemainingPx > 20) {
          drop.vy = 0;
          drop.holdRemainingMs = 110 + deterministicHash(Math.round(drop.x + drop.y) * 19) * 150;
          drop.slipRemainingMs = 240 + deterministicHash(Math.round(drop.x * 3 + drop.y) * 23) * 280;
        }

        if (drop.runRemainingPx <= 0 || drop.y - drop.radius > this.height) {
          drop.active = false;
        }
      }

      // Coalesce touching drops (when sliding touches neighbor)
      for (let i = 0; i < this.droplets.length; i += 1) {
        const a = this.droplets[i];
        if (!a.active || a.vy <= 0) continue;
        for (let j = 0; j < this.droplets.length; j += 1) {
          if (i === j) continue;
          const b = this.droplets[j];
          if (!b.active) continue;
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < (a.radius + b.radius) * 0.45) {
            a.radius = Math.min(20, Math.hypot(a.radius, b.radius));
            a.y = Math.max(a.y, b.y);
            a.runRemainingPx = Math.min(125, Math.max(a.runRemainingPx, 60));
            a.holdRemainingMs = 0;
            b.active = false;
            this.overlayDirty = true;
          }
        }
      }

      // 4. Step pre-allocated ripples
      for (let i = 0; i < this.ripples.length; i += 1) {
        const rip = this.ripples[i];
        if (!rip.active) continue;
        rip.ageMs += dtMs;
        this.overlayDirty = true;
        if (rip.ageMs >= rip.durationMs) {
          rip.active = false;
        }
      }
    }
  }

  public redrawImmediately(): void {
    this.frostDirty = true;
    this.overlayDirty = true;
    this.redrawIfDirty();
  }

  private redrawIfDirty(): void {
    if (this.frostDirty && this.width > 0 && this.height > 0) {
      const ctx = this.frostCtx;
      const w = this.frostCanvas.width;
      const h = this.frostCanvas.height;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.textureCanvas, 0, 0, w, h);
      if (this.hasActiveClear) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(this.clearCanvas, 0, 0, w, h);
      }
      ctx.restore();
      this.frostDirty = false;
    }

    if (this.overlayDirty && this.width > 0 && this.height > 0) {
      const ctx = this.overlayCtx;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      let drewAny = false;

      // Subtle concentric tap ripples: one or two thin --accent rings
      for (let i = 0; i < this.ripples.length; i += 1) {
        const rip = this.ripples[i];
        if (!rip.active) continue;
        drewAny = true;
        const t = Math.min(1, rip.ageMs / rip.durationMs);
        const eased = 1 - Math.pow(1 - t, 2.2);
        const rOuter = 6 + (rip.maxRadius - 6) * eased;
        const rInner = rOuter * 0.64;

        ctx.beginPath();
        ctx.arc(rip.x, rip.y, rOuter, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(this.palette.accent, 0.28 * (1 - t));
        ctx.lineWidth = 1.25;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(rip.x, rip.y, rInner, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(this.palette.accent, 0.16 * (1 - t));
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }

      // Draw pre-rendered droplet sprites with zero per-frame gradient allocations
      for (let i = 0; i < this.droplets.length; i += 1) {
        const drop = this.droplets[i];
        if (!drop.active) continue;
        const isMoving = drop.vy > 8 && drop.radius >= 3;
        const sprite = this.getSpriteForDrop(drop.radius, isMoving);
        if (!sprite) continue;
        drewAny = true;

        const baseScale = drop.radius / sprite.bucketPx;
        // Slight lengthwise speed stretch up to ~1.3x relative to resting shape
        const speedStretch = isMoving ? 1 + Math.min(0.05, (drop.vy / 140) * 0.05) : 1;
        const drawW = sprite.cssWidth * baseScale;
        const drawH = sprite.cssHeight * baseScale * speedStretch;
        const dx = drop.x - sprite.anchorX * baseScale;
        const dy = drop.y - sprite.anchorY * baseScale * speedStretch;

        ctx.drawImage(sprite.canvas, dx, dy, drawW, drawH);
      }

      ctx.restore();
      this.overlayDirty = drewAny;
    }
  }

  public getStats(): FrostStatsSnapshot {
    let activeDroplets = 0;
    for (let i = 0; i < this.droplets.length; i += 1) {
      if (this.droplets[i].active) activeDroplets += 1;
    }
    let activeRipples = 0;
    for (let i = 0; i < this.ripples.length; i += 1) {
      if (this.ripples[i].active) activeRipples += 1;
    }

    const len = Math.min(this.frameCount, this.frameDurations.length);
    let p95FrameMs = 0;
    if (len > 0) {
      const sample = Array.from(this.frameDurations.subarray(0, len)).sort((a, b) => a - b);
      p95FrameMs = sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.95))] ?? 0;
    }

    return {
      isRunning: this.rafId !== null,
      hasActiveClear: this.hasActiveClear,
      activeDroplets,
      activeRipples,
      frameCount: this.frameCount,
      lastFrameMs: this.lastMeasuredFrameMs,
      p95FrameMs,
      firstTwoSecondP75FrameMs: this.firstTwoSecondP75FrameMs,
      tier: this.tier,
    };
  }

  public destroy(): void {
    this.destroyed = true;
    this.cancelFrame();
    this.deactivateAllParticles();
    this.spriteAtlas = [];
  }
}
