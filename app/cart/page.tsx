import type { Metadata } from 'next';
import CartClient from '@/components/cart/CartClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Your Shopping Cart — Review Skincare Items',
  description:
    'Review your selected skincare products, quantities, and PKR subtotals in the MIVESSORA shopping cart before proceeding to delivery checkout.',
  path: '/cart',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function CartPage() {
  return <CartClient />;
}