import type { Metadata } from 'next';
import ForgotPasswordClient from '@/components/auth/ForgotPasswordClient';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Forgot Password — Reset Account Access',
  description:
    'Request a password reset email for your MIVESSORA customer account to choose a new password and restore access to your order history and profile.',
  path: '/forgot-password',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

export default function ForgotPasswordPage() {
  return <ForgotPasswordClient />;
}
