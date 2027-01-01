'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Tracks scroll direction and returns whether the navbar should be visible.
 *
 * - Scrolling down past a small delta threshold → hide (slide up).
 * - Scrolling up past the same threshold → show (slide down).
 * - At the very top of the page (scrollY ≤ 10) → always visible.
 * - When a menu is open → freeze visibility so scroll inside the menu doesn't
 *   accidentally hide the navbar.
 * - Uses requestAnimationFrame for throttling.
 *
 * @param scrollDelta  Minimum scroll distance (px) before toggling. Default 8.
 * @param isMenuOpen   Pass `true` while a mobile/dropdown menu is open.
 */
export function useScrollDirection(
  scrollDelta: number = 8,
  isMenuOpen: boolean = false,
): boolean {
  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);
  const ticking = useRef(false);

  const update = useCallback(() => {
    const currentScrollY = window.scrollY;

    // Always visible at the very top of the page
    if (currentScrollY <= 10) {
      setVisible(true);
      lastScrollY.current = currentScrollY;
      ticking.current = false;
      return;
    }

    // Don't toggle while a menu is open
    if (isMenuOpen) {
      lastScrollY.current = currentScrollY;
      ticking.current = false;
      return;
    }

    const delta = currentScrollY - lastScrollY.current;

    if (delta > scrollDelta) {
      // Scrolling down → hide
      setVisible(false);
      lastScrollY.current = currentScrollY;
    } else if (delta < -scrollDelta) {
      // Scrolling up → show
      setVisible(true);
      lastScrollY.current = currentScrollY;
    }
    // If |delta| <= scrollDelta we intentionally skip the update so that
    // tiny jitter doesn't flip the state.

    ticking.current = false;
  }, [scrollDelta, isMenuOpen]);

  const handleScroll = useCallback(() => {
    if (!ticking.current) {
      ticking.current = true;
      requestAnimationFrame(update);
    }
  }, [update]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Initialise from current scroll position (state starts true)
    lastScrollY.current = window.scrollY;

    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [handleScroll]);

  return visible;
}