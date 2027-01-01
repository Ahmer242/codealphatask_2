'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import Button from '@/components/ui/Button';
import { updatePasswordSchema } from '@/lib/auth-validation';
import { createClient } from '@/lib/supabase/client';

export default function ResetPasswordClient() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<{ password?: string; confirmPassword?: string; general?: string }>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const parsed = updatePasswordSchema.safeParse({
      password,
      confirmPassword,
    });

    if (!parsed.success) {
      const nextErrors: { password?: string; confirmPassword?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'password' && !nextErrors.password) {
          nextErrors.password = issue.message;
        }
        if (issue.path[0] === 'confirmPassword' && !nextErrors.confirmPassword) {
          nextErrors.confirmPassword = issue.message;
        }
      }
      setErrors(nextErrors);
      return;
    }

    setIsLoading(true);

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setErrors({
          general: 'Your password reset session is missing or expired. Please request a fresh link.',
        });
        setIsLoading(false);
        return;
      }

      const { error } = await supabase.auth.updateUser({
        password: parsed.data.password,
      });

      if (error) {
        setErrors({ general: 'Could not update your password. Please try requesting a new reset link.' });
        setIsLoading(false);
        return;
      }

      // Sign out all other active sessions for this user after credential rotation.
      await supabase.auth.signOut({ scope: 'others' });

      setIsSuccess(true);
      setIsLoading(false);
    } catch {
      setErrors({ general: 'Failed to update password. Please try again.' });
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-neutral-50 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8 bg-white p-8 rounded-2xl shadow-sm border border-neutral-200">
        <div className="text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center mb-4">
            <ShieldCheck className="w-6 h-6 text-neutral-900" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Set new password</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Choose a password between 8 and 72 characters. Other active sessions will be signed out.
          </p>
        </div>

        {errors.general && (
          <div role="alert" className="p-4 text-sm text-red-700 bg-red-50 rounded-xl border border-red-200">
            {errors.general}
          </div>
        )}

        {isSuccess ? (
          <div className="space-y-6 text-center">
            <div role="status" className="p-4 bg-green-50 rounded-xl border border-green-200 text-left flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-sm text-green-800 leading-relaxed">
                Your password has been updated and other sessions were signed out.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => {
                router.push('/account');
                router.refresh();
              }}
              size="lg"
              fullWidth
              className="bg-primary-blue hover:bg-deeper-blue text-deep-ocean border border-deeper-blue"
            >
              Continue to My Account
            </Button>
          </div>
        ) : (
          <form className="mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
            <div>
              <label htmlFor="update-password" className="block text-sm font-medium text-neutral-700 mb-1">
                New Password <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <div className="relative">
                <input
                  id="update-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="8 to 72 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  aria-invalid={errors.password ? true : undefined}
                  aria-describedby={errors.password ? 'update-password-error' : 'update-password-help'}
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
                  aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                  aria-pressed={showPassword}
                  disabled={isLoading}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-md text-neutral-600 hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              <p id="update-password-help" className="mt-1 text-xs text-neutral-600">
                Use 8 to 72 characters.
              </p>
              {errors.password && (
                <p id="update-password-error" role="alert" className="mt-1 text-sm text-red-600">
                  {errors.password}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="confirm-update-password" className="block text-sm font-medium text-neutral-700 mb-1">
                Confirm New Password <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <div className="relative">
                <input
                  id="confirm-update-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isLoading}
                  aria-invalid={errors.confirmPassword ? true : undefined}
                  aria-describedby={errors.confirmPassword ? 'confirm-update-password-error' : undefined}
                  className={`w-full min-h-[44px] pl-4 pr-12 py-2.5 rounded-lg border text-deep-ocean placeholder:text-neutral-600 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                    errors.confirmPassword
                      ? 'border-red-500 focus-visible:border-red-600 focus-visible:ring-red-600'
                      : 'border-neutral-300 focus-visible:border-deep-ocean focus-visible:ring-deep-ocean'
                  }`}
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirmed password' : 'Show confirmed password'}
                  aria-pressed={showConfirmPassword}
                  disabled={isLoading}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-md text-neutral-600 hover:text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
                >
                  {showConfirmPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              {errors.confirmPassword && (
                <p id="confirm-update-password-error" role="alert" className="mt-1 text-sm text-red-600">
                  {errors.confirmPassword}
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
              Update Password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
