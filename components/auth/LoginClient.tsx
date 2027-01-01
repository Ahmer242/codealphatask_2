'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, EyeOff, Lock } from 'lucide-react';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useMergeGuestCartOnLogin } from '@/hooks/useMergeGuestCartOnLogin';
import { getAuthRedirectOrigin, sanitizeNextPath } from '@/lib/auth-redirect';
import { loginSchema } from '@/lib/auth-validation';
import { createClient } from '@/lib/supabase/client';

interface LoginClientProps {
  initialNext?: string;
  initialAuthError?: string | null;
}

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';
const GOOGLE_OAUTH_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'true';

export default function LoginClient({
  initialNext = '/account',
  initialAuthError = null,
}: LoginClientProps) {
  const router = useRouter();
  const { mergeGuestCart } = useMergeGuestCartOnLogin();
  const safeNext = sanitizeNextPath(initialNext, '/account');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; general?: string }>({
    general: initialAuthError || undefined,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = useState(false);

  const [requiresCaptcha, setRequiresCaptcha] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!requiresCaptcha || !TURNSTILE_SITE_KEY || !turnstileContainerRef.current) {
      return;
    }

    let cancelled = false;

    const mountWidget = () => {
      if (cancelled || !window.turnstile || !turnstileContainerRef.current) return;
      if (turnstileWidgetIdRef.current) {
        window.turnstile.reset(turnstileWidgetIdRef.current);
        return;
      }
      turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (token) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/"]',
      );
      if (existingScript) {
        existingScript.addEventListener('load', mountWidget, { once: true });
      } else {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.addEventListener('load', mountWidget, { once: true });
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [requiresCaptcha]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const parsed = loginSchema.safeParse({
      email,
      password,
      turnstileToken: turnstileToken || undefined,
    });

    if (!parsed.success) {
      const nextErrors: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'email' && !nextErrors.email) {
          nextErrors.email = issue.message;
        }
        if (issue.path[0] === 'password' && !nextErrors.password) {
          nextErrors.password = issue.message;
        }
      }
      setErrors(nextErrors);
      return;
    }

    if (requiresCaptcha && TURNSTILE_SITE_KEY && !turnstileToken) {
      setErrors({ general: 'Please complete the security verification check before signing in.' });
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: parsed.data.email,
          password: parsed.data.password,
          turnstileToken: turnstileToken || undefined,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        requiresCaptcha?: boolean;
      };

      if (!response.ok) {
        if (payload.requiresCaptcha) {
          setRequiresCaptcha(true);
          setTurnstileToken('');
          if (turnstileWidgetIdRef.current && window.turnstile) {
            window.turnstile.reset(turnstileWidgetIdRef.current);
          }
        }
        setErrors({ general: payload.error || 'Invalid email or password.' });
        setIsLoading(false);
        return;
      }

      await mergeGuestCart();
      router.push(safeNext);
      router.refresh();
    } catch {
      setErrors({ general: 'Unable to reach sign-in service. Please try again.' });
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!GOOGLE_OAUTH_ENABLED) return;
    setErrors({});
    setIsOAuthLoading(true);
    try {
      const supabase = createClient();
      const redirectTo = `${getAuthRedirectOrigin()}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) {
        setErrors({ general: 'Could not start Google sign-in. Please try again.' });
        setIsOAuthLoading(false);
      }
    } catch {
      setErrors({ general: 'Could not start Google sign-in. Please try again.' });
      setIsOAuthLoading(false);
    }
  };

  const registerHref =
    safeNext !== '/account' ? `/register?next=${encodeURIComponent(safeNext)}` : '/register';

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-neutral-50 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8 bg-white p-8 rounded-2xl shadow-sm border border-neutral-200">
        <div className="text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center mb-4">
            <Lock className="w-6 h-6 text-neutral-900" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Welcome back</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Sign in to your account to view your orders and saved details
          </p>
        </div>

        {errors.general && (
          <div role="alert" className="p-4 text-sm text-red-700 bg-red-50 rounded-xl border border-red-200">
            {errors.general}
          </div>
        )}

        <form className="mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
          <Input
            label="Email address"
            type="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
            required
            disabled={isLoading || isOAuthLoading}
            autoComplete="email"
          />

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="login-password" className="block text-sm font-medium text-neutral-700">
                Password <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-neutral-900 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading || isOAuthLoading}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                className={`w-full min-h-[44px] pl-4 pr-12 py-2.5 rounded-lg border text-deep-ocean placeholder:text-neutral-600 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                  errors.password
                    ? 'border-red-500 focus-visible:border-red-600 focus-visible:ring-red-600'
                    : 'border-neutral-300 focus-visible:border-deep-ocean focus-visible:ring-deep-ocean'
                }`}
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={isLoading || isOAuthLoading}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-md text-neutral-600 hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            {errors.password && (
              <p id="login-password-error" role="alert" className="mt-1.5 text-sm text-red-600">
                {errors.password}
              </p>
            )}
          </div>

          {requiresCaptcha && TURNSTILE_SITE_KEY && (
            <div className="pt-1">
              <p className="text-xs font-medium text-neutral-700 mb-2">Security verification</p>
              <div ref={turnstileContainerRef} />
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            fullWidth
            isLoading={isLoading}
            disabled={isLoading || isOAuthLoading}
            className="mt-6 bg-primary-blue hover:bg-deeper-blue text-deep-ocean border border-deeper-blue"
          >
            <span>Sign In</span>
            <ArrowRight size={18} aria-hidden="true" />
          </Button>
        </form>

        {GOOGLE_OAUTH_ENABLED && (
          <div className="space-y-4">
            <div className="relative flex items-center justify-center">
              <span className="border-t border-neutral-200 w-full" aria-hidden="true" />
              <span className="bg-white px-3 text-xs uppercase tracking-wider text-neutral-500">
                Or
              </span>
              <span className="border-t border-neutral-200 w-full" aria-hidden="true" />
            </div>

            <Button
              type="button"
              variant="outline"
              size="lg"
              fullWidth
              isLoading={isOAuthLoading}
              disabled={isLoading || isOAuthLoading}
              onClick={handleGoogleSignIn}
            >
              Continue with Google
            </Button>
          </div>
        )}

        <div className="text-center pt-4 border-t border-neutral-200 text-sm text-neutral-600">
          Don&apos;t have an account?{' '}
          <Link href={registerHref} className="font-semibold text-neutral-900 hover:underline">
            Create an account
          </Link>
        </div>
      </div>
    </div>
  );
}
