'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Eye, EyeOff, RefreshCw, UserPlus } from 'lucide-react';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useMergeGuestCartOnLogin } from '@/hooks/useMergeGuestCartOnLogin';
import { getAuthRedirectOrigin, sanitizeNextPath } from '@/lib/auth-redirect';
import { registerSchema } from '@/lib/auth-validation';
import { createClient } from '@/lib/supabase/client';

const RESEND_COOLDOWN_SECONDS = 60;

interface RegisterClientProps {
  initialNext?: string;
}

export default function RegisterClient({ initialNext = '/account' }: RegisterClientProps) {
  const router = useRouter();
  const { mergeGuestCart } = useMergeGuestCartOnLogin();
  const safeNext = sanitizeNextPath(initialNext, '/account');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    general?: string;
  }>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [isResending, setIsResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const getEmailRedirectUrl = () => {
    const origin = getAuthRedirectOrigin();
    return `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const parsed = registerSchema.safeParse({
      fullName,
      email,
      password,
    });

    if (!parsed.success) {
      const nextErrors: { fullName?: string; email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'fullName' && !nextErrors.fullName) nextErrors.fullName = issue.message;
        if (key === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (key === 'password' && !nextErrors.password) nextErrors.password = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setIsLoading(true);

    try {
      const supabase = createClient();
      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: parsed.data.password,
        options: {
          emailRedirectTo: getEmailRedirectUrl(),
          data: {
            full_name: parsed.data.fullName.trim(),
          },
        },
      });

      if (error) {
        setErrors({
          general:
            'Unable to complete registration with these details. If you already have an account, please sign in or reset your password.',
        });
        setIsLoading(false);
        return;
      }

      if (data.session) {
        await mergeGuestCart();
        router.push(safeNext);
        router.refresh();
        return;
      }

      setEmail(normalizedEmail);
      setIsSuccess(true);
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } catch {
      setErrors({ general: 'An unexpected error occurred. Please try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (cooldownSeconds > 0 || isResending || !email) return;
    setIsResending(true);
    setResendFeedback(null);

    try {
      const supabase = createClient();
      await supabase.auth.resend({
        type: 'signup',
        email,
        options: {
          emailRedirectTo: getEmailRedirectUrl(),
        },
      });
      setResendFeedback('Confirmation email sent again. Please check your inbox and spam folder.');
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } catch {
      setResendFeedback('Unable to resend email right now. Please try again shortly.');
    } finally {
      setIsResending(false);
    }
  };

  if (isSuccess) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-neutral-50 sm:px-6 lg:px-8">
        <div className="w-full max-w-md space-y-6 bg-white p-8 rounded-2xl shadow-sm border border-neutral-200 text-center">
          <div className="mx-auto w-14 h-14 rounded-full bg-green-100 flex items-center justify-center text-green-600">
            <CheckCircle2 size={32} aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900">Check your email</h1>
          <p className="text-sm text-neutral-600">
            We&apos;ve sent a confirmation link to{' '}
            <strong className="text-neutral-900">{email}</strong>. Click the link in your inbox to activate your account.
          </p>

          {resendFeedback && (
            <div role="status" className="p-3 text-xs text-neutral-700 bg-neutral-100 rounded-xl border border-neutral-200">
              {resendFeedback}
            </div>
          )}

          <div className="space-y-3 pt-2">
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={handleResendConfirmation}
              isLoading={isResending}
              disabled={cooldownSeconds > 0 || isResending}
            >
              <RefreshCw size={16} aria-hidden="true" />
              <span>
                {cooldownSeconds > 0
                  ? `Resend confirmation email (${cooldownSeconds}s)`
                  : 'Resend confirmation email'}
              </span>
            </Button>

            <Link
              href={safeNext !== '/account' ? `/login?next=${encodeURIComponent(safeNext)}` : '/login'}
              className="w-full inline-flex items-center justify-center min-h-[44px] py-3 px-6 rounded-xl bg-primary-blue border border-deeper-blue text-deep-ocean font-semibold hover:bg-deeper-blue transition-colors"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-neutral-50 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8 bg-white p-8 rounded-2xl shadow-sm border border-neutral-200">
        <div className="text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center mb-4">
            <UserPlus className="w-6 h-6 text-neutral-900" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Create an account</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Track your orders, save addresses, and check out faster across Pakistan
          </p>
        </div>

        {errors.general && (
          <div role="alert" className="p-4 text-sm text-red-700 bg-red-50 rounded-xl border border-red-200">
            {errors.general}
          </div>
        )}

        <form className="mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
          <Input
            label="Full Name"
            type="text"
            placeholder="Amina Khan"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            error={errors.fullName}
            required
            disabled={isLoading}
            autoComplete="name"
          />

          <Input
            label="Email address"
            type="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
            required
            disabled={isLoading}
            autoComplete="email"
          />

          <div>
            <label htmlFor="register-password" className="block text-sm font-medium text-neutral-700 mb-1">
              Password <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="8 to 72 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'register-password-error' : 'register-password-help'}
                className={`w-full min-h-[44px] pl-4 pr-12 py-2.5 rounded-lg border text-deep-ocean placeholder:text-neutral-600 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                  errors.password
                    ? 'border-red-500 focus-visible:border-red-600 focus-visible:ring-red-600'
                    : 'border-neutral-300 focus-visible:border-deep-ocean focus-visible:ring-deep-ocean'
                }`}
                required
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={isLoading}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-md text-neutral-600 hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            <p id="register-password-help" className="mt-1 text-xs text-neutral-600">
              Use 8 to 72 characters (a memorable passphrase works great).
            </p>
            {errors.password && (
              <p id="register-password-error" role="alert" className="mt-1 text-sm text-red-600">
                {errors.password}
              </p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            fullWidth
            isLoading={isLoading}
            disabled={isLoading}
            className="mt-6 bg-primary-blue hover:bg-deeper-blue text-deep-ocean border border-deeper-blue"
          >
            <span>Create Account</span>
            <ArrowRight size={18} aria-hidden="true" />
          </Button>
        </form>

        <div className="text-center pt-4 border-t border-neutral-200 text-sm text-neutral-600">
          Already have an account?{' '}
          <Link
            href={safeNext !== '/account' ? `/login?next=${encodeURIComponent(safeNext)}` : '/login'}
            className="font-semibold text-neutral-900 hover:underline"
          >
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
