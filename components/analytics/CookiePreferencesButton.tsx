'use client';

import { openCookiePreferences } from '@/lib/analytics/consent';

export default function CookiePreferencesButton({
  className = 'inline-flex min-h-[44px] items-center rounded-lg bg-primary-blue border border-deeper-blue px-4 py-2 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition focus:outline-none focus:ring-2 focus:ring-deep-ocean',
  label = 'Manage cookie preferences',
}: {
  className?: string;
  label?: string;
}) {
  return (
    <button type="button" onClick={openCookiePreferences} className={className}>
      {label}
    </button>
  );
}
