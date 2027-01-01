'use client';

import React, { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useSSRReducedMotion } from '@/hooks/useReducedMotion';

export interface AnnouncementMarqueeProps {
  /** Main announcement copy */
  text?: string;
  /** Separator symbol between phrases */
  separator?: string;
  /** Number of times the text repeats per track half */
  repeatCount?: number;
  /** Duration of full 360-degree loop in seconds */
  duration?: number;
  /** Tailwind background color utility class */
  backgroundColor?: string;
  /** Height / padding utility classes (approx 70-90px height) */
  heightClass?: string;
  /** Whether to pause scrolling on hover */
  pauseOnHover?: boolean;
  /** Optional container class overrides */
  className?: string;
}

export default function AnnouncementMarquee({
  text = 'MIVESSORA skincare and beauty product information',
  separator = '✦',
  repeatCount = 4,
  duration = 30,
  backgroundColor = 'bg-soft-blue border-y border-deeper-blue/70',
  heightClass = 'py-6 sm:py-7 min-h-[75px]',
  pauseOnHover = true,
  className = '',
}: AnnouncementMarqueeProps) {
  const reduceMotion = useSSRReducedMotion();
  const [isPaused, setIsPaused] = useState(false);
  const items = Array.from({ length: repeatCount }, (_, i) => i);

  // If user prefers reduced motion, render static centered text
  if (reduceMotion) {
    return (
      <section
        className={`w-full overflow-hidden ${backgroundColor} ${heightClass} flex items-center justify-center text-deep-ocean px-4 text-center ${className}`}
        aria-label="Announcement"
      >
        <p className="text-base sm:text-lg font-medium tracking-wide">
          <span className="text-deep-ocean/80 mr-3" aria-hidden="true">{separator}</span>
          <span>{text}</span>
          <span className="text-deep-ocean/80 ml-3" aria-hidden="true">{separator}</span>
        </p>
      </section>
    );
  }

  return (
    <section
      className={`w-full overflow-hidden ${backgroundColor} ${heightClass} flex items-center group relative select-none pr-14 ${pauseOnHover ? 'pause-on-hover' : ''
        } ${className}`}
      aria-label="Announcement marquee"
    >
      <div
        className="animate-marquee flex items-center whitespace-nowrap"
        style={
          {
            '--marquee-duration': `${duration}s`,
            animationPlayState: isPaused ? 'paused' : 'running',
          } as React.CSSProperties
        }
      >
        {/* Track Half 1 (Accessible to screen readers) */}
        <div className="flex items-center">
          {items.map((i) => (
            <span
              key={`track1-${i}`}
              className="text-deep-ocean text-base sm:text-lg font-medium tracking-wide px-5 sm:px-8 flex items-center gap-5 sm:gap-8"
            >
              <span>{text}</span>
              <span className="text-deep-ocean/80 text-sm sm:text-base" aria-hidden="true">{separator}</span>
            </span>
          ))}
        </div>

        {/* Track Half 2 (Duplicate loop for seamless infinite scroll - hidden from screen readers) */}
        <div className="flex items-center" aria-hidden="true">
          {items.map((i) => (
            <span
              key={`track2-${i}`}
              className="text-deep-ocean text-base sm:text-lg font-medium tracking-wide px-5 sm:px-8 flex items-center gap-5 sm:gap-8"
            >
              <span>{text}</span>
              <span className="text-deep-ocean/80 text-sm sm:text-base">{separator}</span>
            </span>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setIsPaused((prev) => !prev)}
        aria-pressed={isPaused}
        aria-label={isPaused ? 'Play announcement marquee' : 'Pause announcement marquee'}
        className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-10 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg bg-primary-blue border border-deeper-blue text-deep-ocean hover:bg-deeper-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean transition-colors"
      >
        {isPaused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
      </button>
    </section>
  );
}
