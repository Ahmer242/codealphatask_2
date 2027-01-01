import type { Metadata } from 'next';
import CheckoutClient from '@/components/checkout/CheckoutClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Checkout — Shipping',
  description: 'Select your Pakistan delivery city and review shipping estimates.',
  path: '/checkout/shipping',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function CheckoutShippingPage() {
  return <CheckoutClient initialStep="shipping" />;
}
