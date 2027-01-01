import type { Metadata } from 'next';
import LegalPageShell from '@/components/legal/LegalPageShell';
import { RETURN_POLICY_DAYS } from '@/lib/constants/config';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Returns & Exchanges Policy — Order Support',
  description:
    'Review the draft MIVESSORA returns and exchanges policy for skincare orders, including the 7-day request setting and customer support contact.',
  path: '/returns-exchanges',
});

export default function ReturnsExchangesPage() {
  return (
    <LegalPageShell title="Returns and Exchanges">
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Request window</h2>
        <p className="mt-2">
          The current application setting is {RETURN_POLICY_DAYS} days from delivery. Start date,
          eligible reasons, and the final return window require owner and legal confirmation:
          [OWNER TO VERIFY].
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Product condition, including opened skincare</h2>
        <p className="mt-2">
          Eligibility for unopened, unused, damaged, incorrect, or hygiene-sealed items:
          [OWNER TO VERIFY]. Whether opened or used skincare can be returned or exchanged:
          [OWNER TO VERIFY WITH QUALIFIED COUNSEL]. This draft does not state that opened skincare
          is automatically excluded.
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">How to request help</h2>
        <p className="mt-2">
          Contact <a className="underline" href="mailto:mivessora@gmail.com">mivessora@gmail.com</a>
          {' '}with your order number and a description of the issue. Required evidence, return
          authorization, return shipping responsibility, and processing steps: [OWNER TO VERIFY].
        </p>
      </section>
      <section>
        <h2 className="text-xl font-semibold text-neutral-900">Refunds and exchanges</h2>
        <p className="mt-2">
          Eligible refund methods, fees, Cash on Delivery refund arrangements, and processing
          times: [OWNER TO VERIFY]. Publish only after the actual store process and applicable
          consumer requirements have been confirmed.
        </p>
      </section>
    </LegalPageShell>
  );
}
