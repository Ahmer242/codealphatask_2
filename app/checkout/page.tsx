import type { Metadata } from 'next';
import CheckoutClient from '@/components/checkout/CheckoutClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Secure Checkout — Delivery & PKR Payment',
  description:
    'Complete your MIVESSORA order by entering Pakistan delivery details and choosing Cash on Delivery or Safepay card, JazzCash, or EasyPaisa payment.',
  path: '/checkout',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function CheckoutPage() {
  return <CheckoutClient />;
}