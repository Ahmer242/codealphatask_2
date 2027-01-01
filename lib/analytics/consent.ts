'use client';

import { z } from '@/lib/zod-csp';

export const ANALYTICS_CONSENT_STORAGE_KEY = 'mivessora-consent-v1';
export const ANALYTICS_CONSENT_CHANGE_EVENT = 'mivessora:consent-change';
export const ANALYTICS_CONSENT_OPEN_EVENT = 'mivessora:open-consent';

export type AnalyticsConsentChoice = 'accepted' | 'rejected';
export type AnalyticsConsentStatus = 'unset' | AnalyticsConsentChoice;

const storedConsentSchema = z.object({
  version: z.literal(1),
  analytics: z.enum(['accepted', 'rejected']),
  updatedAt: z.string(),
});

export function getAnalyticsConsent(): AnalyticsConsentStatus {
  if (typeof window === 'undefined') return 'unset';
  try {
    const raw = window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    if (!raw) return 'unset';
    const parsed = storedConsentSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return 'unset';
    return parsed.data.analytics;
  } catch {
    return 'unset';
  }
}

export function hasAnalyticsConsent(): boolean {
  return getAnalyticsConsent() === 'accepted';
}

export function setAnalyticsConsent(choice: AnalyticsConsentChoice): void {
  if (typeof window === 'undefined') return;
  try {
    const record = {
      version: 1 as const,
      analytics: choice,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, JSON.stringify(record));
    const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `mivessora_consent=${choice}; Path=/; Max-Age=15552000; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore storage restriction errors cleanly
  }
  window.dispatchEvent(new CustomEvent(ANALYTICS_CONSENT_CHANGE_EVENT, { detail: { choice } }));
}

export function openCookiePreferences(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(ANALYTICS_CONSENT_OPEN_EVENT));
}

export function subscribeAnalyticsConsent(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onChange = () => listener();
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === ANALYTICS_CONSENT_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener(ANALYTICS_CONSENT_CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(ANALYTICS_CONSENT_CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}
