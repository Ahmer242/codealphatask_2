import type { Metadata } from 'next';
import CookiePreferencesButton from '@/components/analytics/CookiePreferencesButton';
import LegalPageShell from '@/components/legal/LegalPageShell';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Cookie Policy — Session & Storage Details',
  description:
    'Understand how MIVESSORA uses essential session cookies, local browser storage for cart and wishlist state, and third-party checkout services.',
  path: '/cookie-policy',
});

export default function CookiePolicyPage() {
  return (
    <LegalPageShell title="Cookie Policy">
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Cookies and browser storage</h2>
        <p className="mt-2">
          The application uses authentication/session cookies for account features and the
          administrator session. It also stores cart and wishlist state in browser local storage;
          that storage is not a cookie. Clearing local storage may remove saved cart or wishlist
          items from that browser.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Analytics and third parties</h2>
        <p className="mt-2">
          Optional storefront analytics (Google Analytics 4 or Plausible, when configured) remain
          disabled by default and load only after you choose &ldquo;Accept analytics&rdquo; in our
          consent prompt. Storefront analytics emit typed catalog and order-value events only and
          exclude email addresses, phone numbers, names, and shipping addresses. Error monitoring
          (Sentry, with PII scrubbing enabled), hosting telemetry (Vercel Analytics &amp; Speed
          Insights), database services (Supabase), and configured checkout providers (Safepay) operate
          to keep the storefront secure and reliable.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Managing storage</h2>
        <p className="mt-2">
          You can update or withdraw your analytics consent at any time using the button below, or
          clear cookies and local storage through your browser settings. Some account or checkout
          features may not work correctly when essential session storage is blocked.
        </p>
        <div className="mt-4">
          <CookiePreferencesButton />
        </div>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Contact</h2>
        <p className="mt-2">
          Send privacy or cookie questions to{' '}
          <a className="underline" href="mailto:mivessora@gmail.com">mivessora@gmail.com</a>.
        </p>
      </section>
    </LegalPageShell>
  );
}
