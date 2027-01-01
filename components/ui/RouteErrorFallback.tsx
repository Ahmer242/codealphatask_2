'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { getSafeErrorInfo, reportError } from '@/lib/observability';

export interface RouteErrorFallbackProps {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
  route: string;
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}

export default function RouteErrorFallback({
  error,
  retry,
  reset,
  route,
  title = 'Something went wrong',
  description = 'We could not load this page right now. Please try again in a moment.',
  backHref = '/',
  backLabel = 'Return Home',
}: RouteErrorFallbackProps) {
  const { digest } = getSafeErrorInfo(error);

  useEffect(() => {
    reportError(error, { route, source: 'segment-error-boundary', digest });
  }, [error, route, digest]);

  const handleRetry = () => {
    if (typeof retry === 'function') {
      retry();
      return;
    }
    if (typeof reset === 'function') {
      reset();
      return;
    }
    window.location.reload();
  };

  return (
    <div className="min-h-[60vh] bg-ivory px-4 py-12 sm:py-16 flex items-center justify-center">
      <div
        role="alert"
        className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-6 sm:p-8 text-center shadow-sm"
      >
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-600">
          <AlertTriangle size={28} aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-neutral-900 mb-2">{title}</h1>
        <p className="text-sm sm:text-base text-neutral-600 mb-4">{description}</p>
        {digest ? (
          <p className="mb-6 rounded-lg bg-neutral-50 border border-neutral-200 px-3 py-2 text-xs text-neutral-700">
            Support reference: <span className="font-mono font-semibold">{digest}</span>
          </p>
        ) : null}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            type="button"
            onClick={handleRetry}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-primary-blue border border-deeper-blue px-6 py-2.5 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition-colors"
          >
            <RotateCcw size={16} aria-hidden="true" />
            Try Again
          </button>
          <Link
            href={backHref}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border-2 border-crystal-silver px-6 py-2.5 text-sm font-semibold text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40 transition-colors"
          >
            <Home size={16} aria-hidden="true" />
            {backLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
