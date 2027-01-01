'use client';

import { useEffect, useRef, useState } from 'react';
import { subscribeAnnouncements } from '@/lib/a11y/announcer';

/**
 * Single global visually hidden polite live region for cart and wishlist updates.
 */
export default function LiveAnnouncer() {
  const [announcement, setAnnouncement] = useState('');
  const toggleRef = useRef(false);

  useEffect(() => {
    return subscribeAnnouncements((message) => {
      // Clear first then set on next animation frame so identical consecutive
      // messages are still re-announced by assistive technology.
      setAnnouncement('');
      toggleRef.current = !toggleRef.current;
      requestAnimationFrame(() => {
        setAnnouncement(message);
      });
    });
  }, []);

  return (
    <div
      id="a11y-live-announcer"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
    >
      {announcement}
    </div>
  );
}
