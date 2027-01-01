'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function ProductsError({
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
      route="/products"
      title="Unable to load products"
      description="We encountered a temporary issue loading the product catalog. Please retry in a moment."
      backHref="/"
      backLabel="Return Home"
    />
  );
}
