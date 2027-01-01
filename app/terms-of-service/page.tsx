import type { Metadata } from 'next';
import LegalPageShell from '@/components/legal/LegalPageShell';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Terms of Service — Store & Order Policies',
  description:
    'Review the draft MIVESSORA terms of service covering PKR pricing, Cash on Delivery and Safepay checkout, product details, and customer inquiries.',
  path: '/terms-of-service',
});

export default function TermsOfServicePage() {
  return (
    <LegalPageShell title="Terms of Service">
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Store and business identity</h2>
        <p className="mt-2">
          These draft terms apply to use of the MIVESSORA online store. Registered business name,
          business address, minimum customer age, and applicable jurisdiction: [OWNER TO VERIFY].
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Orders and payment</h2>
        <p className="mt-2">
          Prices are shown in Pakistani Rupees. The current checkout code offers Cash on Delivery
          and Safepay payment options; available methods are shown during checkout and may depend
          on configuration. Order acceptance, cancellation, pricing errors, taxes, and payment
          timing must be confirmed by the owner before publication.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Product information</h2>
        <p className="mt-2">
          Product details are being reviewed. Ingredients, directions, suitability, warnings,
          volume, and any product claims must be verified by the owner before publication. Product
          information is not a substitute for advice from a qualified healthcare professional.
          The owner and legal counsel must approve this disclaimer and the final product wording.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Shipping, returns, and account use</h2>
        <p className="mt-2">
          Shipping and return terms are described on their respective pages and are drafts pending
          owner and legal review. Account, cancellation, warranty, and dispute terms: [OWNER TO VERIFY].
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Intellectual property and legal review</h2>
        <p className="mt-2">
          Site materials may be protected by applicable intellectual-property laws. The owner must
          confirm ownership or permissions for each asset. Governing law, courts, liability
          limitations, and dispute process: [OWNER TO VERIFY WITH QUALIFIED COUNSEL].
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Contact</h2>
        <p className="mt-2">
          Questions may be sent to <a className="underline" href="mailto:mivessora@gmail.com">mivessora@gmail.com</a>.
          Registered business name and postal address: [OWNER TO VERIFY].
        </p>
      </section>
    </LegalPageShell>
  );
}
