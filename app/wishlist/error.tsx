'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function WishlistError({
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
      route="/wishlist"
      title="Unable to load your wishlist"
      description="We had trouble displaying your wishlist. Please try again or explore all products."
      backHref="/products"
      backLabel="Browse Products"
    />
  );
}
