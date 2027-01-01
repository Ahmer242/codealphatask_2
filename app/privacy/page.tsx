import type { Metadata } from 'next';
import LegalPageShell from '@/components/legal/LegalPageShell';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Privacy Policy — How We Handle Your Data',
  description:
    'Read the MIVESSORA privacy policy to learn what customer, order, contact, and browser storage information our store handles and how to reach us.',
  path: '/privacy',
});

export default function PrivacyPage() {
  return (
    <LegalPageShell title="Privacy Policy">
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Information handled by the store</h2>
        <p className="mt-2">
          Depending on how you use the site, information may include account name and email,
          delivery address and phone number, order and payment-status details, contact-form
          messages, newsletter email, and review text and rating. The site also stores cart and
          wishlist data in browser storage. Confirm this inventory against the production
          configuration before publication.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Why information is used</h2>
        <p className="mt-2">
          The application uses order and delivery details to create and manage orders, contact
          details to respond to requests and send order messages, and account data to provide
          account features. Newsletter addresses are used for subscriptions. Review submissions
          may be displayed after approval.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Service providers and analytics</h2>
        <p className="mt-2">
          The inspected application uses Supabase for database, authentication, and image storage;
          Vercel for hosting and delivery; Safepay for checkout payment processing; and Resend for
          transactional email. No analytics vendor integration was found in the inspected source.
          The owner must confirm deployment-level analytics, provider locations, and each
          provider&apos;s current privacy terms before publication.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Retention</h2>
        <p className="mt-2">
          The application does not define a complete retention schedule. The owner must set and
          publish retention periods for accounts, orders, contact messages, newsletter records,
          reviews, logs, backups, and deletion requests: [OWNER TO VERIFY].
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Your requests</h2>
        <p className="mt-2">
          You may contact us to request access to, correction of, or deletion of information
          associated with you. Requests may be subject to records that must be retained for
          order, accounting, security, or legal purposes. The owner must confirm the applicable
          process and response times with legal counsel.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Contact</h2>
        <p className="mt-2">
          MIVESSORA privacy contact: <a className="underline" href="mailto:mivessora@gmail.com">mivessora@gmail.com</a>.
          Legal business name and postal address: [OWNER TO VERIFY].
        </p>
      </section>
    </LegalPageShell>
  );
}
