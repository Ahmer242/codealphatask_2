import type { Metadata } from 'next';
import CheckoutClient from '@/components/checkout/CheckoutClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Checkout — Review Order',
  description: 'Review your MIVESSORA order items, delivery details, and total in PKR.',
  path: '/checkout/review',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function CheckoutReviewPage() {
  return <CheckoutClient initialStep="review" />;
}
