import type { Metadata } from 'next';
import ResetPasswordClient from '@/components/auth/ResetPasswordClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Choose a New Password for Your Account',
  description:
    'Enter and confirm a new password to complete recovery for your MIVESSORA customer account and sign back in to view your orders and profile page.',
  path: '/reset-password',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function ResetPasswordPage() {
  return <ResetPasswordClient />;
}
