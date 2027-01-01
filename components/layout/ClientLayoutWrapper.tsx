'use client';

import '@/lib/zod-csp';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import CookieConsentAndAnalytics from '@/components/analytics/CookieConsentAndAnalytics';
import LiveAnnouncer from '@/components/ui/LiveAnnouncer';
import { Toaster } from 'react-hot-toast';

export default function ClientLayoutWrapper({
  children,
  nonce,
  enableVercelTelemetry,
}: {
  children: React.ReactNode;
  nonce?: string;
  enableVercelTelemetry: boolean;
}) {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith('/admin');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-lg focus:bg-primary-blue focus:border focus:border-deeper-blue focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-deep-ocean focus:shadow-lg"
      >
        Skip to main content
      </a>
      {isAdminRoute ? (
        <div id="main" tabIndex={-1} className="focus:outline-none">
          {children}
        </div>
      ) : (
        <>
          <Header
            mobileMenuOpen={mobileMenuOpen}
            onMobileMenuOpenChange={setMobileMenuOpen}
          />
          <main
            id="main"
            tabIndex={-1}
            inert={mobileMenuOpen}
            className="focus:outline-none"
          >
            {children}
          </main>
          <div inert={mobileMenuOpen}>
            <Footer />
          </div>
          <CookieConsentAndAnalytics
            nonce={nonce}
            enableVercelTelemetry={enableVercelTelemetry}
          />
        </>
      )}
      <LiveAnnouncer />
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            color: '#111827',
            background: '#ffffff',
            border: '1px solid #d1d5db',
          },
        }}
      />
    </>
  );
}
