'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import Script from 'next/script';
import { announcePolite } from '@/lib/a11y/announcer';
import {
  ANALYTICS_CONSENT_OPEN_EVENT,
  getAnalyticsConsent,
  setAnalyticsConsent,
  subscribeAnalyticsConsent,
  type AnalyticsConsentStatus,
} from '@/lib/analytics/consent';

const GA_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{4,16}$/;
const PLAUSIBLE_DOMAIN_PATTERN = /^[a-z0-9.-]+\.[a-z]{2,}$/i;
const VercelTelemetry = dynamic(() => import('./VercelTelemetry'), { ssr: false });

function resolvePlausibleHost(): string {
  const raw = process.env.NEXT_PUBLIC_PLAUSIBLE_HOST?.trim() || 'https://plausible.io';
  try {
    return new URL(raw).origin;
  } catch {
    return 'https://plausible.io';
  }
}

function getClientConsent(): AnalyticsConsentStatus | 'loading' {
  return getAnalyticsConsent();
}

function getServerConsent(): AnalyticsConsentStatus | 'loading' {
  return 'loading';
}

export default function CookieConsentAndAnalytics({
  nonce,
  enableVercelTelemetry,
}: {
  nonce?: string;
  enableVercelTelemetry: boolean;
}) {
  const consent = useSyncExternalStore(
    subscribeAnalyticsConsent,
    getClientConsent,
    getServerConsent,
  );
  const [preferencesOpen, setPreferencesOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setPreferencesOpen(true);
    window.addEventListener(ANALYTICS_CONSENT_OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(ANALYTICS_CONSENT_OPEN_EVENT, handleOpen);
  }, []);

  const rawGaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() ?? '';
  const gaId = GA_MEASUREMENT_ID_PATTERN.test(rawGaId) ? rawGaId : null;

  const rawPlausibleDomain = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN?.trim() ?? '';
  const plausibleDomain = PLAUSIBLE_DOMAIN_PATTERN.test(rawPlausibleDomain)
    ? rawPlausibleDomain
    : null;
  const plausibleHost = resolvePlausibleHost();

  const shouldRenderScripts = consent === 'accepted';
  const showBanner = consent === 'unset' || preferencesOpen;

  const handleAccept = () => {
    setAnalyticsConsent('accepted');
    setPreferencesOpen(false);
    announcePolite('Analytics preferences saved: analytics enabled.');
  };

  const handleReject = () => {
    setAnalyticsConsent('rejected');
    setPreferencesOpen(false);
    announcePolite('Analytics preferences saved: necessary storage only.');
  };

  return (
    <>
      {shouldRenderScripts && gaId ? (
        <>
          <Script
            id="mivessora-ga4-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
            strategy="lazyOnload"
            nonce={nonce}
          />
          <Script id="mivessora-ga4-init" strategy="lazyOnload" nonce={nonce}>
            {`window.dataLayer=window.dataLayer||[];function gtag(){window.dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${gaId}',{anonymize_ip:true,allow_google_signals:false,allow_ad_personalization_signals:false});`}
          </Script>
        </>
      ) : null}

      {shouldRenderScripts && plausibleDomain ? (
        <Script
          id="mivessora-plausible-src"
          src={`${plausibleHost}/js/script.tagged-events.js`}
          data-domain={plausibleDomain}
          strategy="lazyOnload"
          nonce={nonce}
        />
      ) : null}

      {shouldRenderScripts && enableVercelTelemetry ? <VercelTelemetry /> : null}

      {showBanner ? (
        <aside
          role="region"
          aria-label="Cookie and analytics preferences"
          className="fixed bottom-3 right-3 left-3 sm:left-auto sm:max-w-md z-40 rounded-xl bg-soft-blue text-deep-ocean border border-deeper-blue shadow-2xl p-4"
        >
          <p className="text-sm font-semibold text-deep-ocean">Analytics &amp; Privacy</p>
          <p className="mt-1 text-xs leading-5 text-deep-ocean">
            Essential storage keeps your cart, wishlist, and checkout working. Optional analytics
            only load if you accept, with zero personal contact details shared.{' '}
            <Link
              href="/cookie-policy"
              className="underline font-medium text-deep-ocean hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-deep-ocean rounded"
            >
              Cookie Policy
            </Link>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleReject}
              className="min-h-[44px] flex-1 rounded-lg border border-deeper-blue bg-white/85 px-3 py-2 text-xs font-semibold text-deep-ocean hover:bg-white transition focus:outline-none focus:ring-2 focus:ring-deep-ocean"
            >
              Necessary only
            </button>
            <button
              type="button"
              onClick={handleAccept}
              className="min-h-[44px] flex-1 rounded-lg bg-primary-blue border border-deeper-blue px-3 py-2 text-xs font-semibold text-deep-ocean hover:bg-deeper-blue transition focus:outline-none focus:ring-2 focus:ring-deep-ocean"
            >
              Accept analytics
            </button>
          </div>
        </aside>
      ) : null}
    </>
  );
}
