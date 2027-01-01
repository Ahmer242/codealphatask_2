import type { Metadata } from 'next';
import CheckoutClient from '@/components/checkout/CheckoutClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Checkout — Information',
  description: 'Enter your contact details and Pakistan delivery address.',
  path: '/checkout/information',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function CheckoutInformationPage() {
  return <CheckoutClient initialStep="information" />;
}
