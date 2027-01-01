"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Facebook, Instagram, Mail } from "lucide-react";
import toast from "react-hot-toast";
import TurnstileWidget from "@/components/security/TurnstileWidget";
import { announcePolite } from "@/lib/a11y/announcer";
import { openCookiePreferences } from "@/lib/analytics/consent";
import { NEWSLETTER_CONSENT_TEXT, newsletterFormSchema } from "@/lib/forms/contract";

export default function Footer() {
  const currentYear = new Date().getFullYear();
  const [nlEmail, setNlEmail] = useState("");
  const [nlConsent, setNlConsent] = useState(false);
  const [nlWebsite, setNlWebsite] = useState("");
  const [nlTurnstileToken, setNlTurnstileToken] = useState("");
  const [nlTurnstileReset, setNlTurnstileReset] = useState(0);
  const [nlSubmitting, setNlSubmitting] = useState(false);
  const [nlStatus, setNlStatus] = useState<string | null>(null);
  const [nlError, setNlError] = useState<string | null>(null);

  async function handleNewsletterSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNlStatus(null);
    setNlError(null);

    const parsed = newsletterFormSchema.safeParse({
      email: nlEmail,
      consent: nlConsent,
      website: nlWebsite,
      turnstileToken: nlTurnstileToken,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Please enter a valid email and confirm consent.";
      setNlError(msg);
      announcePolite(msg);
      toast.error(msg);
      return;
    }

    setNlSubmitting(true);
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        error?: string;
      };
      if (res.ok && json.success) {
        const msg = json.message || "Check your email to confirm your subscription.";
        setNlStatus(msg);
        announcePolite(msg);
        toast.success(msg);
        setNlEmail("");
        setNlConsent(false);
        setNlWebsite("");
        setNlTurnstileReset((prev) => prev + 1);
      } else {
        const errMsg = json.error || "Failed to subscribe";
        setNlError(errMsg);
        announcePolite(errMsg);
        toast.error(errMsg);
        setNlTurnstileReset((prev) => prev + 1);
      }
    } catch {
      const netMsg = "Network error. Please try again.";
      setNlError(netMsg);
      announcePolite(netMsg);
      toast.error(netMsg);
    } finally {
      setNlSubmitting(false);
    }
  }

  return (
    <footer className="bg-soft-blue text-deep-ocean border-t border-deeper-blue">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8 mb-8">
          {/* Brand Section */}
          <div>
            <div className="flex items-center space-x-2 mb-4">
              <Link href="/" className="inline-flex min-h-[44px] items-center" aria-label="MIVESSORA home">
                <Image
                  src="/images/logo.png"
                  alt="MIVESSORA"
                  width={160}
                  height={30}
                  className="h-[30px] w-auto object-contain"
                />
              </Link>
            </div>
            <p className="text-deep-ocean text-sm mb-3">
              MIVESSORA skincare and beauty products. Review the product information on each listing.
            </p>
            <p className="text-deep-ocean text-sm mb-4">
              Customer contact: <a className="underline text-deep-ocean font-medium hover:opacity-80" href="mailto:mivessora@gmail.com">mivessora@gmail.com</a>
              <br />
              Registered business name, phone, and postal address: [OWNER TO VERIFY]
            </p>
            <div className="flex space-x-2">
              <a
                href="https://facebook.com/share/p/1BqdryfZvm"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit MIVESSORA on Facebook"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-deep-ocean hover:bg-deeper-blue/60 transition"
              >
                <Facebook size={20} aria-hidden="true" />
              </a>
              <a
                href="https://www.instagram.com/skincare_MIVESSORA?igsi=YmQ3b3F0Y3Y2azVs"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit MIVESSORA on Instagram"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-deep-ocean hover:bg-deeper-blue/60 transition"
              >
                <Instagram size={20} aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Shop Links */}
          <nav aria-label="Shop">
            <h2 className="font-semibold text-lg mb-4 text-deep-ocean">Shop</h2>
            <ul className="space-y-2">
              <li>
                <Link
                  href="/"
                  className="text-deep-ocean hover:underline transition text-sm inline-flex min-h-[44px] sm:min-h-0 sm:py-1 items-center"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  href="/products"
                  className="text-deep-ocean hover:underline transition text-sm inline-flex min-h-[44px] sm:min-h-0 sm:py-1 items-center"
                >
                  All Products
                </Link>
              </li>
              <li>
                <Link
                  href="/contact"
                  className="text-deep-ocean hover:underline transition text-sm inline-flex min-h-[44px] sm:min-h-0 sm:py-1 items-center"
                >
                  Contact
                </Link>
              </li>
              <li>
                <Link
                  href="/#bundles"
                  className="text-deep-ocean hover:underline transition text-sm inline-flex min-h-[44px] sm:min-h-0 sm:py-1 items-center"
                >
                  BUNDLES
                </Link>
              </li>
            </ul>
          </nav>

          {/* Customer Service */}
          <nav aria-label="Customer service">
            <h2 className="font-semibold text-lg mb-4 text-deep-ocean">Customer Service</h2>
            <ul className="space-y-2">
              <li>
                <Link
                  href="/contact"
                  className="text-deep-ocean hover:underline transition text-sm inline-flex min-h-[44px] sm:min-h-0 sm:py-1 items-center"
                >
                  Contact Us
                </Link>
              </li>
              <li>
                <Link
                  href="/shipping-info"
                  className="text-deep-ocean hover:underline transition text-sm inline-flex min-h-[44px] sm:min-h-0 sm:py-1 items-center"
                >
                  Shipping Info
                </Link>
              </li>
              <li>
                <Link
                  href="/returns-exchanges"
                  className="text-deep-ocean hover:underline transition text-sm inline-flex min-h-[44px] sm:min-h-0 sm:py-1 items-center"
                >
                  Returns &amp; Exchanges
                </Link>
              </li>
            </ul>
          </nav>

          {/* Newsletter */}
          <div>
            <h2 className="font-semibold text-lg mb-4 text-deep-ocean">Stay Updated</h2>
            <p className="text-deep-ocean text-sm mb-4">
              Subscribe for email updates via double opt-in confirmation.
            </p>
            <form onSubmit={handleNewsletterSubmit} noValidate className="space-y-2.5">
              {/* Honeypot field invisible to human users */}
              <div
                aria-hidden="true"
                className="fixed -left-[9999px] h-px w-px overflow-hidden opacity-0 pointer-events-none"
              >
                <label htmlFor="footer-newsletter-website">Website</label>
                <input
                  id="footer-newsletter-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={nlWebsite}
                  onChange={(e) => setNlWebsite(e.target.value)}
                />
              </div>
              <label htmlFor="footer-newsletter-email" className="sr-only">
                Newsletter email address
              </label>
              <div className="relative">
                <Mail
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-600 pointer-events-none"
                  size={18}
                  aria-hidden="true"
                />
                <input
                  id="footer-newsletter-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  value={nlEmail}
                  onChange={(e) => setNlEmail(e.target.value)}
                  placeholder="Enter your email"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-white text-deep-ocean placeholder:text-neutral-600 border border-crystal-silver rounded-lg focus:outline-none focus:ring-2 focus:ring-electric-aqua text-sm"
                />
              </div>
              <label className="flex items-start gap-2 text-xs text-deep-ocean leading-5 cursor-pointer">
                <input
                  type="checkbox"
                  name="consent"
                  checked={nlConsent}
                  onChange={(e) => setNlConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-deeper-blue text-deep-ocean focus:ring-deep-ocean"
                />
                <span>{NEWSLETTER_CONSENT_TEXT}</span>
              </label>
              <TurnstileWidget
                onTokenChange={setNlTurnstileToken}
                resetCounter={nlTurnstileReset}
              />
              <button
                type="submit"
                disabled={nlSubmitting}
                className="w-full min-h-[44px] bg-deeper-blue text-deep-ocean border border-deep-ocean/25 font-semibold py-2.5 rounded-lg hover:bg-primary-blue transition text-sm focus:outline-none focus:ring-2 focus:ring-deep-ocean focus:ring-offset-2 focus:ring-offset-soft-blue disabled:opacity-60"
              >
                {nlSubmitting ? "Submitting..." : "Subscribe"}
              </button>
              {nlError ? (
                <p role="alert" className="text-xs text-red-800 font-semibold">
                  {nlError}
                </p>
              ) : null}
              {nlStatus ? (
                <p role="status" className="text-xs text-emerald-900 font-semibold">
                  {nlStatus}
                </p>
              ) : null}
            </form>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-deeper-blue pt-8 mt-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">
            <p className="text-deep-ocean text-sm">
              © {currentYear} MIVESSORA. All rights reserved.
            </p>
            <nav aria-label="Legal">
              <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2">
                <li>
                  <Link
                    href="/privacy"
                    className="text-deep-ocean hover:underline transition text-sm"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms-of-service"
                    className="text-deep-ocean hover:underline transition text-sm"
                  >
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link
                    href="/cookie-policy"
                    className="text-deep-ocean hover:underline transition text-sm"
                  >
                    Cookie Policy
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={openCookiePreferences}
                    className="text-deep-ocean hover:opacity-80 transition text-sm underline focus:outline-none focus:ring-2 focus:ring-deep-ocean rounded"
                  >
                    Cookie Preferences
                  </button>
                </li>
              </ul>
            </nav>
          </div>
        </div>
      </div>
    </footer>
  );
}
