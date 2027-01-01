'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function ProductDetailError({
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
      route="/products/[slug]"
      title="Unable to load product"
      description="This product page could not be loaded right now. Please try again or browse all products."
      backHref="/products"
      backLabel="Browse Products"
    />
  );
}
