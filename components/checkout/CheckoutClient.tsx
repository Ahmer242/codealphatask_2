'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Check, CheckCircle2, CreditCard, Lock, Tag, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { announcePolite } from '@/lib/a11y/announcer';
import { trackEcommerceEvent } from '@/lib/analytics/ecommerce';
import {
  CHECKOUT_DRAFT_KEY,
  CHECKOUT_STEPS,
  DEFAULT_CHECKOUT_DRAFT,
  PAKISTAN_CITIES,
  checkoutDraftSchema,
  normalizePakistanPhone,
  type CheckoutDraft,
  type CheckoutStepId,
  type CheckoutQuoteBreakdown,
  type PaymentMethod,
} from '@/lib/checkout/contract';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_COST } from '@/lib/constants/config';
import { useProducts } from '@/lib/hooks/useProducts';
import { formatPrice, getProductImage, scrollToAndFocusFirstError } from '@/lib/utils';
import { useCartStore } from '@/store/cartStore';

const emptySubscribe = () => () => {};

const isValidUUID = (val: unknown): val is string =>
  typeof val === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function loadSavedDraft(): CheckoutDraft {
  if (typeof window === 'undefined') return DEFAULT_CHECKOUT_DRAFT;
  try {
    const raw = window.localStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!raw) {
      return { ...DEFAULT_CHECKOUT_DRAFT, idempotencyKey: generateIdempotencyKey() };
    }
    const parsed = checkoutDraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return { ...DEFAULT_CHECKOUT_DRAFT, idempotencyKey: generateIdempotencyKey() };
    }
    return {
      ...parsed.data,
      idempotencyKey: parsed.data.idempotencyKey || generateIdempotencyKey(),
    };
  } catch {
    return { ...DEFAULT_CHECKOUT_DRAFT, idempotencyKey: generateIdempotencyKey() };
  }
}

function validateInformationStep(draft: CheckoutDraft): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!draft.email.trim()) errs.email = 'Email is required';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
    errs.email = 'Enter a valid email address';
  }
  if (!draft.firstName.trim()) errs.firstName = 'First name is required';
  if (!draft.lastName.trim()) errs.lastName = 'Last name is required';
  if (!draft.address.trim() || draft.address.trim().length < 5) {
    errs.address = 'Street address is required (at least 5 characters)';
  }
  if (!draft.phone.trim()) {
    errs.phone = 'Pakistani mobile number is required';
  } else if (!normalizePakistanPhone(draft.phone)) {
    errs.phone = 'Valid PK phone required (e.g. 03001234567 or +923001234567)';
  }
  return errs;
}

function validateShippingStep(draft: CheckoutDraft): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!draft.city.trim()) errs.city = 'Select your delivery city';
  return errs;
}

interface CheckoutClientProps {
  initialStep?: CheckoutStepId;
}

export default function CheckoutClient({ initialStep = 'information' }: CheckoutClientProps) {
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const router = useRouter();
  const {
    cartLines,
    items,
    serverCartLoaded,
    syncWithServer,
    getSubtotal,
    clearCart,
  } = useCartStore();
  const { products } = useProducts();

  const step = initialStep;
  const [draft, setDraft] = useState<CheckoutDraft>(() => DEFAULT_CHECKOUT_DRAFT);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<CheckoutQuoteBreakdown | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [comingSoonMethod, setComingSoonMethod] = useState<string | null>(null);

  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const comingSoonCloseRef = useRef<HTMLButtonElement>(null);
  const submitLockRef = useRef(false);
  const orderSubmittedRef = useRef(false);
  const didInitialFocusRef = useRef(false);

  // Load persisted draft on mount and prefill signed-in user email/default address when empty.
  useEffect(() => {
    if (!mounted) return;
    let active = true;

    void Promise.resolve().then(() => {
      if (!active) return;
      const loaded = loadSavedDraft();
      setDraft(loaded);
      setCouponInput(loaded.couponCode);
      setDraftLoaded(true);

      if (!loaded.email) {
        void fetch('/api/account/profile')
          .then((res) => (res.ok ? res.json() : null))
          .then((json: { success?: boolean; profile?: { email?: string; full_name?: string; phone?: string } } | null) => {
            const profile = json?.profile;
            if (!active || !profile) return;
            const [first = '', ...rest] = (profile.full_name || '').trim().split(/\s+/);
            setDraft((prev) => ({
              ...prev,
              email: prev.email || profile.email || '',
              firstName: prev.firstName || first,
              lastName: prev.lastName || rest.join(' '),
              phone: prev.phone || profile.phone || '',
            }));
          })
          .catch(() => {});

        void fetch('/api/account/addresses')
          .then((res) => (res.ok ? res.json() : null))
          .then((json: { success?: boolean; addresses?: Array<{ address_line1?: string; address_line2?: string; city?: string; postal_code?: string; phone?: string; is_default?: boolean }> } | null) => {
            const list = json?.addresses ?? [];
            const preferred = list.find((a) => a.is_default) ?? list[0];
            if (!active || !preferred) return;
            setDraft((prev) => ({
              ...prev,
              address: prev.address || preferred.address_line1 || '',
              apartment: prev.apartment || preferred.address_line2 || '',
              city: preferred.city && PAKISTAN_CITIES.includes(preferred.city as (typeof PAKISTAN_CITIES)[number])
                ? preferred.city
                : prev.city,
              postalCode: prev.postalCode || preferred.postal_code || '',
              phone: prev.phone || preferred.phone || '',
            }));
          })
          .catch(() => {});
      }
    });

    return () => {
      active = false;
    };
  }, [mounted]);

  // Persist draft cleanly to localStorage on edits
  useEffect(() => {
    if (!mounted || !draftLoaded) return;
    try {
      window.localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage quota errors
    }
  }, [mounted, draftLoaded, draft]);

  // Sync cart from server before evaluating redirect
  useEffect(() => {
    if (mounted && !serverCartLoaded) {
      void syncWithServer();
    }
  }, [mounted, serverCartLoaded, syncWithServer]);

  useEffect(() => {
    if (!orderSubmittedRef.current && mounted && serverCartLoaded && items.length === 0 && cartLines.length === 0) {
      router.push('/cart');
    }
  }, [mounted, serverCartLoaded, items.length, cartLines.length, router]);

  // Move focus to step heading whenever step advances or changes across routes
  useEffect(() => {
    if (!mounted || !draftLoaded || items.length === 0) return;
    if (!didInitialFocusRef.current) {
      didInitialFocusRef.current = true;
      if (step === 'information') return;
    }
    requestAnimationFrame(() => {
      stepHeadingRef.current?.focus();
    });
    const activeStepLabel = CHECKOUT_STEPS.find((s) => s.id === step)?.label ?? step;
    announcePolite(`Checkout step: ${activeStepLabel}`);
  }, [step, mounted, draftLoaded, items.length]);

  // Guard deep links to shipping/payment/review if required prior step data is invalid
  useEffect(() => {
    if (!mounted || !draftLoaded || items.length === 0) return;
    if (step !== 'information') {
      const infoErrors = validateInformationStep(draft);
      if (Object.keys(infoErrors).length > 0) {
        router.replace('/checkout/information');
      }
    }
  }, [mounted, draftLoaded, items.length, step, draft, router]);

  // Fetch authoritative shipping / COD / coupon quote from server
  const refreshQuote = useCallback(
    async (cityVal: string, paymentVal: PaymentMethod, couponVal: string) => {
      const validItems = items
        .filter((i) => isValidUUID(i.variant?.id))
        .map((i) => ({ variant_id: i.variant.id, quantity: i.quantity }));
      if (validItems.length === 0) return null;

      setQuoteLoading(true);
      try {
        const res = await fetch('/api/checkout/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            city: cityVal || undefined,
            payment_method: paymentVal,
            coupon_code: couponVal.trim() || undefined,
            items: validItems,
          }),
        });
        const json = (await res.json()) as {
          success?: boolean;
          data?: CheckoutQuoteBreakdown;
          error?: string;
        };
        if (res.ok && json.success && json.data) {
          setQuote(json.data);
          return json.data;
        }
        return null;
      } catch {
        return null;
      } finally {
        setQuoteLoading(false);
      }
    },
    [items],
  );

  useEffect(() => {
    if (!mounted || !draftLoaded || items.length === 0) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void refreshQuote(draft.city, draft.paymentMethod, draft.couponCode);
      }
    });
    return () => {
      active = false;
    };
  }, [mounted, draftLoaded, items.length, draft.city, draft.paymentMethod, draft.couponCode, refreshQuote]);

  // Close coming-soon dialog cleanly via Escape
  useEffect(() => {
    if (!comingSoonMethod) return;
    requestAnimationFrame(() => {
      comingSoonCloseRef.current?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setComingSoonMethod(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [comingSoonMethod]);

  const fallbackSubtotal = getSubtotal();
  const fallbackShipping = fallbackSubtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_COST;

  const displayTotals = useMemo(() => {
    if (quote) {
      return {
        subtotal: quote.subtotal,
        discount: quote.discount,
        shipping: quote.shipping,
        codFee: quote.codFee,
        total: quote.total,
      };
    }
    return {
      subtotal: fallbackSubtotal,
      discount: 0,
      shipping: fallbackShipping,
      codFee: 0,
      total: fallbackSubtotal + fallbackShipping,
    };
  }, [quote, fallbackSubtotal, fallbackShipping]);

  const beginCheckoutTrackedRef = useRef(false);
  useEffect(() => {
    if (!mounted || !draftLoaded || items.length === 0 || beginCheckoutTrackedRef.current) {
      return;
    }
    beginCheckoutTrackedRef.current = true;
    trackEcommerceEvent('begin_checkout', {
      value: displayTotals.total,
      coupon: draft.couponCode.trim() || undefined,
      items: items.map((item) => ({
        item_id: item.variant.id,
        item_name: item.product.name,
        item_variant: item.variant.size || undefined,
        price: Number(item.variant.price || 0),
        quantity: item.quantity,
      })),
    });
  }, [mounted, draftLoaded, items, displayTotals.total, draft.couponCode]);

  if (!mounted || !draftLoaded || (!serverCartLoaded && items.length === 0)) {
    return (
      <div className="min-h-screen bg-ivory py-12">
        <div className="max-w-2xl mx-auto px-4 text-center">
          <p className="text-neutral-700">Refreshing cart pricing and stock...</p>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return null;
  }

  const activeStepIndex = CHECKOUT_STEPS.findIndex((s) => s.id === step);

  const updateDraftField = (name: keyof CheckoutDraft, value: string) => {
    setDraft((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const navigateToStep = (targetStep: CheckoutStepId) => {
    const target = CHECKOUT_STEPS.find((s) => s.id === targetStep);
    if (!target) return;
    router.push(target.path);
  };

  const handleInformationNext = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateInformationStep(draft);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      scrollToAndFocusFirstError(errs, ['email', 'firstName', 'lastName', 'phone', 'address']);
      toast.error('Please fix the highlighted contact and address fields');
      return;
    }
    navigateToStep('shipping');
  };

  const handleShippingNext = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateShippingStep(draft);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      scrollToAndFocusFirstError(errs, ['city']);
      toast.error('Please select a delivery city');
      return;
    }
    navigateToStep('payment');
  };

  const handlePaymentNext = (e: React.FormEvent) => {
    e.preventDefault();
    navigateToStep('review');
  };

  const handleApplyCoupon = async () => {
    const trimmed = couponInput.trim().toUpperCase();
    setDraft((prev) => ({ ...prev, couponCode: trimmed }));
    if (!trimmed) {
      toast.success('Coupon removed');
      return;
    }
    const updated = await refreshQuote(draft.city, draft.paymentMethod, trimmed);
    if (updated?.couponApplied) {
      toast.success(updated.couponMessage || `Coupon ${trimmed} applied`);
    } else if (updated?.couponMessage) {
      toast.error(updated.couponMessage);
    }
  };

  const handlePlaceOrder = async () => {
    if (submitLockRef.current || isProcessing) return;

    const infoErrs = validateInformationStep(draft);
    if (Object.keys(infoErrs).length > 0) {
      setErrors(infoErrs);
      navigateToStep('information');
      toast.error('Please complete your contact and shipping information first');
      return;
    }

    const shipErrs = validateShippingStep(draft);
    if (Object.keys(shipErrs).length > 0) {
      setErrors(shipErrs);
      navigateToStep('shipping');
      toast.error('Please select your delivery city');
      return;
    }

    const validOrderItems = items.filter((item) => isValidUUID(item.variant?.id));
    if (validOrderItems.length !== items.length) {
      toast.error('Cart items are out of date. Please re-add from product page.');
      return;
    }

    submitLockRef.current = true;
    setIsProcessing(true);

    const idemKey = draft.idempotencyKey || generateIdempotencyKey();
    if (!draft.idempotencyKey) {
      setDraft((prev) => ({ ...prev, idempotencyKey: idemKey }));
    }

    const normalizedPhone = normalizePakistanPhone(draft.phone) ?? draft.phone.trim();

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idemKey,
        },
        body: JSON.stringify({
          shipping_address: {
            name: `${draft.firstName.trim()} ${draft.lastName.trim()}`.trim(),
            email: draft.email.trim(),
            phone: normalizedPhone,
            address_line1: draft.address.trim(),
            address_line2: draft.apartment.trim() || undefined,
            city: draft.city.trim(),
            postal_code: draft.postalCode.trim() || undefined,
            country: 'PK',
          },
          items: validOrderItems.map((item) => ({
            variant_id: item.variant.id,
            quantity: item.quantity,
            price: item.variant.price,
          })),
          payment_method: draft.paymentMethod,
          coupon_code: draft.couponCode.trim() || undefined,
          notes: draft.notes.trim() || undefined,
          idempotency_key: idemKey,
          subtotal: displayTotals.subtotal,
          shipping: displayTotals.shipping,
          cod_fee: displayTotals.codFee,
          discount: displayTotals.discount,
          tax: 0,
          total: displayTotals.total,
        }),
      });

      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: { redirectUrl?: string; order_token?: string; order_number?: string };
        notifications?: { customerEmail?: boolean; ownerEmail?: boolean };
      };

      if (!res.ok || !json.success) {
        if (res.status === 409) {
          void syncWithServer();
          void refreshQuote(draft.city, draft.paymentMethod, draft.couponCode);
        }
        throw new Error(json.error || 'Failed to place order');
      }

      if (json.notifications?.customerEmail && json.notifications?.ownerEmail) {
        toast.success('Order placed! Confirmation sent to your email.');
      } else {
        toast.success('Order placed and saved.');
      }

      orderSubmittedRef.current = true;
      trackEcommerceEvent('purchase', {
        transaction_id: json.data?.order_number || idemKey,
        value: displayTotals.total,
        shipping: displayTotals.shipping,
        coupon: draft.couponCode.trim() || undefined,
        items: validOrderItems.map((item) => ({
          item_id: item.variant.id,
          item_name: item.product.name,
          item_variant: item.variant.size || undefined,
          price: Number(item.variant.price || 0),
          quantity: item.quantity,
        })),
      });
      try {
        window.localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      } catch {
        // Ignore storage error
      }
      clearCart();

      const target = json.data?.redirectUrl || '/order-confirmation';
      if (/^https?:\/\//i.test(target)) {
        window.location.assign(target);
      } else {
        router.replace(target);
      }
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : 'Order failed. Please try again.');
    } finally {
      submitLockRef.current = false;
      setIsProcessing(false);
    }
  };

  const paymentOptions = quote?.paymentMethods ?? [
    {
      method: 'cod' as PaymentMethod,
      label: 'Cash on Delivery (COD)',
      enabled: true,
      codFee: 0,
      description: 'Pay in Pakistani Rupees (PKR) in cash upon delivery anywhere in Pakistan.',
    },
    {
      method: 'credit_card' as PaymentMethod,
      label: 'Credit / Debit Card (Safepay)',
      enabled: false,
      codFee: 0,
      description: 'Visa and Mastercard processed in PKR via Safepay.',
    },
    {
      method: 'jazzcash' as PaymentMethod,
      label: 'JazzCash (Safepay)',
      enabled: false,
      codFee: 0,
      description: 'Pay via JazzCash mobile wallet through Safepay.',
    },
    {
      method: 'easypaisa' as PaymentMethod,
      label: 'EasyPaisa (Safepay)',
      enabled: false,
      codFee: 0,
      description: 'Pay via EasyPaisa mobile wallet through Safepay.',
    },
  ];

  return (
    <div className="min-h-screen bg-ivory py-6 sm:py-8">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8">
        <div className="mb-6 sm:mb-8">
          <Link href="/" className="text-xl sm:text-2xl font-bold text-neutral-900">
            MIVESSORA
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900 mt-3">Checkout</h1>
          <div className="flex items-center gap-2 mt-2">
            <Lock size={16} className="text-neutral-600" aria-hidden="true" />
            <span className="text-sm text-neutral-600">Secure Pakistan Checkout (PKR)</span>
          </div>

          <nav aria-label="Checkout progress" className="mt-6">
            <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CHECKOUT_STEPS.map((s, idx) => {
                const isCurrent = s.id === step;
                const isComplete = idx < activeStepIndex;
                const canJumpBack = idx < activeStepIndex;
                return (
                  <li key={s.id}>
                    {canJumpBack ? (
                      <button
                        type="button"
                        onClick={() => navigateToStep(s.id)}
                        className="w-full min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-950 text-xs sm:text-sm font-medium text-left hover:bg-emerald-100 transition-colors"
                      >
                        <Check size={16} aria-hidden="true" className="shrink-0" />
                        <span>
                          {idx + 1}. {s.label}
                        </span>
                      </button>
                    ) : (
                      <div
                        aria-current={isCurrent ? 'step' : undefined}
                        className={`w-full min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium ${
                          isCurrent
                            ? 'border-deeper-blue bg-primary-blue text-deep-ocean font-semibold'
                            : isComplete
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                              : 'border-neutral-200 bg-white text-neutral-600'
                        }`}
                      >
                        <span>
                          {idx + 1}. {s.label}
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          <div>
            {step === 'information' && (
              <form onSubmit={handleInformationNext} className="space-y-6" noValidate>
                <Card className="p-4 sm:p-6 space-y-4">
                  <h2
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="text-lg sm:text-xl font-bold text-neutral-900 focus:outline-none"
                  >
                    1. Contact &amp; Delivery Information
                  </h2>
                  <p className="text-xs text-neutral-600">
                    Guest checkout is welcome. Enter your details for Pakistan delivery updates.
                  </p>

                  <Input
                    label="Email"
                    type="email"
                    name="email"
                    autoComplete="email"
                    inputMode="email"
                    value={draft.email}
                    onChange={(e) => updateDraftField('email', e.target.value)}
                    error={errors.email}
                    required
                    placeholder="you@example.com"
                  />

                  <div className="grid grid-cols-1 xs:grid-cols-2 gap-3 sm:gap-4">
                    <Input
                      label="First Name"
                      name="firstName"
                      autoComplete="given-name"
                      value={draft.firstName}
                      onChange={(e) => updateDraftField('firstName', e.target.value)}
                      error={errors.firstName}
                      required
                      placeholder="e.g. Ayesha"
                    />
                    <Input
                      label="Last Name"
                      name="lastName"
                      autoComplete="family-name"
                      value={draft.lastName}
                      onChange={(e) => updateDraftField('lastName', e.target.value)}
                      error={errors.lastName}
                      required
                      placeholder="e.g. Khan"
                    />
                  </div>

                  <Input
                    label="Phone (PK Mobile Number)"
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    inputMode="tel"
                    value={draft.phone}
                    onChange={(e) => updateDraftField('phone', e.target.value)}
                    error={errors.phone}
                    required
                    placeholder="03001234567 or +923001234567"
                  />

                  <Input
                    label="Street Address / House #"
                    name="address"
                    autoComplete="street-address"
                    value={draft.address}
                    onChange={(e) => updateDraftField('address', e.target.value)}
                    error={errors.address}
                    required
                    placeholder="House #, Street name, Area / Sector"
                  />

                  <Input
                    label="Apartment, Floor or Landmark (Optional)"
                    name="apartment"
                    autoComplete="address-line2"
                    value={draft.apartment}
                    onChange={(e) => updateDraftField('apartment', e.target.value)}
                    placeholder="e.g. Near Clifton Block 5"
                  />
                </Card>

                <div className="flex flex-col sm:flex-row gap-3 justify-between">
                  <Link
                    href="/cart"
                    className="min-h-[44px] inline-flex items-center justify-center rounded-lg border border-neutral-300 bg-white px-5 py-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
                  >
                    Back to Cart
                  </Link>
                  <Button type="submit" size="lg">
                    Continue to Shipping
                  </Button>
                </div>
              </form>
            )}

            {step === 'shipping' && (
              <form onSubmit={handleShippingNext} className="space-y-6" noValidate>
                <Card className="p-4 sm:p-6 space-y-4">
                  <h2
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="text-lg sm:text-xl font-bold text-neutral-900 focus:outline-none"
                  >
                    2. Shipping Method (Pakistan)
                  </h2>

                  <div>
                    <label
                      htmlFor="checkout-city"
                      className="block text-sm font-medium text-neutral-900 mb-1.5"
                    >
                      City <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="checkout-city"
                      name="city"
                      value={draft.city}
                      onChange={(e) => updateDraftField('city', e.target.value)}
                      className="w-full min-h-[44px] rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-neutral-900 focus:border-deep-ocean focus:outline-none focus:ring-2 focus:ring-deep-ocean/20"
                    >
                      {PAKISTAN_CITIES.map((city) => (
                        <option key={city} value={city}>
                          {city}
                        </option>
                      ))}
                    </select>
                    {errors.city ? (
                      <p className="mt-1 text-sm text-red-600" role="alert">
                        {errors.city}
                      </p>
                    ) : null}
                  </div>

                  <div className="rounded-lg border border-deeper-blue bg-ice-blue p-4 flex items-start gap-3">
                    <Truck size={20} className="text-deep-ocean shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="flex-1 text-sm">
                      <div className="flex items-center justify-between font-semibold text-neutral-900">
                        <span>{quote?.shippingRuleName || 'Pakistan Standard Delivery'}</span>
                        <span>
                          {quoteLoading
                            ? 'Calculating...'
                            : displayTotals.shipping === 0
                              ? 'Free'
                              : formatPrice(displayTotals.shipping)}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-700 mt-1">
                        Estimated delivery to {draft.city}:{' '}
                        <strong>{quote?.estimatedDelivery || '2-4 business days'}</strong>. Free shipping on orders over{' '}
                        {formatPrice(quote?.freeShippingThreshold ?? FREE_SHIPPING_THRESHOLD)}.
                      </p>
                    </div>
                  </div>

                  <Input
                    label="Postal / ZIP Code (Optional)"
                    name="postalCode"
                    autoComplete="postal-code"
                    inputMode="numeric"
                    value={draft.postalCode}
                    onChange={(e) => updateDraftField('postalCode', e.target.value)}
                    placeholder="e.g. 75500"
                  />

                  <div>
                    <label
                      htmlFor="checkout-notes"
                      className="block text-sm font-medium text-neutral-900 mb-1.5"
                    >
                      Delivery Instructions (Optional)
                    </label>
                    <textarea
                      id="checkout-notes"
                      name="notes"
                      rows={3}
                      maxLength={500}
                      value={draft.notes}
                      onChange={(e) => updateDraftField('notes', e.target.value)}
                      placeholder="Gate code, preferred call time, or courier instructions..."
                      className="w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-deep-ocean focus:outline-none focus:ring-2 focus:ring-deep-ocean/20"
                    />
                  </div>
                </Card>

                <div className="flex flex-col sm:flex-row gap-3 justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigateToStep('information')}
                  >
                    Edit Information
                  </Button>
                  <Button type="submit" size="lg">
                    Continue to Payment
                  </Button>
                </div>
              </form>
            )}

            {step === 'payment' && (
              <form onSubmit={handlePaymentNext} className="space-y-6" noValidate>
                <Card className="p-4 sm:p-6 space-y-5">
                  <h2
                    id="payment-method-heading"
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="text-lg sm:text-xl font-bold text-neutral-900 focus:outline-none"
                  >
                    3. Payment Method
                  </h2>

                  <div role="radiogroup" aria-labelledby="payment-method-heading" className="space-y-3">
                    {paymentOptions.map((option) => {
                      const selected = draft.paymentMethod === option.method;
                      return (
                        <button
                          key={option.method}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => {
                            if (!option.enabled) {
                              toast('Coming soon', { icon: 'ℹ️' });
                              setComingSoonMethod(option.label);
                              return;
                            }
                            updateDraftField('paymentMethod', option.method);
                          }}
                          className={`w-full text-left p-4 border-2 rounded-lg transition-colors ${
                            !option.enabled
                              ? 'border-neutral-200 bg-neutral-50 hover:border-neutral-300'
                              : selected
                                ? 'border-deeper-blue bg-soft-blue/60'
                                : 'border-neutral-200 bg-white hover:border-neutral-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {option.method === 'cod' ? (
                                <CheckCircle2 size={22} className="text-deep-ocean shrink-0" aria-hidden="true" />
                              ) : (
                                <CreditCard size={22} className="text-neutral-700 shrink-0" aria-hidden="true" />
                              )}
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-neutral-900">{option.label}</span>
                                  {!option.enabled ? (
                                    <span className="text-xs bg-amber-100 text-amber-900 font-semibold px-2 py-0.5 rounded">
                                      Coming Soon
                                    </span>
                                  ) : option.codFee > 0 ? (
                                    <span className="text-xs bg-neutral-100 text-neutral-800 px-2 py-0.5 rounded">
                                      +{formatPrice(option.codFee)} COD fee
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-xs text-neutral-600 mt-0.5">{option.description}</p>
                              </div>
                            </div>

                            <span
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                selected ? 'border-deep-ocean' : 'border-neutral-300'
                              }`}
                              aria-hidden="true"
                            >
                              {selected ? <span className="w-2.5 h-2.5 bg-deep-ocean rounded-full" /> : null}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-4 border-t border-neutral-200">
                    <label
                      htmlFor="checkout-coupon"
                      className="block text-sm font-medium text-neutral-900 mb-1.5"
                    >
                      Promo / Coupon Code (Optional)
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="checkout-coupon"
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder="Enter coupon code"
                        className="flex-1 min-h-[44px] rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-900 uppercase focus:border-deep-ocean focus:outline-none focus:ring-2 focus:ring-deep-ocean/20"
                      />
                      <Button type="button" variant="outline" onClick={() => void handleApplyCoupon()}>
                        <Tag size={16} className="mr-1.5" aria-hidden="true" />
                        Apply
                      </Button>
                    </div>
                    {quote?.couponMessage ? (
                      <p
                        role="status"
                        className={`mt-2 text-xs font-medium ${
                          quote.couponApplied ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {quote.couponMessage}
                      </p>
                    ) : null}
                  </div>
                </Card>

                <div className="flex flex-col sm:flex-row gap-3 justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigateToStep('shipping')}
                  >
                    Edit Shipping
                  </Button>
                  <Button type="submit" size="lg">
                    Review Order
                  </Button>
                </div>
              </form>
            )}

            {step === 'review' && (
              <div className="space-y-6">
                <Card className="p-4 sm:p-6 space-y-5">
                  <h2
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="text-lg sm:text-xl font-bold text-neutral-900 focus:outline-none"
                  >
                    4. Review &amp; Confirm Order
                  </h2>

                  <div className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
                    <div className="p-4 flex items-start justify-between gap-4">
                      <div className="text-sm">
                        <p className="font-semibold text-neutral-900">Contact &amp; Address</p>
                        <p className="text-neutral-700 mt-1">
                          {draft.firstName} {draft.lastName} · {draft.email}
                        </p>
                        <p className="text-neutral-700">{draft.phone}</p>
                        <p className="text-neutral-600 mt-0.5">
                          {draft.address}
                          {draft.apartment ? `, ${draft.apartment}` : ''}, {draft.city}
                          {draft.postalCode ? ` ${draft.postalCode}` : ''}, Pakistan
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigateToStep('information')}
                      >
                        Edit
                      </Button>
                    </div>

                    <div className="p-4 flex items-start justify-between gap-4">
                      <div className="text-sm">
                        <p className="font-semibold text-neutral-900">Shipping Method</p>
                        <p className="text-neutral-700 mt-1">
                          {quote?.shippingRuleName || 'Pakistan Standard Delivery'} ({draft.city})
                        </p>
                        <p className="text-neutral-600">
                          {displayTotals.shipping === 0 ? 'Free shipping' : formatPrice(displayTotals.shipping)} · Est.{' '}
                          {quote?.estimatedDelivery || '2-4 business days'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigateToStep('shipping')}
                      >
                        Edit
                      </Button>
                    </div>

                    <div className="p-4 flex items-start justify-between gap-4">
                      <div className="text-sm">
                        <p className="font-semibold text-neutral-900">Payment Method</p>
                        <p className="text-neutral-700 mt-1">
                          {paymentOptions.find((p) => p.method === draft.paymentMethod)?.label ||
                            'Cash on Delivery (COD)'}
                        </p>
                        {draft.couponCode && quote?.couponApplied ? (
                          <p className="text-emerald-700 text-xs mt-0.5">
                            Coupon applied: {draft.couponCode} (-{formatPrice(displayTotals.discount)})
                          </p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigateToStep('payment')}
                      >
                        Edit
                      </Button>
                    </div>
                  </div>
                </Card>

                <div className="flex flex-col sm:flex-row gap-3 justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigateToStep('payment')}
                    disabled={isProcessing}
                  >
                    Edit Payment
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    isLoading={isProcessing}
                    disabled={isProcessing}
                    onClick={() => void handlePlaceOrder()}
                  >
                    {isProcessing ? 'Placing Order...' : `Place Order ${formatPrice(displayTotals.total)}`}
                  </Button>
                </div>
              </div>
            )}

            {comingSoonMethod && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="payment-coming-soon-title"
              >
                <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-neutral-100 text-center">
                  <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-4">
                    <Lock size={24} aria-hidden="true" />
                  </div>
                  <h3 id="payment-coming-soon-title" className="text-lg font-bold text-neutral-900 mb-2">
                    Coming Soon
                  </h3>
                  <p className="text-sm text-neutral-600 mb-6">
                    <span className="font-semibold text-neutral-800">{comingSoonMethod}</span> is not active yet.
                    Please proceed with{' '}
                    <span className="font-semibold text-neutral-800">Cash on Delivery (COD)</span>.
                  </p>
                  <Button
                    ref={comingSoonCloseRef}
                    type="button"
                    onClick={() => setComingSoonMethod(null)}
                    fullWidth
                  >
                    Got it
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div>
            <Card className="p-4 sm:p-6 sticky top-24">
              <h2 className="text-lg sm:text-xl font-bold text-neutral-900 mb-4 sm:mb-6">
                Order Summary
              </h2>

              <div className="space-y-3 sm:space-y-4 mb-4 sm:mb-6 max-h-60 sm:max-h-80 overflow-y-auto">
                {items.map((item) => (
                  <div key={item.id} className="flex gap-3">
                    <div className="relative w-14 h-14 sm:w-16 sm:h-16 bg-neutral-100 rounded-lg overflow-hidden flex-shrink-0">
                      {(() => {
                        const image = getProductImage(item.product, products);
                        return (
                          <Image
                            src={image?.url || '/placeholder.png'}
                            alt={image?.alt || item.product.name}
                            fill
                            className="object-cover"
                            sizes="64px"
                            placeholder={image?.blurDataUrl ? 'blur' : 'empty'}
                            blurDataURL={image?.blurDataUrl}
                          />
                        );
                      })()}
                      <div className="absolute -top-2 -right-2 w-6 h-6 bg-primary-blue border border-deeper-blue text-deep-ocean text-xs font-semibold rounded-full flex items-center justify-center">
                        {item.quantity}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-sm text-neutral-900 line-clamp-1">
                        {item.product.name}
                      </h3>
                      <p className="text-xs text-neutral-600">Size: {item.variant.size}</p>
                      <p className="text-sm font-medium text-neutral-900 mt-1">
                        {formatPrice(item.variant.price * item.quantity)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3 pt-6 border-t border-neutral-200 text-sm">
                <div className="flex justify-between text-neutral-700">
                  <span>Subtotal</span>
                  <span className="font-medium">{formatPrice(displayTotals.subtotal)}</span>
                </div>
                {displayTotals.discount > 0 ? (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-medium">-{formatPrice(displayTotals.discount)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-neutral-700">
                  <span>Shipping</span>
                  <span className="font-medium">
                    {displayTotals.shipping === 0 ? 'Free' : formatPrice(displayTotals.shipping)}
                  </span>
                </div>
                {displayTotals.codFee > 0 ? (
                  <div className="flex justify-between text-neutral-700">
                    <span>Cash on Delivery Fee</span>
                    <span className="font-medium">{formatPrice(displayTotals.codFee)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-lg font-bold text-neutral-900 pt-3 border-t border-neutral-200">
                  <span>Total</span>
                  <span>{formatPrice(displayTotals.total)}</span>
                </div>
              </div>

              <div className="mt-6 pt-6 border-t border-neutral-200">
                <div className="flex items-center justify-center gap-2 text-xs text-neutral-600">
                  <Lock size={14} aria-hidden="true" />
                  <span>Prices &amp; stock are verified on the server</span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
