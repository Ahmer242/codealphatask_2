import type { Metadata } from 'next';
import ProfileClient from '@/components/account/ProfileClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Customer Account Profile & Order History',
  description:
    'Manage your MIVESSORA customer profile, review saved Pakistan shipping information, and track order statuses and downloadable invoices online.',
  path: '/profile',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function ProfilePage() {
  return <ProfileClient />;
}
