'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function ProfileError({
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
      route="/profile"
      title="Unable to load your account"
      description="We could not retrieve your account profile right now. Please try again."
      backHref="/"
      backLabel="Return Home"
    />
  );
}
