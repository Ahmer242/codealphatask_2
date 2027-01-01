'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function SearchError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  return (
    <RouteErrorFallback
      error={error}
      retry={retry}
      reset={reset}
      route="/search"
      title="Search is temporarily unavailable"
      description="We could not complete your search right now. Please retry or browse the catalog."
      backHref="/products"
      backLabel="Browse Products"
    />
  );
}
