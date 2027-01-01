import 'server-only';

import type { PaymentMethod } from '@/lib/checkout/contract';
import { createTracker } from '@/lib/safepay/client';
import { absoluteSiteUrl } from '@/lib/site-url';

/**
 * Pakistan Payment Reality Check:
 * Stripe does not onboard Pakistan-based merchant entities or PK bank accounts natively.
 * Therefore Cash on Delivery (COD) is our primary enabled payment method in Pakistan,
 * paired with a local gateway integration (Safepay: cards, JazzCash, EasyPaisa) via
 * this PaymentProvider interface.
 */

export interface PaymentInitInput {
  orderId: string;
  orderNumber: string;
  orderToken: string;
  amountPkr: number;
  paymentMethod: PaymentMethod;
  customerEmail: string;
  customerPhone: string;
}

export interface PaymentInitResult {
  provider: string;
  paymentStatus: 'pending' | 'completed' | 'failed';
  trackerId: string | null;
  redirectUrl: string | null;
  instructions: string;
}

export interface PaymentProvider {
  readonly id: string;
  readonly method: PaymentMethod;
  readonly label: string;
  readonly description: string;
  readonly enabled: boolean;
  initiatePayment(input: PaymentInitInput): Promise<PaymentInitResult>;
}

function safeOrderConfirmationUrl(orderToken: string): string {
  try {
    return absoluteSiteUrl(`/order/${orderToken}`);
  } catch {
    return `/order/${orderToken}`;
  }
}

class CodPaymentProvider implements PaymentProvider {
  readonly id = 'cod';
  readonly method: PaymentMethod = 'cod';
  readonly label = 'Cash on Delivery (COD)';
  readonly description = 'Pay in Pakistani Rupees (PKR) in cash upon delivery anywhere in Pakistan.';
  readonly enabled = true;

  async initiatePayment(input: PaymentInitInput): Promise<PaymentInitResult> {
    return {
      provider: this.id,
      paymentStatus: 'pending',
      trackerId: null,
      redirectUrl: safeOrderConfirmationUrl(input.orderToken),
      instructions: `Please keep PKR ${Math.round(input.amountPkr).toLocaleString('en-PK')} ready upon parcel delivery.`,
    };
  }
}

class SafepayPaymentProvider implements PaymentProvider {
  readonly id = 'safepay';
  readonly method: PaymentMethod;
  readonly label: string;
  readonly description: string;
  readonly enabled: boolean;

  constructor(method: Exclude<PaymentMethod, 'cod'>, label: string, description: string) {
    this.method = method;
    this.label = label;
    this.description = description;
    this.enabled = Boolean(process.env.NEXT_PUBLIC_SAFEPAY_API_KEY?.trim());
  }

  async initiatePayment(input: PaymentInitInput): Promise<PaymentInitResult> {
    if (!this.enabled) {
      throw new Error(`${this.label} is currently unavailable. Please choose Cash on Delivery (COD).`);
    }

    const trackerId = await createTracker(input.amountPkr, 'PKR', this.method);
    const environment = (process.env.SAFEPAY_ENVIRONMENT || 'sandbox').toLowerCase();
    const checkoutHost =
      environment === 'production' ? 'https://getsafepay.com' : 'https://sandbox.api.getsafepay.com';
    const redirectBack = safeOrderConfirmationUrl(input.orderToken);
    const params = new URLSearchParams({
      beacon: trackerId,
      source: 'custom',
      redirect_url: redirectBack,
      cancel_url: redirectBack,
    });

    return {
      provider: `${this.id}:${this.method}`,
      paymentStatus: 'pending',
      trackerId,
      redirectUrl: `${checkoutHost}/checkout/pay?${params.toString()}`,
      instructions: `Proceed via Safepay (${this.label}) to complete your payment.`,
    };
  }
}

const PROVIDERS: Record<PaymentMethod, PaymentProvider> = {
  cod: new CodPaymentProvider(),
  safepay: new SafepayPaymentProvider(
    'safepay',
    'Safepay Checkout (Card / Wallet)',
    'Pay securely via Safepay Pakistan.',
  ),
  credit_card: new SafepayPaymentProvider(
    'credit_card',
    'Credit / Debit Card (Safepay)',
    'Visa and Mastercard processed in PKR via Safepay.',
  ),
  jazzcash: new SafepayPaymentProvider(
    'jazzcash',
    'JazzCash (Safepay)',
    'Pay via JazzCash mobile wallet through Safepay.',
  ),
  easypaisa: new SafepayPaymentProvider(
    'easypaisa',
    'EasyPaisa (Safepay)',
    'Pay via EasyPaisa mobile wallet through Safepay.',
  ),
};

export function getPaymentProvider(method: PaymentMethod): PaymentProvider {
  return PROVIDERS[method] ?? PROVIDERS.cod;
}

export function listPaymentProviderOptions(codFeePkr: number): Array<{
  method: PaymentMethod;
  label: string;
  enabled: boolean;
  codFee: number;
  description: string;
}> {
  return (['cod', 'credit_card', 'jazzcash', 'easypaisa'] as const).map((key) => {
    const provider = PROVIDERS[key];
    return {
      method: provider.method,
      label: provider.label,
      enabled: provider.enabled,
      codFee: provider.method === 'cod' ? codFeePkr : 0,
      description: provider.description,
    };
  });
}
