import type { Metadata } from 'next';
import WishlistClient from '@/components/wishlist/WishlistClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Saved Wishlist — Favorite Skincare Picks',
  description:
    'View skincare and beauty items saved in your MIVESSORA wishlist, check current PKR prices, and move favorite products into your shopping cart.',
  path: '/wishlist',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function WishlistPage() {
  return <WishlistClient />;
}