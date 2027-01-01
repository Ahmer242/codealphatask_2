import type { Metadata } from 'next';
import CheckoutClient from '@/components/checkout/CheckoutClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Checkout — Payment',
  description: 'Choose Cash on Delivery or an available Pakistan payment method.',
  path: '/checkout/payment',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function CheckoutPaymentPage() {
  return <CheckoutClient initialStep="payment" />;
}
