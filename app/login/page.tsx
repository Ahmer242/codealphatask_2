import type { Metadata } from 'next';
import LoginClient from '@/components/auth/LoginClient';
import { sanitizeNextPath } from '@/lib/auth-redirect';
import { buildPageMetadata, NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Sign In to Your Customer Account Online',
  description:
    'Sign in to your MIVESSORA customer account to check recent orders, review saved shipping details, and manage your skincare shopping profile.',
  path: '/login',
  canonicalPath: false,
  robots: NOINDEX_ROBOTS,
});

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  callback_failed: 'Your verification link is invalid or has expired. Please try again.',
  link_invalid: 'Your verification link is invalid or has expired. Please request a fresh link.',
  missing_code: 'Verification link could not be completed. Please request a fresh link.',
  recovery_expired: 'Your password reset link has expired. Please request a new one.',
  access_denied: 'Sign-in was cancelled or denied. Please try again.',
};

interface LoginPageProps {
  searchParams: Promise<{
    next?: string | string[];
    authError?: string | string[];
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const safeNext = sanitizeNextPath(params.next, '/account');
  const rawError = Array.isArray(params.authError) ? params.authError[0] : params.authError;
  const authErrorMessage = rawError
    ? AUTH_ERROR_MESSAGES[rawError] ?? 'Authentication could not be completed. Please try again.'
    : null;

  return <LoginClient initialNext={safeNext} initialAuthError={authErrorMessage} />;
}
