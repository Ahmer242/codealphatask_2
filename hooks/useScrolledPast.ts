'use client';

import { useSyncExternalStore } from 'react';

const ENTER_THRESHOLD_PX = 52;
const EXIT_THRESHOLD_PX = 24;

let currentScrolledState = false;
let rafPending = false;
const listeners = new Set<() => void>();

function evaluateScrollState(): void {
  rafPending = false;
  if (typeof window === 'undefined') return;
  const y = window.scrollY;
  const next = currentScrolledState ? y > EXIT_THRESHOLD_PX : y >= ENTER_THRESHOLD_PX;
  if (next !== currentScrolledState) {
    currentScrolledState = next;
    for (const listener of listeners) {
      listener();
    }
  }
}

function handleWindowScroll(): void {
  if (rafPending || typeof window === 'undefined') return;
  rafPending = true;
  window.requestAnimationFrame(evaluateScrollState);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== 'undefined') {
    const y = window.scrollY;
    currentScrolledState = y >= ENTER_THRESHOLD_PX;
    window.addEventListener('scroll', handleWindowScroll, { passive: true });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('scroll', handleWindowScroll);
    }
  };
}

function getSnapshot(): boolean {
  return currentScrolledState;
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * Tracks whether the viewport has scrolled past the top-of-page threshold
 * using passive scroll listeners, rAF throttling, and hysteresis (52px / 24px)
 * so transitions never flicker and trigger zero unnecessary renders.
 */
export function useScrolledPast(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
