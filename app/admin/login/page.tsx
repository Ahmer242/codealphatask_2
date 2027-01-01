'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import { CardContent } from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { sanitizeAdminNextPath } from '@/lib/auth-redirect';

export default function AdminLoginPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const errorParam = new URLSearchParams(window.location.search).get('error');
      if (errorParam === 'forbidden') {
        return 'Your current session lacks admin privileges in app_metadata. Sign in with an admin account.';
      }
    }
    return null;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: formData.email.trim(),
          password: formData.password,
        }),
      });

      const result = (await response.json()) as { success?: boolean; error?: string };

      if (!response.ok || !result.success) {
        const msg = result.error || 'Invalid email or password.';
        setErrorMessage(msg);
        toast.error(msg);
        setIsLoading(false);
        return;
      }

      toast.success('Admin sign-in successful!');
      const nextParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      router.push(sanitizeAdminNextPath(nextParam));
      router.refresh();
    } catch {
      const msg = 'Login failed. Please try again.';
      setErrorMessage(msg);
      toast.error(msg);
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#4a4744] flex items-center justify-center p-4">
      <div className="w-full max-w-[540px] bg-[#f5f3ee] rounded-[18px] p-6 md:p-8 shadow-xl">
        <div className="flex justify-end mb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-800 transition hover:bg-neutral-100"
          >
            ← Main Website
          </Link>
        </div>

        <h1 className="text-3xl font-bold text-center text-neutral-900 mb-2">Admin Login</h1>
        <p className="text-center text-neutral-600 mb-6">
          Sign in with a Supabase account authorized via <code>app_metadata</code>
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
          >
            {errorMessage}
          </div>
        )}

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Admin Email"
              type="email"
              inputMode="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              required
              autoComplete="email"
              placeholder="owner@mivessora.pk"
            />

            <Input
              label="Password"
              type="password"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              required
              autoComplete="current-password"
              placeholder="••••••••"
            />

            <Button type="submit" fullWidth isLoading={isLoading} disabled={isLoading}>
              {isLoading ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>
        </CardContent>
      </div>
    </div>
  );
}
