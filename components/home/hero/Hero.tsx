import Link from 'next/link';
import Bottle from '@/components/home/hero/Bottle';
import FrostLayer from '@/components/home/hero/FrostLayer';
import Wordmark from '@/components/home/hero/Wordmark';

export interface HeroReviewSummary {
  averageRating: number;
  count: number;
}

interface HeroProps {
  fashWashHref: string;
  reviewSummary?: HeroReviewSummary | null;
}

export default function Hero({ fashWashHref, reviewSummary }: HeroProps) {
  return (
    <section
      data-hero-root
      aria-label="MIVESSORA Frosted Glass Hero"
      className="box-border relative w-full min-h-screen min-h-[100svh] overflow-hidden bg-[var(--background)] touch-pan-y flex flex-col"
    >
      {/* Shared continuous MIVESSORA wordmark sitting behind both halves */}
      <Wordmark />

      {/* Frost + Droplet + Ripple client island */}
      <FrostLayer />

      {/* Continuous asymmetric 12-column composition; internal top clearance below fixed overlay navbar */}
      <div className="relative mx-auto flex-1 w-full max-w-7xl grid grid-cols-1 items-center gap-6 px-4 pt-[124px] pb-10 sm:px-6 sm:pt-[134px] sm:pb-12 md:grid-cols-12 md:gap-6 lg:px-10 lg:pt-[124px] lg:pb-14">
        {/* Left editorial typography sits cleanly above the frost canvas (z-30) */}
        <div className="relative z-30 flex flex-col items-start md:col-span-6 lg:col-span-5">
          <div className="hero-settle hero-delay-0 flex items-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--heading)]">
              Pure · Gentle · Radiant
            </span>
          </div>

          <h1
            className="mt-4 text-balance font-semibold leading-[1.04] tracking-[-0.025em] text-[var(--heading)]"
            style={{ fontSize: 'clamp(2.35rem, 6.5vw, 5.25rem)' }}
          >
            Clear the haze.{' '}
            <span className="font-light text-[var(--heading)]">Meet</span> your skin.
          </h1>

          <p className="hero-settle hero-delay-1 mt-5 max-w-md text-base leading-relaxed text-[var(--heading)] sm:text-lg">
            Thoughtful everyday skincare, made to leave your skin feeling calm, clean, and balanced.
          </p>

          {reviewSummary && reviewSummary.count > 0 ? (
            <p className="hero-settle hero-delay-2 mt-4 inline-flex items-center gap-2 text-sm font-medium text-[var(--heading)]">
              <span aria-hidden="true">&#9733;</span>
              <span>
                {reviewSummary.averageRating.toFixed(1)} ({reviewSummary.count}{' '}
                {reviewSummary.count === 1 ? 'review' : 'reviews'})
              </span>
            </p>
          ) : null}

          <div className="hero-settle hero-delay-2 mt-7 flex w-full flex-col items-start gap-3 xs:flex-row xs:items-center xs:gap-5">
            <Link
              href="/products"
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[var(--primary)] border border-[var(--deeper-blue)] px-7 py-3 text-base font-semibold text-[var(--heading)] transition-colors duration-200 hover:bg-[var(--primary-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--heading)] focus:ring-offset-2 focus:ring-offset-[var(--background)] xs:w-auto motion-reduce:transition-none"
            >
              Shop Now
            </Link>

            <Link
              href={fashWashHref}
              className="inline-flex min-h-[44px] items-center text-base font-medium text-[var(--heading)] underline decoration-[var(--silver)] underline-offset-4 transition-colors duration-200 hover:opacity-80 hover:decoration-[var(--deeper-blue)] focus:outline-none focus:ring-2 focus:ring-[var(--heading)] focus:ring-offset-2 focus:ring-offset-[var(--background)] rounded-md px-1"
            >
              Meet FashWash
            </Link>
          </div>
        </div>

        {/* Right translucent hand-built SVG bottle sits beneath the frost canvas (z-10) */}
        <div className="relative z-10 flex items-center justify-center md:col-span-6 md:self-end md:pb-2 lg:col-span-7 lg:self-center lg:pb-0">
          <Bottle />
        </div>
      </div>
    </section>
  );
}
