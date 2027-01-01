import type { Metadata } from 'next';
import RegisterClient from '@/components/auth/RegisterClient';
import { sanitizeNextPath } from '@/lib/auth-redirect';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Create Your New Customer Shopping Account',
  description:
    'Register a MIVESSORA customer account to track skincare orders across Pakistan, store shipping details, and access your personal order history.',
  path: '/register',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

interface RegisterPageProps {
  searchParams: Promise<{
    next?: string | string[];
  }>;
}

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = await searchParams;
  const safeNext = sanitizeNextPath(params.next, '/account');
  return <RegisterClient initialNext={safeNext} />;
}
