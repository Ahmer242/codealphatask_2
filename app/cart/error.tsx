'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function CartError({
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
      route="/cart"
      title="Unable to load your cart"
      description="Your saved items are safe in browser storage. Try reloading the cart or browsing products."
      backHref="/products"
      backLabel="Continue Shopping"
    />
  );
}
