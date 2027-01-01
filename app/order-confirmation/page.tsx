import type { Metadata } from 'next';
import OrderConfirmationClient from '@/components/checkout/OrderConfirmationClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Order Confirmation — Thank You for Ordering',
  description:
    'Your MIVESSORA order has been received and is now being processed. Review payment confirmation details or continue browsing skincare products.',
  path: '/order-confirmation',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function OrderConfirmationPage() {
  return <OrderConfirmationClient />;
}
