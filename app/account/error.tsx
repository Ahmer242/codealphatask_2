'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function AccountError({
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
      route="/account"
      title="Unable to load your account"
      description="We could not retrieve your customer account details right now. Please try again."
      backHref="/"
      backLabel="Return Home"
    />
  );
}
