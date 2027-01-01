'use client';

import { FormEvent, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import TurnstileWidget from '@/components/security/TurnstileWidget';
import { announcePolite } from '@/lib/a11y/announcer';
import { NEWSLETTER_CONSENT_TEXT, newsletterFormSchema } from '@/lib/forms/contract';

export default function NewsletterClient() {
  const searchParams = useSearchParams();
  const statusParam = searchParams.get('status');

  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const callbackNotice = useMemo(() => {
    if (statusParam === 'confirmed') {
      return {
        isError: false,
        text: 'Your newsletter subscription is confirmed. Thank you for joining MIVESSORA!',
      };
    }
    if (statusParam === 'unsubscribed') {
      return {
        isError: false,
        text: 'You have been unsubscribed from MIVESSORA newsletter emails.',
      };
    }
    if (statusParam === 'expired') {
      return {
        isError: true,
        text: 'That confirmation link has expired. Please subscribe again below for a fresh link.',
      };
    }
    if (statusParam === 'invalid') {
      return {
        isError: true,
        text: 'That newsletter verification link is invalid or has already been used.',
      };
    }
    return null;
  }, [statusParam]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);

    const parsed = newsletterFormSchema.safeParse({
      email,
      consent,
      website,
      turnstileToken,
    });

    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Enter a valid email and confirm consent.';
      setErrorMessage(msg);
      announcePolite(msg);
      toast.error(msg);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        error?: string;
      };

      if (res.ok && json.success) {
        const msg = json.message || 'Check your inbox to confirm your newsletter subscription.';
        setStatusMessage(msg);
        announcePolite(msg);
        toast.success(msg);
        setEmail('');
        setConsent(false);
        setWebsite('');
        setTurnstileReset((prev) => prev + 1);
      } else {
        const errMsg = json.error || 'Failed to subscribe.';
        setErrorMessage(errMsg);
        announcePolite(errMsg);
        toast.error(errMsg);
        setTurnstileReset((prev) => prev + 1);
      }
    } catch {
      const netMsg = 'Failed to submit. Please try again.';
      setErrorMessage(netMsg);
      announcePolite(netMsg);
      toast.error(netMsg);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="flex min-h-[70vh] items-center justify-center bg-ivory px-4 py-16">
      <div className="w-full max-w-xl rounded-[28px] border border-black/[0.04] bg-white p-8 text-center shadow-[0_4px_20px_rgba(0,0,0,0.04)] sm:p-12">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-mocha">
          Stay in the glow
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-neutral-900">
          Subscribe to our newsletter
        </h1>
        <p className="mx-auto mt-4 max-w-md leading-7 text-neutral-600">
          Get skincare launch updates, restock alerts, and seasonal guides delivered to your inbox
          after email confirmation.
        </p>

        {callbackNotice ? (
          <div
            role={callbackNotice.isError ? 'alert' : 'status'}
            className={`mt-6 rounded-xl border px-4 py-3 text-sm font-medium ${
              callbackNotice.isError
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {callbackNotice.text}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mx-auto mt-8 max-w-md space-y-4 text-left">
          {/* Honeypot field invisible to human users */}
          <div
            aria-hidden="true"
            className="fixed -left-[9999px] h-px w-px overflow-hidden opacity-0 pointer-events-none"
          >
            <label htmlFor="newsletter-page-website">Website</label>
            <input
              id="newsletter-page-website"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">Email address</span>
              <Mail
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-600 pointer-events-none"
                size={18}
                aria-hidden="true"
              />
              <input
                required
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Your email address"
                className="min-h-[44px] w-full rounded-xl border border-neutral-300 py-3 pl-10 pr-4 text-deep-ocean placeholder:text-neutral-600 outline-none focus-visible:border-deep-ocean focus-visible:ring-2 focus-visible:ring-deep-ocean"
              />
            </label>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[44px] rounded-xl bg-primary-blue border border-deeper-blue px-5 py-3 font-semibold text-deep-ocean transition hover:bg-deeper-blue disabled:opacity-60"
            >
              {isSubmitting ? 'Subscribing...' : 'Subscribe'}
            </button>
          </div>

          <label className="flex items-start gap-2.5 text-xs leading-5 text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              name="consent"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-neutral-400 text-deep-ocean focus:ring-deep-ocean"
            />
            <span>{NEWSLETTER_CONSENT_TEXT}</span>
          </label>

          <TurnstileWidget
            onTokenChange={setTurnstileToken}
            resetCounter={turnstileReset}
          />
        </form>

        {errorMessage ? (
          <p className="mt-4 text-sm font-medium text-red-600" role="alert">
            {errorMessage}
          </p>
        ) : null}

        {statusMessage ? (
          <p className="mt-4 text-sm font-medium text-emerald-700" role="status">
            {statusMessage}
          </p>
        ) : null}
      </div>
    </section>
  );
}
