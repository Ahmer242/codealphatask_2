'use client';

import { hasAnalyticsConsent } from '@/lib/analytics/consent';
import { redactPiiString } from '@/lib/observability-scrub';
import { z } from '@/lib/zod-csp';

export type EcommerceEventName = 'view_item' | 'add_to_cart' | 'begin_checkout' | 'purchase';

const safeCatalogTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .transform((val) => redactPiiString(val));

const ecommerceItemSchema = z.object({
  item_id: safeCatalogTextSchema,
  item_name: safeCatalogTextSchema,
  item_variant: safeCatalogTextSchema.optional(),
  item_category: safeCatalogTextSchema.optional(),
  price: z.number().finite().nonnegative(),
  quantity: z.number().int().min(1).max(99),
});

const basePayloadSchema = z.object({
  currency: z.literal('PKR').default('PKR'),
  value: z.number().finite().nonnegative(),
  items: z.array(ecommerceItemSchema).min(1).max(50),
  transaction_id: safeCatalogTextSchema.optional(),
  shipping: z.number().finite().nonnegative().optional(),
  coupon: safeCatalogTextSchema.optional(),
});

export type EcommerceItem = z.input<typeof ecommerceItemSchema>;
export type EcommerceEventInput = Omit<z.input<typeof basePayloadSchema>, 'currency'> & {
  currency?: 'PKR';
};

export interface SanitizedEcommerceEvent {
  event: EcommerceEventName;
  currency: 'PKR';
  value: number;
  items: Array<z.output<typeof ecommerceItemSchema>>;
  transaction_id?: string;
  shipping?: number;
  coupon?: string;
  timestamp: string;
}

declare global {
  interface Window {
    dataLayer?: Array<unknown>;
    gtag?: (...args: unknown[]) => void;
    plausible?: (
      eventName: string,
      options?: { props?: Record<string, string | number | boolean> },
    ) => void;
    __mivessoraAnalyticsEvents?: SanitizedEcommerceEvent[];
  }
}

/**
 * Fires typed non-PII ecommerce events (view_item, add_to_cart, begin_checkout, purchase)
 * strictly after explicit user analytics consent.
 */
export function trackEcommerceEvent(
  eventName: EcommerceEventName,
  input: EcommerceEventInput,
): { dispatched: boolean; reason?: 'no_consent' | 'invalid_payload' | 'ssr' } {
  if (typeof window === 'undefined') {
    return { dispatched: false, reason: 'ssr' };
  }

  if (!hasAnalyticsConsent()) {
    return { dispatched: false, reason: 'no_consent' };
  }

  const parsed = basePayloadSchema.safeParse({
    ...input,
    currency: 'PKR',
  });

  if (!parsed.success) {
    return { dispatched: false, reason: 'invalid_payload' };
  }

  if (eventName === 'purchase' && !parsed.data.transaction_id) {
    return { dispatched: false, reason: 'invalid_payload' };
  }

  const sanitized: SanitizedEcommerceEvent = {
    event: eventName,
    currency: 'PKR',
    value: Number(parsed.data.value.toFixed(2)),
    items: parsed.data.items,
    ...(parsed.data.transaction_id ? { transaction_id: parsed.data.transaction_id } : {}),
    ...(typeof parsed.data.shipping === 'number'
      ? { shipping: Number(parsed.data.shipping.toFixed(2)) }
      : {}),
    ...(parsed.data.coupon ? { coupon: parsed.data.coupon } : {}),
    timestamp: new Date().toISOString(),
  };

  try {
    window.__mivessoraAnalyticsEvents = window.__mivessoraAnalyticsEvents ?? [];
    window.__mivessoraAnalyticsEvents.push(sanitized);

    const gaParams = {
      currency: sanitized.currency,
      value: sanitized.value,
      items: sanitized.items,
      ...(sanitized.transaction_id ? { transaction_id: sanitized.transaction_id } : {}),
      ...(typeof sanitized.shipping === 'number' ? { shipping: sanitized.shipping } : {}),
      ...(sanitized.coupon ? { coupon: sanitized.coupon } : {}),
    };

    if (typeof window.gtag === 'function') {
      window.gtag('event', eventName, gaParams);
    } else if (Array.isArray(window.dataLayer)) {
      window.dataLayer.push({ event: eventName, ecommerce: gaParams });
    }

    if (typeof window.plausible === 'function') {
      window.plausible(eventName, {
        props: {
          currency: sanitized.currency,
          value: sanitized.value,
          item_count: sanitized.items.reduce((sum, item) => sum + item.quantity, 0),
          primary_item: sanitized.items[0]?.item_name ?? 'unknown',
          ...(sanitized.transaction_id ? { order_ref: sanitized.transaction_id } : {}),
        },
      });
    }
  } catch {
    // Telemetry errors must never disrupt customer interactions.
  }

  return { dispatched: true };
}
