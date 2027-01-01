'use client';

import { useEffect, useRef } from 'react';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

function getWindowTurnstile(): TurnstileApi | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile;
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';

interface TurnstileWidgetProps {
  onTokenChange: (token: string) => void;
  resetCounter?: number;
  label?: string;
}

export default function TurnstileWidget({
  onTokenChange,
  resetCounter = 0,
  label = 'Security verification',
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbackRef = useRef(onTokenChange);

  useEffect(() => {
    callbackRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !containerRef.current) return;

    let cancelled = false;
    const renderWidget = () => {
      const api = getWindowTurnstile();
      if (cancelled || !api || !containerRef.current) return;
      if (widgetIdRef.current) {
        api.reset(widgetIdRef.current);
        return;
      }
      widgetIdRef.current = api.render(containerRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (token) => callbackRef.current(token),
        'expired-callback': () => callbackRef.current(''),
        'error-callback': () => callbackRef.current(''),
      });
    };

    if (getWindowTurnstile()) {
      renderWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/"]',
      );
      if (existingScript) {
        existingScript.addEventListener('load', renderWidget);
      } else {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.addEventListener('load', renderWidget);
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      const api = getWindowTurnstile();
      if (widgetIdRef.current && api) {
        api.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const api = getWindowTurnstile();
    if (resetCounter > 0 && widgetIdRef.current && api) {
      api.reset(widgetIdRef.current);
      callbackRef.current('');
    }
  }, [resetCounter]);

  if (!TURNSTILE_SITE_KEY) return null;

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-neutral-700">{label}</p>
      <div ref={containerRef} />
    </div>
  );
}
