import type { Metadata } from 'next';
import ResetPasswordClient from '@/components/auth/ResetPasswordClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Update Your Account Password',
  description:
    'Set a new password for your MIVESSORA customer account and invalidate other active sign-in sessions.',
  path: '/auth/update-password',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function UpdatePasswordPage() {
  return <ResetPasswordClient />;
}
