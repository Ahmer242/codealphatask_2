import type { Metadata } from 'next';
import LegalPageShell from '@/components/legal/LegalPageShell';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_COST } from '@/lib/constants/config';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Shipping Information — Pakistan PKR Rates',
  description:
    'Review MIVESSORA shipping fees in Pakistan, including Rs. 250 standard delivery, Rs. 2,500 free shipping threshold, and order support contact.',
  path: '/shipping-info',
});

export default function ShippingInfoPage() {
  return (
    <LegalPageShell title="Shipping Information">
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Current checkout settings</h2>
        <p className="mt-2">
          The current application configuration charges Rs. {STANDARD_SHIPPING_COST.toLocaleString()}
          {' '}below Rs. {FREE_SHIPPING_THRESHOLD.toLocaleString()} and applies free shipping at or
          above that order subtotal. Owner confirmation required before publication: [OWNER TO VERIFY].
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Delivery details</h2>
        <p className="mt-2">
          Delivery coverage, courier partners, processing time, delivery estimates, tracking
          availability, remote-area limits, and failed-delivery handling are not confirmed in the
          current application data. The owner must supply and verify each item before publication:
          [OWNER TO VERIFY].
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Order support</h2>
        <p className="mt-2">
          For an order or delivery question, contact MIVESSORA at{' '}
          <a className="underline" href="mailto:mivessora@gmail.com">mivessora@gmail.com</a>.
          The owner must confirm the support hours and expected response time.
        </p>
      </section>
    </LegalPageShell>
  );
}
