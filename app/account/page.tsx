import type { Metadata } from 'next';
import ProfileClient from '@/components/account/ProfileClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'My Customer Account, Addresses & Orders',
  description:
    'Manage your MIVESSORA customer profile, saved Pakistan shipping addresses, order history, and account privacy controls.',
  path: '/account',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function AccountPage() {
  return <ProfileClient />;
}
