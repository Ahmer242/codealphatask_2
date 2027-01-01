'use client';

type Listener = (message: string) => void;

const listeners = new Set<Listener>();
let pendingMessage: string | null = null;

/**
 * Announces status updates (cart, wishlist, UI state) to screen readers via the
 * global aria-live="polite" region.
 */
export function announcePolite(message: string): void {
  const trimmed = message.trim();
  if (!trimmed) return;
  if (listeners.size === 0) {
    pendingMessage = trimmed;
    return;
  }
  pendingMessage = null;
  listeners.forEach((listener) => listener(trimmed));
}

export function subscribeAnnouncements(listener: Listener): () => void {
  listeners.add(listener);
  if (pendingMessage) {
    const queued = pendingMessage;
    pendingMessage = null;
    listener(queued);
  }
  return () => {
    listeners.delete(listener);
  };
}
