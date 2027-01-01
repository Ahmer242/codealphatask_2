import { z } from '@/lib/zod-csp';

export const PAKISTAN_CITIES = [
  'Karachi',
  'Lahore',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Quetta',
  'Sialkot',
  'Gujranwala',
  'Hyderabad',
  'Abbottabad',
  'Bahawalpur',
  'Sargodha',
  'Sukkur',
  'Larkana',
  'Mardan',
  'Mirpur',
] as const;

export const CHECKOUT_STEPS = [
  { id: 'information', label: 'Information', path: '/checkout/information' },
  { id: 'shipping', label: 'Shipping', path: '/checkout/shipping' },
  { id: 'payment', label: 'Payment', path: '/checkout/payment' },
  { id: 'review', label: 'Review', path: '/checkout/review' },
] as const;

export type CheckoutStepId = (typeof CHECKOUT_STEPS)[number]['id'];

export const PAYMENT_METHODS = ['cod', 'credit_card', 'jazzcash', 'easypaisa', 'safepay'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const CHECKOUT_DRAFT_KEY = 'mivessora-checkout-draft-v1';

export function normalizePakistanPhone(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[\d+().\s-]+$/.test(value)) return null;

  let phone = value.replace(/[().\s-]/g, '');
  if (phone.startsWith('0092')) phone = `+92${phone.slice(4)}`;
  else if (phone.startsWith('92')) phone = `+${phone}`;
  else if (/^03\d{9}$/.test(phone)) phone = `+92${phone.slice(1)}`;

  return /^\+923\d{9}$/.test(phone) ? phone : null;
}

export const pakistanPhoneSchema = z
  .string()
  .trim()
  .min(1, 'Phone number is required')
  .refine((val) => normalizePakistanPhone(val) !== null, {
    message: 'Enter a valid Pakistani mobile number (03XXXXXXXXX or +923XXXXXXXXX)',
  });

export const checkoutDraftSchema = z.object({
  email: z.string().max(254).default(''),
  firstName: z.string().max(80).default(''),
  lastName: z.string().max(80).default(''),
  address: z.string().max(250).default(''),
  apartment: z.string().max(120).default(''),
  city: z.string().max(100).default('Karachi'),
  phone: z.string().max(40).default(''),
  postalCode: z.string().max(32).default(''),
  notes: z.string().max(500).default(''),
  paymentMethod: z.enum(PAYMENT_METHODS).default('cod'),
  couponCode: z.string().max(64).default(''),
  idempotencyKey: z.string().max(100).default(''),
});

export type CheckoutDraft = z.infer<typeof checkoutDraftSchema>;

export const DEFAULT_CHECKOUT_DRAFT: CheckoutDraft = {
  email: '',
  firstName: '',
  lastName: '',
  address: '',
  apartment: '',
  city: 'Karachi',
  phone: '',
  postalCode: '',
  notes: '',
  paymentMethod: 'cod',
  couponCode: '',
  idempotencyKey: '',
};

export const checkoutQuoteBodySchema = z
  .object({
    city: z.string().trim().max(100).optional(),
    payment_method: z.enum(PAYMENT_METHODS).optional().default('cod'),
    coupon_code: z.string().trim().max(64).optional(),
    items: z
      .array(
        z.object({
          variant_id: z.string().uuid(),
          quantity: z.number().int().min(1).max(99),
        }),
      )
      .min(1)
      .max(30),
  })
  .strict();

export interface CheckoutQuoteBreakdown {
  subtotal: number;
  discount: number;
  shipping: number;
  codFee: number;
  total: number;
  freeShippingThreshold: number;
  estimatedDelivery: string;
  shippingRuleName: string;
  couponCode: string | null;
  couponApplied: boolean;
  couponMessage: string | null;
  paymentMethods: Array<{
    method: PaymentMethod;
    label: string;
    enabled: boolean;
    codFee: number;
    description: string;
  }>;
}

export const createOrderRequestSchema = z.object({
  shipping_address: z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254),
    phone: pakistanPhoneSchema,
    address_line1: z.string().trim().min(5).max(250),
    address_line2: z.string().trim().max(250).optional(),
    city: z.string().trim().min(2).max(100).optional(),
    state: z.string().trim().max(100).optional(),
    postal_code: z.string().trim().max(32).optional(),
    country: z.string().trim().max(2).optional(),
  }),
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(99),
        price: z.number().finite().nonnegative().optional(),
      }),
    )
    .min(1)
    .max(30),
  payment_method: z.enum(PAYMENT_METHODS).optional().default('cod'),
  coupon_code: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(500).optional(),
  idempotency_key: z.string().trim().min(8).max(100).optional(),
  subtotal: z.number().finite().nonnegative().optional(),
  shipping: z.number().finite().nonnegative().optional(),
  cod_fee: z.number().finite().nonnegative().optional(),
  discount: z.number().finite().nonnegative().optional(),
  tax: z.number().finite().nonnegative().optional(),
  total: z.number().finite().nonnegative().optional(),
});

export function buildStoreWhatsAppHref(orderNumber: string, orderToken?: string | null): string | null {
  const raw = process.env.NEXT_PUBLIC_STORE_WHATSAPP?.replace(/[^\d]/g, '') ?? '';
  if (raw.length < 10 || raw.length > 15) return null;
  const text = orderToken
    ? `Hello MIVESSORA, I have a question about order ${orderNumber} (ref: ${orderToken.slice(0, 10)}).`
    : `Hello MIVESSORA, I have a question about order ${orderNumber}.`;
  return `https://wa.me/${raw}?text=${encodeURIComponent(text)}`;
}
