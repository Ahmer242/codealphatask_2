'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function CheckoutError({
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
      route="/checkout"
      title="Checkout encountered an error"
      description="Your order was not submitted yet. Please retry or return to your shopping cart."
      backHref="/cart"
      backLabel="Back to Cart"
    />
  );
}
