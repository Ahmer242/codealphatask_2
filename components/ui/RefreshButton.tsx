'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw } from 'lucide-react';

export default function RefreshButton({
  label = 'Try Again',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(() => router.refresh())}
      className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-primary-blue border border-deeper-blue px-5 py-2.5 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition-colors disabled:opacity-60 ${className}`}
    >
      <RotateCcw size={16} aria-hidden="true" className={isPending ? 'animate-spin motion-reduce:animate-none' : ''} />
      {isPending ? 'Retrying…' : label}
    </button>
  );
}
