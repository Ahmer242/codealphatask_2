'use client';

import { FormEvent, useState } from 'react';
import { Mail, MessageSquare, Phone, User } from 'lucide-react';
import toast from 'react-hot-toast';
import TurnstileWidget from '@/components/security/TurnstileWidget';
import { announcePolite } from '@/lib/a11y/announcer';
import { contactFormSchema } from '@/lib/forms/contract';

export default function ContactClient() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);

    const parsed = contactFormSchema.safeParse({
      name,
      email,
      phone,
      subject,
      message,
      website,
      turnstileToken,
    });

    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Please check the form fields.';
      setErrorMessage(msg);
      announcePolite(msg);
      toast.error(msg);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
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
        const okMsg =
          json.message || 'Thank you for your message! Our team will get back to you soon.';
        setStatusMessage(okMsg);
        announcePolite(okMsg);
        toast.success(okMsg);
        setName('');
        setEmail('');
        setPhone('');
        setSubject('');
        setMessage('');
        setWebsite('');
        setTurnstileReset((prev) => prev + 1);
      } else {
        const errMsg = json.error || 'Failed to submit contact message.';
        setErrorMessage(errMsg);
        announcePolite(errMsg);
        toast.error(errMsg);
        setTurnstileReset((prev) => prev + 1);
      }
    } catch {
      const netMsg = 'Network error. Please try again.';
      setErrorMessage(netMsg);
      announcePolite(netMsg);
      toast.error(netMsg);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="min-h-[70vh] bg-ivory px-3 py-10 sm:px-4 sm:py-12 md:px-6 md:py-16 lg:px-8">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-mocha">
            We&apos;re here to help
          </p>
          <h1 className="mt-3 sm:mt-4 text-balance text-3xl font-semibold tracking-tight text-neutral-900 sm:text-4xl md:text-5xl">
            Contact MIVESSORA
          </h1>
          <p className="mt-4 sm:mt-5 max-w-md text-sm sm:text-base leading-7 text-neutral-600">
            Have a question about a product, your order, or your skincare routine? Send us a note and
            our team will get back to you.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-[24px] border border-black/[0.04] bg-white p-6 shadow-[0_4px_20px_rgba(0,0,0,0.04)] sm:p-8"
        >
          {/* Honeypot field invisible to human users */}
          <div
            aria-hidden="true"
            className="fixed -left-[9999px] h-px w-px overflow-hidden opacity-0 pointer-events-none"
          >
            <label htmlFor="contact-website">Website</label>
            <input
              id="contact-website"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium text-neutral-800">
              <span className="flex items-center gap-2">
                <User size={16} aria-hidden="true" /> Name <span className="text-red-600">*</span>
              </span>
              <input
                required
                name="name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-[44px] rounded-xl border border-neutral-300 px-4 py-3 outline-none focus-visible:border-deep-ocean focus-visible:ring-2 focus-visible:ring-deep-ocean"
              />
            </label>

            <label className="grid gap-2 text-sm font-medium text-neutral-800">
              <span className="flex items-center gap-2">
                <Mail size={16} aria-hidden="true" /> Email <span className="text-red-600">*</span>
              </span>
              <input
                required
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[44px] rounded-xl border border-neutral-300 px-4 py-3 outline-none focus-visible:border-deep-ocean focus-visible:ring-2 focus-visible:ring-deep-ocean"
              />
            </label>

            <label className="grid gap-2 text-sm font-medium text-neutral-800">
              <span className="flex items-center gap-2">
                <Phone size={16} aria-hidden="true" /> Phone number (Optional)
              </span>
              <input
                type="tel"
                name="phone"
                autoComplete="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="03001234567"
                className="min-h-[44px] rounded-xl border border-neutral-300 px-4 py-3 outline-none focus-visible:border-deep-ocean focus-visible:ring-2 focus-visible:ring-deep-ocean"
              />
            </label>

            <label className="grid gap-2 text-sm font-medium text-neutral-800">
              <span>Subject (Optional)</span>
              <input
                type="text"
                name="subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Order or product question"
                className="min-h-[44px] rounded-xl border border-neutral-300 px-4 py-3 outline-none focus-visible:border-deep-ocean focus-visible:ring-2 focus-visible:ring-deep-ocean"
              />
            </label>

            <label className="grid gap-2 text-sm font-medium text-neutral-800 sm:col-span-2">
              <span className="flex items-center gap-2">
                <MessageSquare size={16} aria-hidden="true" /> Message{' '}
                <span className="text-red-600">*</span>
              </span>
              <textarea
                required
                name="comment"
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="resize-y rounded-xl border border-neutral-300 px-4 py-3 outline-none focus-visible:border-deep-ocean focus-visible:ring-2 focus-visible:ring-deep-ocean"
              />
            </label>
          </div>

          <div className="mt-4">
            <TurnstileWidget
              onTokenChange={setTurnstileToken}
              resetCounter={turnstileReset}
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-6 min-h-[44px] w-full rounded-xl bg-primary-blue border border-deeper-blue px-5 py-3.5 font-semibold text-deep-ocean transition hover:bg-deeper-blue disabled:opacity-60"
          >
            {isSubmitting ? 'Sending…' : 'Send message'}
          </button>

          {errorMessage ? (
            <p className="mt-3 text-center text-sm font-medium text-red-600" role="alert">
              {errorMessage}
            </p>
          ) : null}

          {statusMessage ? (
            <p className="mt-3 text-center text-sm font-medium text-emerald-700" role="status">
              {statusMessage}
            </p>
          ) : null}
        </form>
      </div>
    </section>
  );
}
