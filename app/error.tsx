'use client';

import RouteErrorFallback from '@/components/ui/RouteErrorFallback';

export default function RootError({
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
      route="/"
      title="We hit an unexpected issue"
      description="This page could not be displayed right now. Please try again or return to the storefront."
    />
  );
}
