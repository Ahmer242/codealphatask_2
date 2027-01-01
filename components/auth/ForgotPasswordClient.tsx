'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { getAuthRedirectOrigin } from '@/lib/auth-redirect';
import { forgotPasswordSchema } from '@/lib/auth-validation';
import { createClient } from '@/lib/supabase/client';

export default function ForgotPasswordClient() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please enter a valid email address.');
      return;
    }

    setIsLoading(true);

    try {
      const supabase = createClient();
      const redirectTo = `${getAuthRedirectOrigin()}/auth/callback?next=${encodeURIComponent('/auth/update-password')}`;

      await supabase.auth.resetPasswordForEmail(parsed.data.email.trim().toLowerCase(), {
        redirectTo,
      });

      // Always show a generic confirmation message to prevent account enumeration.
      setIsSubmitted(true);
    } catch {
      setIsSubmitted(true);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-neutral-50 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8 bg-white p-8 rounded-2xl shadow-sm border border-neutral-200">
        <div className="text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center mb-4">
            <KeyRound className="w-6 h-6 text-neutral-900" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Reset your password</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Enter your email address and we&apos;ll send you a link to set a new password.
          </p>
        </div>

        {isSubmitted ? (
          <div className="space-y-6 text-center">
            <div role="status" className="p-4 bg-green-50 rounded-xl border border-green-200 text-left flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-sm text-green-800 leading-relaxed">
                If an account exists with that email address, we&apos;ve sent password reset instructions. Please check your inbox and spam folder.
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-neutral-900 hover:underline"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        ) : (
          <form className="mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
            <Input
              label="Email address"
              type="email"
              inputMode="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={error}
              required
              disabled={isLoading}
              autoComplete="email"
            />

            <Button
              type="submit"
              size="lg"
              fullWidth
              isLoading={isLoading}
              disabled={isLoading}
              className="mt-6 bg-primary-blue hover:bg-deeper-blue text-deep-ocean border border-deeper-blue"
            >
              Send Reset Link
            </Button>

            <div className="text-center pt-2">
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-neutral-600 hover:text-neutral-900 transition-colors"
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Back to Sign In</span>
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
